import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { newDb } from "pg-mem";
import pg from "pg";
import WebSocket from "ws";
import { createApp } from "../server/app.mjs";
let db, adminDb, schema, runtime, base, cookie, team, editor, viewer, outsider;
const origin = "http://localhost:5173",
  secret = "version-test-password";
const shape = (id, patch = {}) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 20,
  width: 200,
  height: 100,
  text: "Original",
  color: "#ffffff",
  index: id,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  ...patch,
});
async function request(path, method = "GET", body, headers = {}) {
  const res = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      cookie: cookie || "",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = raw;
  }
  return {
    status: res.status,
    data,
    cookie: res.headers.get("set-cookie")?.split(";")[0],
  };
}
async function board(title = "Version test") {
  const r = await request(`/teams/${team}/boards`, "POST", { title });
  assert.equal(r.status, 201);
  return r.data.id;
}
const path = (id) => `/boards/${id}/invites`;
async function scene(id, elements) {
  const r = await request(`/boards/${id}/scene`, "PUT", {
    elements,
    files: {},
  });
  assert.equal(r.status, 200);
}
async function count(table) {
  return Number(
    (await db.query(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n,
  );
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_invites_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${schema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
  } else {
    const mem = newDb();
    mem.public.interceptQueries((sql) =>
      sql.startsWith("LOCK TABLE") ? [] : null,
    );
    db = new (mem.adapters.createPg().Pool)();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: "versions-test-setup-key" });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + runtime.server.address().port;
  const setup = await request("/setup", "POST", {
    name: "Owner",
    email: "owner@example.org",
    password: secret,
    key: "versions-test-setup-key",
  });
  assert.equal(setup.status, 200);
  cookie = setup.cookie;
  team = (await request("/teams")).data[0].id;
  const sessions = {};
  for (const role of ["editor", "viewer", "outsider"]) {
    const email = role + "@example.org";
    assert.equal(
      (await request("/users", "POST", { name: role, email, password: secret }))
        .status,
      201,
    );
    const login = await request(
      "/login",
      "POST",
      { email, password: secret },
      { cookie: "" },
    );
    assert.equal(login.status, 200);
    sessions[role] = { cookie: login.cookie };
    if (role !== "outsider")
      assert.equal(
        (await request(`/teams/${team}/members`, "POST", { email, role }))
          .status,
        200,
      );
  }
  ({ editor, viewer, outsider } = sessions);
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

const digest = (s) => createHash("sha256").update(s).digest("hex");
const retrieve = (id, i, headers = {}) =>
  request(
    `${path(id)}/${i.id}/link?revision=${i.revision}`,
    "GET",
    undefined,
    headers,
  );
const guest = (i) => ({ cookie: "", "x-guest-token": i.token });
async function issue(id, values = {}) {
  const r = await request(path(id), "POST", { role: "viewer", ...values });
  assert.equal(r.status, 201);
  return r.data;
}
async function replace(id, i, values = {}) {
  return request(`${path(id)}/${i.id}/replace`, "POST", {
    role: i.role,
    label: i.label,
    hours: 24,
    revision: i.revision,
    ...values,
  });
}
async function revoke(id, i, headers = {}) {
  return request(
    `${path(id)}/${i.id}`,
    "DELETE",
    { revision: i.revision },
    headers,
  );
}
async function connect(t, id, headers = {}) {
  const ticket = await request(`/boards/${id}/ticket`, "POST", {}, headers);
  assert.equal(ticket.status, 200);
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket.data.ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
  await once(ws, "open");
  return { ws, messages };
}
test("only current team owners manage guest links and lists never disclose tokens or hashes", async () => {
  const id = await board(),
    i = await issue(id, { role: "editor", label: "Workshop" });
  for (const headers of [guest(i), viewer, editor, outsider])
    for (const [suffix, method, body] of [
      ["", "GET"],
      [`/${i.id}/link?revision=0`, "GET"],
      ["", "POST", { role: "viewer" }],
      [`/${i.id}/replace`, "POST", { role: "viewer", revision: 0 }],
      [`/${i.id}`, "DELETE", { revision: 0 }],
    ]) {
      assert.equal(
        (await request(path(id) + suffix, method, body, headers)).status,
        headers.cookie ? 403 : 401,
      );
    }
  const list = (await request(path(id))).data;
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), [
    "canRetrieve",
    "created",
    "createdBy",
    "expires",
    "id",
    "label",
    "revision",
    "role",
  ]);
  assert.ok(!JSON.stringify(list).includes(i.token));
  assert.ok(!JSON.stringify(list).includes(digest(i.token)));
  const stored = (
    await db.query("SELECT token FROM invites WHERE id=$1", [i.id])
  ).rows[0];
  assert.equal(stored.token, digest(i.token));
  const other = await board();
  assert.equal((await replace(other, i)).status, 404);
  assert.equal((await revoke(other, i)).status, 200);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    200,
  );
  assert.equal(
    (await request(path(id), "POST", { role: "owner" })).status,
    400,
  );
  assert.equal(
    (await request(path(id), "POST", { role: "viewer", token: "chosen" }))
      .status,
    400,
  );
  assert.equal((await request(`${path(id)}/${i.id}`, "DELETE")).status, 400);
  const response = await fetch(base + "/api" + path(id), {
    headers: { cookie },
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});
test("current link metadata reload is owner scoped read only and never reveals secrets", async () => {
  const id = await board(),
    other = await board(),
    i = await issue(id, { role: "commenter" });
  const endpoint = `${path(id)}/${i.id}`;
  const stored = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
    .rows[0];
  const beforeAudit = await count("audit_events");
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "GET", undefined, headers)).status,
      headers.cookie ? 403 : 401,
    );
  assert.equal((await request(`${path(other)}/${i.id}`)).status, 404);
  const response = await fetch(base + "/api" + endpoint, {
    headers: { cookie },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const snapshot = await response.json();
  assert.equal(snapshot.invite.revision, 0);
  assert.equal(snapshot.invite.role, "commenter");
  assert.ok(snapshot.now <= Date.now() && snapshot.now > Date.now() - 10000);
  for (const value of [i.token, stored.token, stored.sealed_token])
    assert.ok(!JSON.stringify(snapshot).includes(value));
  assert.equal(await count("audit_events"), beforeAudit);
  assert.deepEqual(
    (await db.query("SELECT * FROM invites WHERE id=$1", [i.id])).rows[0],
    stored,
  );
  const changed = await request(endpoint + "/access", "PATCH", {
    revision: 0,
    role: "viewer",
  });
  assert.equal(changed.status, 200);
  const refreshed = (await request(endpoint)).data;
  assert.equal(refreshed.invite.revision, 1);
  assert.equal(refreshed.invite.role, "viewer");
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1,
    i.id,
  ]);
  const expired = (await request(endpoint)).data;
  assert.ok(expired.invite.expires <= expired.now);
  assert.equal(
    (
      await request(endpoint + "/access", "PATCH", {
        revision: 1,
        role: "editor",
      })
    ).status,
    409,
  );
  await revoke(id, refreshed.invite);
  assert.equal((await request(endpoint)).status, 404);
});

test("admin metadata reload reaches foreign links without granting board access or bypassing current account permissions", async () => {
  const foreign = (
    await request("/teams", "POST", { name: "Reload outsiders" }, outsider)
  ).data;
  const id = (
    await request(
      `/teams/${foreign.id}/boards`,
      "POST",
      { title: "Reload private board" },
      outsider,
    )
  ).data.id;
  const i = (await request(path(id), "POST", { role: "viewer" }, outsider))
    .data;
  const endpoint = `/admin/boards/${id}/invites/${i.id}`;
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "GET", undefined, headers)).status,
      headers.cookie ? 403 : 401,
    );
  const data = (await request(endpoint)).data;
  assert.equal(data.invite.id, i.id);
  assert.equal(data.invite.role, "viewer");
  assert.equal((await request(`/boards/${id}`)).status, 403);
  assert.equal((await request(`${path(id)}/${i.id}`)).status, 403);
  assert.ok(!JSON.stringify(data).includes(i.token));
  const owner = (
    await db.query("SELECT id FROM users WHERE email=$1", ["owner@example.org"])
  ).rows[0];
  try {
    await db.query("UPDATE users SET admin=false WHERE id=$1", [owner.id]);
    assert.equal((await request(endpoint)).status, 403);
  } finally {
    await db.query("UPDATE users SET admin=true WHERE id=$1", [owner.id]);
  }
});

