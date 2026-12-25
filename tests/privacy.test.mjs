import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";
import WebSocket from "ws";
import { once } from "node:events";
import { hiddenIds, projectBoard } from "../server/privacy.mjs";
import { notificationMailAllowed } from "../server/notifications.mjs";
import { createWebhooks } from "../server/webhooks.mjs";
import { privacyBarrier } from "../server/privacy-barrier.mjs";
import { EventEmitter } from "node:events";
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
    schema = "wibo_private_" + randomUUID().replaceAll("-", "");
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
  app = createApp(db, {
    origin,
    setupKey: key,
    webhookOptions: { autoStart: false },
  });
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
            role: client === bob ? "viewer" : "editor",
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

const shape = (id, patch = {}) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 20,
  width: 200,
  height: 100,
  text: "Geheime Idee",
  color: "#ffffff",
  index: id,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  ...patch,
});
const state = async (id, client = owner) =>
  (await request(client, `/boards/${id}/privacy`)).data;
async function command(id, action, frameId, client = owner, revision) {
  return request(client, `/boards/${id}/privacy`, "POST", {
    action,
    revision: revision ?? (await state(id, client)).revision,
    ...(frameId ? { frameId } : {}),
  });
}
async function save(id, client, notes, revision = 0, session) {
  return request(client, `/boards/${id}/privacy/notes`, "PUT", {
    session: session ?? (await state(id, client)).session,
    revision,
    notes,
  });
}
async function seed(id, elements) {
  assert.equal(
    (
      await request(owner, `/boards/${id}/scene`, "PUT", {
        elements,
        files: {},
      })
    ).status,
    200,
  );
}

test("only owners start phases; each account sees only its own notes, including owners", async () => {
  const id = await board();
  assert.equal((await command(id, "start", undefined, alice)).status, 403);
  assert.equal((await command(id, "start")).status, 200);
  const note = { id: randomUUID(), text: "Alice privat" };
  assert.equal((await save(id, alice, [note])).status, 200);
  assert.deepEqual((await state(id, alice)).notes, [note]);
  assert.deepEqual((await state(id, owner)).notes, []);
  assert.deepEqual((await state(id, bob)).notes, []);
  assert.equal((await save(id, bob, [note])).status, 403);
  assert.equal((await state(id, alice)).canCollect, true);
  assert.equal((await state(id, bob)).canCollect, false);
  const publicBoard = await request(alice, `/boards/${id}`);
  assert.equal(
    JSON.stringify(publicBoard.data).includes("Alice privat"),
    false,
  );
  assert.equal(publicBoard.data.capabilities.content, false);
  assert.equal(publicBoard.data.canUseVersions, false);
  assert.equal(
    (
      await request(alice, `/boards/${id}/scene`, "PUT", {
        elements: [shape("rogue")],
        files: {},
      })
    ).status,
    409,
  );
});

test("draft revisions protect concurrent tabs; reveal is atomic, retry-safe and ends the session", async () => {
  const id = await board();
  await command(id, "start");
  const session = (await state(id)).session;
  const a = { id: randomUUID(), text: "Idee A" },
    b = { id: randomUUID(), text: "Idee B" };
  assert.equal((await save(id, alice, [a])).status, 200);
  assert.equal((await save(id, alice, [b])).status, 409);
  assert.equal((await save(id, owner, [b])).status, 200);
  const revision = (await state(id)).revision;
  assert.equal(
    (await command(id, "reveal", undefined, owner, revision)).status,
    200,
  );
  assert.equal(
    (await command(id, "reveal", undefined, owner, revision)).status,
    409,
  );
  const scene = (await request(alice, `/boards/${id}`)).data.scene;
  assert.deepEqual(scene.elements.map((e) => e.text).sort(), [
    "Idee A",
    "Idee B",
  ]);
  assert.equal(
    (await db.query("SELECT * FROM private_notes WHERE board_id=$1", [id])).rows
      .length,
    0,
  );
  assert.equal((await save(id, alice, [a], 1, session)).status, 409);
  await command(id, "start");
  assert.notEqual((await state(id)).session, session);
  assert.equal((await save(id, alice, [a], 0, session)).status, 409);
});

