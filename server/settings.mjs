import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import nodemailer from "nodemailer";
import { createConnection } from "node:net";
import sharp from "sharp";
import { prepareImage } from "./images.mjs";
import { recordAudit } from "./audit.mjs";
export const appearanceDefaults = {
  name: "WiBo",
  primary: "#285c4e",
  accent: "#dfe8d8",
  logo: "",
  theme: "system",
};
const smtpDefaults = {
  enabled: false,
  host: "",
  port: 587,
  security: "starttls",
  user: "",
  from: "",
  fromName: "WiBo",
  password: "",
};
const revision = z.number().int().nonnegative();
const appearanceInput = z
  .object({
    revision,
    name: z.string().trim().min(1).max(60),
    primary: z.string().regex(/^#[0-9a-f]{6}$/i),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i),
    logo: z.string().max(750000),
    theme: z.enum(["light", "dark", "system"]),
  })
  .strict();
const smtpInput = z
  .object({
    revision,
    enabled: z.boolean(),
    host: z
      .string()
      .trim()
      .max(253)
      .regex(/^[a-z0-9.:-]*$/i),
    port: z.number().int().min(1).max(65535),
    security: z.enum(["tls", "starttls", "none"]),
    user: z.string().max(254),
    from: z.union([z.literal(""), z.email()]),
    fromName: z.string().trim().min(1).max(100),
    password: z.string().max(1000).optional(),
    clearPassword: z.boolean().optional(),
  })
  .strict();
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
export function secretBox(secret, purpose = "smtp") {
  const key = createHash("sha256")
    .update(`wibo-${purpose}-v1:` + secret)
    .digest();
  return {
    seal(value) {
      if (!value) return "";
      const iv = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([
        cipher.update(value, "utf8"),
        cipher.final(),
      ]);
      return [iv, cipher.getAuthTag(), data]
        .map((v) => v.toString("base64"))
        .join(".");
    },
    open(value) {
      if (!value) return "";
      const [iv, tag, data] = value
        .split(".")
        .map((v) => Buffer.from(v, "base64"));
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString(
        "utf8",
      );
    },
  };
}
export function registerSettings(
  app,
  { db, needUser, identity, secret, mailLimit, demoMode = process.env.WIBO_DEMO_MODE === "true" },
) {
  const box = secretBox(secret);
  async function read(connection = db) {
    const row = (
      await connection.query("SELECT * FROM instance_settings WHERE id=1")
    ).rows[0];
    return {
      appearance: { ...appearanceDefaults, ...row.appearance },
      smtp: { ...smtpDefaults, ...row.smtp, ...(demoMode ? { enabled: false } : {}) },
      revision: row.revision,
    };
  }
  const safe = (row) => ({
    ...row,
    smtp: {
      ...row.smtp,
      password: undefined,
      hasPassword: !!row.smtp.password,
    },
  });
  const admin = (req, res, next) =>
    req.user?.admin
      ? next()
      : res
          .status(403)
          .json({ error: uiText("Nur die Administration darf Einstellungen ändern.") });
  app.get("/api/appearance", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json((await read()).appearance);
  });
  app.get("/api/admin/settings", needUser, admin, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(safe(await read()));
  });
  async function update(req, field, values, expected) {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req, c);
      if (!actor?.admin)
        fail(uiText("Administrationszugriff nicht mehr verfügbar."), 403);
      const current = (
        await c.query("SELECT * FROM instance_settings WHERE id=1 FOR UPDATE")
      ).rows[0];
      if (current.revision !== expected)
        fail(uiText("Einstellungen wurden inzwischen geändert. Bitte neu laden."), 409);
      if (field === "smtp") {
        if (values.password === undefined)
          values.password = current.smtp.password || "";
        if (
          values.enabled &&
          (!values.host || !values.from || (values.user && !values.password))
        )
          fail(uiText("SMTP-Server, Absender und gegebenenfalls Passwort ergänzen."));
      }
      await c.query(
        `UPDATE instance_settings SET ${field}=$1,revision=revision+1 WHERE id=1`,
        [JSON.stringify(values)],
      );
      const previous = {
        ...(field === "smtp" ? smtpDefaults : appearanceDefaults),
        ...current[field],
      };
      const fields = Object.keys(values).filter(
        (key) => values[key] !== previous[key],
      );
      if (fields.length)
        await recordAudit(c, {
          action: `instance.${field}`,
          actor,
          target: { id: "instance", name: uiText("Instanz") },
          fields,
        });
      const result = safe(await read(c));
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  app.put("/api/admin/appearance", needUser, admin, async (req, res) => {
    const { revision, ...input } = appearanceInput.parse(req.body);
    if (input.logo) {
      if (
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.logo)
      )
        fail(uiText("Logo als PNG, JPEG oder WebP hochladen."));
      const bytes = Buffer.from(input.logo.split(",")[1], "base64");
      if (bytes.length > 512000)
        fail(uiText("Das Logo darf höchstens 500 KB groß sein."));
      const normalized = await prepareImage(bytes);
      input.logo =
        "data:image/webp;base64," +
        (
          await sharp(normalized.data)
            .resize({
              width: 512,
              height: 192,
              fit: "inside",
              withoutEnlargement: true,
            })
            .webp()
            .toBuffer()
        ).toString("base64");
    }
    res.json(await update(req, "appearance", input, revision));
  });
  app.put("/api/admin/smtp", needUser, admin, async (req, res) => {
    if (demoMode) fail(uiText("In der Demo ist der Mailversand gesperrt."), 403);
    const { revision, password, clearPassword, ...input } = smtpInput.parse(
      req.body,
    );
    input.password = clearPassword
      ? ""
      : password
        ? box.seal(password)
        : undefined;
    res.json(await update(req, "smtp", input, revision));
  });
  async function send(to, subject, text, messageId) {
    if (demoMode) fail(uiText("In der Demo ist der Mailversand gesperrt."), 403);
    const { smtp } = await read();
    if (!smtp.enabled) fail(uiText("Mailversand ist noch nicht eingerichtet."));
    let transporter,
      deadline,
      socket,
      connectionDeadline,
      expired = false;
    try {
      transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.security === "tls",
        requireTLS: smtp.security === "starttls",
        ignoreTLS: smtp.security === "none",
        auth: smtp.user
          ? { user: smtp.user, pass: box.open(smtp.password) }
          : undefined,
        tls: { minVersion: "TLSv1.2" },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        disableFileAccess: true,
        disableUrlAccess: true,
        // A caller-owned socket lets the absolute deadline terminate an active
        // SMTP exchange. Nodemailer upgrades it for direct TLS or STARTTLS.
        getSocket(options, callback) {
          if (expired) return callback(new Error("SMTP timeout"));
          socket = createConnection({ host: options.host, port: options.port });
          connectionDeadline = setTimeout(
            () => socket.destroy(new Error("SMTP connection timeout")),
            10000,
          );
          const failed = (error) => {
            clearTimeout(connectionDeadline);
            callback(error);
          };
          socket.once("error", failed);
          socket.once("connect", () => {
            clearTimeout(connectionDeadline);
            socket.removeListener("error", failed);
            callback(null, { connection: socket });
          });
        },
      });
      const result = await Promise.race([
        transporter.sendMail({
          from: { name: smtp.fromName, address: smtp.from },
          to,
          subject,
          text,
          messageId,
        }),
        new Promise((_, reject) => {
          deadline = setTimeout(() => {
            expired = true;
            socket?.destroy();
            transporter.close();
            reject(new Error("SMTP timeout"));
          }, 45000);
        }),
      ]);
      if (!result.accepted?.length) throw Error("No recipient accepted");
    } catch (error) {
      throw Object.assign(
        new Error(
          uiText("Mail konnte nicht versendet werden. SMTP-Einstellungen und Erreichbarkeit prüfen."),
        ),
        {
          status: 422,
          retryable: !(
            error.responseCode >= 500 || ["EAUTH", "ETLS"].includes(error.code)
          ),
        },
      );
    } finally {
      clearTimeout(deadline);
      clearTimeout(connectionDeadline);
      socket?.destroy();
      transporter?.close();
    }
  }
  app.post(
    "/api/admin/smtp/test",
    needUser,
    admin,
    mailLimit,
    async (req, res) => {
      const { to } = z
        .object({ to: z.email().max(254) })
        .strict()
        .parse(req.body);
      await send(
        to,
        uiText("WiBo · SMTP-Test"),
        uiText("Der Mailversand deiner WiBo-Instanz funktioniert."),
      );
      res.json({ ok: true });
    },
  );
  return { read, send };
}
