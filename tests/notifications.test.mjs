import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";
import { createMailQueue } from "../server/mail-queue.mjs";
import { notificationMailAllowed } from "../server/notifications.mjs";
let db, adminDb, schema, app, base, team;
const origin = "http://localhost:5173",
  key = "notifications-local-test-key",
  owner = {},
  alice = {},
  bob = {},
  outsider = {};
async function request(client, path, method = "GET", body) {
  const r = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      cookie: client.cookie || "",
      ...(client.guest ? { "x-guest-token": client.guest } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (r.headers.get("set-cookie"))
    client.cookie = r.headers.get("set-cookie").split(";")[0];
  return { status: r.status, data };
}
const inbox = async (client) =>
  (await request(client, "/account/notifications")).data.items;
async function board() {
  return (
    await request(owner, `/teams/${team}/boards`, "POST", {
      title: "Diskussionstest",
    })
  ).data.id;
}
async function comment(boardId, client = owner, mentions = [alice.id]) {
  const command = {
    action: "create",
    id: randomUUID(),
    objectId: null,
    body: "Bitte prüfen @Alice",
    mentions,
  };
  const result = await request(
    client,
    `/boards/${boardId}/comments`,
    "POST",
    command,
  );
  assert.equal(result.status, 200, JSON.stringify(result));
  return command;
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_notify_" + randomUUID().replaceAll("-", "");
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
  app = createApp(db, { origin, setupKey: key });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + app.server.address().port;
  assert.equal(
    (
      await request(owner, "/setup", "POST", {
        name: "Owner",
        email: "owner@notify.local",
        password: "notification-password",
        key,
      })
    ).status,
    200,
  );
  owner.id = (await request(owner, "/session")).data.user.id;
  team = (await request(owner, "/teams")).data[0].id;
  for (const [client, name] of [
    [alice, "Alice"],
    [bob, "Bob"],
    [outsider, "Outsider"],
  ]) {
    assert.equal(
      (
        await request(owner, "/users", "POST", {
          name,
          email: name.toLowerCase() + "@notify.local",
          password: "notification-password",
        })
      ).status,
      201,
    );
    await request(client, "/login", "POST", {
      email: name.toLowerCase() + "@notify.local",
      password: "notification-password",
    });
    client.id = (await request(client, "/session")).data.user.id;
    if (client !== outsider)
      assert.equal(
        (
          await request(owner, `/teams/${team}/members`, "POST", {
            email: name.toLowerCase() + "@notify.local",
            role: client === bob ? "viewer" : "commenter",
          })
        ).status,
        200,
      );
  }
});
after(async () => {
  await app?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

test("mention candidates require a signed-in commenter and omit emails, outsiders and denied members", async () => {
  const id = await board();
  const r = await request(owner, `/boards/${id}/mention-candidates?q=ali`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, [{ id: alice.id, name: "Alice" }]);
  assert.equal(
    (await request(bob, `/boards/${id}/mention-candidates`)).status,
    403,
  );
  assert.equal(
    (await request(outsider, `/boards/${id}/mention-candidates`)).status,
    403,
  );
  await db.query(
    "INSERT INTO board_permissions (board_id,user_id,role,revision) VALUES ($1,$2,$3,$4)",
    [id, alice.id, "none", randomUUID()],
  );
  assert.deepEqual(
    (await request(owner, `/boards/${id}/mention-candidates?q=ali`)).data,
    [],
  );
});
test("mentions are transactional, private, idempotent and do not notify the sender", async () => {
  const id = await board(),
    command = await comment(id, owner, [alice.id, owner.id]);
  assert.equal(
    (await request(owner, `/boards/${id}/comments`, "POST", command)).status,
    200,
  );
  const notices = (await inbox(alice)).filter((n) => n.boardId === id);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].kind, "mention");
  assert.equal(notices[0].body, command.body);
  assert.equal((await inbox(owner)).filter((n) => n.boardId === id).length, 0);
  assert.equal((await inbox(outsider)).length, 0);
  assert.equal(
    (
      await request(outsider, "/account/notifications", "PATCH", {
        ids: [notices[0].id],
        read: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (await inbox(alice)).find((n) => n.id === notices[0].id).read,
    false,
  );
  await request(alice, "/account/notifications", "PATCH", {
    ids: [notices[0].id],
    read: true,
  });
  assert.equal(
    (await inbox(alice)).find((n) => n.id === notices[0].id).read,
    true,
  );
  const bad = { ...command, id: randomUUID(), mentions: [outsider.id] };
  assert.equal(
    (await request(owner, `/boards/${id}/comments`, "POST", bad)).status,
    409,
  );
  assert.equal(
    (await request(owner, `/boards/${id}/comments`)).data.threads.length,
    1,
  );
});
test("replies notify followers, own participation follows, explicit unfollow survives another reply", async () => {
  const id = await board(),
    c = await comment(id, owner, []),
    path = `/account/discussions/${id}/${c.id}`;
  assert.equal((await request(owner, path)).data.enabled, true);
  await request(bob, path, "PUT", { enabled: true });
  const reply = async () =>
    request(alice, `/boards/${id}/comments`, "POST", {
      action: "reply",
      threadId: c.id,
      id: randomUUID(),
      body: "Antwort",
    });
  assert.equal((await reply()).status, 200);
  assert.equal((await inbox(owner)).filter((n) => n.boardId === id).length, 1);
  assert.equal((await inbox(bob)).filter((n) => n.boardId === id).length, 1);
  await request(alice, path, "PUT", { enabled: false });
  await reply();
  assert.equal((await request(alice, path)).data.enabled, false);
  await request(bob, path, "PUT", { enabled: false });
  await reply();
  assert.equal((await inbox(bob)).filter((n) => n.boardId === id).length, 2);
  assert.equal(
    (await request(outsider, path, "PUT", { enabled: true })).status,
    403,
  );
});
test("edited mentions notify only newly selected recipients and removed mentions cancel mail eligibility", async () => {
  const id = await board(),
    c = await comment(id, owner, []);
  let result = await request(owner, `/boards/${id}/comments`, "POST", {
    action: "edit",
    threadId: c.id,
    messageId: c.id,
    version: 1,
    body: c.body,
    mentions: [alice.id],
  });
  assert.equal(result.status, 200);
  assert.equal((await inbox(alice)).filter((n) => n.boardId === id).length, 1);
  result = await request(owner, `/boards/${id}/comments`, "POST", {
    action: "edit",
    threadId: c.id,
    messageId: c.id,
    version: 2,
    body: c.body + " korrigiert",
    mentions: [alice.id, bob.id],
  });
  assert.equal(result.status, 200);
  assert.equal((await inbox(alice)).filter((n) => n.boardId === id).length, 1);
  assert.equal((await inbox(bob)).filter((n) => n.boardId === id).length, 1);
  result = await request(owner, `/boards/${id}/comments`, "POST", {
    action: "edit",
    threadId: c.id,
    messageId: c.id,
    version: 3,
    body: c.body,
    mentions: [],
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.threads[0].messages[0].mentions, []);
});
test("guest replies notify account followers, guests cannot mention or read a personal inbox", async () => {
  const id = await board(),
    c = await comment(id, owner, []);
  const link = (
    await request(owner, `/boards/${id}/invites`, "POST", { role: "commenter" })
  ).data;
  const guest = { guest: link.token };
  assert.equal(
    (await request(guest, `/boards/${id}/mention-candidates`)).status,
    401,
  );
  assert.equal((await request(guest, "/account/notifications")).status, 401);
  const reply = {
    action: "reply",
    threadId: c.id,
    id: randomUUID(),
    body: "Gastantwort",
  };
  assert.equal(
    (
      await request(guest, `/boards/${id}/comments`, "POST", {
        ...reply,
        mentions: [alice.id],
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(guest, `/boards/${id}/comments`, "POST", reply)).status,
    200,
  );
  assert.equal((await inbox(owner)).filter((n) => n.boardId === id).length, 1);
});
test("permissions and disabled accounts are checked again for inbox and queued mail", async () => {
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: true,
    replies: true,
    email: true,
  });
  const id = await board();
  await comment(id);
  const n = (await inbox(alice)).find((n) => n.boardId === id),
    meta = { userId: alice.id, notificationId: n.id };
  assert.equal(
    await notificationMailAllowed(db, meta, "alice@notify.local"),
    true,
  );
  assert.equal(
    await notificationMailAllowed(db, meta, "changed@notify.local"),
    false,
  );
  await db.query(
    "INSERT INTO board_permissions (board_id,user_id,role,revision) VALUES ($1,$2,$3,$4)",
    [id, alice.id, "none", randomUUID()],
  );
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === id),
    false,
  );
  assert.equal(
    await notificationMailAllowed(db, meta, "alice@notify.local"),
    false,
  );
  await db.query("DELETE FROM board_permissions WHERE board_id=$1", [id]);
  await db.query("UPDATE users SET disabled=true WHERE id=$1", [alice.id]);
  assert.equal(
    await notificationMailAllowed(db, meta, "alice@notify.local"),
    false,
  );
  await db.query("UPDATE users SET disabled=false WHERE id=$1", [alice.id]);
  await request(alice, "/account/notifications", "PATCH", {
    ids: [n.id],
    read: true,
  });
  assert.equal(
    await notificationMailAllowed(db, meta, "alice@notify.local"),
    false,
  );
});
test("preferences suppress new notifications and mail queue rechecks them before delivery", async () => {
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: false,
    replies: false,
    email: false,
  });
  const muted = await board();
  await comment(muted);
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === muted),
    false,
  );
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: true,
    replies: true,
    email: true,
  });
  const id = await board();
  await comment(id);
  const n = (await inbox(alice)).find((n) => n.boardId === id);
  const row = (
    await db.query("SELECT * FROM mail_queue WHERE kind=$1", ["comment"])
  ).rows.find((r) => r.metadata.notificationId === n.id);
  assert.ok(row);
  assert.ok(!row.payload.includes("Bitte prüfen"));
  // Isolate this job; fake transport only, never send real email.
  await db.query("UPDATE mail_queue SET status='cancelled' WHERE id<>$1", [
    row.id,
  ]);
  const sent = [];
  const queue = createMailQueue(db, {
    secret: key,
    origin,
    autoStart: false,
    mail: {
      read: async () => ({ smtp: { enabled: true } }),
      send: async (...args) => {
        sent.push(args);
      },
    },
  });
  await queue.tick();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], new RegExp(`board=${id}`));
  assert.ok(!sent[0][2].includes("Bitte prüfen"));
  const cancelled = await board();
  await comment(cancelled);
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: true,
    replies: true,
    email: false,
  });
  await queue.tick();
  assert.equal(sent.length, 1);
  await queue.close();
});
test("removed discussions are omitted and old notifications expire without changing comments", async () => {
  const id = await board();
  await comment(id);
  await db.query("DELETE FROM board_comments WHERE board_id=$1", [id]);
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === id),
    false,
  );
  const old = await board();
  await comment(old);
  await db.query("UPDATE notifications SET created=$1 WHERE board_id=$2", [
    Date.now() - 91 * 86400000,
    old,
  ]);
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === old),
    false,
  );
  assert.equal(
    (await request(owner, `/boards/${old}/comments`)).data.threads.length,
    1,
  );
});
test("following replies still works with mention alerts disabled and mentions cannot bypass validation", async () => {
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: false,
    replies: true,
    email: false,
  });
  const id = await board(),
    c = await comment(id, owner, []);
  await request(alice, `/account/discussions/${id}/${c.id}`, "PUT", {
    enabled: true,
  });
  const reply = {
    action: "reply",
    threadId: c.id,
    id: randomUUID(),
    body: "Antwort mit Erwähnung",
    mentions: [alice.id],
  };
  assert.equal(
    (await request(owner, `/boards/${id}/comments`, "POST", reply)).status,
    200,
  );
  assert.equal(
    (await inbox(alice)).find((n) => n.boardId === id).kind,
    "reply",
  );
  for (const mentions of [
    [alice.id, alice.id],
    Array.from({ length: 21 }, (_, i) => "id-" + i),
    [""],
  ])
    assert.equal(
      (
        await request(owner, `/boards/${id}/comments`, "POST", {
          ...reply,
          id: randomUUID(),
          mentions,
        })
      ).status,
      400,
    );
  await request(alice, "/account/notification-preferences", "PUT", {
    mentions: true,
    replies: true,
    email: true,
  });
  const next = await board(),
    message = await comment(next),
    notice = (await inbox(alice)).find((n) => n.boardId === next);
  await request(owner, `/boards/${next}/comments`, "POST", {
    action: "edit",
    threadId: message.id,
    messageId: message.id,
    version: 1,
    body: message.body,
    mentions: [],
  });
  assert.equal(
    await notificationMailAllowed(
      db,
      { userId: alice.id, notificationId: notice.id },
      "alice@notify.local",
    ),
    false,
  );
});
