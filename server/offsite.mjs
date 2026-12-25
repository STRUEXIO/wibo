import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { z } from "zod";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { listBackups } from "./backup-service.mjs";
import { encryptFile, offsiteKey } from "./offsite-crypto.mjs";
import { secretBox } from "./settings.mjs";
import { recordAudit } from "./audit.mjs";

const hour = 3600000,
  day = 24 * hour;
const fail = (message, status = 422) => {
  throw Object.assign(Error(message), { status });
};
// A complete local backup not uploaded after this long counts as a problem.
export const offsiteOverdue = 6 * hour;

export const offsiteDefaults = {
  enabled: false,
  endpoint: "",
  region: "us-east-1",
  bucket: "",
  prefix: "wibo/",
  accessKeyId: "",
  pathStyle: true,
  keepDays: 30,
};

const configInput = z
  .object({
    enabled: z.boolean(),
    endpoint: z
      .string()
      .trim()
      .max(300)
      .refine(
        (v) => v === "" || /^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(v),
        {
          error: () => uiText("Endpunkt als Adresse wie https://fsn1.your-objectstorage.com angeben."),
        },
      ),
    region: z
      .string()
      .trim()
      .max(64)
      .regex(/^[A-Za-z0-9-]*$/, { error: () => uiText("Region nur mit Buchstaben, Ziffern und -.") }),
    bucket: z
      .string()
      .trim()
      .max(63)
      .regex(/^([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])?$/, { error: () => uiText("Bucketname prüfen.") }),
    prefix: z
      .string()
      .trim()
      .max(200)
      .regex(/^([A-Za-z0-9._-]+\/)*$/, { error: () => uiText("Pfad wie „wibo/“ oder leer angeben.") }),
    accessKeyId: z.string().trim().max(200),
    pathStyle: z.boolean(),
    keepDays: z.number().int().min(1).max(3650),
  })
  .strict();

const labels = {
  get endpoint() { return uiText("Endpunkt"); },
  region: "Region",
  bucket: "Bucket",
  get prefix() { return uiText("Pfad im Bucket"); },
  accessKeyId: "Access Key ID",
  get secretAccessKey() { return uiText("Secret Access Key"); },
  get keepDays() { return uiText("Aufbewahrung (1 bis 3650 Tage)"); },
};
// Field-specific German messages instead of the generic account-form text.
function parseInput(schema, body) {
  const input = { ...(body || {}) };
  // "fsn1.your-objectstorage.com" means HTTPS; only an explicit http:// stays plain.
  if (
    typeof input.endpoint === "string" &&
    input.endpoint.trim() &&
    !/^[a-z]+:\/\//i.test(input.endpoint.trim())
  )
    input.endpoint = "https://" + input.endpoint.trim();
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const key = issue.path[0];
  const custom =
    issue.message &&
    !/^(Invalid|Expected|Too|Unrecognized)/.test(issue.message);
  fail(custom ? issue.message : uiText("{0} prüfen.", labels[key] || key || uiText("Eingabe")));
}

const complete = (c) => !!(c.endpoint && c.region && c.bucket && c.accessKeyId);

/** Thin wrapper; tests replace it with an in-memory store. */
export function s3Adapter(config, secretAccessKey) {
  const client = new S3Client({
    endpoint: config.endpoint || undefined,
    region: config.region || "us-east-1",
    forcePathStyle: !!config.pathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey },
    // Many S3-compatible providers reject the SDK's default extra checksums.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 4,
  });
  const Bucket = config.bucket;
  return {
    async put(key, body) {
      const upload = new Upload({
        client,
        params: { Bucket, Key: key, Body: body },
        partSize: 16 * 1024 * 1024,
        queueSize: 2,
        leavePartsOnError: false,
      });
      await upload.done();
    },
    async head(key) {
      await client.send(new HeadObjectCommand({ Bucket, Key: key }));
    },
    async list(prefix) {
      const result = [];
      let token;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket,
            Prefix: prefix,
            ContinuationToken: token,
          }),
        );
        for (const item of page.Contents || [])
          result.push({ key: item.Key, size: Number(item.Size || 0) });
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return result;
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    async putSmall(key, body) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body }));
    },
    destroy() {
      client.destroy();
    },
  };
}

