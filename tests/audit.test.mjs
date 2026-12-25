import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";
import { recordAudit, pruneAudit } from "../server/audit.mjs";
let db, adminDb, schema, runtime, base, ownerId, memberId;
const owner = {},
  member = {},
  origin = "http://localhost:5173",
  password = "audit-local-password";
async function request(client, path, method = "GET", body) {
  const response = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      cookie: client.cookie || "",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.headers.get("set-cookie"))
    client.cookie = response.headers.get("set-cookie").split(";")[0];
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = raw;
  }
  return {
    status: response.status,
    data,
    cache: response.headers.get("cache-control"),
  };
}
const log = async (query = "") => request(owner, "/admin/audit" + query);
const events = async (query = "") => (await log(query)).data.entries;
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_audit_" + randomUUID().replaceAll("-", "");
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
  runtime = createApp(db, { origin, setupKey: "audit-test-setup-key" });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  base = "http://127.0.0.1:" + runtime.server.address().port;
  const setup = await request(owner, "/setup", "POST", {
    name: "Administrator",
    email: "owner@audit.local",
    password,
    key: "audit-test-setup-key",
  });
  assert.equal(setup.status, 200);
  ownerId = setup.data.id;
  const created = await request(owner, "/users", "POST", {
    name: "Müller_100%",
    email: "member@audit.local",
    password,
  });
  assert.equal(created.status, 201);
  memberId = created.data.id;
  assert.equal(
    (
      await request(member, "/login", "POST", {
        email: "member@audit.local",
        password,
      })
    ).status,
    200,
  );
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});
test("audit is restricted to active administrators and responses are not cacheable", async () => {
  assert.equal((await request({}, "/admin/audit")).status, 401);
  assert.equal((await request(member, "/admin/audit")).status, 403);
  const response = await log();
  assert.equal(response.status, 200);
  assert.equal(response.cache, "no-store");
  assert.equal(response.data.retentionDays, 90);
  assert.deepEqual(
    response.data.entries.map((e) => e.action),
    ["user.created", "instance.created"],
  );
  assert.equal(response.data.entries[0].actor_id, ownerId);
  assert.equal(response.data.entries[0].target_id, memberId);
});
test("audit records setting field names without passwords, SMTP addresses, logo or configuration values", async () => {
  let settings = (await request(owner, "/admin/settings")).data;
  const appearance = await request(owner, "/admin/appearance", "PUT", {
    ...settings.appearance,
    name: "PRIVATE-BRAND-VALUE",
    primary: "#123456",
    revision: settings.revision,
  });
  assert.equal(appearance.status, 200);
  settings = appearance.data;
  const { hasPassword, ...smtp } = settings.smtp;
  assert.equal(
    (
      await request(owner, "/admin/smtp", "PUT", {
        ...smtp,
        host: "private.smtp.local",
        user: "private-user",
        password: "private-smtp-password",
        revision: settings.revision,
      })
    ).status,
    200,
  );
  const list = await events();
  assert.deepEqual(list[0].fields, ["host", "user", "password"]);
  assert.deepEqual(list[1].fields, ["name", "primary"]);
  const raw = JSON.stringify(
    (await db.query("SELECT * FROM audit_events")).rows,
  );
  for (const forbidden of [
    password,
    "private.smtp.local",
    "private-user",
    "private-smtp-password",
    "PRIVATE-BRAND-VALUE",
    "#123456",
    "owner@audit.local",
    "member@audit.local",
    "audit-test-setup-key",
  ])
    assert.ok(!raw.includes(forbidden), forbidden);
});
test("unchanged settings, stale writes and denied writes do not create successful audit entries", async () => {
  const before = (await events()).length;
  const settings = (await request(owner, "/admin/settings")).data;
  const body = { ...settings.appearance, revision: settings.revision };
  assert.equal(
    (await request(owner, "/admin/appearance", "PUT", body)).status,
    200,
  );
  assert.equal(
    (await request(owner, "/admin/appearance", "PUT", body)).status,
    409,
  );
  assert.equal(
    (await request(member, "/admin/appearance", "PUT", body)).status,
    403,
  );
  assert.equal((await events()).length, before);
});
test("account administration and profile edits record the actor, target and only changed fields", async () => {
  const user = (await request(owner, "/users")).data.find(
    (u) => u.id === memberId,
  );
  const body = {
    name: user.name,
    email: user.email,
    admin: true,
    disabled: user.disabled,
    revision: user.revision,
  };
  assert.equal(
    (await request(owner, `/users/${memberId}`, "PUT", body)).status,
    200,
  );
  const changed = (await events())[0];
  assert.equal(changed.action, "user.updated");
  assert.equal(changed.actor_id, ownerId);
  assert.deepEqual(changed.fields, ["admin"]);
  assert.equal(
    (await request(owner, `/users/${memberId}`, "PUT", body)).status,
    409,
  );
  await request(member, "/login", "POST", { email: user.email, password });
  const account = (await request(member, "/account")).data;
  assert.equal(
    (
      await request(member, "/account", "PUT", {
        name: "Renamed Member",
        revision: account.revision,
      })
    ).status,
    200,
  );
  const renamed = (await events())[0];
  assert.equal(renamed.action, "profile.updated");
  assert.equal(renamed.actor_name, "Müller_100%");
  assert.equal(renamed.target_name, "Renamed Member");
});
test("password change records one event and excludes both credentials", async () => {
  const response = await request(member, "/account/password", "POST", {
    currentPassword: password,
    newPassword: "new-audit-password",
  });
  assert.equal(response.status, 200);
  const list = await events("?action=password.changed");
  assert.equal(list.length, 1);
  assert.equal(list[0].actor_id, memberId);
  assert.deepEqual(list[0].fields, ["password"]);
  const raw = JSON.stringify(list);
  assert.ok(!raw.includes(password));
  assert.ok(!raw.includes("new-audit-password"));
});
test(
  "PostgreSQL audit search treats percent and underscore literally",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    for (const q of ["müller_100%", "_100%", "%", "_"]) {
      const list = await events("?q=" + encodeURIComponent(q));
      assert.ok(list.length > 0);
      assert.ok(
        list.every((e) =>
          (e.actor_name + e.target_name).toLowerCase().includes(q),
        ),
      );
    }
  },
);
test("audit search, action and date filters reject malformed queries", async () => {
  assert.ok((await events("?q=administrator")).length > 0);
  assert.equal((await events("?q=NoSuchName")).length, 0);
  const row = (await events("?action=instance.appearance"))[0];
  assert.equal(
    (
      await events(
        `?action=instance.appearance&from=${row.created}&to=${row.created + 1}`,
      )
    ).length,
    1,
  );
  assert.equal(
    (await events(`?action=instance.appearance&from=${row.created + 1}`))
      .length,
    0,
  );
  for (const query of [
    "?action=other",
    "?before=-1",
    "?before=9223372036854775808",
    "?from=10&to=5",
    "?q=" + "a".repeat(121),
    "?unknown=1",
  ])
    assert.equal((await log(query)).status, 400, query);
});
test("keyset pagination stays ordered without duplicates when newer events arrive", async () => {
  const event = {
    action: "profile.updated",
    actor: { id: "page", name: "Paging" },
    target: { id: "page", name: "Paging" },
    fields: ["name"],
  };
  for (let n = 0; n < 115; n++) await recordAudit(db, event);
  const first = (await log("?q=Paging")).data;
  assert.equal(first.entries.length, 50);
  assert.ok(first.next);
  await recordAudit(db, event);
  const second = (await log("?q=Paging&before=" + first.next)).data;
  const third = (await log("?q=Paging&before=" + second.next)).data;
  assert.equal(second.entries.length, 50);
  assert.equal(third.entries.length, 15);
  assert.equal(third.next, null);
  const ids = [...first.entries, ...second.entries, ...third.entries].map(
    (e) => e.id,
  );
  assert.equal(new Set(ids).size, 115);
  assert.ok(ids.every((id, n) => n === 0 || BigInt(ids[n - 1]) > BigInt(id)));
  assert.notEqual((await events("?q=Paging"))[0].id, first.entries[0].id);
});
test("retention hides expired events immediately and removes only expired rows", async () => {
  const event = {
    action: "profile.updated",
    actor: { id: "retention", name: "Retention" },
    target: { id: "retention", name: "Retention" },
    fields: ["name"],
  };
  await recordAudit(db, event);
  const fresh = (await events("?q=Retention"))[0];
  await recordAudit(db, event);
  const expired = (await events("?q=Retention"))[0];
  const now = Date.now();
  await db.query("UPDATE audit_events SET created=$1 WHERE id=$2", [
    now - 91 * 86400000,
    expired.id,
  ]);
  assert.deepEqual(
    (await events("?q=Retention")).map((e) => e.id),
    [fresh.id],
  );
  await pruneAudit(db, now);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE id=$1", [expired.id]))
      .rows.length,
    0,
  );
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE id=$1", [fresh.id])).rows
      .length,
    1,
  );
});
test("account creation rechecks administration after an intervening role revocation", async () => {
  let reached, releaseGate, timeout;
  const reachedPromise = new Promise((resolve) => {
    reached = resolve;
  });
  const gate = new Promise((resolve) => {
    releaseGate = resolve;
  });
  const controlled = {
    query: (...args) => db.query(...args),
    async connect() {
      const client = await db.connect();
      return {
        async query(sql, args) {
          if (sql === "SELECT id FROM account_guard WHERE id=1 FOR UPDATE") {
            reached();
            await gate;
          }
          return client.query(sql, args);
        },
        release: () => client.release(),
      };
    },
  };
  const isolated = createApp(controlled, {
    origin,
    setupKey: "audit-test-setup-key",
  });
  await new Promise((resolve) =>
    isolated.server.listen(0, "127.0.0.1", resolve),
  );
  const count = (await events()).length;
  let pending;
  try {
    pending = fetch(
      `http://127.0.0.1:${isolated.server.address().port}/api/users`,
      {
        method: "POST",
        headers: {
          origin,
          cookie: owner.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          name: "Blocked creation",
          email: "blocked@audit.local",
          password,
        }),
      },
    );
    await Promise.race([
      reachedPromise,
      new Promise((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(new Error("Creation did not reach the authorization gate")),
          5000,
        );
      }),
    ]);
    clearTimeout(timeout);
    await db.query("UPDATE users SET admin=false WHERE id=$1", [ownerId]);
    releaseGate();
    assert.equal((await pending).status, 403);
    assert.equal(
      (
        await db.query("SELECT id FROM users WHERE email=$1", [
          "blocked@audit.local",
        ])
      ).rows.length,
      0,
    );
  } finally {
    clearTimeout(timeout);
    releaseGate();
    await pending?.catch(() => {});
    await db.query("UPDATE users SET admin=true WHERE id=$1", [ownerId]);
    await isolated.close();
  }
  assert.equal((await events()).length, count);
});
test("targeted audit pages isolate equal labels retain old entries and respect retention", async () => {
  const target = randomUUID(),
    event = {
      action: "guest.created",
      actor: { id: ownerId, name: "History actor92" },
      target: { id: target, name: "Same label92" },
      fields: ["expires"],
    };
  for (let index = 0; index < 55; index++) await recordAudit(db, event);
  await recordAudit(db, {
    ...event,
    target: { id: randomUUID(), name: "Same label92" },
  });
  await recordAudit(db, {
    ...event,
    target: { id: target, name: "Expired history92" },
  });
  await db.query(
    "UPDATE audit_events SET created=0 WHERE target_id=$1 AND target_name=$2",
    [target, "Expired history92"],
  );
  const first = await log(`?target=${target}`);
  assert.equal(first.status, 200);
  assert.equal(first.cache, "no-store");
  assert.equal(first.data.entries.length, 50);
  assert.ok(first.data.next);
  const second = await log(`?target=${target}&before=${first.data.next}`);
  assert.equal(second.data.entries.length, 5);
  assert.equal(second.data.next, null);
  const combined = [...first.data.entries, ...second.data.entries];
  assert.equal(new Set(combined.map((e) => e.id)).size, 55);
  assert.ok(
    combined.every((e) => e.target_id === target && e.guest_details === null),
  );
  assert.equal(
    (await log(`?target=${target}&action=guest.revoked`)).data.entries.length,
    0,
  );
  assert.equal((await log("?target=")).status, 400);
  assert.equal((await log("?target=" + "x".repeat(101))).status, 400);
});