test("guests using one link have independent stable private notebooks", async () => {
  const id = await board();
  const link = (
    await request(owner, `/boards/${id}/invites`, "POST", { role: "editor" })
  ).data;
  const g1 = { guest: link.token },
    g2 = { guest: link.token };
  await command(id, "start");
  await state(id, g1);
  await state(id, g2);
  assert.notEqual(g1.cookie, g2.cookie);
  const n = { id: randomUUID(), text: "Gast eins" };
  assert.equal((await save(id, g1, [n])).status, 200);
  assert.deepEqual((await state(id, { ...g1 })).notes, [n]);
  assert.deepEqual((await state(id, g2)).notes, []);
  assert.equal((await command(id, "reveal", undefined, g1)).status, 403);
  await db.query("DELETE FROM invites WHERE board_id=$1", [id]);
  assert.equal((await save(id, g1, [n], 1)).status, 403);
});

test("hidden frames are projected server-side, cover metadata is generic and related objects are removed", async () => {
  const id = await board(),
    asset = randomUUID();
  const elements = [
    shape("frame", {
      type: "frame",
      x: 0,
      y: 0,
      width: 500,
      height: 400,
      text: "Secret agenda",
      frameDescription: "Secret description",
    }),
    shape("secret", { groupPath: ["group"], assetId: asset }),
    shape("grouped", { x: 900, groupPath: ["group"] }),
    shape("edge", {
      type: "arrow",
      x: 900,
      startBinding: { id: "secret", side: "right" },
    }),
    shape("outside", { x: 1200, text: "Public" }),
  ];
  // Use database fixture for asset references, avoiding an unrelated upload.
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({ elements, files: { legacy: "secret" } }),
    id,
  ]);
  assert.equal((await command(id, "hide", "frame")).status, 200);
  const member = (await request(alice, `/boards/${id}`)).data;
  assert.deepEqual(member.scene.elements.map((e) => e.id).sort(), [
    "frame",
    "outside",
  ]);
  assert.equal(
    member.scene.elements.find((e) => e.id === "frame").text,
    "Verdeckter Bereich",
  );
  assert.equal(JSON.stringify(member).includes("Secret"), false);
  assert.deepEqual(member.scene.files, {});
  assert.deepEqual(member.privacy.hiddenFrames, []);
  const original = (await request(owner, `/boards/${id}`)).data;
  assert.equal(original.scene.elements.length, 5);
  assert.deepEqual(original.privacy.hiddenFrames, ["frame"]);
  assert.equal((await command(id, "start")).status, 409);
  assert.equal((await command(id, "show", "frame", alice)).status, 403);
  assert.equal((await command(id, "show", "frame")).status, 200);
  assert.equal(
    (await request(alice, `/boards/${id}`)).data.scene.elements.length,
    5,
  );
});

test("protected boards block secondary endpoints, encoded route aliases, templates and asset copying", async () => {
  const id = await board();
  await seed(id, [
    shape("frame", { type: "frame", width: 500, height: 400 }),
    shape("secret"),
  ]);
  await command(id, "hide", "frame");
  for (const client of [owner, alice])
    for (const tail of [
      "/versions",
      "/comments",
      "/files",
      "/voting",
      "/flow",
      "/archive",
    ])
      assert.equal(
        (await request(client, `/boards/${id}${tail}`)).status,
        409,
        tail,
      );
  assert.equal((await request(alice, `/BOARDS/${id}/%76ersions`)).status, 409);
  assert.equal(
    (
      await request(owner, `/teams/${team}/templates`, "POST", {
        boardId: id,
        title: "Copy",
        description: "",
      })
    ).status,
    409,
  );
  const target = await board();
  assert.equal(
    (
      await request(owner, `/boards/${target}/media/copy`, "POST", {
        source: id,
        asset: randomUUID(),
      })
    ).status,
    409,
  );
  assert.equal((await request(owner, `/boards/${id}`, "DELETE")).status, 409);
});