test("owners can retrieve the same encrypted link after reopening and an app restart without rotating access", async () => {
  const id = await board(),
    i = await issue(id, { role: "commenter" });
  const before = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
    .rows[0];
  assert.ok(before.sealed_token);
  assert.ok(!before.sealed_token.includes(i.token));
  for (let n = 0; n < 2; n++) {
    const result = await retrieve(id, i);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data, i);
  }
  const otherRuntime = createApp(db, {
    origin,
    setupKey: "versions-test-setup-key",
  });
  try {
    await new Promise((resolve) =>
      otherRuntime.server.listen(0, "127.0.0.1", resolve),
    );
    const response = await fetch(
      `http://127.0.0.1:${otherRuntime.server.address().port}/api${path(id)}/${i.id}/link?revision=0`,
      { headers: { cookie } },
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), i);
  } finally {
    await otherRuntime.close();
  }
  assert.deepEqual(
    (await db.query("SELECT * FROM invites WHERE id=$1", [i.id])).rows[0],
    before,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    200,
  );
  const list = await request(path(id));
  assert.equal(list.data[0].canRetrieve, true);
  assert.ok(!JSON.stringify(list.data).includes(before.sealed_token));
});

test("link retrieval respects board scope, revisions, expiry and revocation", async () => {
  const id = await board(),
    i = await issue(id),
    other = await board();
  assert.equal((await retrieve(other, i)).status, 404);
  for (const revision of ["", "-1", "NaN", "1.5", "9007199254740992"])
    assert.equal(
      (await request(`${path(id)}/${i.id}/link?revision=${revision}`)).status,
      400,
    );
  const next = (await replace(id, i)).data;
  assert.equal((await retrieve(id, i)).status, 409);
  assert.equal((await retrieve(id, next)).data.token, next.token);
  assert.notEqual(next.token, i.token);
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1,
    i.id,
  ]);
  assert.equal((await retrieve(id, next)).status, 410);
  await revoke(id, next);
  assert.equal((await retrieve(id, next)).status, 404);
});

test("legacy or unreadable encrypted links fail clearly without changing existing guest access", async () => {
  const id = await board(),
    i = await issue(id);
  await db.query("UPDATE invites SET sealed_token=NULL WHERE id=$1", [i.id]);
  assert.equal((await request(path(id))).data[0].canRetrieve, false);
  assert.equal((await retrieve(id, i)).status, 422);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    200,
  );
  const next = (await replace(id, i)).data;
  assert.equal((await retrieve(id, next)).data.token, next.token);
  await db.query("UPDATE invites SET sealed_token=$1 WHERE id=$2", [
    "broken",
    i.id,
  ]);
  assert.equal((await retrieve(id, next)).status, 422);
  const separate = await issue(id);
  const encrypted = (
    await db.query("SELECT sealed_token FROM invites WHERE id=$1", [
      separate.id,
    ])
  ).rows[0].sealed_token;
  await db.query("UPDATE invites SET sealed_token=$1 WHERE id=$2", [
    encrypted,
    i.id,
  ]);
  assert.equal((await retrieve(id, next)).status, 422);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(next))).status,
    200,
  );
});

test("renaming a link preserves access lifetime identity and live connections with an accurate audit", async (t) => {
  const id = await board(),
    i = await issue(id, { label: "Before", role: "commenter" }),
    peer = await connect(t, id, guest(i));
  const before = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
    .rows[0];
  const endpoint = `${path(id)}/${i.id}/name`;
  const renamed = await request(endpoint, "PATCH", {
    revision: 0,
    label: "  Workshop feedback  ",
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.label, "Workshop feedback");
  assert.equal(renamed.data.revision, 1);
  const after = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
    .rows[0];
  assert.deepEqual(after, {
    ...before,
    label: "Workshop feedback",
    revision: 1,
  });
  for (const secret of [i.token, before.token, before.sealed_token])
    assert.ok(!JSON.stringify(renamed.data).includes(secret));
  assert.equal((await retrieve(id, renamed.data)).data.token, i.token);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).data.role,
    "commenter",
  );
  assert.equal(peer.ws.readyState, WebSocket.OPEN);
  const same = await request(endpoint, "PATCH", {
    revision: 1,
    label: " Workshop feedback ",
  });
  assert.equal(same.status, 200);
  assert.equal(same.data.revision, 1);
  const events = (await request(`/admin/audit?target=${i.id}`)).data.entries;
  assert.deepEqual(
    events.map((e) => e.action),
    ["guest.renamed", "guest.created"],
  );
  assert.deepEqual(events[0].fields, ["name"]);
  assert.equal(events[0].guest_details.before.label, "Before");
  assert.deepEqual(events[0].guest_details.after, {
    ...events[0].guest_details.before,
    label: "Workshop feedback",
  });
});

test("guest names validate strict input scope and revisions and can label expired links without reactivating them", async () => {
  const id = await board(),
    i = await issue(id),
    other = await board(),
    endpoint = `${path(id)}/${i.id}/name`;
  const body = { revision: 0, label: "Archived workshop" };
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "PATCH", body, headers)).status,
      headers.cookie ? 403 : 401,
    );
  assert.equal(
    (await request(`${path(other)}/${i.id}/name`, "PATCH", body)).status,
    404,
  );
  for (const invalid of [
    { revision: 0 },
    { ...body, label: " " },
    { ...body, label: "a".repeat(101) },
    { ...body, label: 42 },
    { ...body, revision: -1 },
    { ...body, role: "editor" },
  ])
    assert.equal((await request(endpoint, "PATCH", invalid)).status, 400);
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, revision: 1 })).status,
    409,
  );
  const expires = Date.now() - 1000;
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [expires, i.id]);
  const renamed = await request(endpoint, "PATCH", body);
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.expires, expires);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    403,
  );
  assert.equal((await request(endpoint, "PATCH", body)).status, 409);
  await revoke(id, renamed.data);
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, revision: 1 })).status,
    404,
  );
});

test("administrators rename foreign legacy links without board or secret access", async () => {
  const foreign = (
    await request("/teams", "POST", { name: "Rename outsiders" }, outsider)
  ).data;
  const id = (
    await request(
      `/teams/${foreign.id}/boards`,
      "POST",
      { title: "Rename private board" },
      outsider,
    )
  ).data.id;
  const i = (await request(path(id), "POST", { role: "viewer" }, outsider))
    .data;
  await db.query("UPDATE invites SET sealed_token=NULL WHERE id=$1", [i.id]);
  const endpoint = `/admin/boards/${id}/invites/${i.id}/name`,
    body = { revision: 0, label: "Partner review" };
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "PATCH", body, headers)).status,
      headers.cookie ? 403 : 401,
    );
  assert.equal(
    (await request(`${path(id)}/${i.id}/name`, "PATCH", body)).status,
    403,
  );
  const result = await request(endpoint, "PATCH", body);
  assert.equal(result.status, 200);
  assert.equal(result.data.canRetrieve, false);
  assert.ok(!("token" in result.data));
  assert.equal(result.data.expires, i.expires);
  assert.equal((await request(`/boards/${id}`)).status, 403);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    200,
  );
});

