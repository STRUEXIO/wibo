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
    schema = "wibo_accounts_" + randomUUID().replaceAll("-", "");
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

test("account routes restrict anonymous and non-admin users and never return hashes", async () => {
  const u = await create("rights"),
    session = await login(u.email);
  assert.equal((await request("/account", "GET", undefined, "")).status, 401);
  assert.equal(
    (await request("/users", "GET", undefined, session.cookie)).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/users/${adminId}`,
        "PUT",
        values(await account(adminId)),
        session.cookie,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/account",
        "PUT",
        { name: "Hijack", revision: 0, admin: true },
        session.cookie,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        "/account/password",
        "POST",
        { currentPassword: secret, newPassword: "short" },
        session.cookie,
      )
    ).status,
    400,
  );
  const me = (await request("/account", "GET", undefined, session.cookie)).data;
  assert.deepEqual(Object.keys(me).sort(), [
    "admin",
    "disabled",
    "email",
    "id",
    "name",
    "revision",
  ]);
  assert.ok((await request("/users")).data.every((u) => !u.password));
});
test("profile updates normalize names, retain sessions and reject stale or spoofed fields", async () => {
  const u = await create("profile"),
    session = await login(u.email);
  const saved = await request(
    "/account",
    "PUT",
    { name: "  Neuer Name  ", revision: 0 },
    session.cookie,
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.data.name, "Neuer Name");
  assert.equal(saved.data.revision, 1);
  assert.equal(
    (await request("/account", "GET", undefined, session.cookie)).data.name,
    "Neuer Name",
  );
  const stale = await request(
    "/account",
    "PUT",
    { name: "Veraltet", revision: 0 },
    session.cookie,
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.data.conflictId, u.id);
  assert.equal(
    (
      await request(
        "/account",
        "PUT",
        { name: "Other", revision: 1, id: adminId },
        session.cookie,
      )
    ).status,
    400,
  );
});
test("administration prevents self-disabling, losing the final admin, duplicate emails and stale updates", async () => {
  const root = await account(adminId),
    u = await create("metadata");
  assert.equal(
    (
      await request(
        `/users/${root.id}`,
        "PUT",
        values(root, { disabled: true }),
      )
    ).status,
    422,
  );
  assert.equal(
    (await request(`/users/${root.id}`, "PUT", values(root, { admin: false })))
      .status,
    422,
  );
  assert.equal(
    (
      await request(
        `/users/${u.id}`,
        "PUT",
        values(u, { email: root.email.toUpperCase() }),
      )
    ).status,
    409,
  );
  assert.equal((await account(u.id)).revision, 0);
  const updated = await request(
    `/users/${u.id}`,
    "PUT",
    values(u, { name: "Neuer Kontoname" }),
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.data.sessionsEnded, false);
  assert.equal((await request(`/users/${u.id}`, "PUT", values(u))).status, 409);
  assert.equal(
    (await request(`/users/${randomUUID()}`, "PUT", values(u))).status,
    404,
  );
});
test(
  "deactivation ends existing live sessions, blocks login and preserves memberships on reactivation",
  { timeout: 15000 },
  async (t) => {
    const u = await create("deactivate"),
      signed = await login(u.email);
    await request(`/teams/${team}/members`, "POST", {
      email: u.email,
      role: "editor",
    });
    const b = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Account access",
      })
    ).data.id;
    const ws = await socket(t, signed.cookie, b),
      closed = once(ws, "close");
    const disabled = await request(
      `/users/${u.id}`,
      "PUT",
      values(u, { disabled: true }),
    );
    assert.equal(disabled.status, 200);
    assert.equal(disabled.data.sessionsEnded, true);
    assert.equal((await closed)[0], 1008);
    assert.equal(
      (await request("/account", "GET", undefined, signed.cookie)).status,
      401,
    );
    assert.equal((await login(u.email)).status, 401);
    assert.equal(
      (
        await request(`/teams/${team}/members`, "POST", {
          email: u.email,
          role: "viewer",
        })
      ).status,
      404,
    );
    assert.equal(
      (await request(`/teams/${team}/members`)).data.find((m) => m.id === u.id)
        .disabled,
      true,
    );
    const restored = await request(
      `/users/${u.id}`,
      "PUT",
      values(disabled.data.user, { disabled: false }),
    );
    assert.equal(restored.status, 200);
    assert.equal(
      (await request("/account", "GET", undefined, signed.cookie)).status,
      401,
    );
    const fresh = await login(u.email);
    assert.equal(fresh.status, 200);
    assert.equal(
      (await request(`/boards/${b}`, "GET", undefined, fresh.cookie)).data.role,
      "editor",
    );
  },
);
test(
  "password changes require current credentials and revoke every session and open socket",
  { timeout: 15000 },
  async (t) => {
    const u = await create("password"),
      a = await login(u.email),
      b = await login(u.email);
    const own = (
      await request("/teams", "POST", { name: "Password team" }, a.cookie)
    ).data.id;
    const board = (
      await request(
        `/teams/${own}/boards`,
        "POST",
        { title: "Password socket" },
        a.cookie,
      )
    ).data.id;
    const ws = await socket(t, b.cookie, board),
      closed = once(ws, "close");
    assert.equal(
      (
        await request(
          "/account/password",
          "POST",
          {
            currentPassword: "wrong-password",
            newPassword: "new-strong-password",
          },
          a.cookie,
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await request(
          "/account/password",
          "POST",
          { currentPassword: secret, newPassword: secret },
          a.cookie,
        )
      ).status,
      422,
    );
    assert.equal(
      (await request("/account", "GET", undefined, b.cookie)).status,
      200,
    );
    const changed = await request(
      "/account/password",
      "POST",
      { currentPassword: secret, newPassword: "new-strong-password" },
      a.cookie,
    );
    assert.equal(changed.status, 200);
    assert.equal(changed.cookie, "wibo=");
    assert.equal((await closed)[0], 1008);
    for (const c of [a.cookie, b.cookie])
      assert.equal(
        (await request("/account", "GET", undefined, c)).status,
        401,
      );
    assert.equal((await login(u.email)).status, 401);
    const fresh = await login(u.email, "new-strong-password");
    assert.equal(fresh.status, 200);
    assert.equal(
      (await request(`/boards/${board}`, "GET", undefined, fresh.cookie))
        .status,
      200,
    );
  },
);
test("email and admin changes invalidate old sessions without granting team access", async () => {
  const u = await create("identity"),
    a = await login(u.email);
  const updated = await request(
    `/users/${u.id}`,
    "PUT",
    values(u, { email: "NEW-IDENTITY@example.org", admin: true }),
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.data.user.email, "new-identity@example.org");
  assert.equal(
    (await request("/account", "GET", undefined, a.cookie)).status,
    401,
  );
  assert.equal((await login(u.email)).status, 401);
  const fresh = await login("new-identity@example.org");
  assert.equal(fresh.status, 200);
  assert.equal(
    (await request("/users", "GET", undefined, fresh.cookie)).status,
    200,
  );
  assert.equal(
    (await request(`/teams/${team}/boards`, "GET", undefined, fresh.cookie))
      .status,
    403,
  );
  const removed = await request(
    `/users/${u.id}`,
    "PUT",
    values(updated.data.user, { admin: false }),
  );
  assert.equal(removed.status, 200);
  assert.equal(
    (await request("/users", "GET", undefined, fresh.cookie)).status,
    401,
  );
});
test(
  "concurrent admin demotions preserve one active administrator under PostgreSQL",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const users = [await create("parallel-a"), await create("parallel-b")];
    const sessions = [];
    for (const u of users) {
      const promoted = await request(
        `/users/${u.id}`,
        "PUT",
        values(u, { admin: true }),
      );
      assert.equal(promoted.status, 200);
      Object.assign(u, promoted.data.user);
      sessions.push((await login(u.email)).cookie);
    }
    // Isolated schema: the two test users are the only active administrators for this race.
    await db.query("UPDATE users SET admin=false WHERE id=$1", [adminId]);
    const results = await Promise.all(
      users.map((u, i) =>
        request(
          `/users/${u.id}`,
          "PUT",
          values(u, { admin: false }),
          sessions[i],
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 422).length, 1);
    assert.equal(
      (
        await db.query(
          "SELECT id FROM users WHERE admin=true AND disabled=false",
        )
      ).rows.length,
      1,
    );
  },
);