test("hidden asset bytes and native media cannot bypass the board projection", async () => {
  const id = await board(),
    asset = randomUUID();
  await db.query(
    "INSERT INTO attachments (id,board_id,name,data,size,created) VALUES ($1,$2,$3,$4,$5,$6)",
    [asset, id, "secret.png", Buffer.from("secret bytes"), 12, Date.now()],
  );
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({
      elements: [
        shape("frame", { type: "frame", width: 500, height: 400 }),
        shape("image", { type: "image", assetId: asset }),
      ],
      files: {},
    }),
    id,
  ]);
  await command(id, "hide", "frame");
  assert.equal(
    (await request(alice, `/boards/${id}/images/${asset}`)).status,
    409,
  );
  assert.equal(
    (await request(alice, `/boards/${id}/files/${asset}`)).status,
    409,
  );
  assert.equal(
    (await request(alice, `/boards/${id}/media/${asset}`)).status,
    403,
  );
  assert.equal(
    (await request(owner, `/boards/${id}/files/${asset}`)).status,
    200,
  );
});

test("pending notifications and mail are withheld while the board is protected", async () => {
  const id = await board();
  const c = await comment(id);
  const row = (
    await db.query(
      "SELECT * FROM notifications WHERE board_id=$1 AND user_id=$2",
      [id, alice.id],
    )
  ).rows[0];
  assert.ok(row);
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === id),
    true,
  );
  await command(id, "start");
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === id),
    false,
  );
  assert.equal(
    await notificationMailAllowed(
      db,
      { notificationId: row.id, userId: alice.id },
      "alice@notify.local",
    ),
    false,
  );
  await command(id, "reveal");
  assert.equal(
    (await inbox(alice)).some((n) => n.boardId === id),
    true,
  );
});

test("live peers receive only a privacy invalidation and reconnect to a filtered board", async () => {
  const id = await board();
  await seed(id, [
    shape("frame", { type: "frame", width: 500, height: 400 }),
    shape("secret"),
  ]);
  const ticket = (await request(alice, `/boards/${id}/ticket`, "POST", {})).data
    .ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw)));
  await once(ws, "open");
  const closed = once(ws, "close");
  assert.equal((await command(id, "hide", "frame")).status, 200);
  await closed;
  assert.ok(messages.some((m) => m.type === "privacy"));
  assert.equal(JSON.stringify(messages).includes("Geheime Idee"), false);
  assert.equal(
    (await request(alice, `/boards/${id}`)).data.scene.elements.length,
    1,
  );
});

test("bounds and duplicate note IDs are rejected without overwriting a private draft", async () => {
  const id = await board();
  await command(id, "start");
  const n = { id: randomUUID(), text: "Valid" };
  await save(id, alice, [n]);
  assert.equal((await save(id, alice, [n, n], 1)).status, 400);
  assert.equal(
    (await save(id, alice, [{ ...n, text: "x".repeat(2001) }], 1)).status,
    400,
  );
  assert.deepEqual((await state(id, alice)).notes, [n]);
});

test("rotated, grouped, nested, shared-asset and pinned items remain concealed", () => {
  const asset = randomUUID(),
    scene = {
      elements: [
        shape("f", { type: "frame", x: 0, y: 0, width: 400, height: 400 }),
        shape("nested", {
          type: "frame",
          x: 50,
          y: 50,
          width: 200,
          height: 200,
        }),
        shape("rotated", {
          x: 390,
          y: 150,
          width: 200,
          height: 100,
          rotation: 90,
        }),
        shape("linked", { x: 50, y: 50, assetId: asset }),
        shape("reuse", { x: 900, assetId: asset }),
        shape("pinned", { x: 900 }),
      ],
      files: {},
    };
  const p = { revision: 1, hidden: { f: ["pinned"] } };
  assert.deepEqual([...hiddenIds(scene, p)].sort(), [
    "f",
    "linked",
    "nested",
    "pinned",
    "reuse",
  ]);
  const projected = projectBoard({ scene, privacy: p });
  assert.deepEqual(projected.scene.elements.map((e) => e.id).sort(), [
    "f",
    "rotated",
  ]);
});