function describe(error) {
  const code = error?.name || error?.Code || "";
  const status = error?.$metadata?.httpStatusCode;
  const hints = {
    NoSuchBucket: uiText("Bucket nicht gefunden."),
    InvalidAccessKeyId: uiText("Access Key ID unbekannt."),
    SignatureDoesNotMatch:
      uiText("Secret Access Key oder Region passt nicht zum Anbieter."),
    AccessDenied:
      uiText("Zugriff verweigert. Schreib-, Lese-, Listen- und Löschrechte prüfen."),
    PermanentRedirect: uiText("Region oder Endpunkt passt nicht zum Bucket."),
  };
  const text =
    hints[code] ||
    (error?.code === "ENOTFOUND"
      ? uiText("Endpunkt nicht erreichbar (Adresse prüfen).")
      : error?.message || String(error));
  return `${text}${status ? ` (HTTP ${status})` : ""}`.slice(0, 400);
}

/**
 * Copies completed local backups (read-only volume) to S3-compatible storage.
 * Database and file archives are encrypted with a key derived from
 * WIBO_SETUP_KEY; the manifest is uploaded last as the completion marker.
 */
export function createOffsite(
  db,
  {
    backupDir,
    setupKey,
    now = Date.now,
    adapter = s3Adapter,
    autoStart = true,
    intervalMs = 10 * 60000,
  },
) {
  const box = secretBox(setupKey, "offsite");
  let running, timer;
  async function load(connection = db) {
    const row = (
      await connection.query("SELECT * FROM offsite_settings WHERE id=1")
    ).rows[0];
    return {
      config: { ...offsiteDefaults, ...(row?.config || {}) },
      secret: row?.secret || "",
      revision: row?.revision ?? 0,
    };
  }
  async function status() {
    const { config, secret } = await load();
    const state =
      (await db.query("SELECT * FROM offsite_state WHERE id=1")).rows[0] || {};
    const uploaded = (
      await db.query(
        "SELECT name,uploaded,bytes FROM offsite_uploads ORDER BY name DESC",
      )
    ).rows;
    const lastSuccess = Number(state.last_success) || null;
    const lastAttempt = Number(state.last_attempt) || null;
    const error =
      state.last_error && (lastAttempt || 0) >= (lastSuccess || 0)
        ? state.last_error
        : null;
    let pendingSince = null;
    if (config.enabled && backupDir) {
      const local = await listBackups(backupDir).catch(() => []);
      const newest = local.filter((b) => b.complete).at(-1);
      if (newest && !uploaded.some((u) => u.name === newest.name))
        pendingSince = newest.time;
    }
    const overdue = !!pendingSince && now() - pendingSince > offsiteOverdue;
    return {
      enabled: !!config.enabled,
      configured: complete(config) && !!secret,
      lastSuccess,
      lastAttempt,
      error,
      overdue,
      problem: !!config.enabled && (!!error || overdue),
      uploads: uploaded.length,
      newest: uploaded[0]
        ? {
            name: uploaded[0].name,
            time: Number(uploaded[0].uploaded),
            bytes: Number(uploaded[0].bytes),
          }
        : null,
      keepDays: config.keepDays,
    };
  }
  async function record(fields) {
    await db.query(
      "UPDATE offsite_state SET last_attempt=$1,last_success=COALESCE($2,last_success),last_error=$3 WHERE id=1",
      [now(), fields.success ? now() : null, fields.error || ""],
    );
  }
  async function uploadBackup(store, prefix, name, key) {
    const dir = path.join(backupDir, name);
    const manifest = await readFile(path.join(dir, "manifest.json"));
    const parsed = JSON.parse(manifest.toString("utf8"));
    if (parsed.format !== "wibo-postgres-backup")
      fail(uiText("Unbekanntes Sicherungsformat in {0}.", name));
    const files = ["database.dump", ...(parsed.files ? ["files.wibo"] : [])];
    for (const file of files)
      await store.put(
        `${prefix}${name}/${file}.enc`,
        Readable.from(encryptFile(path.join(dir, file), key)),
      );
    await store.putSmall(`${prefix}${name}/manifest.json`, manifest);
    return parsed.bytes + (parsed.files?.bytes || 0);
  }
  async function prune(store, config) {
    const prefix = config.prefix;
    const groups = new Map();
    for (const item of await store.list(prefix)) {
      const match = new RegExp(
        `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(wibo-(\\d{8})-(\\d{6}))/(.+)$`,
      ).exec(item.key);
      if (!match) continue;
      const [, name, d, t, file] = match;
      const time = new Date(
        +d.slice(0, 4),
        +d.slice(4, 6) - 1,
        +d.slice(6, 8),
        +t.slice(0, 2),
        +t.slice(2, 4),
        +t.slice(4, 6),
      ).getTime();
      const group = groups.get(name) || {
        name,
        time,
        keys: [],
        complete: false,
      };
      group.keys.push(item.key);
      if (file === "manifest.json") group.complete = true;
      groups.set(name, group);
    }
    const sorted = [...groups.values()].sort((a, b) => a.time - b.time);
    const newest = sorted.filter((g) => g.complete).at(-1)?.name;
    let removed = 0;
    for (const group of sorted) {
      if (group.name === newest) continue;
      // Incomplete uploads older than a day are leftovers of interrupted runs.
      const limit = group.complete ? config.keepDays * day : day;
      if (now() - group.time <= limit) continue;
      // Manifest first: an interrupted deletion never leaves a "complete" partial set.
      const keys = [...group.keys].sort(
        (a, b) =>
          Number(b.endsWith("manifest.json")) -
          Number(a.endsWith("manifest.json")),
      );
      for (const key of keys) await store.remove(key);
      await db.query("DELETE FROM offsite_uploads WHERE name=$1", [group.name]);
      removed++;
    }
    return { remote: sorted.length - removed, removed };
  }
  async function sync() {
    if (running) return running;
    running = (async () => {
      const { config, secret } = await load();
      if (!config.enabled || !backupDir)
        return { uploaded: 0, skipped: "disabled" };
      if (!complete(config) || !secret)
        fail(uiText("Externe Sicherung ist nicht vollständig eingerichtet."));
      const store = adapter(config, box.open(secret));
      const key = offsiteKey(setupKey);
      let uploaded = 0;
      try {
        const done = new Set(
          (await db.query("SELECT name FROM offsite_uploads")).rows.map(
            (r) => r.name,
          ),
        );
        const local = (await listBackups(backupDir))
          .filter((b) => b.complete && !done.has(b.name))
          .filter((b) => now() - b.time <= config.keepDays * day)
          .reverse();
        for (const backup of local) {
          const bytes = await uploadBackup(
            store,
            config.prefix,
            backup.name,
            key,
          );
          await db.query(
            "INSERT INTO offsite_uploads (name,uploaded,bytes) VALUES ($1,$2,$3) ON CONFLICT (name) DO NOTHING",
            [backup.name, now(), bytes],
          );
          uploaded++;
        }
        const pruned = await prune(store, config);
        await record({ success: true });
        return { uploaded, ...pruned };
      } catch (error) {
        await record({ error: describe(error) });
        throw Object.assign(Error(describe(error)), {
          status: 502,
          expose: true,
        });
      } finally {
        store.destroy?.();
      }
    })().finally(() => {
      running = undefined;
    });
    return running;
  }
  async function test(config, secretAccessKey) {
    const store = adapter(config, secretAccessKey);
    const key = `${config.prefix}.wibo-verbindungstest-${randomUUID()}`;
    try {
      await store.putSmall(key, Buffer.from("WiBo-Verbindungstest"));
      await store.head(key);
      await store.list(config.prefix);
      await store.remove(key);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: describe(error) };
    } finally {
      store.destroy?.();
    }
  }
  if (autoStart && backupDir) {
    timer = setInterval(
      () =>
        void sync().catch((error) =>
          console.error(uiText("Externe Sicherung fehlgeschlagen: {0}", error.message)),
        ),
      intervalMs,
    );
    timer.unref();
  }
  return {
    load,
    status,
    sync,
    test,
    box,
    async close() {
      clearInterval(timer);
      await running?.catch(() => {});
    },
  };
}