test("guest audit details accept only declared metadata and cannot carry credentials or account values", async () => {
  const guest = {
    teamId: "team",
    teamName: "Team",
    boardId: "board",
    boardTitle: "Board",
    after: { label: "Link", role: "viewer", expires: 12345 },
  };
  const event = {
    action: "guest.created",
    actor: { id: "owner", name: "Owner" },
    target: { id: "link", name: "Link" },
    fields: ["expires"],
    guest,
  };
  let writes = 0;
  const fake = {
    query: async () => {
      writes++;
    },
  };
  for (const invalid of [
    { ...event, guest: { ...guest, token: "secret" } },
    {
      ...event,
      guest: {
        ...guest,
        after: { ...guest.after, sealed_token: "encrypted-secret" },
      },
    },
    { ...event, guest: { ...guest, after: { ...guest.after, role: "owner" } } },
    { ...event, action: "profile.updated" },
  ])
    await assert.rejects(() => recordAudit(fake, invalid));
  assert.equal(writes, 0);
  await recordAudit(fake, event);
  assert.equal(writes, 1);
});

test(
  "audit insertion failure rolls back the related profile change",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const user = (await request(owner, "/account")).data;
    await db.query(
      "ALTER TABLE audit_events ADD CONSTRAINT audit_failure_test CHECK (action <> 'profile.updated') NOT VALID",
    );
    try {
      assert.equal(
        (
          await request(owner, "/account", "PUT", {
            name: "Must not persist",
            revision: user.revision,
          })
        ).status,
        500,
      );
      assert.deepEqual((await request(owner, "/account")).data, user);
      assert.equal((await events("?q=Must%20not%20persist")).length, 0);
    } finally {
      await db.query(
        "ALTER TABLE audit_events DROP CONSTRAINT audit_failure_test",
      );
    }
  },
);