test(
  "cross-board search omits protected boards until they are revealed",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board();
    await seed(id, [
      shape("frame", { type: "frame", width: 500, height: 400 }),
      shape("secret", { text: "UnverwechselbarerWorkshopSuchtext" }),
    ]);
    assert.ok(
      (
        await request(alice, "/search?q=UnverwechselbarerWorkshopSuchtext")
      ).data.boards.some((b) => b.board.id === id),
    );
    await command(id, "hide", "frame");
    assert.equal(
      (
        await request(alice, "/search?q=UnverwechselbarerWorkshopSuchtext")
      ).data.boards.some((b) => b.board.id === id),
      false,
    );
    await command(id, "show", "frame");
    assert.ok(
      (
        await request(alice, "/search?q=UnverwechselbarerWorkshopSuchtext")
      ).data.boards.some((b) => b.board.id === id),
    );
  },
);

test("queued webhook payloads are cancelled before delivery after concealment", async () => {
  const id = await board(),
    hook = randomUUID(),
    delivery = randomUUID();
  let sent = 0;
  const worker = createWebhooks(db, {
    setupKey: key,
    origin,
    autoStart: false,
    send: async () => {
      sent++;
      return { ok: true, status: 200 };
    },
  });
  try {
    await db.query(
      "INSERT INTO webhooks (id,team_id,url,secret,events,created,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        hook,
        team,
        "https://example.test/hook",
        worker.seal("secret"),
        '["comment.created"]',
        Date.now(),
        owner.id,
      ],
    );
    const payload = {
      data: { board: { id }, comment: { body: "Nicht senden" } },
    };
    await db.query(
      "INSERT INTO webhook_deliveries (id,webhook_id,event,payload,status,created,next_attempt) VALUES ($1,$2,'comment.created',$3,'pending',$4,$4)",
      [delivery, hook, JSON.stringify(payload), Date.now()],
    );
    await command(id, "start");
    await worker.run();
    assert.equal(sent, 0);
    const row = (
      await db.query("SELECT * FROM webhook_deliveries WHERE id=$1", [delivery])
    ).rows[0];
    assert.equal(row.status, "failed");
    assert.deepEqual(row.payload, {});
    await command(id, "reveal");
    await worker.run();
    assert.equal(sent, 0);
  } finally {
    worker.stop();
  }
});

test("a full board retains all private notes when reveal cannot fit", async () => {
  const id = await board();
  await command(id, "start");
  const n = { id: randomUUID(), text: "Nicht verlieren" };
  await save(id, alice, [n]);
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({
      elements: Array.from({ length: 10000 }, (_, i) => shape(String(i))),
      files: {},
    }),
    id,
  ]);
  assert.equal((await command(id, "reveal")).status, 422);
  assert.equal((await state(id)).active, true);
  assert.deepEqual((await state(id, alice)).notes, [n]);
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({ elements: [], files: {} }),
    id,
  ]);
  assert.equal((await command(id, "reveal")).status, 200);
  assert.equal(
    (await request(alice, `/boards/${id}`)).data.scene.elements[0].text,
    n.text,
  );
});

test("private notes survive an app restart and guest identities are reusable", async () => {
  const id = await board();
  const link = (
    await request(owner, `/boards/${id}/invites`, "POST", { role: "editor" })
  ).data;
  const g = { guest: link.token };
  await command(id, "start");
  await state(id, g);
  const n = { id: randomUUID(), text: "Nach dem Neustart" };
  await save(id, g, [n]);
  await app.close();
  app = createApp(db, {
    origin,
    setupKey: key,
    webhookOptions: { autoStart: false },
  });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + app.server.address().port;
  assert.deepEqual((await state(id, g)).notes, [n]);
  assert.equal((await state(id)).active, true);
  await command(id, "reveal");
  assert.equal(
    (await request(g, `/boards/${id}`)).data.scene.elements[0].text,
    n.text,
  );
});