test(
  "PostgreSQL serializes renaming with concurrent guest permission changes",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      i = await issue(id);
    const results = await Promise.all([
      request(`${path(id)}/${i.id}/name`, "PATCH", {
        revision: 0,
        label: "New name",
      }),
      request(`/admin/boards/${id}/invites/${i.id}/access`, "PATCH", {
        revision: 0,
        role: "editor",
      }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const winner = results.find((r) => r.status === 200).data;
    assert.equal((await retrieve(id, winner)).data.token, i.token);
    const events = (await request(`/admin/audit?target=${i.id}`)).data.entries;
    assert.equal(events.length, 2);
    assert.equal(
      events[0].action,
      results[0].status === 200 ? "guest.renamed" : "guest.access",
    );
  },
);

test("expiry changes preserve the guest secret rights and existing live connections", async (t) => {
  const id = await board(),
    i = await issue(id, { role: "commenter" }),
    peer = await connect(t, id, guest(i));
  const before = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
    .rows[0];
  let current = i;
  for (const days of [365, 2]) {
    const expires = Date.now() + days * 86400000;
    const result = await request(`${path(id)}/${i.id}/expiry`, "PATCH", {
      revision: current.revision,
      expires,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.expires, expires);
    assert.equal(result.data.revision, current.revision + 1);
    assert.equal(result.data.role, i.role);
    assert.ok(!("token" in result.data));
    const stored = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
      .rows[0];
    assert.equal(stored.token, before.token);
    assert.equal(stored.sealed_token, before.sealed_token);
    assert.equal(stored.created, before.created);
    assert.equal((await retrieve(id, result.data)).data.token, i.token);
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
      200,
    );
    assert.equal(peer.ws.readyState, WebSocket.OPEN);
    current = result.data;
  }
  const same = await request(`${path(id)}/${i.id}/expiry`, "PATCH", {
    revision: current.revision,
    expires: current.expires,
  });
  assert.equal(same.data.revision, current.revision);
  const audit = (
    await db.query(
      "SELECT action,fields FROM audit_events WHERE target_id=$1 ORDER BY created",
      [i.id],
    )
  ).rows;
  assert.deepEqual(
    audit.map((row) => row.action),
    ["guest.created", "guest.expiry", "guest.expiry"],
  );
  assert.deepEqual(audit.at(-1).fields, ["expires"]);
});

test("expiry edits validate bounds scope revisions and never reactivate expired or revoked links", async () => {
  const id = await board(),
    i = await issue(id),
    other = await board(),
    endpoint = `${path(id)}/${i.id}/expiry`;
  const body = { revision: 0, expires: Date.now() + 86400000 };
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "PATCH", body, headers)).status,
      headers.cookie ? 403 : 401,
    );
  assert.equal(
    (await request(`${path(other)}/${i.id}/expiry`, "PATCH", body)).status,
    404,
  );
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, role: "editor" })).status,
    400,
  );
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, expires: "tomorrow" })).status,
    400,
  );
  for (const expires of [Date.now() - 1, Date.now() + 3651 * 86400000])
    assert.equal(
      (await request(endpoint, "PATCH", { ...body, expires })).status,
      422,
    );
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, revision: 1 })).status,
    409,
  );
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1,
    i.id,
  ]);
  assert.equal((await request(endpoint, "PATCH", body)).status, 409);
  await revoke(id, i);
  assert.equal((await request(endpoint, "PATCH", body)).status, 404);
});

test("administrators can change foreign link expiry without recovering secrets or obtaining board access", async () => {
  const foreignTeam = (
    await request("/teams", "POST", { name: "Expiry outsiders" }, outsider)
  ).data;
  const id = (
    await request(
      `/teams/${foreignTeam.id}/boards`,
      "POST",
      { title: "Expiry private board" },
      outsider,
    )
  ).data.id;
  const i = (
    await request(
      path(id),
      "POST",
      { label: "Legacy expiry", role: "viewer" },
      outsider,
    )
  ).data;
  await db.query("UPDATE invites SET sealed_token=NULL WHERE id=$1", [i.id]);
  const endpoint = `/admin/boards/${id}/invites/${i.id}/expiry`,
    body = { revision: 0, expires: Date.now() + 90 * 86400000 };
  assert.equal((await request(endpoint, "PATCH", body, outsider)).status, 403);
  const changed = await request(endpoint, "PATCH", body);
  assert.equal(changed.status, 200);
  assert.equal(changed.data.canRetrieve, false);
  assert.ok(!("token" in changed.data));
  assert.equal((await request(`/boards/${id}`)).status, 403);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    200,
  );
  const shortened = await request(
    `${path(id)}/${i.id}/expiry`,
    "PATCH",
    { revision: 1, expires: Date.now() + 86400000 },
    outsider,
  );
  assert.equal(shortened.status, 200);
});

test(
  "PostgreSQL permits only one simultaneous owner/admin expiry revision",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      i = await issue(id);
    const answers = await Promise.all([
      request(`${path(id)}/${i.id}/expiry`, "PATCH", {
        revision: 0,
        expires: Date.now() + 90 * 86400000,
      }),
      request(`/admin/boards/${id}/invites/${i.id}/expiry`, "PATCH", {
        revision: 0,
        expires: Date.now() + 365 * 86400000,
      }),
    ]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await retrieve(id, answers.find((r) => r.status === 200).data)).data
        .token,
      i.token,
    );
  },
);

test("guest history preserves board context and before/after values even after revocation and renaming", async () => {
  const id = await board("History Board92"),
    i = await issue(id, { label: "History link92", role: "viewer" });
  const expires = Date.now() + 365 * 86400000;
  const extended = (
    await request(`${path(id)}/${i.id}/expiry`, "PATCH", {
      revision: 0,
      expires,
    })
  ).data;
  const changed = (
    await replace(id, extended, {
      label: "History revised92",
      role: "commenter",
      hours: 24,
    })
  ).data;
  await revoke(id, changed);
  await request(`/boards/${id}`, "PATCH", { title: "Renamed Board92" });
  const history = await request(`/admin/audit?target=${i.id}`);
  assert.equal(history.status, 200);
  assert.deepEqual(
    history.data.entries.map((e) => e.action),
    ["guest.revoked", "guest.replaced", "guest.expiry", "guest.created"],
  );
  const [revoked, replaced, expiry, created] = history.data.entries;
  for (const e of history.data.entries) {
    assert.equal(e.target_id, i.id);
    assert.equal(e.guest_details.boardId, id);
    assert.equal(e.guest_details.boardTitle, "History Board92");
    assert.equal(e.guest_details.teamId, team);
  }
  assert.equal(created.guest_details.before, undefined);
  assert.deepEqual(created.guest_details.after, {
    label: i.label,
    role: i.role,
    expires: i.expires,
  });
  assert.equal(expiry.guest_details.before.expires, i.expires);
  assert.equal(expiry.guest_details.after.expires, expires);
  assert.equal(replaced.guest_details.before.role, "viewer");
  assert.equal(replaced.guest_details.after.role, "commenter");
  assert.equal(replaced.guest_details.before.label, i.label);
  assert.equal(revoked.guest_details.after, undefined);
  assert.equal(revoked.guest_details.before.expires, changed.expires);
  for (const key of [i.token, changed.token, digest(i.token)])
    assert.ok(!JSON.stringify(history.data).includes(key));
  const boardSearch = await request("/admin/audit?q=History%20Board92");
  assert.equal(
    boardSearch.data.entries.filter((e) => e.target_id === i.id).length,
    4,
  );
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (await request(`/admin/audit?target=${i.id}`, "GET", undefined, headers))
        .status,
      headers.cookie ? 403 : 401,
    );
});

test(
  "access changes preserve the link and lifetime while enforcing all roles and refreshing only affected guests",
  { timeout: 15000 },
  async (t) => {
    const id = await board(),
      i = await issue(id, { role: "editor" }),
      other = await issue(id, { role: "viewer" });
    const before = (await db.query("SELECT * FROM invites WHERE id=$1", [i.id]))
      .rows[0];
    const unaffected = await connect(t, id, guest(other));
    const member = await connect(t, id);
    let current = i;
    for (const role of ["commenter", "viewer", "editor"]) {
      const a = await connect(t, id, guest(i)),
        b = await connect(t, id, guest(i));
      const closedA = once(a.ws, "close"),
        closedB = once(b.ws, "close");
      const result = await request(`${path(id)}/${i.id}/access`, "PATCH", {
        revision: current.revision,
        role,
      });
      assert.equal(result.status, 200);
      assert.equal(result.data.role, role);
      assert.equal(result.data.revision, current.revision + 1);
      assert.equal((await closedA)[0], 1012);
      assert.equal((await closedB)[0], 1012);
      assert.equal(unaffected.ws.readyState, WebSocket.OPEN);
      assert.equal(member.ws.readyState, WebSocket.OPEN);
      const stored = (
        await db.query("SELECT * FROM invites WHERE id=$1", [i.id])
      ).rows[0];
      for (const key of [
        "token",
        "sealed_token",
        "label",
        "expires",
        "created",
        "created_by_id",
        "created_by_name",
      ])
        assert.equal(stored[key], before[key]);
      assert.ok(!("token" in result.data));
      assert.equal((await retrieve(id, result.data)).data.token, i.token);
      assert.equal(
        (await request(`/boards/${id}`, "GET", undefined, guest(i))).data.role,
        role,
      );
      assert.equal(
        (
          await request(
            `/boards/${id}/scene`,
            "PUT",
            { elements: [shape(randomUUID())], files: {} },
            guest(i),
          )
        ).status,
        role === "editor" ? 200 : 403,
      );
      assert.equal(
        (
          await request(
            `/boards/${id}/comments`,
            "POST",
            {
              action: "create",
              id: randomUUID(),
              objectId: null,
              body: "Rights feedback",
            },
            guest(i),
          )
        ).status,
        role === "viewer" ? 403 : 200,
      );
      current = result.data;
    }
    const peer = await connect(t, id, guest(i));
    const same = await request(`${path(id)}/${i.id}/access`, "PATCH", {
      revision: current.revision,
      role: current.role,
    });
    assert.equal(same.data.revision, current.revision);
    assert.equal(peer.ws.readyState, WebSocket.OPEN);
    const history = (
      await request(`/admin/audit?target=${i.id}&action=guest.access`)
    ).data.entries;
    assert.equal(history.length, 3);
    assert.deepEqual(
      history.map((e) => [
        e.guest_details.before.role,
        e.guest_details.after.role,
      ]),
      [
        ["viewer", "editor"],
        ["commenter", "viewer"],
        ["editor", "commenter"],
      ],
    );
    assert.ok(
      history.every(
        (e) => e.fields.length === 1 && e.fields[0] === "guestAccess",
      ),
    );
    for (const value of [i.token, before.token, before.sealed_token])
      assert.ok(!JSON.stringify(history).includes(value));
  },
);

