import { uiText } from "../shared/i18n.mjs";
import { randomBytes } from "node:crypto";
import { parseCookie, stringifySetCookie } from "cookie";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import { recordAudit } from "./audit.mjs";

const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status, expose: true });
};
const cookieName = "wibo_passkey";
const ttl = 5 * 60000;

/**
 * Passkeys (WebAuthn) as an additional sign-in method. Registration requires a
 * signed-in session; sign-in uses discoverable credentials (no e-mail needed).
 * Challenges live in memory for five minutes (single app instance).
 */
export function registerPasskeys(
  app,
  { db, needUser, session, origin, production, authLimit, rpName = "WiBo" },
) {
  const rpID = new URL(origin).hostname;
  const challenges = new Map();
  const prune = () => {
    for (const [key, value] of challenges)
      if (value.expires < Date.now()) challenges.delete(key);
  };
  function remember(res, challenge, userId) {
    prune();
    if (challenges.size > 10000)
      fail(uiText("Zu viele Anmeldeversuche. Bitte später erneut."), 503);
    const key = randomBytes(24).toString("base64url");
    challenges.set(key, { challenge, userId, expires: Date.now() + ttl });
    res.append(
      "Set-Cookie",
      stringifySetCookie({
        name: cookieName,
        value: key,
        path: "/api",
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        maxAge: ttl / 1000,
      }),
    );
  }
  function take(req, res) {
    const key = parseCookie(req.headers.cookie || "")[cookieName];
    const entry = key && challenges.get(key);
    if (key) challenges.delete(key);
    res.append(
      "Set-Cookie",
      stringifySetCookie({
        name: cookieName,
        value: "",
        path: "/api",
        maxAge: 0,
      }),
    );
    if (!entry || entry.expires < Date.now())
      fail(uiText("Die Passkey-Anfrage ist abgelaufen. Bitte erneut versuchen."), 400);
    return entry;
  }
  const decode = (row) => ({
    id: row.id,
    publicKey: Buffer.from(row.public_key, "base64url"),
    counter: Number(row.counter),
    transports: row.transports ? JSON.parse(row.transports) : undefined,
  });

  app.get("/api/account/passkeys", needUser, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await db.query(
          "SELECT id,name,created,last_used FROM passkeys WHERE user_id=$1 ORDER BY created",
          [req.user.id],
        )
      ).rows.map((r) => ({
        id: r.id,
        name: r.name,
        created: Number(r.created),
        lastUsed: r.last_used ? Number(r.last_used) : null,
      })),
    );
  });
  app.post(
    "/api/account/passkeys/options",
    needUser,
    authLimit,
    async (req, res) => {
      const existing = (
        await db.query("SELECT id,transports FROM passkeys WHERE user_id=$1", [
          req.user.id,
        ])
      ).rows;
      if (existing.length >= 20) fail(uiText("Höchstens 20 Passkeys pro Konto."));
      const options = await generateRegistrationOptions({
        rpName,
        rpID,
        userName: req.user.email,
        userDisplayName: req.user.name,
        userID: new TextEncoder().encode(req.user.id),
        attestationType: "none",
        excludeCredentials: existing.map((c) => ({
          id: c.id,
          transports: c.transports ? JSON.parse(c.transports) : undefined,
        })),
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "preferred",
        },
      });
      remember(res, options.challenge, req.user.id);
      res.setHeader("Cache-Control", "no-store");
      res.json(options);
    },
  );
  app.post("/api/account/passkeys", needUser, authLimit, async (req, res) => {
    const { response, name } = z
      .object({
        response: z.object({ id: z.string() }).passthrough(),
        name: z.string().trim().min(1).max(60),
      })
      .parse(req.body);
    const entry = take(req, res);
    if (entry.userId !== req.user.id)
      fail(uiText("Die Passkey-Anfrage gehört zu einem anderen Konto."), 403);
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: entry.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch (error) {
      fail(uiText("Passkey konnte nicht geprüft werden: {0}", error.message));
    }
    if (!verification.verified) fail(uiText("Passkey konnte nicht bestätigt werden."));
    const credential = verification.registrationInfo.credential;
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO passkeys (id,user_id,public_key,counter,transports,name,created) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [
          credential.id,
          req.user.id,
          Buffer.from(credential.publicKey).toString("base64url"),
          credential.counter,
          credential.transports ? JSON.stringify(credential.transports) : null,
          name,
          Date.now(),
        ],
      );
      await recordAudit(c, {
        action: "passkey.added",
        actor: req.user,
        target: { id: req.user.id, name: req.user.name },
        fields: [],
      });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      if (error.code === "23505")
        fail(uiText("Dieser Passkey ist bereits eingetragen."), 409);
      throw error;
    } finally {
      c.release();
    }
    res.status(201).json({ id: credential.id, name });
  });
  app.delete("/api/account/passkeys/:id", needUser, async (req, res) => {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      const removed = (
        await c.query(
          "DELETE FROM passkeys WHERE id=$1 AND user_id=$2 RETURNING id",
          [req.params.id, req.user.id],
        )
      ).rows.length;
      if (!removed) fail(uiText("Passkey nicht gefunden."), 404);
      await recordAudit(c, {
        action: "passkey.removed",
        actor: req.user,
        target: { id: req.user.id, name: req.user.name },
        fields: [],
      });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.json({ ok: true });
  });

  // Sign-in: discoverable credentials, the authenticator offers the account.
  app.post("/api/auth/passkey/options", authLimit, async (req, res) => {
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials: [],
    });
    remember(res, options.challenge, null);
    res.setHeader("Cache-Control", "no-store");
    res.json(options);
  });
  app.post("/api/auth/passkey", authLimit, async (req, res) => {
    const { response } = z
      .object({ response: z.object({ id: z.string() }).passthrough() })
      .parse(req.body);
    const entry = take(req, res);
    const row = (
      await db.query(
        "SELECT p.*,u.disabled FROM passkeys p JOIN users u ON u.id=p.user_id WHERE p.id=$1",
        [response.id],
      )
    ).rows[0];
    const denied = () =>
      fail(
        uiText("Dieser Passkey ist hier nicht bekannt oder das Konto ist gesperrt."),
        401,
      );
    if (!row || row.disabled) denied();
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: entry.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: decode(row),
        requireUserVerification: false,
      });
    } catch {
      denied();
    }
    if (!verification.verified) denied();
    await db.query("UPDATE passkeys SET counter=$1,last_used=$2 WHERE id=$3", [
      verification.authenticationInfo.newCounter,
      Date.now(),
      row.id,
    ]);
    const user = (
      await db.query("SELECT * FROM users WHERE id=$1", [row.user_id])
    ).rows[0];
    await session(res, { ...user, password: undefined });
    res.json({ ok: true });
  });
}