test("visibility barrier waits for readers, preserves FIFO and handles disconnected requests", () => {
  const middleware = privacyBarrier(),
    order = [];
  const response = () => {
    const r = new EventEmitter();
    r.sendStatus = () => r.emit("finish");
    return r;
  };
  const r1 = response(),
    writer = response(),
    r2 = response(),
    cancelled = response();
  middleware({ method: "GET", path: "/search" }, r1, () => order.push("read1"));
  middleware({ method: "POST", path: "/boards/b/privacy" }, writer, () =>
    order.push("write"),
  );
  middleware({ method: "GET", path: "/boards/b" }, cancelled, () =>
    order.push("cancelled"),
  );
  middleware({ method: "GET", path: "/boards/b" }, r2, () =>
    order.push("read2"),
  );
  cancelled.emit("close");
  assert.deepEqual(order, ["read1"]);
  r1.emit("finish");
  assert.deepEqual(order, ["read1", "write"]);
  writer.emit("finish");
  assert.deepEqual(order, ["read1", "write", "read2"]);
  r2.emit("finish");
  r2.emit("close");
  middleware({ method: "POST", path: "/boards/b/%70rivacy" }, response(), () =>
    order.push("again"),
  );
  assert.equal(order.at(-1), "again");
});

test("disconnecting a moderator does not release an in-flight visibility change", () => {
  const middleware = privacyBarrier(),
    writer = new EventEmitter(),
    reader = new EventEmitter();
  let read = false;
  writer.end = () => {};
  middleware({ method: "POST", path: "/boards/b/privacy" }, writer, () => {});
  middleware({ method: "GET", path: "/boards/b" }, reader, () => {
    read = true;
  });
  writer.emit("close");
  assert.equal(read, false);
  writer.end();
  assert.equal(read, true);
  reader.emit("finish");
});

// pg-mem removes __proto__ JSON object keys; the real JSONB roundtrip is checked in PostgreSQL CI.
test("prototype-like object identifiers behave as ordinary frame keys", { skip: !process.env.WIBO_TEST_DATABASE_URL }, async () => {
  const id = await board();
  await seed(id, [
    shape("__proto__", { type: "frame", width: 500, height: 400 }),
    shape("constructor", { x: 900 }),
  ]);
  assert.equal(
    (await request(alice, `/boards/${id}`)).data.scene.elements.length,
    2,
  );
  assert.equal((await command(id, "hide", "__proto__")).status, 200);
  const view = (await request(alice, `/boards/${id}`)).data;
  assert.equal(
    view.scene.elements.find((i) => i.id === "__proto__").text,
    "Verdeckter Bereich",
  );
  assert.equal(
    view.scene.elements.find((i) => i.id === "constructor").text,
    "Geheime Idee",
  );
  assert.equal((await command(id, "show", "__proto__")).status, 200);
  assert.equal(
    (await request(alice, `/boards/${id}`)).data.scene.elements.find(
      (i) => i.id === "__proto__",
    ).text,
    "Geheime Idee",
  );
});

test("only an owner may explicitly discard a private phase, leaving the shared board intact", async () => {
  const id = await board();
  await seed(id, [shape("existing")]);
  await command(id, "start");
  await save(id, alice, [{ id: randomUUID(), text: "Verwerfen" }]);
  assert.equal((await command(id, "cancel", undefined, alice)).status, 403);
  const revision = (await state(id)).revision;
  assert.equal(
    (await command(id, "cancel", undefined, owner, revision)).status,
    200,
  );
  assert.equal(
    (await command(id, "cancel", undefined, owner, revision)).status,
    409,
  );
  assert.equal((await state(id)).active, false);
  assert.equal(
    (await db.query("SELECT * FROM private_notes WHERE board_id=$1", [id])).rows
      .length,
    0,
  );
  assert.deepEqual(
    (await request(alice, `/boards/${id}`)).data.scene.elements.map(
      (i) => i.id,
    ),
    ["existing"],
  );
});

test('projection covers prototype-like frame keys without relying on a database emulator', () => {
 const b = {scene:{elements:[{id:'__proto__',type:'frame',x:0,y:0,width:500,height:400,text:'Secret'}],files:{}},privacy:{hidden:JSON.parse('{"__proto__":["__proto__"]}')}};
 const projected=projectBoard(b);assert.equal(projected.scene.elements.length,1);assert.equal(projected.scene.elements[0].text,'Verdeckter Bereich');
});
