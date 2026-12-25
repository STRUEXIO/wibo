import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
  readdir,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { newDb } from "pg-mem";
import { openAssetStore } from "../server/asset-store.mjs";
import {
  assertStorage,
  cleanupStorage,
  storageLimits,
  teamUsage,
} from "../server/storage-cleanup.mjs";
import { createApp } from "../server/app.mjs";

const hour = 3600000,
  day = 24 * hour;
let db, adminDb, schema;
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_storage_" + randomUUID().replaceAll("-", "");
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
    "INSERT INTO teams VALUES ('t1','Team Eins'),('t2','Team Zwei')",
  );
  await db.query(
    "INSERT INTO boards (id,team_id,title,updated) VALUES ('b1','t1','Board',0),('b2','t2','Board',0)",
  );
  await db.query(
    "INSERT INTO board_versions (id,board_id,title,scene,created,source_updated,author,object_count,image_count) VALUES ('v1','b1','Stand','{}',0,0,'x',0,0)",
  );
});
after(async () => {
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

async function storeFixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-gc-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return openAssetStore(root);
}
const age = (store, key, at) =>
  utimes(store.file(key), new Date(at), new Date(at));
async function attach(table, key, size, owner = "b1") {
  const id = randomUUID();
  if (table === "attachments")
    await db.query(
      "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key) VALUES ($1,$2,'f',NULL,$3,0,$4)",
      [id, owner, size, key],
    );
  else
    await db.query(
      "INSERT INTO version_assets (id,version_id,name,data,size,width,height,storage_key) VALUES ($1,$2,'f',NULL,$3,1,1,$4)",
      [id, owner, size, key],
    );
  return id;
}

test("only long-unreferenced, untouched objects are removed", async (t) => {
  await db.query(
    "DELETE FROM attachments; DELETE FROM version_assets; DELETE FROM asset_orphans",
  );
  const store = await storeFixture(t);
  const used = await store.put(Buffer.from("auf dem Board"));
  const history = await store.put(Buffer.from("nur in gespeichertem Stand"));
  const orphan = await store.put(Buffer.from("gelöscht"));
  const reused = await store.put(Buffer.from("wird erneut hochgeladen"));
  await attach("attachments", used, 13);
  await attach("version_assets", history, 26, "v1");
  const start = Date.now();
  for (const key of [used, history, orphan, reused])
    await age(store, key, start - 10 * day);

  // First sighting only records orphans; nothing is deleted during the grace period.
  const first = await cleanupStorage(db, store, { now: start - 3 * day });
  assert.equal(first.orphans, 2);
  assert.equal(first.removed, 0);
  // A deduplicated re-upload refreshes the mtime and protects the object.
  await store.put(Buffer.from("wird erneut hochgeladen"));
  const preview = await cleanupStorage(db, store, {
    now: Date.now(),
    dryRun: true,
  });
  assert.equal(preview.removed, 0);
  assert.ok(await readdir(store.objects).then((n) => n.includes(orphan)));
  const second = await cleanupStorage(db, store, {
    now: Date.now(),
  });
  assert.equal(second.removed, 1);
  const names = await readdir(store.objects);
  assert.ok(names.includes(used));
  assert.ok(names.includes(history));
  assert.ok(names.includes(reused));
  assert.ok(!names.includes(orphan));
  assert.ok(!names.some((n) => n.startsWith(".trash-")));
  const rows = (await db.query("SELECT key FROM asset_orphans")).rows.map(
    (r) => r.key,
  );
  assert.deepEqual(rows, [reused]);
});

test("objects referenced again during the grace period are forgotten as orphans", async (t) => {
  await db.query(
    "DELETE FROM attachments; DELETE FROM version_assets; DELETE FROM asset_orphans",
  );
  const store = await storeFixture(t);
  const key = await store.put(Buffer.from("wiederverwendet"));
  await age(store, key, Date.now() - 10 * day);
  const now = Date.now();
  await cleanupStorage(db, store, { now });
  assert.equal((await db.query("SELECT * FROM asset_orphans")).rows.length, 1);
  await attach("attachments", key, 15);
  const result = await cleanupStorage(db, store, { now: now + 5 * day });
  assert.equal(result.removed, 0);
  assert.equal((await db.query("SELECT * FROM asset_orphans")).rows.length, 0);
});

test("interrupted cleanups restore referenced objects and stale temporaries are removed", async (t) => {
  await db.query(
    "DELETE FROM attachments; DELETE FROM version_assets; DELETE FROM asset_orphans",
  );
  const store = await storeFixture(t);
  const key = await store.put(Buffer.from("in Quarantäne"));
  await attach("attachments", key, 14);
  const quarantine = path.join(store.objects, `.trash-${key}`);
  const { rename } = await import("node:fs/promises");
  await rename(store.file(key), quarantine);
  const pending = path.join(store.objects, `.pending-${randomUUID()}`);
  await writeFile(pending, "abgebrochen");
  await utimes(
    pending,
    new Date(Date.now() - 2 * day),
    new Date(Date.now() - 2 * day),
  );
  const result = await cleanupStorage(db, store, { now: Date.now() });
  assert.equal(result.temporaryRemoved, 1);
  const names = await readdir(store.objects);
  assert.deepEqual(names, [key]);
  assert.deepEqual(await store.entries(), [key]);
});

test("team usage counts shared contents once and quotas produce readable errors", async (t) => {
  await db.query("DELETE FROM attachments; DELETE FROM version_assets");
  const store = await storeFixture(t);
  const shared = await store.put(Buffer.alloc(1000, 1));
  await attach("attachments", shared, 1000);
  await attach("attachments", shared, 1000);
  await attach("version_assets", shared, 1000, "v1");
  await db.query(
    "INSERT INTO attachments (id,board_id,name,data,size,created) VALUES ('legacy','b1','alt',$1,500,0)",
    [Buffer.alloc(500)],
  );
  await attach("attachments", shared, 1000, "b2");
  assert.equal(await teamUsage(db, "t1"), 1500);
  assert.equal(await teamUsage(db, "t2"), 1000);

  const limits = { teamBytes: 2000, reserveBytes: 0 };
  await assertStorage(db, store, limits, { teamId: "t1", bytes: 500 });
  await assert.rejects(
    assertStorage(db, store, limits, { teamId: "t1", bytes: 501 }),
    (error) =>
      error.status === 413 &&
      /Speicherkontingent dieses Teams/.test(error.message),
  );
  const full = { ...store, free: async () => 100 * 1024 * 1024 };
  await assert.rejects(
    assertStorage(
      db,
      full,
      { teamBytes: 0, reserveBytes: 200 * 1024 * 1024 },
      { teamId: "t1", bytes: 1 },
    ),
    (error) => error.status === 507 && /fast voll/.test(error.message),
  );
  assert.deepEqual(storageLimits({}), {
    teamBytes: 0,
    reserveBytes: 1024 * 1024 * 1024,
  });
  assert.deepEqual(
    storageLimits({
      WIBO_TEAM_STORAGE_MB: "1.5",
      WIBO_STORAGE_RESERVE_MB: "0",
    }),
    {
      teamBytes: 1572864,
      reserveBytes: 0,
    },
  );
  assert.throws(
    () => storageLimits({ WIBO_TEAM_STORAGE_MB: "-1" }),
    /Megabyte/,
  );
});

test("uploads above the team quota are rejected through the API", async (t) => {
  const store = await storeFixture(t);
  const memory = newDb();
  memory.public.interceptQueries((sql) =>
    sql.startsWith("LOCK TABLE") ? [] : null,
  );
  const appDb = process.env.WIBO_TEST_DATABASE_URL
    ? db
    : new (memory.adapters.createPg().Pool)();
  if (!process.env.WIBO_TEST_DATABASE_URL)
    await appDb.query(
      await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
    );
  const origin = "http://localhost:5173";
  const runtime = createApp(appDb, {
    origin,
    setupKey: "storage-quota-setup-key-1",
    assetStore: store,
    storage: { teamBytes: 1024, reserveBytes: 0 },
  });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  t.after(async () => {
    await runtime.close();
    if (appDb !== db) await appDb.end();
  });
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
  const users = (await appDb.query("SELECT COUNT(*) AS n FROM users")).rows[0]
    .n;
  if (Number(users) === 0)
    assert.equal(
      (
        await call("/setup", "POST", {
          name: "Admin",
          email: "quota-admin@example.org",
          password: "quota-admin-password",
          key: "storage-quota-setup-key-1",
        })
      ).status,
      200,
    );
  else {
    await appDb.query(
      "INSERT INTO users (id,email,name,password,admin) VALUES ('qa','quota-admin@example.org','Admin','x',true) ON CONFLICT DO NOTHING",
    );
    return; // Shared PostgreSQL schema already has accounts; quota logic is covered above.
  }
  const teams = (await call("/teams")).data;
  const team = (Array.isArray(teams) ? teams : teams.teams)[0].id;
  const board = (
    await call(`/teams/${team}/boards`, "POST", { title: "Quote" })
  ).data.id;
  const small = Buffer.alloc(600, 7).toString("base64");
  assert.equal(
    (
      await call(`/boards/${board}/files`, "POST", {
        name: "a.bin",
        data: small,
      })
    ).status,
    201,
  );
  const big = Buffer.alloc(600, 8).toString("base64");
  const rejected = await call(`/boards/${board}/files`, "POST", {
    name: "b.bin",
    data: big,
  });
  assert.equal(rejected.status, 413);
  assert.match(rejected.data.error, /Speicherkontingent/);
  const usage = await call(`/boards/${board}/storage`);
  assert.deepEqual(usage.data, { quotaBytes: 1024, usedBytes: 600 });
  const system = await call("/admin/system");
  assert.equal(system.data.storage.teamQuotaBytes, 1024);
  assert.equal(system.data.storage.teams.find((x) => x.id === team).bytes, 600);
  const dry = await call("/admin/storage/cleanup", "POST", { dryRun: true });
  assert.equal(dry.status, 200);
  assert.equal(dry.data.dryRun, true);
});