test("access edits reject unauthorized roles invalid inputs stale revisions and expired or revoked links", async () => {
  const id = await board(),
    i = await issue(id),
    other = await board();
  const endpoint = `${path(id)}/${i.id}/access`,
    body = { revision: 0, role: "commenter" };
  for (const headers of [guest(i), editor, viewer, outsider]) {
    assert.equal(
      (await request(endpoint, "PATCH", body, headers)).status,
      headers.cookie ? 403 : 401,
    );
    assert.equal(
      (
        await request(
          `/admin/boards/${id}/invites/${i.id}/access`,
          "PATCH",
          body,
          headers,
        )
      ).status,
      headers.cookie ? 403 : 401,
    );
  }
  assert.equal(
    (await request(`${path(other)}/${i.id}/access`, "PATCH", body)).status,
    404,
  );
  for (const invalid of [
    { ...body, role: "owner" },
    { ...body, role: "none" },
    { ...body, expires: Date.now() },
    { ...body, revision: -1 },
    { role: "viewer" },
  ])
    assert.equal((await request(endpoint, "PATCH", invalid)).status, 400);
  assert.equal(
    (await request(endpoint, "PATCH", { ...body, revision: 1 })).status,
    409,
  );
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1,
    i.id,
  ]);
  assert.equal((await request(endpoint, "PATCH", body)).status, 409);
  assert.equal(
    (await request(`/admin/boards/${id}/invites/${i.id}/access`, "PATCH", body))
      .status,
    409,
  );
  await revoke(id, i);
  assert.equal((await request(endpoint, "PATCH", body)).status, 404);
  assert.equal(
    (await request(`/admin/audit?target=${i.id}&action=guest.access`)).data
      .entries.length,
    0,
  );
});

test("administrators change foreign legacy link rights without obtaining secrets or board access", async () => {
  const foreign = (
    await request("/teams", "POST", { name: "Access outsiders" }, outsider)
  ).data;
  const id = (
    await request(
      `/teams/${foreign.id}/boards`,
      "POST",
      { title: "Access private board" },
      outsider,
    )
  ).data.id;
  const i = (await request(path(id), "POST", { role: "editor" }, outsider))
    .data;
  await db.query("UPDATE invites SET sealed_token=NULL WHERE id=$1", [i.id]);
  const result = await request(
    `/admin/boards/${id}/invites/${i.id}/access`,
    "PATCH",
    { revision: 0, role: "commenter" },
  );
  assert.equal(result.status, 200);
  assert.equal(result.data.canRetrieve, false);
  assert.equal(result.data.expires, i.expires);
  assert.ok(!("token" in result.data));
  assert.equal((await request(`/boards/${id}`)).status, 403);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).data.role,
    "commenter",
  );
  assert.equal(
    (
      await request(
        `${path(id)}/${i.id}/access`,
        "PATCH",
        { revision: 1, role: "viewer" },
        outsider,
      )
    ).status,
    200,
  );
});

test(
  "PostgreSQL serializes guest access changes with concurrent owner expiry changes",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      i = await issue(id);
    const results = await Promise.all([
      request(`${path(id)}/${i.id}/expiry`, "PATCH", {
        revision: 0,
        expires: Date.now() + 90 * 86400000,
      }),
      request(`/admin/boards/${id}/invites/${i.id}/access`, "PATCH", {
        revision: 0,
        role: "editor",
      }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const winner = results.find((r) => r.status === 200).data;
    assert.equal((await retrieve(id, winner)).data.token, i.token);
    const events = (await request(`/admin/audit?target=${i.id}`)).data.entries;
    assert.equal(events.length, 2);
    assert.equal(
      events[0].action,
      results[0].status === 200 ? "guest.expiry" : "guest.access",
    );
  },
);

test("named links validate lifetime choices and retain the seven-day legacy default", async () => {
  const id = await board(),
    before = Date.now(),
    legacy = await issue(id);
  assert.equal(legacy.label, "Gastzugang");
  assert.equal(legacy.revision, 0);
  assert.ok(
    legacy.expires >= before + 168 * 3600000 &&
      legacy.expires <= Date.now() + 168 * 3600000,
  );
  for (const hours of [1, 2, 24, 168, 720, 2160, 8760, 4320, 87600]) {
    const start = Date.now(),
      i = await issue(id, { hours, label: "  Externer Workshop  " });
    assert.equal(i.label, "Externer Workshop");
    assert.ok(
      i.expires >= start + hours * 3600000 &&
        i.expires <= Date.now() + hours * 3600000,
    );
    assert.ok(i.created >= start);
  }
  for (const hours of [0, -1, 87601, 1.5, "24"])
    assert.equal(
      (await request(path(id), "POST", { role: "viewer", hours })).status,
      400,
    );
  for (const label of [" ", "x".repeat(101)])
    assert.equal(
      (await request(path(id), "POST", { role: "viewer", label })).status,
      400,
    );
  const start = Date.now(),
    longer = await replace(id, legacy, { hours: 180 * 24 });
  assert.equal(longer.status, 200);
  assert.ok(
    longer.data.expires >= start + 180 * 86400000 &&
      longer.data.expires <= Date.now() + 180 * 86400000,
  );
});

// pg-mem cannot evaluate the joined, ordered search; exercise it on real PostgreSQL.
test(
  "administrators list and revoke links from another owner's team without gaining board access",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async (t) => {
    const foreignTeam = await request(
      "/teams",
      "POST",
      { name: "Foreign admin visibility" },
      outsider,
    );
    assert.equal(foreignTeam.status, 201);
    const foreignBoard = await request(
      `/teams/${foreignTeam.data.id}/boards`,
      "POST",
      { title: "Foreign workshop" },
      outsider,
    );
    assert.equal(foreignBoard.status, 201);
    const id = foreignBoard.data.id;
    const created = await request(
      path(id),
      "POST",
      { label: "AdminAudit90", role: "viewer", hours: 180 * 24 },
      outsider,
    );
    assert.equal(created.status, 201);
    const i = created.data;
    assert.equal(i.createdBy, "outsider");
    const second = (
      await request(
        path(id),
        "POST",
        { label: "OtherForeign90", role: "viewer" },
        outsider,
      )
    ).data;
    assert.equal((await request(`/boards/${id}`)).status, 403);
    for (const headers of [guest(i), editor, viewer, outsider]) {
      assert.equal(
        (await request("/admin/invites", "GET", undefined, headers)).status,
        headers.cookie ? 403 : 401,
      );
      assert.equal(
        (
          await request(
            `/admin/boards/${id}/invites/${i.id}`,
            "DELETE",
            { revision: 0 },
            headers,
          )
        ).status,
        headers.cookie ? 403 : 401,
      );
    }
    const listed = await request("/admin/invites?q=AdminAudit90&status=all");
    assert.equal(listed.status, 200);
    assert.equal(listed.data.entries.length, 1);
    const row = listed.data.entries[0];
    assert.equal(row.teamName, "Foreign admin visibility");
    assert.equal(row.boardTitle, "Foreign workshop");
    assert.equal(row.createdBy, "outsider");
    assert.ok(!JSON.stringify(listed.data).includes(i.token));
    assert.ok(!JSON.stringify(listed.data).includes(digest(i.token)));
    assert.ok(!("sealed_token" in row));
    assert.equal(
      (
        await request(`/admin/boards/${id}/invites/${i.id}`, "DELETE", {
          revision: 1,
        })
      ).status,
      409,
    );
    const peer = await connect(t, id, guest(i)),
      closed = once(peer.ws, "close");
    const endpoint = `/admin/boards/${id}/invites/${i.id}`;
    assert.equal(
      (await request(endpoint, "DELETE", { revision: 0 })).status,
      200,
    );
    assert.equal((await closed)[0], 1008);
    assert.equal(
      (await request(endpoint, "DELETE", { revision: 0 })).status,
      200,
    );
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
      403,
    );
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, guest(second))).status,
      200,
    );
    assert.equal((await request(`/boards/${id}`)).status, 403);
    const events = (
      await db.query(
        "SELECT action,actor_name,target_id,fields FROM audit_events WHERE target_id=$1 ORDER BY created",
        [i.id],
      )
    ).rows;
    assert.deepEqual(
      events.map((e) => e.action),
      ["guest.created", "guest.revoked"],
    );
    assert.equal(events[0].actor_name, "outsider");
    assert.notEqual(events[1].actor_name, "outsider");
  },
);

