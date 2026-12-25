import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { newDb } from "pg-mem";
import pg from "pg";
import WebSocket from "ws";
import { createApp } from "../server/app.mjs";
let db, adminDb, schema, runtime, base, adminCookie, adminId, team;
const origin = "http://localhost:5173",
  secret = "accounts-test-password";
async function request(path, method = "GET", body, cookie = adminCookie) {
  const res = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      cookie: cookie || "",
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
const values = (u, patch = {}) => ({
  name: u.name,
  email: u.email,
  admin: u.admin,
  disabled: u.disabled,
  revision: u.revision,
  ...patch,
});
async function account(id) {
  return (await request("/users")).data.find((u) => u.id === id);
}
async function create(label) {
  const res = await request("/users", "POST", {
    name: label,
    email: `${label}@example.org`,
    password: secret,
  });
  assert.equal(res.status, 201);
  return account(res.data.id);
}
async function login(email, password = secret) {
  return request("/login", "POST", { email, password }, "");
}
async function socket(t, userCookie, board) {
  const ticket = await request(
    `/boards/${board}/ticket`,
    "POST",
    {},
    userCookie,
  );
  assert.equal(ticket.status, 200);
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket.data.ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await once(ws, "open");
  return ws;
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_members_" + randomUUID().replaceAll("-", "");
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
    const adapter = memory.adapters.createPg();
    db = new adapter.Pool();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: "accounts-test-setup-key" });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + runtime.server.address().port;
  const setup = await request(
    "/setup",
    "POST",
    {
      name: "Administrator",
      email: "admin@example.org",
      password: secret,
      key: "accounts-test-setup-key",
    },
    "",
  );
  assert.equal(setup.status, 200);
  adminCookie = setup.cookie;
  adminId = setup.data.id;
  team = (await request("/teams")).data[0].id;
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

const memberPath = (id, user) =>
  `/teams/${id}/members${user ? "/" + user : ""}`;
async function newTeam(cookie = adminCookie) {
  const r = await request(
    "/teams",
    "POST",
    { name: "Membership test" },
    cookie,
  );
  assert.equal(r.status, 201);
  return r.data.id;
}
async function add(id, user, role = "viewer", cookie = adminCookie) {
  return request(memberPath(id), "POST", { email: user.email, role }, cookie);
}
async function member(id, user, cookie = adminCookie) {
  return (await request(memberPath(id), "GET", undefined, cookie)).data.find(
    (m) => m.id === user,
  );
}
async function change(id, user, role, cookie = adminCookie, revision) {
  return request(
    memberPath(id, user),
    "PUT",
    { role, revision: revision ?? (await member(id, user, cookie)).revision },
    cookie,
  );
}
async function remove(id, user, cookie = adminCookie, revision) {
  return request(
    memberPath(id, user),
    "DELETE",
    { revision: revision ?? (await member(id, user, cookie)).revision },
    cookie,
  );
}