const auditKeys = {
  enabled: "s3Enabled",
  endpoint: "s3Endpoint",
  region: "s3Region",
  bucket: "s3Bucket",
  prefix: "s3Prefix",
  accessKeyId: "s3AccessKey",
  pathStyle: "s3PathStyle",
  keepDays: "s3KeepDays",
};

export function registerOffsite(
  app,
  { db, needUser, identity, offsite, backupDir },
) {
  const admin = async (req, res, next) =>
    (await identity(req))?.admin
      ? next()
      : res.status(403).json({ error: uiText("Nur die Administration.") });
  const view = async () => {
    const { config, secret, revision } = await offsite.load();
    return {
      config,
      hasSecret: !!secret,
      revision,
      available: !!backupDir,
      status: await offsite.status(),
    };
  };
  app.get("/api/admin/offsite", needUser, admin, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await view());
  });
  const withSecret = z.object({
    secretAccessKey: z.string().max(500).optional(),
    clearSecret: z.boolean().optional(),
  });
  app.put("/api/admin/offsite", needUser, admin, async (req, res) => {
    const { revision, secretAccessKey, clearSecret, ...input } = parseInput(
      configInput
        .extend({ revision: z.number().int().nonnegative() })
        .merge(withSecret),
      req.body,
    );
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req, c);
      if (!actor?.admin)
        fail(uiText("Administrationszugriff nicht mehr verfügbar."), 403);
      const current = (
        await c.query("SELECT * FROM offsite_settings WHERE id=1 FOR UPDATE")
      ).rows[0];
      if (current.revision !== revision)
        fail(uiText("Einstellungen wurden inzwischen geändert. Bitte neu laden."), 409);
      const secret = clearSecret
        ? ""
        : secretAccessKey
          ? offsite.box.seal(secretAccessKey)
          : current.secret;
      if (input.enabled && (!complete(input) || !secret))
        fail(
          uiText("Endpunkt, Region, Bucket, Access Key ID und Secret Access Key ergänzen."),
        );
      const previous = { ...offsiteDefaults, ...current.config };
      // Another bucket or path starts a fresh upload history.
      if (
        previous.endpoint !== input.endpoint ||
        previous.bucket !== input.bucket ||
        previous.prefix !== input.prefix
      )
        await c.query("DELETE FROM offsite_uploads");
      await c.query(
        "UPDATE offsite_settings SET config=$1,secret=$2,revision=revision+1 WHERE id=1",
        [JSON.stringify(input), secret],
      );
      const fields = Object.keys(input)
        .filter((k) => input[k] !== previous[k])
        .map((k) => auditKeys[k]);
      if (secret !== current.secret) fields.push("s3Secret");
      if (fields.length)
        await recordAudit(c, {
          action: "instance.offsite",
          actor,
          target: { id: "instance", name: uiText("Instanz") },
          fields,
        });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.json(await view());
  });
  app.post("/api/admin/offsite/test", needUser, admin, async (req, res) => {
    const { secretAccessKey, ...input } = parseInput(
      configInput
        .omit({ enabled: true, keepDays: true })
        .merge(withSecret.omit({ clearSecret: true })),
      req.body,
    );
    if (!complete(input))
      fail(uiText("Endpunkt, Region, Bucket und Access Key ID ergänzen."));
    const saved = await offsite.load();
    const secret = secretAccessKey || offsite.box.open(saved.secret);
    if (!secret) fail(uiText("Secret Access Key eingeben."));
    res.setHeader("Cache-Control", "no-store");
    res.json(await offsite.test(input, secret));
  });
  app.post("/api/admin/offsite/sync", needUser, admin, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await offsite.sync();
    res.json({ result, status: await offsite.status() });
  });
}