test("non-admin team owners clean up their own board without changing active access or contents", async () => {
  const foreign = (
    await request("/teams", "POST", { name: "Owner cleanup100" }, outsider)
  ).data;
  const id = (
    await request(
      `/teams/${foreign.id}/boards`,
      "POST",
      { title: "Own cleanup board" },
      outsider,
    )
  ).data.id;
  const links = [];
  for (let n = 0; n < 3; n++)
    links.push(
      (
        await request(
          path(id),
          "POST",
          { label: `Owner cleanup ${n}`, role: "viewer" },
          outsider,
        )
      ).data,
    );
  for (const i of links.slice(0, 2))
    await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
      Date.now() - 1000,
      i.id,
    ]);
  const before = (await db.query("SELECT * FROM boards WHERE id=$1", [id]))
    .rows[0];
  const body = {
    entries: links
      .slice(0, 2)
      .map((i) => ({ id: i.id, boardId: id, revision: 0 })),
  };
  assert.equal(
    (await request(`${path(id)}/revoke-expired`, "POST", body)).status,
    403,
  );
  const result = await request(
    `${path(id)}/revoke-expired`,
    "POST",
    body,
    outsider,
  );
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, { revoked: 2 });
  assert.deepEqual(
    (await db.query("SELECT id FROM invites WHERE board_id=$1", [id])).rows.map(
      (i) => i.id,
    ),
    [links[2].id],
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(links[2]))).status,
    200,
  );
  assert.deepEqual(
    (await db.query("SELECT * FROM boards WHERE id=$1", [id])).rows[0],
    before,
  );
  const events = (await request(`/admin/audit?target=${links[0].id}`)).data
    .entries;
  assert.equal(events[0].action, "guest.revoked");
  assert.equal(events[0].actor_name, "outsider");
});

test("board cleanup rejects mixed boards even for their owner and denies non-owners", async () => {
  const id = await board(),
    other = await board(),
    a = await issue(id),
    b = await issue(other);
  for (const i of [a, b])
    await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
      Date.now() - 1000,
      i.id,
    ]);
  const endpoint = `${path(id)}/revoke-expired`,
    entry = { id: a.id, boardId: id, revision: 0 };
  for (const headers of [guest(a), editor, viewer, outsider])
    assert.equal(
      (await request(endpoint, "POST", { entries: [entry] }, headers)).status,
      headers.cookie ? 403 : 401,
    );
  assert.equal(
    (
      await request(endpoint, "POST", {
        entries: [entry, { id: b.id, boardId: other, revision: 0 }],
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(endpoint, "POST", {
        entries: [entry, { id: b.id, boardId: id, revision: 0 }],
      })
    ).status,
    409,
  );
  assert.equal((await request(endpoint, "POST", { entries: [] })).status, 400);
  for (const i of [a, b]) {
    assert.equal(
      (await db.query("SELECT id FROM invites WHERE id=$1", [i.id])).rowCount,
      1,
    );
    assert.equal(
      (await request(`/admin/audit?target=${i.id}`)).data.entries.length,
      1,
    );
  }
});

test("owner cleanup frees a full board quota while retaining its active link", async () => {
  const id = await board(),
    active = await issue(id),
    entries = [];
  for (let n = 0; n < 49; n++) {
    const linkId = randomUUID();
    entries.push({ id: linkId, boardId: id, revision: 0 });
    await db.query(
      "INSERT INTO invites (id,token,board_id,role,expires,label,created,revision) VALUES ($1,$2,$3,$4,$5,$6,$7,0)",
      [
        linkId,
        digest(randomUUID()),
        id,
        "viewer",
        Date.now() - 1000,
        "Old workshop",
        Date.now() - 86400000,
      ],
    );
  }
  assert.equal(
    (await request(path(id), "POST", { role: "viewer" })).status,
    422,
  );
  assert.equal(
    (await request(`${path(id)}/revoke-expired`, "POST", { entries })).data
      .revoked,
    49,
  );
  assert.equal((await retrieve(id, active)).data.token, active.token);
  const added = await issue(id);
  assert.ok(added.token);
  assert.equal(
    (await db.query("SELECT id FROM invites WHERE board_id=$1", [id])).rowCount,
    2,
  );
});

test(
  "PostgreSQL serializes owner cleanup and admin renaming of the same expired link",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      link = await issue(id);
    await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
      Date.now() - 1000,
      link.id,
    ]);
    const results = await Promise.all([
      request(`${path(id)}/revoke-expired`, "POST", {
        entries: [{ id: link.id, boardId: id, revision: 0 }],
      }),
      request(`/admin/boards/${id}/invites/${link.id}/name`, "PATCH", {
        revision: 0,
        label: "New archive name",
      }),
    ]);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    if (results[1].status === 200) {
      assert.equal(results[0].status, 409);
      assert.equal(
        (await db.query("SELECT label FROM invites WHERE id=$1", [link.id]))
          .rows[0].label,
        "New archive name",
      );
    } else {
      assert.equal(results[1].status, 404);
      assert.equal(
        (await db.query("SELECT id FROM invites WHERE id=$1", [link.id]))
          .rowCount,
        0,
      );
    }
  },
);

test("admin cleanup removes only selected expired links across teams and retains individual audit history", async () => {
  const id = await board(),
    a = await issue(id),
    active = await issue(id);
  const foreign = (
    await request("/teams", "POST", { name: "Cleanup99 foreign" }, outsider)
  ).data;
  const other = (
    await request(
      `/teams/${foreign.id}/boards`,
      "POST",
      { title: "Cleanup99 board" },
      outsider,
    )
  ).data.id;
  const b = (
    await request(
      path(other),
      "POST",
      { label: "Old partner link", role: "viewer" },
      outsider,
    )
  ).data;
  for (const link of [a, b])
    await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
      Date.now() - 1000,
      link.id,
    ]);
  const result = await request("/admin/invites/revoke-expired", "POST", {
    entries: [
      { id: a.id, boardId: id, revision: 0 },
      { id: b.id, boardId: other, revision: 0 },
    ],
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, { revoked: 2 });
  for (const link of [a, b]) {
    assert.equal(
      (await db.query("SELECT id FROM invites WHERE id=$1", [link.id]))
        .rowCount,
      0,
    );
    const events = (await request(`/admin/audit?target=${link.id}`)).data
      .entries;
    assert.deepEqual(
      events.map((e) => e.action),
      ["guest.revoked", "guest.created"],
    );
    assert.equal(events[0].guest_details.before.label, link.label);
    assert.equal(events[0].guest_details.after, undefined);
    assert.ok(!JSON.stringify(events).includes(link.token));
  }
  assert.equal((await retrieve(id, active)).data.token, active.token);
  assert.equal((await request(`/boards/${other}`)).status, 403);
});

test("admin cleanup validates bounded unique selections and rejects other roles", async () => {
  const id = await board(),
    i = await issue(id),
    entry = { id: i.id, boardId: id, revision: 0 };
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (
        await request(
          "/admin/invites/revoke-expired",
          "POST",
          { entries: [entry] },
          headers,
        )
      ).status,
      headers.cookie ? 403 : 401,
    );
  for (const body of [
    { entries: [] },
    { entries: [entry, entry] },
    {
      entries: Array.from({ length: 51 }, () => ({
        ...entry,
        id: randomUUID(),
      })),
    },
    { entries: [{ ...entry, revision: -1 }] },
    { entries: [{ ...entry, force: true }] },
    { entries: [entry], all: true },
    { entries: [{ id: i.id, revision: 0 }] },
  ])
    assert.equal(
      (await request("/admin/invites/revoke-expired", "POST", body)).status,
      400,
    );
  assert.equal(
    (await db.query("SELECT id FROM invites WHERE id=$1", [i.id])).rowCount,
    1,
  );
});

