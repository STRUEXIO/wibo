import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createMailQueue } from "../server/mail-queue.mjs";
import {
  createOpsAlerts,
  diskState,
  diskMessage,
} from "../server/ops-alerts.mjs";

const GB = 1024 ** 3;
let db, adminDb, schema;
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_ops_" + randomUUID().replaceAll("-", "");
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
  await db.query(
    "INSERT INTO users (id,email,name,password,admin) VALUES ('a1','ops@example.org','Ops','x',true),('m1','mitglied@example.org','M','x',false)",
  );
});
after(async () => {
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

test("disk is low below 10 % or twice the upload reserve", () => {
  assert.equal(diskState(null).known, false);
  assert.equal(
    diskState({ totalBytes: 100 * GB, freeBytes: 11 * GB }, GB).low,
    false,
  );
  assert.equal(
    diskState({ totalBytes: 100 * GB, freeBytes: 9 * GB }, GB).low,
    true,
  );
  // Small volume: twice the reserve (2 GB) dominates 10 %.
  assert.equal(
    diskState({ totalBytes: 10 * GB, freeBytes: 1.5 * GB }, GB).low,
    true,
  );
  assert.equal(
    diskState({ totalBytes: 10 * GB, freeBytes: 2.5 * GB }, GB).low,
    false,
  );
  const text = diskMessage(
    diskState({ totalBytes: 100 * GB, freeBytes: 5 * GB }, GB),
    "https://w.example",
    "alert",
  );
  assert.match(text.subject, /knapp/);
  assert.match(text.text, /5 GB von 100 GB/);
});

test("administrators get one disk alert per incident, a daily reminder and an all-clear", async () => {
  let clock = Date.UTC(2026, 10, 11, 8);
  let capacity = { totalBytes: 100 * GB, freeBytes: 50 * GB };
  const sent = [];
  const queue = createMailQueue(db, {
    mail: {
      read: async () => ({ smtp: { enabled: true } }),
      send: async (to, subject) => sent.push({ to, subject }),
    },
    secret: "ops-alert-secret-key-1234",
    origin: "https://w.example",
    now: () => clock,
    autoStart: false,
  });
  const alerts = createOpsAlerts(db, {
    queue,
    origin: "https://w.example",
    readCapacity: async () => capacity,
    reserveBytes: GB,
    now: () => clock,
    autoStart: false,
  });
  assert.deepEqual(await alerts.check(), { disk: 0 });
  const flush = async () => {
    for (let i = 0; i < 4; i++) await queue.tick();
  };
  capacity = { totalBytes: 100 * GB, freeBytes: 4 * GB };
  assert.deepEqual(await alerts.check(), { disk: 1 });
  await flush();
  clock += 3600000;
  assert.deepEqual(await alerts.check(), { disk: 0 });
  clock += 24 * 3600000;
  assert.deepEqual(await alerts.check(), { disk: 1 });
  capacity = { totalBytes: 100 * GB, freeBytes: 40 * GB };
  assert.deepEqual(await alerts.check(), { disk: 1 });
  assert.deepEqual(await alerts.check(), { disk: 0 });
  for (let i = 0; i < 6; i++) await queue.tick();
  assert.deepEqual(
    sent.map((m) => m.subject),
    [
      "WiBo: Speicherplatz wird knapp",
      "WiBo: Speicherplatz wird knapp",
      "WiBo: Speicherplatz wieder ausreichend",
    ],
  );
  assert.ok(sent.every((m) => m.to === "ops@example.org"));
  // Unknown capacity (no file volume) never alerts.
  const none = createOpsAlerts(db, {
    queue,
    origin: "x",
    readCapacity: async () => null,
    autoStart: false,
  });
  assert.deepEqual(await none.check(), {});
  await queue.close();
});
