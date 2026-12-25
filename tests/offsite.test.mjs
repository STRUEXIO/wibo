import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { newDb } from "pg-mem";
import { openAssetStore } from "../server/asset-store.mjs";
import { createBackup } from "../server/backup-service.mjs";
import {
  decryptFile,
  encryptFile,
  offsiteKey,
} from "../server/offsite-crypto.mjs";
import { createOffsite } from "../server/offsite.mjs";
import { createApp } from "../server/app.mjs";
import { decryptBackup } from "../scripts/backup.mjs";

const setupKey = "offsite-test-setup-key-0123";
const day = 86400000;
let db, adminDb, schema;
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_offsite_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${schema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
  } else {
    const memory = newDb();
    memory.public.interceptQueries((sql) =>
      sql.startsWith("LOCK TABLE") ? [] : null,
    );
    db = new (memory.adapters.createPg().Pool)();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
});
after(async () => {
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

function memoryBucket() {
  const objects = new Map();
  const calls = { configs: [] };
  let failure;
  const adapter = (config, secret) => {
    calls.configs.push({ ...config, secret });
    const guard = () => {
      if (failure) throw failure;
    };
    return {
      async put(key, body) {
        guard();
        const parts = [];
        for await (const chunk of body) parts.push(Buffer.from(chunk));
        objects.set(key, Buffer.concat(parts));
      },
      async putSmall(key, body) {
        guard();
        objects.set(key, Buffer.from(body));
      },
      async head(key) {
        guard();
        if (!objects.has(key))
          throw Object.assign(Error("NotFound"), { name: "NotFound" });
      },
      async list(prefix) {
        guard();
        return [...objects.keys()]
          .filter((k) => k.startsWith(prefix))
          .map((key) => ({ key, size: objects.get(key).length }));
      },
      async remove(key) {
        guard();
        objects.delete(key);
      },
    };
  };
  return {
    objects,
    adapter,
    calls,
    fail(error) {
      failure = error;
    },
  };
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-offsite-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = await openAssetStore(path.join(root, "files"));
  await store.put(Buffer.from("Datei im Backup"));
  const dir = path.join(root, "backups");
  await mkdir(dir);
  const backup = (now) =>
    createBackup({
      dir,
      store,
      now,
      dump: async (file) => {
        await writeFile(file, "PGDMP fake dump " + now.toISOString());
        return 16;
      },
    });
  return { root, dir, backup };
}

async function configure(offsite, config) {
  const secret = offsite.box.seal("geheim");
  await db.query("UPDATE offsite_settings SET config=$1,secret=$2 WHERE id=1", [
    JSON.stringify(config),
    secret,
  ]);
}
const s3 = {
  enabled: true,
  endpoint: "https://s3.example.org",
  region: "eu-central",
  bucket: "wibo-sicherung",
  prefix: "instanz/",
  accessKeyId: "AKIA",
  pathStyle: true,
  keepDays: 3,
};

test("encryption round trip, wrong keys and tampering are detected", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-enc-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const plain = path.join(root, "plain.bin");
  const content = Buffer.alloc(3 * 1024 * 1024 + 17, 9);
  await writeFile(plain, content);
  const key = offsiteKey(setupKey);
  const chunks = [];
  for await (const chunk of encryptFile(plain, key)) chunks.push(chunk);
  const encrypted = Buffer.concat(chunks);
  assert.equal(encrypted.subarray(0, 8).toString(), "WIBOENC1");
  assert.equal(encrypted.length, content.length + 8 + 12 + 16);
  assert.ok(!encrypted.includes(content.subarray(0, 64)));
  const enc = path.join(root, "x.enc");
  await writeFile(enc, encrypted);
  await decryptFile(enc, path.join(root, "out.bin"), key);
  assert.ok((await readFile(path.join(root, "out.bin"))).equals(content));
  await assert.rejects(
    decryptFile(
      enc,
      path.join(root, "wrong.bin"),
      offsiteKey("anderer-schluessel-123"),
    ),
    /falscher WIBO_SETUP_KEY/,
  );
  encrypted[100] ^= 1;
  await writeFile(enc, encrypted);
  await assert.rejects(
    decryptFile(enc, path.join(root, "tampered.bin"), key),
    /falscher WIBO_SETUP_KEY oder beschädigte/,
  );
  await assert.rejects(readFile(path.join(root, "tampered.bin")), /ENOENT/);
  assert.throws(() => offsiteKey("kurz"), /zu kurz/);
});

test("new backups are uploaded encrypted, once, and restorable after download", async (t) => {
  await db.query("DELETE FROM offsite_uploads");
  const { root, dir, backup } = await fixture(t);
  const bucket = memoryBucket();
  let clock = new Date(2026, 10, 10, 2, 30).getTime();
  const offsite = createOffsite(db, {
    backupDir: dir,
    setupKey,
    adapter: bucket.adapter,
    autoStart: false,
    now: () => clock,
  });
  await configure(offsite, s3);
  const first = await backup(new Date(clock));
  clock += 60000;
  assert.deepEqual(await offsite.sync(), {
    uploaded: 1,
    remote: 1,
    removed: 0,
  });
  assert.equal(bucket.calls.configs[0].secret, "geheim");
  const keys = [...bucket.objects.keys()].sort();
  assert.deepEqual(keys, [
    `instanz/${first.name}/database.dump.enc`,
    `instanz/${first.name}/files.wibo.enc`,
    `instanz/${first.name}/manifest.json`,
  ]);
  assert.ok(!bucket.objects.get(keys[0]).includes(Buffer.from("PGDMP")));
  assert.deepEqual((await offsite.sync()).uploaded, 0);

  // Download into a fresh folder and decrypt with the instance key.
  const restore = path.join(root, "download", first.name);
  await mkdir(restore, { recursive: true });
  for (const key of keys)
    await writeFile(
      path.join(restore, path.basename(key)),
      bucket.objects.get(key),
    );
  assert.match(
    await decryptBackup(restore, setupKey),
    /entschlüsselt und geprüft/,
  );
  await assert.rejects(
    decryptBackup(restore, "falscher-schluessel-0000"),
    /WIBO_SETUP_KEY|existiert|EEXIST/,
  );

  const status = await offsite.status();
  assert.equal(status.problem, false);
  assert.equal(status.uploads, 1);
  assert.equal(status.newest.name, first.name);
});

test("remote retention keeps the newest backup and clears interrupted uploads", async (t) => {
  await db.query("DELETE FROM offsite_uploads");
  const { dir, backup } = await fixture(t);
  const bucket = memoryBucket();
  const start = new Date(2026, 10, 1, 2, 30).getTime();
  let clock = start;
  const offsite = createOffsite(db, {
    backupDir: dir,
    setupKey,
    adapter: bucket.adapter,
    autoStart: false,
    now: () => clock,
  });
  await configure(offsite, s3);
  for (let i = 0; i < 4; i++) {
    clock = start + i * day;
    await backup(new Date(clock));
    await offsite.sync();
  }
  bucket.objects.set(
    "instanz/wibo-20261101-120000/database.dump.enc",
    Buffer.from("halb"),
  );
  bucket.objects.set("instanz/fremd/datei.txt", Buffer.from("bleibt"));
  clock = start + 4 * day + 3600000;
  const result = await offsite.sync();
  const names = new Set([...bucket.objects.keys()].map((k) => k.split("/")[1]));
  assert.deepEqual([...names].sort(), [
    "fremd",
    "wibo-20261103-023000",
    "wibo-20261104-023000",
  ]);
  assert.equal(result.removed, 3);
  // Far beyond retention the newest complete backup stays.
  clock = start + 100 * day;
  await offsite.sync();
  assert.deepEqual(
    [...new Set([...bucket.objects.keys()].map((k) => k.split("/")[1]))].sort(),
    ["fremd", "wibo-20261104-023000"],
  );
});

test("failures are recorded with readable messages and reported as a problem", async (t) => {
  await db.query("DELETE FROM offsite_uploads");
  await db.query(
    "UPDATE offsite_state SET last_success=NULL,last_error='',last_attempt=NULL",
  );
  const { dir, backup } = await fixture(t);
  const bucket = memoryBucket();
  let clock = new Date(2026, 10, 12, 2, 30).getTime();
  const offsite = createOffsite(db, {
    backupDir: dir,
    setupKey,
    adapter: bucket.adapter,
    autoStart: false,
    now: () => clock,
  });
  await configure(offsite, s3);
  await backup(new Date(clock));
  bucket.fail(
    Object.assign(Error("denied"), {
      name: "AccessDenied",
      $metadata: { httpStatusCode: 403 },
    }),
  );
  await assert.rejects(offsite.sync(), /Zugriff verweigert.*HTTP 403/);
  let status = await offsite.status();
  assert.equal(status.problem, true);
  assert.match(status.error, /Zugriff verweigert/);
  bucket.fail(undefined);
  await offsite.sync();
  status = await offsite.status();
  assert.equal(status.problem, false);
  assert.equal(status.error, null);

  // Disabled: nothing uploads and nothing is a problem.
  await db.query("UPDATE offsite_settings SET config=$1", [
    JSON.stringify({ ...s3, enabled: false }),
  ]);
  clock += 2 * day;
  await backup(new Date(clock));
  assert.deepEqual(await offsite.sync(), { uploaded: 0, skipped: "disabled" });
  assert.equal((await offsite.status()).problem, false);

  // Enabled but the newest backup stays local too long: overdue.
  await db.query("UPDATE offsite_settings SET config=$1", [JSON.stringify(s3)]);
  clock += 7 * 3600000;
  status = await offsite.status();
  assert.equal(status.overdue, true);
  assert.equal(status.problem, true);
});

test("admin API stores the secret write-only, validates input and audits changes", async (t) => {
  await db.query(
    "UPDATE offsite_settings SET config='{}',secret='',revision=0",
  );
  const bucket = memoryBucket();
  const origin = "http://localhost:5173";
  const runtime = createApp(db, {
    origin,
    setupKey,
    offsiteAdapter: bucket.adapter,
  });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  t.after(() => runtime.close());
  const base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  let cookie = "";
  const call = async (p, method = "GET", body) => {
    const response = await fetch(base + p, {
      method,
      headers: { origin, "content-type": "application/json", cookie },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set && set.startsWith("wibo=")) cookie = set.split(";")[0];
    return {
      status: response.status,
      data: await response.json().catch(() => null),
    };
  };
  assert.equal((await call("/admin/offsite")).status, 401);
  assert.equal(
    (
      await call("/setup", "POST", {
        name: "Admin",
        email: "offsite-admin@example.org",
        password: "offsite-admin-password",
        key: setupKey,
      })
    ).status,
    200,
  );
  const initial = (await call("/admin/offsite")).data;
  assert.equal(initial.hasSecret, false);
  assert.equal(initial.config.enabled, false);
  const { enabled, ...form } = s3;
  const missing = await call("/admin/offsite", "PUT", {
    ...s3,
    revision: initial.revision,
  });
  assert.equal(missing.status, 422);
  assert.match(missing.data.error, /Secret Access Key/);
  const bad = await call("/admin/offsite", "PUT", {
    ...s3,
    bucket: "Ungültig!",
    revision: initial.revision,
  });
  assert.equal(bad.status, 422);
  assert.equal(bad.data.error, "Bucketname prüfen.");
  const days = await call("/admin/offsite", "PUT", {
    ...s3,
    keepDays: 0,
    revision: initial.revision,
  });
  assert.equal(days.data.error, "Aufbewahrung (1 bis 3650 Tage) prüfen.");
  assert.doesNotMatch(days.data.error, /Passwort|E-Mail/);

  const tested = await call("/admin/offsite/test", "POST", {
    ...form,
    secretAccessKey: "neu-geheim",
  });
  assert.deepEqual(tested.data, { ok: true });
  assert.equal(bucket.objects.size, 0);

  const saved = await call("/admin/offsite", "PUT", {
    ...s3,
    endpoint: "fsn1.your-objectstorage.com",
    secretAccessKey: "neu-geheim",
    revision: initial.revision,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.hasSecret, true);
  assert.equal(
    saved.data.config.endpoint,
    "https://fsn1.your-objectstorage.com",
  );
  assert.equal(saved.data.available, false);
  assert.doesNotMatch(JSON.stringify(saved.data), /neu-geheim/);
  const stored = (await db.query("SELECT secret FROM offsite_settings")).rows[0]
    .secret;
  assert.doesNotMatch(stored, /neu-geheim/);

  // Saving again without a secret keeps the stored one; stale revisions conflict.
  const kept = await call("/admin/offsite", "PUT", {
    ...s3,
    keepDays: 60,
    revision: saved.data.revision,
  });
  assert.equal(kept.data.hasSecret, true);
  assert.equal(
    (
      await call("/admin/offsite", "PUT", {
        ...s3,
        revision: saved.data.revision,
      })
    ).status,
    409,
  );
  const retest = await call("/admin/offsite/test", "POST", form);
  assert.equal(retest.data.ok, true);
  assert.equal(bucket.calls.configs.at(-1).secret, "neu-geheim");

  const audit = (await call("/admin/audit")).data.entries.filter(
    (e) => e.action === "instance.offsite",
  );
  assert.equal(audit.length, 2);
  assert.ok(audit.at(-1).fields.includes("s3Secret"));
  assert.ok(audit[0].fields.includes("s3KeepDays"));
});