test(
  "expired cleanup is all-or-nothing for changed active missing and wrongly scoped entries",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      other = await board(),
      a = await issue(id),
      b = await issue(id),
      active = await issue(id);
    for (const link of [a, b])
      await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
        Date.now() - 1000,
        link.id,
      ]);
    const first = { id: a.id, boardId: id, revision: 0 },
      second = { id: b.id, boardId: id, revision: 0 };
    const before = (
      await db.query("SELECT * FROM invites WHERE board_id=$1 ORDER BY id", [
        id,
      ])
    ).rows;
    const auditBefore = await count("audit_events");
    for (const invalid of [
      { ...second, revision: 1 },
      { ...second, boardId: other },
      { ...second, id: randomUUID() },
      { id: active.id, boardId: id, revision: 0 },
    ]) {
      assert.equal(
        (
          await request("/admin/invites/revoke-expired", "POST", {
            entries: [first, invalid],
          })
        ).status,
        409,
      );
      assert.deepEqual(
        (
          await db.query(
            "SELECT * FROM invites WHERE board_id=$1 ORDER BY id",
            [id],
          )
        ).rows,
        before,
      );
      assert.equal(await count("audit_events"), auditBefore);
    }
  },
);

test(
  "expired cleanup rolls back deletions and earlier audit rows if a later audit fails",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      a = await issue(id),
      b = await issue(id);
    for (const link of [a, b])
      await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
        Date.now() - 1000,
        link.id,
      ]);
    const before = await count("audit_events");
    // b.id is generated by the application as a UUID, not supplied externally.
    assert.match(b.id, /^[a-f0-9-]{36}$/);
    await db.query(
      `ALTER TABLE audit_events ADD CONSTRAINT cleanup_test_failure CHECK (target_id <> '${b.id}') NOT VALID`,
    );
    try {
      assert.equal(
        (
          await request("/admin/invites/revoke-expired", "POST", {
            entries: [a, b].map((i) => ({
              id: i.id,
              boardId: id,
              revision: 0,
            })),
          })
        ).status,
        500,
      );
      assert.equal(
        (await db.query("SELECT id FROM invites WHERE board_id=$1", [id]))
          .rowCount,
        2,
      );
      assert.equal(await count("audit_events"), before);
    } finally {
      await db.query(
        "ALTER TABLE audit_events DROP CONSTRAINT cleanup_test_failure",
      );
    }
  },
);

test(
  "PostgreSQL serializes expired cleanup against replacement without deleting a renewed link",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      a = await issue(id),
      b = await issue(id);
    for (const link of [a, b])
      await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
        Date.now() - 1000,
        link.id,
      ]);
    const answers = await Promise.all([
      request("/admin/invites/revoke-expired", "POST", {
        entries: [a, b].map((i) => ({ id: i.id, boardId: id, revision: 0 })),
      }),
      request(`${path(id)}/${b.id}/replace`, "POST", {
        revision: 0,
        label: "Renewed",
        role: "viewer",
        hours: 24,
      }),
    ]);
    assert.equal(answers.filter((r) => r.status === 200).length, 1);
    if (answers[1].status === 200) {
      assert.equal(answers[0].status, 409);
      assert.equal(
        (await retrieve(id, answers[1].data)).data.token,
        answers[1].data.token,
      );
      assert.equal(
        (await db.query("SELECT id FROM invites WHERE id=$1", [a.id])).rowCount,
        1,
      );
    } else {
      assert.ok([404, 409].includes(answers[1].status));
      assert.equal(
        (await db.query("SELECT id FROM invites WHERE board_id=$1", [id]))
          .rowCount,
        0,
      );
    }
  },
);

test("admin guest scope filters validate identifiers and retain administrator authorization", async () => {
  const id = await board(),
    i = await issue(id);
  for (const headers of [guest(i), editor, viewer, outsider])
    assert.equal(
      (
        await request(
          `/admin/invites?teamId=${team}&boardId=${id}`,
          "GET",
          undefined,
          headers,
        )
      ).status,
      headers.cookie ? 403 : 401,
    );
  for (const query of [
    "teamId=",
    "boardId=",
    "teamId=" + "a".repeat(101),
    "boardId=x&boardId=y",
    "teamId[x]=y",
  ])
    assert.equal((await request("/admin/invites?" + query)).status, 400);
});

test(
  "exact guest scopes distinguish same-named teams and boards and combine with search status and rights",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const own = (await request("/teams", "POST", { name: "Scope98 Team" }))
      .data;
    const foreign = (
      await request("/teams", "POST", { name: "Scope98 Team" }, outsider)
    ).data;
    const first = (
      await request(`/teams/${own.id}/boards`, "POST", {
        title: "Scope98 Board",
      })
    ).data.id;
    const second = (
      await request(`/teams/${own.id}/boards`, "POST", {
        title: "Scope98 Board",
      })
    ).data.id;
    const third = (
      await request(
        `/teams/${foreign.id}/boards`,
        "POST",
        { title: "Scope98 Board" },
        outsider,
      )
    ).data.id;
    const a = await issue(first, {
      label: "Scope98 feedback",
      role: "commenter",
    });
    const b = await issue(second, { label: "Scope98 archive", role: "viewer" });
    await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
      Date.now() - 1000,
      b.id,
    ]);
    const c = (
      await request(
        path(third),
        "POST",
        { label: "Scope98 feedback", role: "commenter" },
        outsider,
      )
    ).data;
    const get = async (q) => {
      const result = await request("/admin/invites?" + q);
      assert.equal(result.status, 200);
      return result.data;
    };
    const all = await get("status=all&q=Scope98");
    assert.equal(all.entries.length, 3);
    const ownTeam = await get(`status=all&teamId=${own.id}`);
    assert.deepEqual(
      new Set(ownTeam.entries.map((i) => i.id)),
      new Set([a.id, b.id]),
    );
    assert.deepEqual(ownTeam.counts, { active: 1, expired: 1 });
    const exact = await get(`status=all&boardId=${second}`);
    assert.deepEqual(
      exact.entries.map((i) => i.id),
      [b.id],
    );
    assert.deepEqual(exact.counts, { active: 0, expired: 1 });
    const combined = await get(
      `teamId=${foreign.id}&boardId=${third}&status=expiring30&role=commenter&q=feedback&sort=expiry`,
    );
    assert.deepEqual(
      combined.entries.map((i) => i.id),
      [c.id],
    );
    assert.deepEqual(combined.counts, { active: 1, expired: 0 });
    assert.equal((await request(`/boards/${third}`)).status, 403);
    for (const query of [
      `teamId=${own.id}&boardId=${third}`,
      `boardId=${randomUUID()}`,
      `teamId=${encodeURIComponent("' OR 1=1 --")}`,
    ]) {
      const empty = await get(query + "&status=all");
      assert.deepEqual(empty.entries, []);
      assert.deepEqual(empty.counts, { active: 0, expired: 0 });
    }
    await db.query("UPDATE boards SET title=$1 WHERE id=$2", [
      "Renamed board",
      second,
    ]);
    await db.query("UPDATE teams SET name=$1 WHERE id=$2", [
      "Renamed team",
      own.id,
    ]);
    const renamed = await get(`status=all&teamId=${own.id}&boardId=${second}`);
    assert.deepEqual(
      renamed.entries.map((i) => i.id),
      [b.id],
    );
    assert.equal(renamed.entries[0].boardTitle, "Renamed board");
    assert.equal(renamed.entries[0].teamName, "Renamed team");
    assert.ok(!JSON.stringify(combined).includes(c.token));
  },
);

