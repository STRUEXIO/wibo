import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
  mkdtemp,
  mkdir,
  readdir,
  rm,
  writeFile,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { openAssetStore } from "../server/asset-store.mjs";
import {
  backupConfig,
  backupName,
  backupStatus,
  createBackup,
  listBackups,
  nextRun,
  pgDump,
  pruneBackups,
  runOnce,
  staleAfter,
} from "../server/backup-service.mjs";
import { verifyBackup } from "../scripts/backup.mjs";

const fakeDump = async (file) => {
  await writeFile(file, "PGDMP fake archive for tests");
  return 16;
};
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-backup-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = await openAssetStore(path.join(root, "files"));
  await store.put(Buffer.from("erste Datei"));
  await store.put(Buffer.from("zweite Datei"));
  const dir = path.join(root, "backups");
  await mkdir(dir);
  return { root, store, dir };
}

test("configuration validates schedule and retention", () => {
  assert.deepEqual(
    { ...backupConfig({ WIBO_BACKUP_DIR: "/b" }), dir: "/b" },
    { dir: "/b", files: "/data/wibo", time: "02:30", keepDays: 14 },
  );
  assert.throws(() => backupConfig({ BACKUP_TIME: "25:00" }), /HH:MM/);
  assert.throws(() => backupConfig({ BACKUP_KEEP_DAYS: "0" }), /1 bis 3650/);
  assert.throws(() => backupConfig({ BACKUP_KEEP_DAYS: "2.5" }), /ganze Zahl/);
});

test("next run is the next local occurrence of the configured time", () => {
  const before = new Date(2026, 10, 11, 1, 0, 0);
  assert.deepEqual(nextRun("02:30", before), new Date(2026, 10, 11, 2, 30));
  const exact = new Date(2026, 10, 11, 2, 30, 0);
  assert.deepEqual(nextRun("02:30", exact), new Date(2026, 10, 12, 2, 30));
});

test("automatic backups use the manual backup format and pass its verification", async (t) => {
  const { store, dir } = await fixture(t);
  const now = new Date(2026, 10, 11, 2, 30, 0);
  const result = await createBackup({ dir, store, dump: fakeDump, now });
  assert.equal(result.name, backupName(now));
  const { manifest } = await verifyBackup(path.join(dir, result.name));
  assert.equal(manifest.version, 2);
  assert.equal(manifest.automatic, true);
  assert.deepEqual(await readdir(dir), [result.name]);
});

test("failed runs leave no partial backup and keep the last success visible", async (t) => {
  const { store, dir } = await fixture(t);
  const config = { dir, files: "", time: "02:30", keepDays: 14 };
  const first = new Date(2026, 10, 10, 2, 30);
  const ok = await runOnce(config, { store, dump: fakeDump, now: first });
  assert.equal(ok.ok, true);
  const failed = await runOnce(config, {
    store,
    dump: async () => {
      throw Error("Verbindung abgelehnt");
    },
    now: new Date(2026, 10, 11, 2, 30),
  });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /Verbindung abgelehnt/);
  assert.equal(failed.lastSuccess.name, ok.lastSuccess.name);
  assert.deepEqual((await readdir(dir)).sort(), [
    "status.json",
    ok.lastSuccess.name,
  ]);
  const status = await backupStatus(dir, new Date(2026, 10, 11, 3).getTime());
  assert.equal(status.ok, false);
  assert.equal(status.lastSuccess.name, ok.lastSuccess.name);
  assert.match(status.error, /Verbindung abgelehnt/);
});

test("retention removes old backups but always keeps the newest complete one", async (t) => {
  const { store, dir } = await fixture(t);
  const day = 86400000;
  const base = new Date(2026, 10, 1, 2, 30);
  for (let i = 0; i < 5; i++)
    await createBackup({
      dir,
      store,
      dump: fakeDump,
      now: new Date(base.getTime() + i * day),
    });
  await mkdir(path.join(dir, ".partial-wibo-20261105-023000"));
  await mkdir(path.join(dir, "fremder-ordner"));
  const removed = await pruneBackups(dir, 2, base.getTime() + 5 * day);
  assert.equal(removed.length, 3);
  const left = await listBackups(dir);
  assert.deepEqual(
    left.map((b) => b.name),
    ["wibo-20261104-023000", "wibo-20261105-023000"],
  );
  assert.ok((await readdir(dir)).includes("fremder-ordner"));
  // Even far beyond retention the newest complete backup stays.
  await pruneBackups(dir, 1, base.getTime() + 100 * day);
  assert.deepEqual(
    (await listBackups(dir)).map((b) => b.name),
    ["wibo-20261105-023000"],
  );
});

test("status reports missing, pending, healthy and overdue backups", async (t) => {
  const { store, dir } = await fixture(t);
  assert.deepEqual(await backupStatus(undefined), { configured: false });
  assert.deepEqual(await backupStatus(path.join(dir, "fehlt")), {
    configured: false,
  });
  assert.equal((await backupStatus(dir)).pending, true);
  const now = new Date(2026, 10, 11, 2, 30);
  await runOnce(
    { dir, files: "", time: "02:30", keepDays: 14 },
    { store, dump: fakeDump, now },
  );
  const fresh = await backupStatus(dir, now.getTime() + 3600000);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.count, 1);
  assert.equal(fresh.schedule, "02:30");
  const overdue = await backupStatus(dir, now.getTime() + staleAfter + 1);
  assert.equal(overdue.ok, false);
  assert.equal(overdue.stale, true);
});

let hasPgDump = false;
try {
  execFileSync("pg_dump", ["--version"]);
  hasPgDump = true;
} catch {}
test(
  "a real pg_dump of the running database produces a verifiable backup",
  { skip: !process.env.WIBO_TEST_DATABASE_URL || !hasPgDump },
  async (t) => {
    const { store, dir } = await fixture(t);
    // Other test files create/drop schemas concurrently. A whole-database dump
    // must not race their teardown between catalog discovery and table locking.
    const admin = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    const database = "wibo_backup_" + randomUUID().replaceAll("-", "");
    const url = new URL(process.env.WIBO_TEST_DATABASE_URL);
    url.pathname = "/" + database;
    let created = false,
      db;
    t.after(async () => {
      await db?.end();
      try {
        if (created) await admin.query(`DROP DATABASE "${database}"`);
      } finally {
        await admin.end();
      }
    });
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    db = new pg.Pool({ connectionString: url.href });
    await db.query("CREATE TABLE backup_probe (note text NOT NULL)");
    await db.query("INSERT INTO backup_probe VALUES ($1)", [
      "isolated-backup-content",
    ]);
    const result = await createBackup({
      dir,
      store,
      dump: (file) =>
        pgDump(file, {
          ...process.env,
          DATABASE_URL: url.href,
        }),
    });
    const { manifest } = await verifyBackup(path.join(dir, result.name));
    assert.ok(manifest.postgresMajor >= 16);
    const head = (
      await readFile(path.join(dir, result.name, "database.dump"))
    ).subarray(0, 5);
    assert.equal(head.toString(), "PGDMP");
    const sql = execFileSync(
      "pg_restore",
      ["--file=-", path.join(dir, result.name, "database.dump")],
      { encoding: "utf8" },
    );
    assert.match(sql, /CREATE TABLE public\.backup_probe/);
    assert.match(sql, /isolated-backup-content/);
  },
);
