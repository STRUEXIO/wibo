import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp, proxyTrust } from "../server/app.mjs";

const origin = "http://localhost:5173";
let db, adminDb, schema;
const runtimes = [];

before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_proxy_" + randomUUID().replaceAll("-", "");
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
  for (const runtime of runtimes) await runtime.close();
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

async function start(trustProxy) {
  const runtime = createApp(db, {
    origin,
    setupKey: "proxy-test-setup-key-123",
    trustProxy,
  });
  runtimes.push(runtime);
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  return `http://127.0.0.1:${runtime.server.address().port}/api`;
}

const login = (base, client, email = "nobody@example.org", cookie = "") =>
  fetch(base + "/login", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-forwarded-for": client,
      cookie,
    },
    body: JSON.stringify({
      email,
      password: "wrong-password-1",
    }),
  }).then((r) => r.status);

test("proxy trust parses safe values and rejects trusting every hop", () => {
  assert.equal(proxyTrust(undefined), "loopback, linklocal, uniquelocal");
  assert.equal(proxyTrust(""), "loopback, linklocal, uniquelocal");
  assert.equal(proxyTrust("false"), false);
  assert.equal(proxyTrust("2"), 2);
  assert.equal(proxyTrust("10.0.0.0/8"), "10.0.0.0/8");
  assert.throws(() => proxyTrust("true"), /WIBO_TRUST_PROXY/);
});

test("login limits are counted per client behind a private reverse proxy", async () => {
  const base = await start();
  // 25 workshop participants behind the same proxy must not lock each other out.
  for (let i = 1; i <= 25; i++)
    assert.equal(await login(base, `203.0.113.${i}`), 401);
  // Guessing one account from one address is stopped after ten attempts.
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push(await login(base, "198.51.100.7"));
  assert.equal(statuses.at(-2), 401);
  assert.equal(statuses.at(-1), 429);
  assert.equal(await login(base, "198.51.100.8"), 401);
});

test("forwarded addresses are ignored when proxy trust is disabled", async () => {
  const base = await start("false");
  const statuses = [];
  for (let i = 1; i <= 11; i++)
    statuses.push(await login(base, `203.0.113.${i}`));
  assert.equal(statuses.at(-1), 429);
});

test("a workshop group behind one router can sign in and work without shared limits", async () => {
  const base = await start("false");
  // 40 different accounts from the same address (school or office network).
  for (let i = 0; i < 40; i++)
    assert.equal(await login(base, "192.0.2.1", `person${i}@example.org`), 401);
  // 30 browser sessions from one address make 30 requests each (900 > 600).
  const results = await Promise.all(
    Array.from({ length: 30 }, async (_, n) => {
      const statuses = [];
      for (let i = 0; i < 30; i++)
        statuses.push(
          await fetch(base + "/session", {
            headers: { cookie: `wibo_guest_profile=browser-${n}` },
          }).then((r) => r.status),
        );
      return statuses;
    }),
  );
  assert.ok(results.flat().every((status) => status === 200));
  // A single session is still limited.
  const single = [];
  for (let i = 0; i < 601; i++)
    single.push(
      await fetch(base + "/session", {
        headers: { cookie: "wibo_guest_profile=one-browser" },
      }).then((r) => r.status),
    );
  assert.equal(single.at(-2), 200);
  assert.equal(single.at(-1), 429);
});