test(
  "exact guest team filters retain counts and deterministic paging across multiple boards",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const own = (await request("/teams", "POST", { name: "Scope98 paging" }))
      .data;
    const boards = [];
    for (let n = 0; n < 2; n++)
      boards.push(
        (
          await request(`/teams/${own.id}/boards`, "POST", {
            title: "Same title",
          })
        ).data.id,
      );
    const stamp = Date.now() - 1000,
      expires = Date.now() + 86400000,
      ids = [];
    for (let n = 0; n < 62; n++) {
      const id = randomUUID();
      ids.push(id);
      await db.query(
        "INSERT INTO invites (id,token,board_id,role,expires,label,created,revision) VALUES ($1,$2,$3,$4,$5,$6,$7,0)",
        [
          id,
          digest(randomUUID()),
          boards[n % 2],
          "viewer",
          expires,
          "Scoped paging",
          stamp,
        ],
      );
    }
    for (const sort of ["newest", "expiry"]) {
      const url = `/admin/invites?teamId=${own.id}&status=active&role=viewer&q=Scoped&sort=${sort}`;
      const first = (await request(url)).data;
      assert.equal(first.entries.length, 50);
      assert.deepEqual(first.counts, { active: 62, expired: 0 });
      const cursor =
        sort === "expiry" ? first.next.expires : first.next.created;
      const second = (
        await request(`${url}&before=${cursor}&beforeId=${first.next.id}`)
      ).data;
      assert.equal(second.entries.length, 12);
      assert.equal(second.next, null);
      assert.deepEqual(second.counts, first.counts);
      assert.deepEqual(
        new Set([...first.entries, ...second.entries].map((i) => i.id)),
        new Set(ids),
      );
    }
    const single = (
      await request(
        `/admin/invites?teamId=${own.id}&boardId=${boards[0]}&status=all`,
      )
    ).data;
    assert.equal(single.entries.length, 31);
    assert.deepEqual(single.counts, { active: 31, expired: 0 });
    assert.equal(single.next, null);
  },
);

test(
  "admin guest listing filters literal search and access, counts expiry, and pages deterministic ties without secrets",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const boards = [
        await board("Paging90 Alpha"),
        await board("Paging90 Beta"),
      ],
      stamp = Date.now() - 1000;
    for (let n = 0; n < 60; n++)
      await db.query(
        "INSERT INTO invites (id,token,board_id,role,expires,label,created,revision,created_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8)",
        [
          randomUUID(),
          digest(randomUUID()),
          boards[n % 2],
          n % 3 ? "viewer" : "editor",
          Date.now() + (n % 2 ? 1 : -1) * 86400000,
          `Paging90 ${n}`,
          stamp,
          "Pagination Owner",
        ],
      );
    const first = (await request("/admin/invites?q=Paging90&status=all")).data;
    assert.equal(first.entries.length, 50);
    assert.deepEqual(first.counts, { active: 30, expired: 30 });
    assert.ok(first.next);
    const second = (
      await request(
        `/admin/invites?q=Paging90&status=all&before=${first.next.created}&beforeId=${first.next.id}`,
      )
    ).data;
    assert.equal(second.entries.length, 10);
    assert.equal(second.next, null);
    assert.equal(
      new Set([...first.entries, ...second.entries].map((i) => i.id)).size,
      60,
    );
    const editors = (
      await request("/admin/invites?q=Paging90&status=expired&role=editor")
    ).data;
    assert.equal(editors.entries.length, 10);
    assert.deepEqual(editors.counts, { active: 10, expired: 10 });
    assert.ok(
      editors.entries.every(
        (i) => i.role === "editor" && i.expires <= editors.now,
      ),
    );
    const literal = await issue(boards[0], { label: "Literal90 100%_ access" });
    const encoded = encodeURIComponent("Literal90 100%_");
    assert.equal(
      (await request(`/admin/invites?q=${encoded}&status=all`)).data.entries[0]
        .id,
      literal.id,
    );
    assert.equal((await request("/admin/invites?status=broken")).status, 400);
    assert.equal((await request("/admin/invites?before=0")).status, 400);
    assert.equal(
      (await request("/admin/invites?before=NaN&beforeId=x")).status,
      400,
    );
  },
);

test(
  "admin upcoming filters and expiry sort paginate equal deadlines across boards with combined search and rights",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const boards = [
      await board("Deadline94 Alpha"),
      await board("Deadline94 Beta"),
    ];
    const now = Date.now(),
      day = 86400000,
      records = [];
    for (let n = 0; n < 62; n++) {
      const row = {
        id: randomUUID(),
        expires: now + (n < 55 ? 3 : n < 60 ? 15 : n === 60 ? 40 : -1) * day,
        role: n % 2 ? "editor" : "viewer",
        created: now - n * 100,
        secret: digest(randomUUID()),
      };
      records.push(row);
      await db.query(
        "INSERT INTO invites (id,token,board_id,role,expires,label,created,revision,created_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8)",
        [
          row.id,
          row.secret,
          boards[n % 2],
          row.role,
          row.expires,
          `Deadline94 ${n}`,
          row.created,
          "Deadline Owner",
        ],
      );
    }
    for (const [status, expected] of [
      ["expiring7", 55],
      ["expiring30", 60],
      ["all", 62],
    ]) {
      const url = `/admin/invites?q=Deadline94&status=${status}&sort=expiry`;
      const first = (await request(url)).data;
      assert.equal(first.entries.length, 50);
      assert.deepEqual(first.counts, { active: 61, expired: 1 });
      assert.equal(first.next.expires, first.entries.at(-1).expires);
      const second = (
        await request(
          `${url}&before=${first.next.expires}&beforeId=${first.next.id}`,
        )
      ).data;
      assert.equal(second.entries.length, expected - 50);
      assert.equal(second.next, null);
      const combined = [...first.entries, ...second.entries];
      assert.equal(new Set(combined.map((r) => r.id)).size, expected);
      const sorted = records
        .filter(
          (r) =>
            status === "all" ||
            (r.expires > now &&
              r.expires <= now + (status === "expiring7" ? 7 : 30) * day),
        )
        .sort((a, b) => a.expires - b.expires || a.id.localeCompare(b.id));
      assert.deepEqual(
        combined.map((r) => r.id),
        sorted.map((r) => r.id),
      );
      assert.ok(!JSON.stringify(combined).includes(records[0].secret));
    }
    const filtered = (
      await request(
        "/admin/invites?q=Deadline94%20Alpha&status=expiring7&role=viewer&sort=expiry",
      )
    ).data;
    assert.equal(filtered.entries.length, 28);
    assert.ok(
      filtered.entries.every(
        (r) => r.boardId === boards[0] && r.role === "viewer",
      ),
    );
    const newest = (
      await request("/admin/invites?q=Deadline94&status=expiring30&sort=newest")
    ).data;
    assert.deepEqual(
      newest.entries.map((r) => r.id),
      records.slice(0, 50).map((r) => r.id),
    );
    for (const query of [
      "sort=unknown",
      "sort=expires%3BDROP",
      "status=expiring1",
      "sort=expiry&before=1",
      "sort=expiry&before=NaN&beforeId=x",
    ])
      assert.equal((await request(`/admin/invites?${query}`)).status, 400);
  },
);

test("guest creation replacement and revocation record audit metadata without keys", async () => {
  const id = await board(),
    i = await issue(id, { label: "Audit sequence90" });
  const next = (await replace(id, i, { hours: 365 * 24 })).data;
  await revoke(id, next);
  const rows = (
    await db.query(
      "SELECT * FROM audit_events WHERE target_id=$1 ORDER BY created",
      [i.id],
    )
  ).rows;
  assert.deepEqual(
    rows.map((row) => row.action),
    ["guest.created", "guest.replaced", "guest.revoked"],
  );
  for (const key of [i.token, next.token, digest(i.token), digest(next.token)])
    assert.ok(!JSON.stringify(rows).includes(key));
});

