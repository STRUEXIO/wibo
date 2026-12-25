import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";

const origin = "http://localhost:5173";
let db, adminDb, schema, runtime, base;
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_batch_" + randomUUID().replaceAll("-", "");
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
  runtime = createApp(db, { origin, setupKey: "scene-batch-setup-key-1" });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
});
after(async () => {
  await runtime.close();
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});
const shape = (id, version = 1, extra = {}) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  text: id,
  color: "#fff0ab",
  index: id,
  version,
  versionNonce: 1,
  isDeleted: false,
  z: 0,
  lock: "none",
  groupPath: [],
  ...extra,
});
async function call(client, path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: { origin, "content-type": "application/json", ...client },
    body: body && JSON.stringify(body),
  });
  const set = response.headers.get("set-cookie");
  if (set && set.startsWith("wibo=")) client.cookie = set.split(";")[0];
  return {
    status: response.status,
    data: await response.json().catch(() => null),
  };
}

test("parallel saves to one board are merged correctly with individual results", async () => {
  const owner = {};
  await call(owner, "/setup", "POST", {
    name: "Owner",
    email: "batch@example.org",
    password: "batch-owner-password",
    key: "scene-batch-setup-key-1",
  });
  const team = (await call(owner, "/teams")).data[0].id;
  const board = (
    await call(owner, `/teams/${team}/boards`, "POST", { title: "Batch" })
  ).data.id;
  await call(owner, `/boards/${board}/scene`, "PUT", {
    elements: Array.from({ length: 500 }, (_, n) => shape(`bg-${n}`)),
    files: {},
  });
  const editor = (
    await call(owner, `/boards/${board}/invites`, "POST", {
      role: "editor",
      hours: 1,
      label: "E",
    })
  ).data;
  const viewer = (
    await call(owner, `/boards/${board}/invites`, "POST", {
      role: "viewer",
      hours: 1,
      label: "V",
    })
  ).data;
  const results = await Promise.all([
    ...Array.from({ length: 25 }, (_, n) =>
      call({ "x-guest-token": editor.token }, `/boards/${board}/scene`, "PUT", {
        elements: [
          shape(`w-${n}`),
          shape(`bg-${n}`, 2, { text: `geändert ${n}` }),
        ],
        files: {},
      }),
    ),
    call({ "x-guest-token": viewer.token }, `/boards/${board}/scene`, "PUT", {
      elements: [shape("verboten")],
      files: {},
    }),
    // Same object as writer 3 but older version: kept server-side, reply shows server state.
    call({ "x-guest-token": editor.token }, `/boards/${board}/scene`, "PUT", {
      elements: [shape("bg-3", 1, { text: "alt" })],
      files: {},
    }),
  ]);
  for (let n = 0; n < 25; n++) {
    assert.equal(results[n].status, 200, JSON.stringify(results[n].data));
    assert.deepEqual(
      results[n].data.elements.map((i) => i.id).sort(),
      [`bg-${n}`, `w-${n}`].sort(),
    );
  }
  assert.equal(results[25].status, 403);
  assert.equal(results[26].status, 200);
  assert.equal(results[26].data.elements[0].text, "geändert 3");
  const scene = (await call(owner, `/boards/${board}`)).data.scene;
  assert.equal(scene.elements.length, 525);
  assert.ok(!scene.elements.some((i) => i.id === "verboten"));
  for (let n = 0; n < 25; n++)
    assert.equal(
      scene.elements.find((i) => i.id === `bg-${n}`).text,
      `geändert ${n}`,
    );
});