test("membership routes enforce team ownership, strict input and self-service limits", async () => {
  const id = await newTeam(),
    u = await create("member-rights"),
    session = await login(u.email),
    outsider = await newTeam();
  assert.equal(
    (await request(memberPath(id), "GET", undefined, "")).status,
    401,
  );
  assert.equal((await add(id, u, "viewer")).status, 200);
  const original = await member(id, u.id);
  assert.equal((await add(id, u, "editor")).status, 409);
  assert.equal((await member(id, u.id)).role, "viewer");
  assert.equal(
    (await request(memberPath(outsider), "GET", undefined, session.cookie))
      .status,
    403,
  );
  assert.equal((await change(id, u.id, "owner", session.cookie)).status, 403);
  assert.equal((await remove(id, adminId, session.cookie)).status, 403);
  assert.equal(
    (await add(id, { email: "missing@example.org" }, "viewer", session.cookie))
      .status,
    403,
  );
  assert.equal(
    (await request(memberPath(id, u.id), "PUT", { role: "editor" })).status,
    400,
  );
  assert.equal((await request(memberPath(id, u.id), "DELETE")).status, 400);
  assert.equal(
    (
      await request(memberPath(id, u.id), "PUT", {
        role: "editor",
        revision: original.revision,
        admin: true,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(memberPath(id, u.id), "PUT", {
        role: "administrator",
        revision: original.revision,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(memberPath(id, randomUUID()), "PUT", {
        role: "editor",
        revision: "legacy",
      })
    ).status,
    404,
  );
  assert.equal((await change(id, u.id, "editor")).status, 200);
  assert.equal((await change(id, u.id, "owner", session.cookie)).status, 403);
  const ownTeam = await newTeam(session.cookie);
  assert.equal(
    (await request(memberPath(ownTeam), "GET")).status,
    403,
    "instance administration is not team ownership",
  );
});
test("last owner cannot leave or demote; handover retains account and enables a new owner", async () => {
  const id = await newTeam(),
    u = await create("handover"),
    session = await login(u.email);
  assert.equal((await change(id, adminId, "editor")).status, 422);
  assert.equal((await remove(id, adminId)).status, 422);
  assert.equal((await add(id, u, "editor")).status, 200);
  assert.equal((await change(id, u.id, "owner")).status, 200);
  assert.equal((await change(id, adminId, "viewer")).status, 200);
  assert.equal((await member(id, adminId)).role, "viewer");
  assert.equal((await change(id, u.id, "viewer")).status, 403);
  assert.equal((await request("/account")).status, 200);
  assert.equal((await remove(id, adminId, session.cookie)).status, 200);
  assert.equal((await request(memberPath(id))).status, 403);
  assert.equal((await request("/account")).data.admin, true);
  assert.equal((await remove(id, u.id, session.cookie)).status, 422);
});
test("membership revisions reject stale writes and removal-readdition cannot revive an old draft", async () => {
  const id = await newTeam(),
    u = await create("member-revisions");
  await add(id, u);
  const old = await member(id, u.id);
  assert.equal((await change(id, u.id, "editor")).status, 200);
  assert.equal(
    (await change(id, u.id, "owner", adminCookie, old.revision)).status,
    409,
  );
  assert.equal((await remove(id, u.id, adminCookie, old.revision)).status, 409);
  const current = await member(id, u.id);
  assert.equal((await remove(id, u.id)).status, 200);
  await add(id, u, "editor");
  const added = await member(id, u.id);
  assert.notEqual(added.revision, current.revision);
  assert.equal(
    (await change(id, u.id, "owner", adminCookie, current.revision)).status,
    409,
  );
  assert.equal((await change(id, u.id, "editor")).status, 200);
  assert.equal(
    (await member(id, u.id)).revision,
    added.revision,
    "no-op keeps version",
  );
});
test("role changes reconnect affected boards and revoke writes without ending account sessions", async (t) => {
  const id = await newTeam(),
    u = await create("live-member"),
    session = await login(u.email);
  await add(id, u, "editor");
  const b = (
    await request(`/teams/${id}/boards`, "POST", { title: "Live roles" })
  ).data.id;
  const ws = await socket(t, session.cookie, b),
    closed = once(ws, "close");
  assert.equal((await change(id, u.id, "viewer")).status, 200);
  assert.equal((await closed)[0], 1012);
  assert.equal(
    (await request(`/boards/${b}`, "GET", undefined, session.cookie)).data.role,
    "viewer",
  );
  assert.equal(
    (
      await request(
        `/boards/${b}/scene`,
        "PUT",
        { elements: [], files: {} },
        session.cookie,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request("/account", "GET", undefined, session.cookie)).status,
    200,
  );
  const fresh = await socket(t, session.cookie, b),
    gone = once(fresh, "close");
  assert.equal((await remove(id, u.id)).status, 200);
  // The presence authorization check may close a removed member before the explicit reconnect signal.
  assert.ok([1008, 1012].includes((await gone)[0]));
  assert.equal(
    (await request(`/boards/${b}`, "GET", undefined, session.cookie)).status,
    403,
  );
  assert.equal(
    (await request("/account", "GET", undefined, session.cookie)).status,
    200,
  );
});
test("members may leave themselves; content and separate guest links survive removal", async () => {
  const id = await newTeam(),
    u = await create("leaving-member"),
    session = await login(u.email);
  await add(id, u, "viewer");
  const b = (
    await request(`/teams/${id}/boards`, "POST", { title: "Retained board" })
  ).data.id;
  const invite = (
    await request(`/boards/${b}/invites`, "POST", { role: "viewer" })
  ).data;
  assert.equal((await remove(id, u.id, session.cookie)).status, 200);
  assert.equal((await request(`/boards/${b}`)).status, 200);
  assert.equal(
    (await request("/users")).data.some((a) => a.id === u.id),
    true,
  );
  assert.equal(
    (await request("/teams", "GET", undefined, session.cookie)).data.some(
      (t) => t.id === id,
    ),
    false,
  );
  const guest = await fetch(base + `/api/boards/${b}`, {
    headers: { cookie: session.cookie, "x-guest-token": invite.token },
  });
  assert.equal(guest.status, 200);
  assert.equal((await guest.json()).role, "viewer");
});
test("account deactivation and disabled promotions preserve an active owner in every team", async () => {
  const u = await create("disabled-owner"),
    session = await login(u.email),
    id = await newTeam(session.cookie),
    second = await newTeam(session.cookie);
  assert.equal(
    (
      await request(
        `/users/${u.id}`,
        "PUT",
        values(await account(u.id), { disabled: true }),
      )
    ).status,
    422,
  );
  const admin = await account(adminId);
  await add(id, admin, "editor", session.cookie);
  assert.equal(
    (await change(id, adminId, "owner", session.cookie)).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/users/${u.id}`,
        "PUT",
        values(await account(u.id), { disabled: true }),
      )
    ).status,
    422,
    "other sole-owned team must also retain an owner",
  );
  await add(second, admin, "viewer", session.cookie);
  assert.equal(
    (await change(second, adminId, "owner", session.cookie)).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/users/${u.id}`,
        "PUT",
        values(await account(u.id), { disabled: true }),
      )
    ).status,
    200,
  );
  assert.equal(
    (await remove(id, adminId)).status,
    422,
    "disabled owner is not a fallback",
  );
  assert.equal((await change(id, u.id, "viewer")).status, 200);
  assert.equal((await change(id, u.id, "owner")).status, 422);
  assert.equal((await add(await newTeam(), u)).status, 404);
});
test(
  "concurrent owner demotions serialize and leave one active owner",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await newTeam(),
      u = await create("parallel-owner"),
      session = await login(u.email);
    await add(id, u);
    await change(id, u.id, "owner");
    const a = await member(id, adminId),
      b = await member(id, u.id);
    const results = await Promise.all([
      change(id, adminId, "editor", adminCookie, a.revision),
      change(id, u.id, "viewer", session.cookie, b.revision),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
    assert.equal(
      (
        await db.query(
          "SELECT user_id FROM members WHERE team_id=$1 AND role='owner'",
          [id],
        )
      ).rows.length,
      1,
    );
  },
);
test(
  "concurrent departure and administrator deactivation cannot orphan a team",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const a = await create("departing-owner"),
      b = await create("deactivating-owner"),
      session = await login(a.email),
      id = await newTeam(session.cookie);
    await add(id, b, "editor", session.cookie);
    await change(id, b.id, "owner", session.cookie);
    const revision = (await member(id, a.id, session.cookie)).revision,
      accountB = await account(b.id);
    const results = await Promise.all([
      remove(id, a.id, session.cookie, revision),
      request(`/users/${b.id}`, "PUT", values(accountB, { disabled: true })),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
    assert.equal(
      (
        await db.query(
          "SELECT u.id FROM members m JOIN users u ON u.id=m.user_id WHERE m.team_id=$1 AND m.role='owner' AND u.disabled=false",
          [id],
        )
      ).rows.length,
      1,
    );
  },
);