test(
  "PostgreSQL serializes administrator revocation against owner replacement",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      i = await issue(id);
    const [removed, changed] = await Promise.all([
      request(`/admin/boards/${id}/invites/${i.id}`, "DELETE", {
        revision: i.revision,
      }),
      replace(id, i, { hours: 365 * 24 }),
    ]);
    if (removed.status === 200) {
      assert.equal(changed.status, 404);
      assert.equal(
        (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
        403,
      );
    } else {
      assert.equal(removed.status, 409);
      assert.equal(changed.status, 200);
      assert.equal(
        (await request(`/boards/${id}`, "GET", undefined, guest(changed.data)))
          .status,
        200,
      );
    }
  },
);
test("replacing a link rotates its secret, rights and expiry and disconnects old guests only", async (t) => {
  const id = await board();
  await scene(id, [shape("note")]);
  const original = (await request(`/boards/${id}`)).data.scene;
  const i = await issue(id, { label: "Old link" }),
    peer = await connect(t, id, guest(i)),
    owner = await connect(t, id),
    closed = once(peer.ws, "close");
  const changed = await replace(id, i, {
    role: "editor",
    label: "Working session",
    hours: 1,
  });
  assert.equal(changed.status, 200);
  const next = changed.data;
  assert.equal((await closed)[0], 1008);
  assert.equal(owner.ws.readyState, WebSocket.OPEN);
  assert.notEqual(next.token, i.token);
  assert.equal(next.id, i.id);
  assert.equal(next.revision, 1);
  assert.equal(next.created, i.created);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}/files`, "GET", undefined, guest(i))).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}/ticket`, "POST", {}, guest(i))).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(next))).data.role,
    "editor",
  );
  assert.deepEqual((await request(`/boards/${id}`)).data.scene, original);
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [shape("added")], files: {} },
        guest(next),
      )
    ).status,
    200,
  );
  assert.equal((await replace(id, i)).status, 409);
  assert.equal((await revoke(id, i)).status, 409);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(next))).status,
    200,
  );
  const second = await replace(id, next, { role: "viewer" });
  assert.equal(second.status, 200);
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [], files: {} },
        guest(second.data),
      )
    ).status,
    403,
  );
});
test("expiry denies HTTP immediately and periodic authorization closes already connected guests", async (t) => {
  const id = await board(),
    i = await issue(id),
    peer = await connect(t, id, guest(i));
  const closed = once(peer.ws, "close");
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1,
    i.id,
  ]);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    403,
  );
  let timeout;
  try {
    assert.equal(
      (
        await Promise.race([
          closed,
          new Promise((_, reject) => {
            timeout = setTimeout(
              () => reject(new Error("Expired guest stayed connected")),
              20000,
            );
          }),
        ])
      )[0],
      1008,
    );
  } finally {
    clearTimeout(timeout);
  }
  const next = await replace(id, i, { hours: 24 });
  assert.equal(next.status, 200);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(next.data))).status,
    200,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
    403,
  );
});
test("revocation is scoped and repeatable, keeps board data and leaves other links valid", async (t) => {
  const id = await board();
  await scene(id, [shape("kept")]);
  const a = await issue(id),
    b = await issue(id),
    peer = await connect(t, id, guest(a)),
    closed = once(peer.ws, "close");
  assert.equal((await revoke(id, a)).status, 200);
  assert.equal((await closed)[0], 1008);
  assert.equal((await revoke(id, a)).status, 200);
  assert.equal((await replace(id, a)).status, 404);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(a))).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest(b))).status,
    200,
  );
  assert.equal((await request(`/boards/${id}`)).data.scene.elements.length, 1);
  assert.equal((await request(path(id))).data.length, 1);
});
test("live invite invalidations are owner-only and contain no settings or credentials", async (t) => {
  const id = await board(),
    i = await issue(id),
    owner = await connect(t, id),
    member = await connect(t, id, editor),
    peer = await connect(t, id, guest(i));
  let timeout;
  const received = new Promise((resolve, reject) => {
    timeout = setTimeout(
      () => reject(new Error("Missing owner invalidation")),
      3000,
    );
    owner.ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "invites") resolve(m);
    });
  });
  await issue(id, { label: "Private purpose" });
  try {
    assert.deepEqual(await received, { type: "invites" });
  } finally {
    clearTimeout(timeout);
  }
  for (const client of [member, peer]) {
    await new Promise((resolve) => {
      client.ws.once("pong", resolve);
      client.ws.ping();
    });
    assert.ok(!client.messages.some((m) => m.type === "invites"));
  }
});
async function seed(id, n) {
  for (let i = 0; i < n; i++)
    await db.query(
      "INSERT INTO invites (id,token,board_id,role,expires) VALUES ($1,$2,$3,$4,$5)",
      [randomUUID(), digest(randomUUID()), id, "viewer", 1],
    );
}

test("one guest link admits separate remembered guests with optional names and separate comment ownership", async (t) => {
  const id = await board(),
    i = await issue(id, { role: "commenter" });
  const first = await request(`/boards/${id}`, "GET", undefined, guest(i));
  const second = await request(`/boards/${id}`, "GET", undefined, guest(i));
  const a = { ...guest(i), cookie: first.cookie },
    b = { ...guest(i), cookie: second.cookie };
  assert.notEqual(first.data.guestProfile.name, second.data.guestProfile.name);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, a)).data.guestProfile
      .name,
    first.data.guestProfile.name,
  );
  const actor = (
    await request(`/boards/${id}/comment-author`, "GET", undefined, a)
  ).data.actorKey;
  assert.notEqual(
    (await request(`/boards/${id}/comment-author`, "GET", undefined, b)).data
      .actorKey,
    actor,
  );
  const liveA = await connect(t, id, a),
    liveB = await connect(t, id, b);
  const named = await request(
    `/boards/${id}/guest-profile`,
    "PUT",
    { name: "Workshop Ada" },
    a,
  );
  assert.equal(named.status, 200);
  a.cookie = named.cookie;
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, a)).data.guestProfile
      .name,
    "Workshop Ada",
  );
  assert.equal(
    (await request(`/boards/${id}/comment-author`, "GET", undefined, a)).data
      .actorKey,
    actor,
  );
  const thread = randomUUID();
  const comment = await request(
    `/boards/${id}/comments`,
    "POST",
    { action: "create", id: thread, objectId: null, body: "Mein Feedback" },
    a,
  );
  assert.equal(comment.status, 200);
  const message = comment.data.threads[0].messages[0];
  assert.equal(message.author, "Workshop Ada");
  assert.equal(
    (
      await request(
        `/boards/${id}/comments`,
        "POST",
        {
          action: "edit",
          threadId: thread,
          messageId: message.id,
          version: 1,
          body: "Fremdes Feedback",
        },
        b,
      )
    ).status,
    403,
  );
  let timeout;
  const renamed = new Promise((resolve, reject) => {
    timeout = setTimeout(
      () => reject(new Error("Missing renamed guest presence")),
      4000,
    );
    liveB.ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (
        m.type === "presence" &&
        m.members.some((p) => p.name === "Workshop Ada")
      )
        resolve(m);
    });
  });
  liveA.ws.send(
    JSON.stringify({ type: "presence", cursor: null, selection: [] }),
  );
  try {
    const snapshot = await renamed;
    assert.equal(snapshot.members.length, 2);
    assert.ok(
      snapshot.members.some((p) => p.name === second.data.guestProfile.name),
    );
  } finally {
    clearTimeout(timeout);
  }
  const cleared = await request(
    `/boards/${id}/guest-profile`,
    "PUT",
    { name: "" },
    a,
  );
  assert.equal(cleared.data.name, first.data.guestProfile.name);
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [], files: {} },
        a,
      )
    ).status,
    403,
  );
  await revoke(id, i);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, a)).status,
    403,
  );
});

test("guest profile writes require a valid board link and cannot rename an account", async () => {
  const id = await board(),
    i = await issue(id);
  assert.equal(
    (
      await request(
        `/boards/${id}/guest-profile`,
        "PUT",
        { name: "Test" },
        { cookie: "" },
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}/guest-profile`, "PUT", { name: "Test" }))
      .status,
    403,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/guest-profile`,
        "PUT",
        { name: "Test", role: "owner" },
        guest(i),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/guest-profile`,
        "PUT",
        { name: "Test\nName" },
        guest(i),
      )
    ).status,
    400,
  );
});
test("the 50-link quota includes expired links and revocation frees capacity", async () => {
  const id = await board();
  await seed(id, 49);
  const i = await issue(id);
  assert.equal(
    (await request(path(id), "POST", { role: "viewer" })).status,
    422,
  );
  assert.equal((await replace(id, i)).status, 200);
  assert.equal((await request(path(id))).data.length, 50);
  const old = (await request(path(id))).data.find((x) => x.expires === 1);
  await revoke(id, old);
  await issue(id);
  assert.equal((await request(path(id))).data.length, 50);
});
test(
  "PostgreSQL serializes the last quota slot and concurrent replacements",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board();
    await seed(id, 49);
    const creations = await Promise.all([
      request(path(id), "POST", { role: "viewer" }),
      request(path(id), "POST", { role: "viewer" }),
    ]);
    assert.deepEqual(creations.map((r) => r.status).sort(), [201, 422]);
    const i = creations.find((r) => r.status === 201).data,
      updates = await Promise.all([
        replace(id, i, { label: "One" }),
        replace(id, i, { label: "Two" }),
      ]);
    assert.deepEqual(updates.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, guest(i))).status,
      403,
    );
    const winner = updates.find((r) => r.status === 200).data;
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, guest(winner))).status,
      200,
    );
    assert.equal((await request(path(id))).data.length, 50);
  },
);
