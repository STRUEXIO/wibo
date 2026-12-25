import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createMailQueue } from "../server/mail-queue.mjs";
import { createBackupAlerts, alertMessage } from "../server/backup-alerts.mjs";

let db, adminDb, schema;
const origin = "https://wibo.example.org";
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_alerts_" + randomUUID().replaceAll("-", "");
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
  for (const [id, email, admin, disabled] of [
    ["a1", "admin1@example.org", true, false],
    ["a2", "admin2@example.org", true, false],
    ["a3", "gesperrt@example.org", true, true],
    ["m1", "mitglied@example.org", false, false],
  ])
    await db.query(
      "INSERT INTO users (id,email,name,password,admin,disabled) VALUES ($1,$2,$3,'x',$4,$5)",
      [id, email, id, admin, disabled],
    );
});
after(async () => {
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

const healthy = {
  configured: true,
  ok: true,
  lastSuccess: { time: "2026-11-10T01:30:00.000Z", name: "a", bytes: 1 },
};
const failed = {
  configured: true,
  ok: false,
  error: "pg_dump: Verbindung abgelehnt",
  lastSuccess: healthy.lastSuccess,
};

test("administrators get one alert per incident, daily reminders and an all-clear", async () => {
  let clock = Date.UTC(2026, 10, 11, 2, 0);
  let status = { configured: true, pending: true };
  const sent = [];
  const mail = {
    read: async () => ({ smtp: { enabled: true } }),
    send: async (to, subject) => sent.push({ to, subject }),
  };
  const queue = createMailQueue(db, {
    mail,
    secret: "alerts-test-secret-key-123",
    origin,
    now: () => clock,
    autoStart: false,
  });
  const alerts = createBackupAlerts(db, {
    queue,
    backupDir: "/backups",
    origin,
    now: () => clock,
    autoStart: false,
    read: async () => status,
  });
  const flush = async () => {
    for (let i = 0; i < 10; i++) await queue.tick();
  };

  assert.deepEqual(await alerts.check(), { sent: 0 });
  status = healthy;
  assert.deepEqual(await alerts.check(), { sent: 0 });

  status = failed;
  assert.deepEqual(await alerts.check(), { sent: 2, state: "alert" });
  await flush();
  assert.deepEqual(sent.map((m) => m.to).sort(), [
    "admin1@example.org",
    "admin2@example.org",
  ]);
  assert.ok(sent.every((m) => m.subject === "WiBo: Sicherung fehlgeschlagen"));

  // Restart-safe: the same incident within a day is not reported again.
  clock += 6 * 3600000;
  assert.deepEqual(await alerts.check(), { sent: 0 });

  // Daily reminder while the problem persists; demoted admins no longer get it.
  await db.query("UPDATE users SET admin=false WHERE id='a2'");
  clock += 19 * 3600000;
  assert.deepEqual(await alerts.check(), { sent: 1, state: "alert" });

  status = healthy;
  assert.deepEqual(await alerts.check(), { sent: 1, state: "resolved" });
  assert.deepEqual(await alerts.check(), { sent: 0 });
  await flush();
  assert.equal(sent.at(-1).subject, "WiBo: Sicherung wieder erfolgreich");
  assert.equal(sent.at(-1).to, "admin1@example.org");

  const kinds = (
    await db.query("SELECT DISTINCT kind FROM mail_queue ORDER BY kind")
  ).rows.map((r) => r.kind);
  assert.deepEqual(kinds, ["backup"]);
  await alerts.close();
  await queue.close();
  await db.query("UPDATE users SET admin=true WHERE id='a2'");
});

test("queued alerts are cancelled when the recipient is no longer an active administrator", async () => {
  await db.query("DELETE FROM mail_queue");
  await db.query("UPDATE backup_alert_state SET incident='',notified=0");
  const clock = Date.UTC(2026, 10, 20, 2, 0);
  const sent = [];
  const queue = createMailQueue(db, {
    mail: {
      read: async () => ({ smtp: { enabled: true } }),
      send: async (to) => sent.push(to),
    },
    secret: "alerts-test-secret-key-123",
    origin,
    now: () => clock,
    autoStart: false,
  });
  const alerts = createBackupAlerts(db, {
    queue,
    backupDir: "/backups",
    origin,
    now: () => clock,
    autoStart: false,
    read: async () => ({ ...failed, error: undefined }),
  });
  assert.equal((await alerts.check()).sent, 2);
  await db.query("UPDATE users SET disabled=true WHERE id='a2'");
  for (let i = 0; i < 5; i++) await queue.tick();
  assert.deepEqual(sent, ["admin1@example.org"]);
  const cancelled = (
    await db.query("SELECT recipient FROM mail_queue WHERE status='cancelled'")
  ).rows;
  assert.deepEqual(cancelled, [{ recipient: "admin2@example.org" }]);
  await queue.close();
});

test("alert texts name the cause, last success and the overdue case", () => {
  const overdue = alertMessage(
    { ok: false, lastSuccess: null },
    origin,
    "alert",
  );
  assert.equal(overdue.subject, "WiBo: Sicherung überfällig");
  assert.match(overdue.text, /26 Stunden/);
  assert.match(overdue.text, /noch nie/);
  const failure = alertMessage(failed, origin, "alert");
  assert.match(failure.text, /Verbindung abgelehnt/);
  assert.match(failure.text, new RegExp(origin));
  assert.doesNotMatch(failure.text, /password|DB_PASSWORD/i);
});
