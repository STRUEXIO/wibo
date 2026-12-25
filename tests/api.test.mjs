import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { openAssetStore } from "../server/asset-store.mjs";
import { newDb } from "pg-mem";
import WebSocket from "ws";
import pg from "pg";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { createApp } from "../server/app.mjs";
import {
  captureRecovery,
  readRecovery,
  writeRecovery,
  planRecovery,
  acknowledgeRecovery,
} from "../src/local-recovery.ts";
let runtime, db, base, cookie, team, board, guest;
let adminDb, testSchema, assetDirectory, assetStore;
const origin = "http://localhost:5173",
  key = "test-setup-key-with-enough-entropy";
const shape = (id, version = 1) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 10,
  width: 200,
  height: 160,
  text: "Hallo",
  color: "#fff0ab",
  index: id,
  version,
  versionNonce: 12,
  isDeleted: false,
});

async function request(path, method = "GET", body, opts = {}) {
  const res = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...opts,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, cookie: res.headers.get("set-cookie") };
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    testSchema = "wibo_test_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${testSchema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${testSchema}`,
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
  assetDirectory = await mkdtemp(path.join(tmpdir(), "wibo-api-assets-"));
  assetStore = await openAssetStore(assetDirectory);
  runtime = createApp(db, { origin, setupKey: key, assetStore });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  base = "http://127.0.0.1:" + runtime.server.address().port;
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (assetDirectory)
    await rm(assetDirectory, { recursive: true, force: true });
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${testSchema}" CASCADE`);
    await adminDb.end();
  }
});

test("setup is secret-protected, one-time; cookies are HttpOnly", async () => {
  assert.equal(
    (
      await request("/setup", "POST", {
        name: "Admin",
        email: "admin@example.org",
        password: "strong-password",
        key: "incorrect",
      })
    ).status,
    403,
  );
  const result = await request("/setup", "POST", {
    name: "Admin",
    email: "admin@example.org",
    password: "strong-password",
    key,
  });
  assert.equal(result.status, 200);
  assert.match(result.cookie, /HttpOnly/);
  cookie = result.cookie.split(";")[0];
  assert.equal(
    (
      await request("/setup", "POST", {
        name: "Admin",
        email: "admin@example.org",
        password: "strong-password",
        key,
      })
    ).status,
    409,
  );
  team = (await request("/teams")).data[0].id;
});
test("cross-origin writes are denied", async () => {
  assert.equal(
    (
      await request(
        "/teams",
        "POST",
        { name: "Bad" },
        { origin: "https://evil.test" },
      )
    ).status,
    403,
  );
});
test("boards persist and merge independent object edits", async () => {
  board = (
    await request("/teams/" + team + "/boards", "POST", { title: "Workshop" })
  ).data.id;
  assert.ok(board);
  assert.equal(
    (await request("/boards/" + board)).data.currentAccountId,
    (await request("/session")).data.user.id,
  );
  assert.equal(
    (
      await request("/boards/" + board + "/scene", "PUT", {
        elements: [shape("a")],
        files: {},
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/boards/" + board + "/scene", "PUT", {
        elements: [shape("b")],
        files: {},
      })
    ).status,
    200,
  );
  assert.equal(
    (await request("/boards/" + board)).data.scene.elements.length,
    2,
  );
});
test("rich text and rotation persist through the API and team templates", async () => {
  const source = (
    await request(`/teams/${team}/boards`, "POST", { title: "Styled source" })
  ).data.id;
  const object = {
    ...shape("styled"),
    rotation: 37.5,
    richText: [{ text: "Hal" }, { text: "lo", bold: true, color: "#aa0000" }],
  };
  assert.equal(
    (
      await request(`/boards/${source}/scene`, "PUT", {
        elements: [object],
        files: {},
      })
    ).status,
    200,
  );
  const read = (await request(`/boards/${source}`)).data.scene.elements[0];
  assert.equal(read.rotation, 37.5);
  assert.deepEqual(read.richText, object.richText);
  const invalid = { ...object, version: 2, richText: [{ text: "Mismatch" }] };
  assert.equal(
    (
      await request(`/boards/${source}/scene`, "PUT", {
        elements: [invalid],
        files: {},
      })
    ).status,
    400,
  );
  const template = await request(`/teams/${team}/templates`, "POST", {
    boardId: source,
    title: "Styled template",
    description: "",
  });
  assert.equal(template.status, 201);
  const created = await request(
    `/teams/${team}/templates/${template.data.id}/boards`,
    "POST",
    { title: "Styled copy" },
  );
  assert.equal(created.status, 201);
  const copy = (await request(`/boards/${created.data.id}`)).data.scene
    .elements[0];
  assert.notEqual(copy.id, object.id);
  assert.equal(copy.rotation, 37.5);
  assert.deepEqual(copy.richText, object.richText);
});
test("viewer guests cannot save; links do not grant team access", async () => {
  guest = (
    await request("/boards/" + board + "/invites", "POST", { role: "viewer" })
  ).data;
  const headers = { cookie: "", "x-guest-token": guest.token };
  assert.equal(
    (await request("/boards/" + board, "GET", undefined, headers)).data
      .currentAccountId,
    null,
  );
  assert.equal(
    (await request("/boards/" + board, "GET", undefined, headers)).status,
    200,
  );
  assert.equal(
    (
      await request(
        "/boards/" + board + "/scene",
        "PUT",
        { elements: [shape("x")] },
        headers,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request("/teams", "GET", undefined, headers)).status,
    401,
  );
  const other = (
    await request("/teams/" + team + "/boards", "POST", { title: "Private" })
  ).data;
  assert.equal(
    (await request("/boards/" + other.id, "GET", undefined, headers)).status,
    403,
  );
});

test("tab recovery roundtrips through the authorized API, keeps independent edits and rejects stale affected objects", async () => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", {
      title: "Recovery integration",
    })
  ).data.id;
  const first = { elements: [shape("recovery-a")], files: {} };
  assert.equal(
    (await request(`/boards/${target}/scene`, "PUT", first)).status,
    200,
  );
  const initial = (await request(`/boards/${target}`)).data;
  assert.ok(initial.currentAccountId);
  const local = {
    ...initial.scene.elements[0],
    text: "Lokaler Entwurf · Zürich 😀",
    version: 2,
    versionNonce: 4,
  };
  const journal = captureRecovery(
    undefined,
    initial.currentAccountId,
    target,
    initial.scene,
    [local],
  );
  const values = new Map();
  const storage = {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
  writeRecovery(storage, journal);
  assert.equal(
    (
      await request(`/boards/${target}/scene`, "PUT", {
        elements: [shape("independent")],
        files: {},
      })
    ).status,
    200,
  );
  const latest = (await request(`/boards/${target}`)).data;
  const loaded = readRecovery(storage, latest.currentAccountId, target);
  const changes = planRecovery(loaded, latest.scene);
  assert.equal(changes.length, 1);
  const result = await request(`/boards/${target}/scene`, "PUT", {
    elements: changes,
    files: {},
  });
  assert.equal(result.status, 200);
  assert.equal(
    result.data.elements.find((i) => i.id === "recovery-a").text,
    local.text,
  );
  // Saves reply with the sent objects only; other objects stay on the server.
  assert.deepEqual(
    result.data.elements.map((i) => i.id),
    ["recovery-a"],
  );
  assert.ok(
    (await request(`/boards/${target}`)).data.scene.elements.some(
      (i) => i.id === "independent",
    ),
  );
  assert.deepEqual(planRecovery(loaded, result.data), []);
  writeRecovery(storage, acknowledgeRecovery(loaded, result.data, result.data));
  assert.equal(
    readRecovery(storage, initial.currentAccountId, target),
    undefined,
  );
  const base = result.data.elements.find((i) => i.id === "recovery-a");
  const conflicted = captureRecovery(
    undefined,
    initial.currentAccountId,
    target,
    result.data,
    [{ ...base, text: "Alter Entwurf", version: 3, versionNonce: 2 }],
  );
  assert.equal(
    (
      await request(`/boards/${target}/scene`, "PUT", {
        elements: [
          {
            ...base,
            text: "Anderes Teammitglied",
            version: 3,
            versionNonce: 1,
          },
        ],
        files: {},
      })
    ).status,
    200,
  );
  const changed = (await request(`/boards/${target}`)).data;
  assert.throws(() => planRecovery(conflicted, changed.scene), /inzwischen/);
  assert.equal(
    changed.scene.elements.find((i) => i.id === "recovery-a").text,
    "Anderes Teammitglied",
  );
  assert.equal(conflicted.entries[0].after.text, "Alter Entwurf");
});
test("WebSocket delivers only changed objects and revoked guest sockets close", async (t) => {
  const headers = { cookie: "", "x-guest-token": guest.token },
    ticket = (
      await request("/boards/" + board + "/ticket", "POST", {}, headers)
    ).data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const event = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No scene received")), 3000);
    ws.on("message", (raw) => {
      const data = JSON.parse(raw);
      if (data.type === "scene") {
        clearTimeout(timeout);
        resolve(data);
      }
    });
  });
  await request("/boards/" + board + "/scene", "PUT", {
    elements: [shape("c")],
    files: {},
  });
  assert.deepEqual(
    (await event).scene.elements.map((item) => item.id),
    ["c"],
  );
  assert.equal(
    (await request("/boards/" + board)).data.scene.elements.length,
    3,
  );
  const close = new Promise((resolve) => ws.once("close", resolve));
  await request("/boards/" + board + "/invites/" + guest.id, "DELETE", {
    revision: guest.revision,
  });
  await close;
  assert.equal(
    (await request("/boards/" + board, "GET", undefined, headers)).status,
    403,
  );
});
test("live presence identifies peers, isolates boards and disappears on revocation", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Presence" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", {
      title: "Separate presence",
    })
  ).data.id;
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const sockets = [];
  t.after(() => sockets.forEach((s) => s.ws.terminate()));
  async function open(id, headers = {}) {
    const ticket = (await request(`/boards/${id}/ticket`, "POST", {}, headers))
      .data.ticket;
    const ws = new WebSocket(
      base.replace("http", "ws") + "/live?ticket=" + ticket,
      { origin },
    );
    const messages = [];
    ws.on("message", (raw) => messages.push(JSON.parse(raw)));
    const client = {
      ws,
      messages,
      wait(predicate, timeoutMs = 3000) {
        return new Promise((resolve, reject) => {
          const poll = setInterval(() => {
            const result = messages.find(predicate);
            if (result) {
              clearInterval(poll);
              clearTimeout(timeout);
              resolve(result);
            }
          }, 5);
          const timeout = setTimeout(() => {
            clearInterval(poll);
            reject(Error("Missing presence event"));
          }, timeoutMs);
        });
      },
    };
    sockets.push(client);
    client.id = (await client.wait((m) => m.type === "welcome")).id;
    return client;
  }
  const owner = await open(target),
    viewer = await open(target, { cookie: "", "x-guest-token": invite.token });
  const isolated = await open(other);
  const roster = await owner.wait(
    (m) => m.type === "presence" && m.count === 2,
  );
  assert.equal(roster.members.find((m) => m.id === owner.id).name, "Admin");
  assert.equal(roster.members.find((m) => m.id === viewer.id).role, "viewer");
  assert.match(roster.members.find((m) => m.id === viewer.id).name, /^Gast /);
  assert.deepEqual(
    Object.keys(roster.members[0]).sort(),
    [
      "id",
      "name",
      "color",
      "role",
      "cursor",
      "selection",
      "view",
      "invitation",
      "reaction",
      "hand",
    ].sort(),
  );
  viewer.ws.send(
    JSON.stringify({
      type: "presence",
      cursor: { x: -20, y: 180 },
      selection: ["a", "a"],
    }),
  );
  const moved = await owner.wait(
    (m) =>
      m.type === "presence" &&
      m.members.some((p) => p.id === viewer.id && p.cursor?.x === -20),
  );
  assert.deepEqual(moved.members.find((m) => m.id === viewer.id).selection, [
    "a",
  ]);
  const sendView = (client, view, x = 0) =>
    client.ws.send(
      JSON.stringify({
        type: "presence",
        cursor: { x, y: 0 },
        selection: [],
        view,
      }),
    );
  await t.test(
    "shared views and invitations require editing rights and keep server identity",
    async () => {
      const viewport = {
        kind: "canvas",
        x: -300,
        y: -200,
        width: 1200,
        height: 700,
      };
      sendView(owner, viewport);
      sendView(viewer, { kind: "frame", frameId: "viewer-forged-frame" }, -20);
      viewer.ws.send(JSON.stringify({ type: "invite-view" }));
      owner.ws.send(JSON.stringify({ type: "invite-view" }));
      const shared = await viewer.wait(
        (m) =>
          m.type === "presence" &&
          m.members.some((p) => p.id === owner.id && p.invitation),
      );
      const leader = shared.members.find((p) => p.id === owner.id),
        guestPeer = shared.members.find((p) => p.id === viewer.id);
      assert.deepEqual(leader.view, viewport);
      assert.equal(guestPeer.view, null);
      assert.equal(guestPeer.invitation, null);
      assert.match(leader.invitation.id, /^[a-f0-9-]{36}$/);
      assert.ok(leader.invitation.expires > Date.now());
      sendView(owner, viewport, 99);
      owner.ws.send(JSON.stringify({ type: "invite-view" }));
      const repeated = await viewer.wait(
        (m) =>
          m.type === "presence" &&
          m.members.some((p) => p.id === owner.id && p.cursor?.x === 99),
      );
      assert.equal(
        repeated.members.find((p) => p.id === owner.id).invitation.id,
        leader.invitation.id,
      );
    },
  );
  await t.test(
    "presentation frame changes broadcast and stopping clears the invitation",
    async () => {
      for (const frameId of ["first-slide", "second-slide"]) {
        sendView(owner, { kind: "frame", frameId });
        const slide = await viewer.wait(
          (m) =>
            m.type === "presence" &&
            m.members.some(
              (p) => p.id === owner.id && p.view?.frameId === frameId,
            ),
        );
        assert.equal(
          slide.members.find((p) => p.id === owner.id).view.kind,
          "frame",
        );
      }
      viewer.messages.length = 0;
      sendView(owner, null);
      const ended = await viewer.wait(
        (m) =>
          m.type === "presence" &&
          m.members.some((p) => p.id === owner.id && !p.view),
      );
      assert.equal(
        ended.members.find((p) => p.id === owner.id).invitation,
        null,
      );
      sendView(owner, { kind: "frame", frameId: "idle-slide" });
      await viewer.wait(
        (m) =>
          m.type === "presence" &&
          m.members.some((p) => p.view?.frameId === "idle-slide"),
      );
    },
  );
  await isolated.wait((m) => m.type === "presence");
  assert.ok(
    isolated.messages
      .filter((m) => m.type === "presence")
      .every((m) => m.members.length === 1 && m.members[0].id === isolated.id),
  );
  assert.equal(
    (
      await request(
        `/boards/${target}/scene`,
        "PUT",
        { elements: [shape("forbidden")], files: {} },
        { cookie: "", "x-guest-token": invite.token },
      )
    ).status,
    403,
  );
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements,
    [],
  );
  owner.messages.length = 0;
  const idle = await owner.wait(
    (m) =>
      m.type === "presence" &&
      m.members.some(
        (p) => p.id === viewer.id && p.cursor === null && !p.selection.length,
      ),
    16000,
  );
  assert.equal(idle.count, 2);
  await owner.wait(
    (m) => m.type === "presence" && m.members.every((p) => p.view === null),
    16000,
  );
  owner.messages.length = 0;
  const closed = new Promise((resolve) => viewer.ws.once("close", resolve));
  await request(`/boards/${target}/invites/${invite.id}`, "DELETE", {
    revision: invite.revision,
  });
  assert.equal(await closed, 1008);
  const remaining = await owner.wait(
    (m) => m.type === "presence" && m.count === 1,
  );
  assert.equal(remaining.members[0].id, owner.id);
  const fresh = await open(target);
  assert.notEqual(fresh.id, owner.id);
  const joined = await fresh.wait(
    (m) => m.type === "presence" && m.count === 2,
  );
  assert.equal(joined.members.find((m) => m.id === fresh.id).cursor, null);
  const invalidClose = new Promise((resolve) =>
    fresh.ws.once("close", resolve),
  );
  fresh.ws.send(
    JSON.stringify({
      type: "presence",
      name: "Spoofed owner",
      cursor: null,
      selection: [],
    }),
  );
  assert.equal(await invalidClose, 1008);
  const flooding = await open(target);
  const floodClose = new Promise((resolve) =>
    flooding.ws.once("close", resolve),
  );
  for (let i = 0; i < 35; i++)
    flooding.ws.send(
      JSON.stringify({ type: "presence", cursor: null, selection: [] }),
    );
  assert.equal(await floodClose, 1008);
});
test("shared timers enforce rights, broadcast server time and persist independently from scenes", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Workshop timer" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", { title: "Other timer" })
  ).data.id;
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  const initial = await request(`/boards/${target}/timer`);
  assert.equal(initial.data.timer.revision, 0);
  assert.equal(initial.data.timer.status, "idle");
  assert.equal(
    (await request(`/boards/${target}/timer`, "GET", undefined, { cookie: "" }))
      .status,
    403,
  );
  assert.equal(
    (await request(`/boards/${other}/timer`, "GET", undefined, headers)).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/boards/${target}/timer`,
        "PUT",
        { action: "start", seconds: 60, revision: 0 },
        headers,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(`/boards/${target}/timer`, "PUT", {
        action: "start",
        seconds: 1,
        revision: 0,
      })
    ).status,
    400,
  );
  const ticket = (
    await request(`/boards/${target}/ticket`, "POST", {}, headers)
  ).data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const broadcast = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No timer event")), 3000);
    ws.on("message", (raw) => {
      const message = JSON.parse(raw);
      if (message.type === "timer") {
        clearTimeout(timeout);
        resolve(message);
      }
    });
  });
  const started = await request(`/boards/${target}/timer`, "PUT", {
    action: "start",
    seconds: 60,
    revision: 0,
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.timer.updatedBy, "Admin");
  assert.ok(started.data.timer.endsAt - started.data.serverNow <= 60000);
  assert.deepEqual((await broadcast).timer, started.data.timer);
  const paused = await request(`/boards/${target}/timer`, "PUT", {
    action: "pause",
    revision: 1,
  });
  assert.equal(paused.data.timer.status, "paused");
  assert.ok(paused.data.timer.remainingMs <= 60000);
  assert.equal(
    (
      await request(`/boards/${target}/timer`, "PUT", {
        action: "resume",
        revision: 1,
      })
    ).status,
    409,
  );
  const extended = await request(`/boards/${target}/timer`, "PUT", {
    action: "extend",
    revision: 2,
  });
  assert.equal(
    extended.data.timer.remainingMs,
    paused.data.timer.remainingMs + 60000,
  );
  const resumed = await request(`/boards/${target}/timer`, "PUT", {
    action: "resume",
    revision: 3,
  });
  assert.equal(resumed.data.timer.status, "running");
  assert.deepEqual(
    (await request(`/boards/${target}/timer`, "GET", undefined, headers)).data
      .timer,
    resumed.data.timer,
  );
  assert.equal(
    (await request(`/boards/${other}/timer`)).data.timer.revision,
    0,
  );
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements,
    [],
  );
  // A fresh API process reads the same persisted deadline, without a timer in memory.
  const restarted = createApp(db, { origin, setupKey: key });
  await new Promise((resolve) =>
    restarted.server.listen(0, "127.0.0.1", resolve),
  );
  try {
    const result = await fetch(
      `http://127.0.0.1:${restarted.server.address().port}/api/boards/${target}/timer`,
      { headers: { cookie } },
    );
    assert.deepEqual((await result.json()).timer, resumed.data.timer);
  } finally {
    await restarted.close();
  }
  const reset = await request(`/boards/${target}/timer`, "PUT", {
    action: "reset",
    revision: 4,
  });
  assert.equal(reset.data.timer.status, "idle");
  assert.equal(reset.data.timer.remainingMs, 60000);
});
test(
  "simultaneous timer commands accept exactly one revision under PostgreSQL",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const target = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Concurrent timer",
      })
    ).data.id;
    const results = await Promise.all(
      [30, 60, 90, 120].map((seconds) =>
        request(`/boards/${target}/timer`, "PUT", {
          action: "start",
          seconds,
          revision: 0,
        }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 3);
    assert.deepEqual(
      (await request(`/boards/${target}/timer`)).data.timer,
      results.find((r) => r.status === 200).data.timer,
    );
  },
);
test("projects and board organization enforce team rights, preserve scenes and broadcast titles", async (t) => {
  const targetTeam = (await request("/teams", "POST", { name: "Organization" }))
    .data.id;
  const otherTeam = (
    await request("/teams", "POST", { name: "Organization other" })
  ).data.id;
  const input = {
    title: "Workshop",
    description: "Gemeinsam planen",
    color: "#c8eadb",
  };
  const saved = await request(`/teams/${targetTeam}/projects`, "POST", input);
  assert.equal(saved.status, 201);
  const project = saved.data;
  const foreign = (await request(`/teams/${otherTeam}/projects`, "POST", input))
    .data;
  assert.equal(
    (
      await request(`/teams/${targetTeam}/projects`, "POST", {
        ...input,
        title: " workshop ",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(`/teams/${targetTeam}/projects/${project.id}`, "PATCH", {
        ...input,
        color: "invalid",
        revision: 0,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(`/teams/${otherTeam}/projects/${project.id}`, "PATCH", {
        ...input,
        revision: 0,
      })
    ).status,
    404,
  );
  const renamed = await request(
    `/teams/${targetTeam}/projects/${project.id}`,
    "PATCH",
    { ...input, title: "Workshop 2026", revision: 0 },
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.revision, 1);
  assert.equal(
    (
      await request(`/teams/${targetTeam}/projects/${project.id}`, "PATCH", {
        ...input,
        revision: 0,
      })
    ).status,
    409,
  );
  const target = (
    await request(`/teams/${targetTeam}/boards`, "POST", {
      title: "Before",
      projectId: project.id,
    })
  ).data.id;
  assert.equal(
    (
      await request(`/teams/${targetTeam}/boards`, "POST", {
        title: "Foreign project",
        projectId: foreign.id,
      })
    ).status,
    422,
  );
  await request(`/boards/${target}/scene`, "PUT", {
    elements: [shape("organization-shape")],
    files: {},
  });
  const before = (await request(`/boards/${target}`)).data.scene;
  const guestInvite = (
    await request(`/boards/${target}/invites`, "POST", { role: "editor" })
  ).data.token;
  const guestHeaders = { cookie: "", "x-guest-token": guestInvite };
  assert.equal(
    (
      await request(
        `/teams/${targetTeam}/projects`,
        "GET",
        undefined,
        guestHeaders,
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request(
        `/teams/${targetTeam}/boards/${target}/organization`,
        "PUT",
        { title: "Denied", projectId: null, revision: 0 },
        guestHeaders,
      )
    ).status,
    401,
  );
  const ticket = (
    await request(`/boards/${target}/ticket`, "POST", {}, guestHeaders)
  ).data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const change = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No board metadata")), 3000);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "board-meta") {
        clearTimeout(timeout);
        resolve(m);
      }
    });
  });
  const edited = await request(
    `/teams/${targetTeam}/boards/${target}/organization`,
    "PUT",
    { title: "After", projectId: null, revision: 0 },
  );
  assert.equal(edited.status, 200);
  assert.deepEqual(await change, {
    type: "board-meta",
    title: "After",
    metadata_version: 1,
  });
  assert.deepEqual((await request(`/boards/${target}`)).data.scene, before);
  assert.equal(
    (await request(`/boards/${target}`, "GET", undefined, guestHeaders)).status,
    200,
  );
  const row = (await request(`/teams/${targetTeam}/boards`)).data.find(
    (b) => b.id === target,
  );
  assert.equal(row.project_id, null);
  assert.equal(row.metadata_version, 1);
  assert.equal(row.favorite, false);
  assert.equal(row.title, "After");
  assert.equal(
    (
      await request(
        `/teams/${targetTeam}/boards/${target}/organization`,
        "PUT",
        { title: "Stale", projectId: project.id, revision: 0 },
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        `/teams/${targetTeam}/boards/${target}/organization`,
        "PUT",
        { title: "Foreign", projectId: foreign.id, revision: 1 },
      )
    ).status,
    422,
  );
  assert.equal(
    (
      await request(
        `/teams/${otherTeam}/boards/${target}/organization`,
        "PUT",
        { title: "Wrong team", projectId: null, revision: 1 },
      )
    ).status,
    404,
  );
  assert.equal(
    (await request(`/boards/${target}`, "PATCH", { title: "Legacy rename" }))
      .status,
    200,
  );
  assert.equal((await request(`/boards/${target}`)).data.metadata_version, 2);
  assert.equal(
    (
      await request(
        `/teams/${targetTeam}/boards/${target}/organization`,
        "PUT",
        { title: "Stale after legacy", projectId: null, revision: 1 },
      )
    ).status,
    409,
  );
});

test("favorites are personal, idempotent and available to viewers without organization write rights", async () => {
  const teamId = (
    await request("/teams", "POST", { name: "Personal favorites" })
  ).data.id;
  const target = (
    await request(`/teams/${teamId}/boards`, "POST", { title: "Favorite" })
  ).data.id;
  await request("/users", "POST", {
    name: "Favorite viewer",
    email: "favorite-viewer@example.org",
    password: "favorite-viewer-password",
  });
  const login = await request("/login", "POST", {
    email: "favorite-viewer@example.org",
    password: "favorite-viewer-password",
  });
  const viewer = { cookie: login.cookie.split(";")[0] };
  const path = `/teams/${teamId}/boards/${target}/favorite`;
  assert.equal(
    (await request(path, "PUT", { favorite: true }, viewer)).status,
    403,
  );
  await request(`/teams/${teamId}/members`, "POST", {
    email: "favorite-viewer@example.org",
    role: "viewer",
  });
  assert.equal(
    (await request(`/teams/${teamId}/projects`, "GET", undefined, viewer))
      .status,
    200,
  );
  assert.equal(
    (
      await request(
        `/teams/${teamId}/projects`,
        "POST",
        { title: "Denied", description: "", color: "#c8eadb" },
        viewer,
      )
    ).status,
    403,
  );
  const project = (
    await request(`/teams/${teamId}/projects`, "POST", {
      title: "Visible",
      description: "",
      color: "#c8eadb",
    })
  ).data;
  assert.equal(
    (
      await request(
        `/teams/${teamId}/projects/${project.id}`,
        "PATCH",
        { ...project, title: "Denied" },
        viewer,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/teams/${teamId}/boards/${target}/organization`,
        "PUT",
        { title: "Denied", projectId: project.id, revision: 0 },
        viewer,
      )
    ).status,
    403,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await request(path, "PUT", { favorite: true }, viewer)).status,
      200,
    );
  assert.equal(
    (await request(`/teams/${teamId}/boards`, "GET", undefined, viewer)).data[0]
      .favorite,
    true,
  );
  assert.equal(
    (await request(`/teams/${teamId}/boards`)).data[0].favorite,
    false,
  );
  assert.equal((await request(`/boards/${target}`)).data.metadata_version, 0);
  assert.equal(
    (await request(path, "PUT", { favorite: true, user_id: "victim" }, viewer))
      .status,
    400,
  );
  assert.equal(
    (
      await request(`/teams/${team}/boards/${target}/favorite`, "PUT", {
        favorite: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (await request(path, "PUT", { favorite: false }, viewer)).status,
    200,
  );
  assert.equal(
    (await request(`/teams/${teamId}/boards`, "GET", undefined, viewer)).data[0]
      .favorite,
    false,
  );
  await request(path, "PUT", { favorite: true }, viewer);
  const user = (await request("/users")).data.find(
    (u) => u.email === "favorite-viewer@example.org",
  );
  const membership = (await request(`/teams/${teamId}/members`)).data.find(
    (m) => m.id === user.id,
  );
  await request(`/teams/${teamId}/members/${user.id}`, "DELETE", {
    revision: membership.revision,
  });
  assert.equal(
    (await request(`/teams/${teamId}/boards`, "GET", undefined, viewer)).status,
    403,
  );
  assert.equal(
    (await request(path, "PUT", { favorite: false }, viewer)).status,
    403,
  );
});

test(
  "concurrent board metadata writes accept one revision without modifying scene content",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const teamId = (
      await request("/teams", "POST", { name: "Concurrent organization" })
    ).data.id;
    const target = (
      await request(`/teams/${teamId}/boards`, "POST", { title: "Before" })
    ).data.id;
    await request(`/boards/${target}/scene`, "PUT", {
      elements: [shape("retained")],
      files: {},
    });
    const replies = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        request(`/teams/${teamId}/boards/${target}/organization`, "PUT", {
          title: `Title ${i}`,
          projectId: null,
          revision: 0,
        }),
      ),
    );
    assert.equal(replies.filter((r) => r.status === 200).length, 1);
    assert.equal(replies.filter((r) => r.status === 409).length, 3);
    const latest = (await request(`/boards/${target}`)).data;
    assert.equal(latest.metadata_version, 1);
    assert.equal(latest.scene.elements[0].id, "retained");
    const same = { title: "Unique", description: "", color: "#c8eadb" };
    const projects = await Promise.all([
      request(`/teams/${teamId}/projects`, "POST", same),
      request(`/teams/${teamId}/projects`, "POST", same),
    ]);
    assert.deepEqual(projects.map((r) => r.status).sort(), [201, 409]);
  },
);

test("templates isolate teams, reject guests and viewers, and create independent starter boards", async () => {
  const path = `/teams/${team}/templates`;
  const list = await request(path);
  assert.equal(list.status, 200);
  assert.equal(list.data.filter((t) => t.builtin).length, 26);
  assert.ok(
    list.data
      .filter((t) => t.builtin)
      .every((t) => t.category && t.category !== "custom"),
  );
  const preset = list.data[0],
    key = encodeURIComponent(preset.id);
  const other = (await request("/teams", "POST", { name: "Template boundary" }))
    .data.id;
  await request("/users", "POST", {
    name: "Template viewer",
    email: "templates@example.org",
    password: "templates-password",
  });
  const login = await request("/login", "POST", {
    email: "templates@example.org",
    password: "templates-password",
  });
  const viewer = { cookie: login.cookie.split(";")[0] };
  assert.equal((await request(path, "GET", undefined, viewer)).status, 403);
  await request(`/teams/${team}/members`, "POST", {
    email: "templates@example.org",
    role: "viewer",
  });
  assert.equal((await request(path, "GET", undefined, viewer)).status, 200);
  assert.equal(
    (await request(`${path}/${key}`, "GET", undefined, viewer)).status,
    200,
  );
  assert.equal(
    (
      await request(
        `${path}/${key}/boards`,
        "POST",
        { title: "Denied" },
        viewer,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        path,
        "POST",
        { boardId: board, title: "Denied", description: "" },
        viewer,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(`${path}/${key}`, "PATCH", { archived: true }, viewer))
      .status,
    403,
  );
  assert.equal(
    (
      await request(path, "GET", undefined, {
        cookie: "",
        "x-guest-token": guest,
      })
    ).status,
    401,
  );
  assert.equal(
    (await request(`/teams/${other}/templates`, "GET", undefined, viewer))
      .status,
    403,
  );
  assert.equal(
    (await request(`${path}/${key}`, "PATCH", { archived: true })).status,
    422,
  );
  const created = await request(`${path}/${key}/boards`, "POST", {
    title: "Retro from starter",
  });
  assert.equal(created.status, 201);
  const createdAgain = await request(`${path}/${key}/boards`, "POST", {
    title: "Another Retro",
  });
  const scene = (await request(`/boards/${created.data.id}`)).data.scene;
  const second = (await request(`/boards/${createdAgain.data.id}`)).data.scene;
  assert.equal(scene.elements.length, preset.objectCount);
  assert.ok(
    scene.elements.every((i) => !second.elements.some((j) => j.id === i.id)),
  );
  assert.equal(
    (await request(`/boards/${created.data.id}/files`)).data.length,
    0,
  );
});

test("custom template snapshots preserve image bytes, locks and groups independently of the source", async (t) => {
  const source = (
    await request(`/teams/${team}/boards`, "POST", { title: "Template source" })
  ).data.id;
  const png = (
    await sharp({
      create: { width: 30, height: 20, channels: 3, background: "#246bce" },
    })
      .png()
      .toBuffer()
  ).toString("base64");
  const asset = (
    await request(`/boards/${source}/images`, "POST", {
      name: "source.png",
      data: png,
    })
  ).data;
  const objects = [
    { ...shape("protected"), lock: "all", groupPath: ["outer", "inner"] },
    { ...shape("move-only"), lock: "position", groupPath: ["outer"] },
    { ...shape("picture"), type: "image", assetId: asset.id },
    { ...shape("deleted"), isDeleted: true },
  ];
  await request(`/boards/${source}/scene`, "PUT", {
    elements: objects,
    files: {},
  });
  await request(`/boards/${source}/files`, "POST", {
    name: "not-in-template.txt",
    data: Buffer.from("Private workshop notes").toString("base64"),
  });
  await request(`/boards/${source}/comments`, "POST", {
    action: "create",
    id: randomUUID(),
    objectId: null,
    body: "Discussion not copied",
  });
  const path = `/teams/${team}/templates`,
    saved = await request(path, "POST", {
      boardId: source,
      title: "Reusable workshop",
      description: "A frozen snapshot",
    });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.objectCount, 3);
  assert.equal(saved.data.imageCount, 1);
  const key = saved.data.id;
  assert.equal((await request(`${path}/${key}`)).data.scene.elements.length, 3);
  const other = (
    await request("/teams", "POST", { name: "Other template team" })
  ).data.id;
  assert.equal((await request(`/teams/${other}/templates/${key}`)).status, 404);
  assert.equal(
    (await request(`/teams/${other}/templates/${key}/images/${asset.id}`))
      .status,
    404,
  );
  assert.equal(
    (
      await request(`/teams/${other}/templates/${key}/boards`, "POST", {
        title: "Denied",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(`/teams/${other}/templates`, "POST", {
        boardId: source,
        title: "Denied",
        description: "",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(`/teams/${other}/templates/${key}`, "PATCH", {
        archived: true,
      })
    ).status,
    404,
  );
  const original = await fetch(
    base + `/api/boards/${source}/images/${asset.id}`,
    { headers: { cookie } },
  );
  const bytes = Buffer.from(await original.arrayBuffer());
  // Simulate source asset loss after the snapshot; its independent asset must still work.
  await db.query("DELETE FROM attachments WHERE id=$1", [asset.id]);
  const make = await request(`${path}/${key}/boards`, "POST", {
    title: "From custom template",
  });
  assert.equal(make.status, 201);
  const result = (await request(`/boards/${make.data.id}`)).data.scene.elements;
  const locked = result.find((i) => i.lock === "all"),
    movable = result.find((i) => i.lock === "position"),
    image = result.find((i) => i.type === "image");
  assert.equal(locked.lock, "all");
  assert.equal(movable.lock, "position");
  assert.equal(locked.groupPath[0], movable.groupPath[0]);
  assert.notEqual(locked.groupPath[0], "outer");
  assert.notEqual(image.assetId, asset.id);
  assert.equal(result.length, 3);
  assert.equal((await request(`/boards/${make.data.id}/files`)).data.length, 1);
  assert.equal(
    (await request(`/boards/${make.data.id}/comments`)).data.threads.length,
    0,
  );
  assert.equal(
    (await request(`/boards/${make.data.id}/voting`)).data.round,
    null,
  );
  assert.equal(
    (await request(`/boards/${make.data.id}/timer`)).data.timer.status,
    "idle",
  );
  await t.test(
    "template and instantiated images retain exact bytes under PostgreSQL",
    { skip: !process.env.WIBO_TEST_DATABASE_URL },
    async () => {
      for (const url of [
        `/api/boards/${make.data.id}/images/${image.assetId}`,
        `/api${path}/${key}/images/${asset.id}`,
      ]) {
        const response = await fetch(base + url, { headers: { cookie } });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "image/webp");
        const copy = Buffer.from(await response.arrayBuffer());
        assert.deepEqual(copy, bytes);
        assert.equal((await sharp(copy).metadata()).width, 30);
      }
    },
  );
  assert.equal(
    (await request(`${path}/${key}`, "PATCH", { archived: true })).status,
    200,
  );
  assert.equal(
    (await request(`${path}/${key}/boards`, "POST", { title: "Archived" }))
      .status,
    409,
  );
  assert.equal(
    (await request(path)).data.find((t) => t.id === key).archived,
    true,
  );
  assert.equal(
    (await request(`${path}/${key}`, "PATCH", { archived: false })).status,
    200,
  );
  assert.equal(
    (await request(`${path}/${key}/boards`, "POST", { title: "Restored" }))
      .status,
    201,
  );
  const before = (await request(`/teams/${team}/boards`)).data.length;
  await db.query("DELETE FROM template_assets WHERE template_id=$1", [key]);
  assert.equal(
    (await request(`${path}/${key}/boards`, "POST", { title: "Missing image" }))
      .status,
    409,
  );
  assert.equal((await request(`/teams/${team}/boards`)).data.length, before);
  const beforeTemplates = (await request(path)).data.length;
  assert.equal(
    (
      await request(path, "POST", {
        boardId: source,
        title: "Missing source image",
        description: "",
      })
    ).status,
    409,
  );
  assert.equal((await request(path)).data.length, beforeTemplates);
});

test("voting keeps ballots private, enforces roles and streams invalidations without choices", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Voting" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", { title: "Other voting" })
  ).data.id;
  const objects = [{ ...shape("vote-a"), lock: "all" }, shape("vote-b")];
  await request(`/boards/${target}/scene`, "PUT", {
    elements: objects,
    files: {},
  });
  const viewerToken = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data.token;
  const editorToken = (
    await request(`/boards/${target}/invites`, "POST", { role: "editor" })
  ).data.token;
  const viewer = { cookie: "", "x-guest-token": viewerToken },
    editor = { cookie: "", "x-guest-token": editorToken };
  const first = await request(
    `/boards/${target}/voting`,
    "GET",
    undefined,
    editor,
  );
  assert.match(first.cookie, /HttpOnly/i);
  assert.match(first.cookie, /SameSite=Strict/i);
  editor.cookie = first.cookie.split(";")[0];
  const start = {
    action: "start",
    id: randomUUID(),
    revision: 0,
    title: "Priorisieren",
    budget: 3,
    perObject: 2,
    targets: objects.map((o) => o.id),
  };
  assert.equal(
    (
      await request(`/boards/${target}/voting`, "GET", undefined, {
        cookie: "",
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${other}/voting`, "GET", undefined, editor)).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${target}/voting`, "POST", start, viewer)).status,
    403,
  );
  assert.equal(
    (
      await request(`/boards/${target}/voting`, "POST", {
        ...start,
        actor: "spoof",
      })
    ).status,
    400,
  );
  assert.equal(
    (await request(`/boards/${other}/voting`, "POST", start)).status,
    409,
  );
  assert.equal(
    (await request(`/boards/${target}/voting`, "POST", start)).status,
    200,
  );
  const ticket = (await request(`/boards/${target}/ticket`, "POST", {}, viewer))
    .data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const streamed = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No voting event")), 3000);
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.type === "voting") {
        clearTimeout(timeout);
        resolve(m);
      }
    });
  });
  const ballot = {
    action: "ballot",
    roundId: start.id,
    version: 0,
    allocations: [{ objectId: "vote-a", count: 2 }],
  };
  const voted = await request(`/boards/${target}/voting`, "POST", ballot);
  assert.equal(voted.status, 200);
  assert.deepEqual(await streamed, { type: "voting", revision: 2 });
  assert.equal(
    (await request(`/boards/${target}/voting`, "POST", ballot)).data.revision,
    2,
  );
  const guestView = (
    await request(`/boards/${target}/voting`, "GET", undefined, editor)
  ).data;
  assert.equal(guestView.round.results, null);
  assert.deepEqual(guestView.round.mine.allocations, []);
  assert.equal("ballots" in guestView.round, false);
  assert.equal(
    (await request(`/boards/${target}/voting`, "POST", ballot, viewer)).status,
    403,
  );
  const guestVote = await request(
    `/boards/${target}/voting`,
    "POST",
    { ...ballot, allocations: [{ objectId: "vote-b", count: 1 }] },
    editor,
  );
  assert.equal(guestVote.status, 200);
  assert.deepEqual(
    (await request(`/boards/${target}/voting`, "GET", undefined, editor)).data
      .round.mine.allocations,
    [{ objectId: "vote-b", count: 1 }],
  );
  assert.equal(
    (
      await request(`/boards/${target}/voting`, "POST", {
        ...ballot,
        allocations: [{ objectId: "vote-b", count: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(`/boards/${target}/voting`, "POST", {
        ...ballot,
        version: 1,
        allocations: [
          { objectId: "vote-a", count: 2 },
          { objectId: "vote-b", count: 2 },
        ],
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await request(
        `/boards/${target}/voting`,
        "POST",
        { action: "close", roundId: start.id },
        viewer,
      )
    ).status,
    403,
  );
  const closed = (
    await request(`/boards/${target}/voting`, "POST", {
      action: "close",
      roundId: start.id,
    })
  ).data;
  assert.equal(closed.round.participants, 2);
  assert.deepEqual(
    closed.round.results.map((r) => r.count),
    [2, 1],
  );
  assert.deepEqual(
    (await request(`/boards/${target}/voting`, "GET", undefined, viewer)).data
      .round.results,
    closed.round.results,
  );
  assert.equal(
    (
      await request(`/boards/${target}/voting`, "POST", {
        ...ballot,
        version: 1,
        allocations: [],
      })
    ).status,
    409,
  );
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements.map((o) => [
      o.id,
      o.text,
      o.x,
      o.y,
    ]),
    objects.map((o) => [o.id, o.text, o.x, o.y]),
  );
  const next = await request(`/boards/${target}/voting`, "POST", {
    ...start,
    id: randomUUID(),
    revision: closed.revision,
  });
  assert.equal(next.status, 200);
  assert.deepEqual(next.data.history[0].results, closed.round.results);
  assert.equal(JSON.stringify(next.data).includes("guest:"), false);
  assert.equal((await request(`/boards/${other}/voting`)).data.round, null);
  const stored = (
    await db.query("SELECT state FROM board_voting WHERE board_id=$1", [target])
  ).rows[0].state;
  assert.equal(stored.round.id, next.data.round.id);
  assert.equal(stored.history.length, 1);
});

test(
  "parallel ballots preserve different voters and reject stale changes from the same account",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const target = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Concurrent votes",
      })
    ).data.id;
    await request(`/boards/${target}/scene`, "PUT", {
      elements: [shape("a"), shape("b")],
      files: {},
    });
    const invite = (
      await request(`/boards/${target}/invites`, "POST", { role: "editor" })
    ).data.token;
    const guests = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const headers = { cookie: "", "x-guest-token": invite };
        const res = await request(
          `/boards/${target}/voting`,
          "GET",
          undefined,
          headers,
        );
        return { ...headers, cookie: res.cookie.split(";")[0] };
      }),
    );
    const roundId = randomUUID();
    await request(`/boards/${target}/voting`, "POST", {
      action: "start",
      id: roundId,
      revision: 0,
      title: "Parallel",
      budget: 3,
      perObject: 2,
      targets: ["a", "b"],
    });
    const command = {
      action: "ballot",
      roundId,
      version: 0,
      allocations: [{ objectId: "a", count: 1 }],
    };
    const replies = await Promise.all(
      guests.map((g) =>
        request(`/boards/${target}/voting`, "POST", command, g),
      ),
    );
    assert.ok(replies.every((r) => r.status === 200));
    const same = await Promise.all([
      request(`/boards/${target}/voting`, "POST", command),
      request(`/boards/${target}/voting`, "POST", {
        ...command,
        allocations: [{ objectId: "a", count: 2 }],
      }),
    ]);
    assert.deepEqual(same.map((r) => r.status).sort(), [200, 409]);
    const ended = (
      await request(`/boards/${target}/voting`, "POST", {
        action: "close",
        roundId,
      })
    ).data;
    assert.equal(ended.round.participants, 7);
    assert.ok([7, 8].includes(ended.round.results[0].count));
  },
);

test("comments enforce board roles, stream replies, persist and survive deleted objects", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Comments" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", { title: "Other comments" })
  ).data.id;
  const object = { ...shape("comment-object"), lock: "all" };
  await request(`/boards/${target}/scene`, "PUT", {
    elements: [object],
    files: {},
  });
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const viewer = { cookie: "", "x-guest-token": invite.token };
  const command = {
    action: "create",
    id: randomUUID(),
    objectId: object.id,
    body: "Bitte prüfen",
  };
  for (const missing of [
    {
      action: "reply",
      threadId: randomUUID(),
      id: randomUUID(),
      body: "Antwort",
    },
    { action: "resolve", threadId: randomUUID(), version: 1, resolved: true },
  ]) {
    const result = await request(`/boards/${target}/comments`, "POST", missing);
    assert.equal(result.status, 404);
    assert.equal(result.data.error, "Diskussion nicht gefunden.");
  }
  assert.equal(
    (
      await request(`/boards/${target}/comments`, "GET", undefined, {
        cookie: "",
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${other}/comments`, "GET", undefined, viewer))
      .status,
    403,
  );
  assert.equal(
    (await request(`/boards/${target}/comments`, "POST", command, viewer))
      .status,
    403,
  );
  assert.equal(
    (await request(`/boards/${other}/comments`, "POST", command)).status,
    409,
  );
  assert.equal(
    (
      await request(`/boards/${target}/comments`, "POST", {
        ...command,
        author: "Fake",
      })
    ).status,
    400,
  );
  const ticket = (await request(`/boards/${target}/ticket`, "POST", {}, viewer))
    .data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const streamed = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No comments event")), 3000);
    ws.on("message", (raw) => {
      const message = JSON.parse(raw);
      if (message.type === "comments") {
        clearTimeout(timeout);
        resolve(message.comments);
      }
    });
  });
  const created = await request(`/boards/${target}/comments`, "POST", command);
  assert.equal(created.status, 200);
  assert.deepEqual(await streamed, created.data);
  assert.equal(created.data.threads[0].messages[0].author, "Admin");
  assert.deepEqual(
    (await request(`/boards/${target}/comments`, "POST", command)).data,
    created.data,
  );
  const replied = await request(`/boards/${target}/comments`, "POST", {
    action: "reply",
    threadId: command.id,
    id: randomUUID(),
    body: "Antwort",
  });
  assert.equal(replied.data.threads[0].messages.length, 2);
  assert.equal(
    (
      await request(`/boards/${target}/comments`, "POST", {
        action: "resolve",
        threadId: command.id,
        version: 1,
        resolved: true,
      })
    ).status,
    409,
  );
  const resolved = await request(`/boards/${target}/comments`, "POST", {
    action: "resolve",
    threadId: command.id,
    version: 2,
    resolved: true,
  });
  assert.equal(resolved.data.threads[0].resolved, true);
  assert.deepEqual(
    (await request(`/boards/${target}/comments`, "GET", undefined, viewer))
      .data,
    resolved.data,
  );
  // Unlock then delete the target; the independent discussion remains available.
  await request(`/boards/${target}/scene`, "PUT", {
    elements: [{ ...object, version: 2, lock: "none" }],
    files: {},
  });
  await request(`/boards/${target}/scene`, "PUT", {
    elements: [{ ...object, version: 3, lock: "none", isDeleted: true }],
    files: {},
  });
  const reopened = await request(`/boards/${target}/comments`, "POST", {
    action: "resolve",
    threadId: command.id,
    version: 3,
    resolved: false,
  });
  assert.equal(reopened.data.threads[0].messages.length, 2);
  assert.deepEqual(
    (await request(`/boards/${other}/comments`)).data.threads,
    [],
  );
});
test(
  "parallel comment replies all persist under PostgreSQL",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const target = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Concurrent comments",
      })
    ).data.id;
    const threadId = randomUUID();
    await request(`/boards/${target}/comments`, "POST", {
      action: "create",
      id: threadId,
      objectId: null,
      body: "Start",
    });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, n) =>
        request(`/boards/${target}/comments`, "POST", {
          action: "reply",
          threadId,
          id: randomUUID(),
          body: `Antwort ${n}`,
        }),
      ),
    );
    assert.ok(results.every((r) => r.status === 200));
    const saved = (await request(`/boards/${target}/comments`)).data;
    assert.equal(saved.revision, 7);
    assert.equal(saved.threads[0].version, 7);
    assert.equal(new Set(saved.threads[0].messages.map((m) => m.body)).size, 7);
  },
);
test("attachments round trip and require board access", async () => {
  const result = await request("/boards/" + board + "/files", "POST", {
    name: "notes.txt",
    data: Buffer.from("Notizen").toString("base64"),
  });
  assert.equal(result.status, 201);
  assert.equal(
    (await request("/boards/" + board + "/files/" + result.data.id)).data,
    "Notizen",
  );
  assert.equal(
    (
      await request(
        "/boards/" + board + "/files/" + result.data.id,
        "GET",
        undefined,
        { cookie: "" },
      )
    ).status,
    403,
  );
  await request("/boards/" + board + "/files/" + result.data.id, "DELETE");
  assert.equal((await request("/boards/" + board + "/files")).data.length, 0);
});
test("users have no access until assigned; viewer membership enforces read-only", async () => {
  const ownerCookie = cookie;
  await request("/users", "POST", {
    name: "Member",
    email: "member@example.org",
    password: "member-password",
  });
  cookie = (
    await request("/login", "POST", {
      email: "member@example.org",
      password: "member-password",
    })
  ).cookie.split(";")[0];
  assert.equal((await request("/boards/" + board)).status, 403);
  assert.equal((await request("/users")).status, 403);
  const memberCookie = cookie;
  cookie = ownerCookie;
  await request("/teams/" + team + "/members", "POST", {
    email: "member@example.org",
    role: "viewer",
  });
  cookie = memberCookie;
  assert.equal((await request("/boards/" + board)).status, 200);
  assert.equal(
    (await request("/boards/" + board + "/scene", "PUT", { elements: [] }))
      .status,
    403,
  );
  await request("/logout", "POST", {});
  assert.equal((await request("/teams")).status, 401);
  cookie = ownerCookie;
});

test(
  "parallel writes to distinct objects persist under a real row lock",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const created = await request("/teams/" + team + "/boards", "POST", {
      title: "Parallel writes",
    });
    const id = created.data.id;
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        request("/boards/" + id + "/scene", "PUT", {
          elements: [shape("parallel-" + i)],
          files: {},
        }),
      ),
    );
    for (const result of results) assert.equal(result.status, 200);
    assert.equal(
      (await request("/boards/" + id)).data.scene.elements.length,
      12,
    );
  },
);

test("locks are enforced by the API and explicit unlock restores editing", async () => {
  const target = (
    await request("/teams/" + team + "/boards", "POST", { title: "Locks" })
  ).data.id;
  let element = {
    ...shape("locked"),
    lock: "all",
    groupPath: ["outer", "inner"],
    z: 5,
  };
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [element],
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [{ ...element, version: 2, x: 200 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (await request("/boards/" + target)).data.scene.elements[0].x,
    10,
  );
  element = { ...element, version: 2, lock: "position" };
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [element],
      })
    ).status,
    200,
  );
  element = { ...element, version: 3, x: 200 };
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [element],
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [{ ...element, version: 4, text: "Forbidden" }],
      })
    ).status,
    409,
  );
  element = { ...element, version: 4, lock: "none" };
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [element],
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/boards/" + target + "/scene", "PUT", {
        elements: [{ ...element, version: 5, text: "Allowed" }],
      })
    ).status,
    200,
  );
  const saved = (await request("/boards/" + target)).data.scene.elements[0];
  assert.equal(saved.text, "Allowed");
  assert.deepEqual(saved.groupPath, ["outer", "inner"]);
  assert.equal(saved.z, 5);
});

test("drawings and endpoint bindings survive a database round trip", async () => {
  const id = (
    await request("/teams/" + team + "/boards", "POST", { title: "Diagram" })
  ).data.id;
  const a = { ...shape("source"), type: "box" },
    b = { ...shape("target"), type: "diamond", x: 400 };
  const arrow = {
    ...shape("connection"),
    type: "arrow",
    routing: "orthogonal",
    points: [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ],
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
    stroke: "#34564c",
  };
  const pen = {
    ...shape("drawing"),
    type: "pen",
    points: [
      { x: 0, y: 0 },
      { x: 0.5, y: 1 },
      { x: 1, y: 0.3 },
    ],
  };
  assert.equal(
    (
      await request("/boards/" + id + "/scene", "PUT", {
        elements: [a, b, arrow, pen],
      })
    ).status,
    200,
  );
  const saved = (await request("/boards/" + id)).data.scene.elements;
  assert.equal(saved.find((i) => i.id === "connection").routing, "orthogonal");
  assert.deepEqual(
    saved.find((i) => i.id === "connection").endBinding,
    arrow.endBinding,
  );
  assert.deepEqual(saved.find((i) => i.id === "drawing").points, pen.points);
});

test("frame agenda order persists and locked order changes are rejected", async () => {
  const id = (
    await request("/teams/" + team + "/boards", "POST", { title: "Agenda" })
  ).data.id;
  const a = { ...shape("agenda-a"), type: "frame", frameOrder: 1 },
    b = {
      ...shape("agenda-b"),
      type: "frame",
      frameOrder: 0,
      lock: "position",
    };
  assert.equal(
    (await request("/boards/" + id + "/scene", "PUT", { elements: [a, b] }))
      .status,
    200,
  );
  const saved = (await request("/boards/" + id)).data.scene.elements;
  assert.equal(saved.find((i) => i.id === a.id).frameOrder, 1);
  assert.equal(saved.find((i) => i.id === b.id).frameOrder, 0);
  assert.equal(
    (
      await request("/boards/" + id + "/scene", "PUT", {
        elements: [{ ...b, version: 2, frameOrder: 1 }],
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/boards/" + id + "/scene", "PUT", {
        elements: [{ ...shape("not-frame"), frameOrder: 0 }],
      })
    ).status,
    400,
  );
});

test("named frames persist with contents; deleting only the frame preserves them", async () => {
  const id = (
    await request("/teams/" + team + "/boards", "POST", { title: "Frames" })
  ).data.id;
  const frame = {
      ...shape("frame"),
      type: "frame",
      text: "Workshop",
      width: 800,
      height: 600,
      z: -1,
    },
    item = { ...shape("content"), x: 80, y: 100 };
  assert.equal(
    (
      await request("/boards/" + id + "/scene", "PUT", {
        elements: [frame, item],
      })
    ).status,
    200,
  );
  let saved = (await request("/boards/" + id)).data.scene.elements;
  assert.equal(saved.find((i) => i.id === frame.id).text, "Workshop");
  assert.equal(
    (
      await request("/boards/" + id + "/scene", "PUT", {
        elements: [{ ...frame, version: 2, isDeleted: true }],
      })
    ).status,
    200,
  );
  saved = (await request("/boards/" + id)).data.scene.elements;
  assert.equal(saved.find((i) => i.id === item.id).isDeleted, false);
});

test("board images enforce access, persist references and protect assets required by undo", async (t) => {
  const target = (
    await request("/teams/" + team + "/boards", "POST", { title: "Images" })
  ).data.id;
  const data = (
    await sharp({
      create: { width: 80, height: 40, channels: 3, background: "green" },
    })
      .png()
      .toBuffer()
  ).toString("base64");
  const result = await request("/boards/" + target + "/images", "POST", {
    name: "diagram.png",
    data,
  });
  assert.equal(result.status, 201);
  const asset = result.data;
  assert.equal(asset.width, 80);
  assert.equal(asset.height, 40);
  assert.equal(asset.name, "diagram.webp");
  const url = base + "/api/boards/" + target + "/images/" + asset.id;
  const res = await fetch(url, { headers: { cookie } });
  assert.equal(res.headers.get("content-type"), "image/webp");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const bytes = Buffer.from(await res.arrayBuffer());
  // pg-mem's adapter coerces bytea through UTF-8; it cannot verify arbitrary binary storage.
  await t.test(
    "binary image bytes survive PostgreSQL",
    { skip: !process.env.WIBO_TEST_DATABASE_URL },
    async () => {
      assert.equal((await sharp(bytes).metadata()).width, 80);
    },
  );
  assert.equal((await fetch(url)).status, 403);
  assert.equal(
    (await request("/boards/" + board + "/images/" + asset.id)).status,
    404,
  );
  const item = { ...shape("board-image"), type: "image", assetId: asset.id };
  assert.equal(
    (await request("/boards/" + board + "/scene", "PUT", { elements: [item] }))
      .status,
    422,
  );
  assert.equal(
    (await request("/boards/" + target + "/scene", "PUT", { elements: [item] }))
      .status,
    200,
  );
  assert.equal(
    (await request("/boards/" + target)).data.scene.elements[0].assetId,
    asset.id,
  );
  assert.equal(
    (await request("/boards/" + target + "/files", "GET")).data[0].media_type,
    "image/webp",
  );
  assert.equal(
    (await request("/boards/" + target + "/files/" + asset.id, "DELETE"))
      .status,
    409,
  );
  await request("/boards/" + target + "/scene", "PUT", {
    elements: [{ ...item, version: 2, isDeleted: true }],
  });
  assert.equal(
    (await request("/boards/" + target + "/files/" + asset.id, "DELETE"))
      .status,
    409,
  );
  const invite = (
    await request("/boards/" + target + "/invites", "POST", { role: "viewer" })
  ).data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  assert.equal((await fetch(url, { headers })).status, 200);
  assert.equal(
    (
      await request(
        "/boards/" + target + "/images",
        "POST",
        { name: "no.png", data },
        headers,
      )
    ).status,
    403,
  );
  await request("/boards/" + target + "/invites/" + invite.id, "DELETE", {
    revision: invite.revision,
  });
  assert.equal((await fetch(url, { headers })).status, 403);
});
test("invalid image uploads and ordinary attachments cannot become inline images", async () => {
  const path = "/boards/" + board;
  assert.equal(
    (
      await request(path + "/images", "POST", {
        name: "fake.png",
        data: Buffer.from("<svg/>").toString("base64"),
      })
    ).status,
    422,
  );
  const file = (
    await request(path + "/files", "POST", {
      name: "fake.png",
      data: Buffer.from("hello").toString("base64"),
    })
  ).data;
  assert.equal((await request(path + "/images/" + file.id)).status, 404);
  assert.equal(
    (
      await request(path + "/scene", "PUT", {
        elements: [{ ...shape("fake-image"), type: "image", assetId: file.id }],
      })
    ).status,
    422,
  );
});

test("text formatting persists, validates atomically and respects guests and both locks", async () => {
  const created = await request("/teams/" + team + "/boards", "POST", {
    title: "Typography",
  });
  assert.equal(created.status, 201);
  const path = "/boards/" + created.data.id;
  const style = {
    fontSize: 32,
    fontWeight: 700,
    fontStyle: "italic",
    textAlign: "right",
    verticalAlign: "bottom",
    textColor: "#734ba1",
  };
  const a = { ...shape("formatted"), ...style },
    locked = { ...shape("format-locked"), lock: "all" },
    movable = { ...shape("format-movable"), lock: "position" };
  assert.equal(
    (await request(path + "/scene", "PUT", { elements: [a, locked, movable] }))
      .status,
    200,
  );
  const saved = (await request(path)).data.scene.elements.find(
    (i) => i.id === a.id,
  );
  for (const [key, value] of Object.entries(style))
    assert.equal(saved[key], value);
  for (const item of [locked, movable]) {
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [
            { ...a, version: 2, text: "Must not be partially applied" },
            { ...item, version: 2, ...style },
          ],
        })
      ).status,
      409,
    );
  }
  assert.equal(
    (await request(path)).data.scene.elements.find((i) => i.id === a.id).text,
    "Hallo",
  );
  for (const invalid of [
    { fontSize: 97 },
    { textColor: "url(https://invalid.test)" },
    { fontStyle: "oblique" },
  ])
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [{ ...a, version: 2, ...invalid }],
        })
      ).status,
      400,
    );
  assert.equal(
    (
      await request(path + "/scene", "PUT", {
        elements: [{ ...movable, version: 2, x: 55 }],
      })
    ).status,
    200,
  );
  const invite = (await request(path + "/invites", "POST", { role: "viewer" }))
    .data;
  const guestHeaders = { cookie: "", "x-guest-token": invite.token };
  const viewed = await request(path, "GET", undefined, guestHeaders);
  assert.equal(viewed.status, 200);
  assert.equal(
    viewed.data.scene.elements.find((i) => i.id === a.id).fontSize,
    32,
  );
  assert.equal(
    (
      await request(
        path + "/scene",
        "PUT",
        { elements: [{ ...a, version: 2, fontSize: 48 }] },
        guestHeaders,
      )
    ).status,
    403,
  );
});

test("object links persist and broadcast to guests while writes validation and locks remain enforced", async (t) => {
  const target = (
    await request("/teams/" + team + "/boards", "POST", {
      title: "Object link test",
    })
  ).data.id;
  const path = "/boards/" + target;
  const invite = (await request(path + "/invites", "POST", { role: "viewer" }))
    .data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  const ticket = (await request(path + "/ticket", "POST", {}, headers)).data
    .ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const item = {
    ...shape("linked"),
    link: "https://example.org/document#section",
  };
  const received = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Missing linked scene")),
      3000,
    );
    ws.on("message", (raw) => {
      const event = JSON.parse(raw);
      if (
        event.type === "scene" &&
        event.scene.elements.some((i) => i.link === item.link)
      ) {
        clearTimeout(timer);
        resolve(event.scene);
      }
    });
  });
  assert.equal(
    (await request(path + "/scene", "PUT", { elements: [item] })).status,
    200,
  );
  assert.equal(
    (await received).elements.find((i) => i.id === item.id).link,
    item.link,
  );
  assert.equal(
    (await request(path, "GET", undefined, headers)).data.scene.elements[0]
      .link,
    item.link,
  );
  assert.equal(
    (
      await request(
        path + "/scene",
        "PUT",
        {
          elements: [
            { ...item, version: 2, link: "https://example.org/other" },
          ],
        },
        headers,
      )
    ).status,
    403,
  );
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,evil",
    "https://user:secret@example.org/",
  ])
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [{ ...item, version: 2, link: value }],
        })
      ).status,
      400,
    );
  for (const lock of ["all", "position"]) {
    const locked = { ...shape("locked-" + lock), lock, link: item.link };
    assert.equal(
      (await request(path + "/scene", "PUT", { elements: [locked] })).status,
      200,
    );
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [
            { ...locked, version: 2, link: "https://example.org/other" },
          ],
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [{ ...locked, version: 2, link: undefined }],
        })
      ).status,
      409,
    );
  }
  assert.equal(
    (
      await request(path + "/scene", "PUT", {
        elements: [{ ...item, version: 2, link: undefined }],
      })
    ).status,
    200,
  );
  assert.equal(
    (await request(path, "GET", undefined, headers)).data.scene.elements.find(
      (i) => i.id === item.id,
    ).link,
    undefined,
  );
});

test("frame agenda metadata persists and reaches viewer guests while schema and locks protect writes", async (t) => {
  const target = (
    await request("/teams/" + team + "/boards", "POST", {
      title: "Agenda test",
    })
  ).data.id;
  const path = "/boards/" + target;
  const invite = (await request(path + "/invites", "POST", { role: "viewer" }))
    .data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  const ticket = (await request(path + "/ticket", "POST", {}, headers)).data
    .ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const item = {
    ...shape("agenda"),
    type: "frame",
    frameMinutes: 15,
    frameDescription: "Gemeinsam sammeln.",
  };
  const received = new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Missing agenda scene")),
      3000,
    );
    ws.on("message", (raw) => {
      const event = JSON.parse(raw);
      if (
        event.type === "scene" &&
        event.scene.elements.some(
          (i) => i.frameDescription === item.frameDescription,
        )
      ) {
        clearTimeout(timeout);
        resolve(event.scene);
      }
    });
  });
  assert.equal(
    (await request(path + "/scene", "PUT", { elements: [item] })).status,
    200,
  );
  assert.equal(
    (await received).elements.find((i) => i.id === item.id).frameMinutes,
    15,
  );
  assert.equal(
    (await request(path, "GET", undefined, headers)).data.scene.elements[0]
      .frameDescription,
    item.frameDescription,
  );
  assert.equal(
    (
      await request(
        path + "/scene",
        "PUT",
        { elements: [{ ...item, version: 2, frameMinutes: 20 }] },
        headers,
      )
    ).status,
    403,
  );
  for (const patch of [
    { type: "rectangle" },
    { frameMinutes: 121 },
    { frameMinutes: 0 },
    { frameDescription: "x".repeat(2001) },
  ])
    assert.equal(
      (
        await request(path + "/scene", "PUT", {
          elements: [{ ...item, version: 2, ...patch }],
        })
      ).status,
      400,
    );
  for (const lock of ["all", "position"]) {
    const locked = { ...item, id: "agenda-" + lock, lock };
    assert.equal(
      (await request(path + "/scene", "PUT", { elements: [locked] })).status,
      200,
    );
    for (const patch of [
      { frameMinutes: 20 },
      { frameDescription: "Changed" },
      { frameMinutes: undefined, frameDescription: undefined },
    ])
      assert.equal(
        (
          await request(path + "/scene", "PUT", {
            elements: [{ ...locked, version: 2, ...patch }],
          })
        ).status,
        409,
      );
  }
  assert.equal(
    (
      await request(path + "/scene", "PUT", {
        elements: [
          {
            ...item,
            version: 2,
            frameMinutes: undefined,
            frameDescription: undefined,
          },
        ],
      })
    ).status,
    200,
  );
  const restored = (
    await request(path, "GET", undefined, headers)
  ).data.scene.elements.find((i) => i.id === item.id);
  assert.equal(restored.frameMinutes, undefined);
  assert.equal(restored.frameDescription, undefined);
});

test("file changes invalidate authorized guest lists for uploads, images and deletion without exposing content", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", {
      title: "File library test",
    })
  ).data.id;
  const path = `/boards/${target}`;
  const invite = (await request(path + "/invites", "POST", { role: "viewer" }))
    .data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  const ticket = (await request(path + "/ticket", "POST", {}, headers)).data
    .ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  function invalidation() {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        ws.off("message", listener);
        reject(Error("Missing file invalidation"));
      }, 3000);
      function listener(raw) {
        const event = JSON.parse(raw);
        if (event.type === "files") {
          clearTimeout(timeout);
          ws.off("message", listener);
          resolve(event);
        }
      }
      ws.on("message", listener);
    });
  }
  let event = invalidation();
  const uploaded = await request(path + "/files", "POST", {
    name: "Budget.pdf",
    data: Buffer.from("test-only attachment").toString("base64"),
  });
  assert.equal(uploaded.status, 201);
  assert.deepEqual(await event, { type: "files" });
  assert.equal(
    (await request(path + "/files", "GET", undefined, headers)).data[0].name,
    "Budget.pdf",
  );
  assert.equal(
    (
      await request(
        path + "/files",
        "POST",
        { name: "forbidden", data: "" },
        headers,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `${path}/files/${uploaded.data.id}`,
        "DELETE",
        undefined,
        headers,
      )
    ).status,
    403,
  );
  const imageData = await sharp({
    create: { width: 4, height: 3, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  event = invalidation();
  const image = await request(path + "/images", "POST", {
    name: "Plan.png",
    data: imageData.toString("base64"),
  });
  assert.equal(image.status, 201);
  assert.deepEqual(await event, { type: "files" });
  const item = {
    ...shape("file-image"),
    type: "image",
    assetId: image.data.id,
    isDeleted: true,
  };
  assert.equal(
    (await request(path + "/scene", "PUT", { elements: [item] })).status,
    200,
  );
  assert.equal(
    (await request(`${path}/files/${image.data.id}`, "DELETE")).status,
    409,
  );
  event = invalidation();
  assert.equal(
    (await request(`${path}/files/${uploaded.data.id}`, "DELETE")).status,
    200,
  );
  assert.deepEqual(await event, { type: "files" });
  const remaining = (await request(path + "/files", "GET", undefined, headers))
    .data;
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, image.data.id);
  assert.equal(remaining[0].media_type, "image/webp");
  assert.equal(
    (await request(path + "/files", "GET", undefined, { cookie: "" })).status,
    403,
  );
});

test("live reactions support guest readers, keep board boundaries and expire without scene writes", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Reactions" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", { title: "Other reactions" })
  ).data.id;
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const sockets = [];
  t.after(() => sockets.forEach((client) => client.ws.terminate()));
  async function open(id, headers = {}) {
    const ticket = (await request(`/boards/${id}/ticket`, "POST", {}, headers))
      .data.ticket;
    const ws = new WebSocket(
      base.replace("http", "ws") + "/live?ticket=" + ticket,
      { origin },
    );
    const messages = [];
    ws.on("message", (raw) => messages.push(JSON.parse(raw)));
    const client = {
      ws,
      messages,
      wait(predicate, timeoutMs = 3000) {
        return new Promise((resolve, reject) => {
          const poll = setInterval(() => {
            const result = messages.find(predicate);
            if (result) {
              clearInterval(poll);
              clearTimeout(timeout);
              resolve(result);
            }
          }, 5);
          const timeout = setTimeout(() => {
            clearInterval(poll);
            reject(Error("Missing reaction event"));
          }, timeoutMs);
        });
      },
    };
    sockets.push(client);
    client.id = (await client.wait((m) => m.type === "welcome")).id;
    return client;
  }
  const owner = await open(target),
    viewer = await open(target, { cookie: "", "x-guest-token": invite.token }),
    isolated = await open(other);
  await isolated.wait((m) => m.type === "presence");
  viewer.ws.send(JSON.stringify({ type: "reaction", kind: "question" }));
  const event = await owner.wait(
    (m) =>
      m.type === "presence" &&
      m.members.some(
        (p) => p.id === viewer.id && p.reaction?.kind === "question",
      ),
  );
  const peer = event.members.find((p) => p.id === viewer.id);
  assert.equal(peer.role, "viewer");
  assert.match(peer.name, /^Gast /);
  assert.ok(
    peer.reaction.expires > event.serverNow &&
      peer.reaction.expires <= event.serverNow + 6000,
  );
  viewer.ws.send(JSON.stringify({ type: "reaction", kind: "applause" }));
  viewer.ws.send(
    JSON.stringify({
      type: "presence",
      cursor: { x: 123, y: 456 },
      selection: [],
    }),
  );
  const throttled = await owner.wait(
    (m) =>
      m.type === "presence" &&
      m.members.some((p) => p.id === viewer.id && p.cursor?.x === 123),
  );
  assert.deepEqual(
    throttled.members.find((p) => p.id === viewer.id).reaction,
    peer.reaction,
  );
  assert.ok(!isolated.messages.some((m) => m.members?.some((p) => p.reaction)));
  const expired = await owner.wait(
    (m) =>
      m.type === "presence" &&
      m.serverNow >= peer.reaction.expires &&
      m.members.some((p) => p.id === viewer.id && p.reaction === null),
    12000,
  );
  assert.ok(expired.serverNow >= peer.reaction.expires);
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements,
    [],
  );
  const closed = new Promise((resolve) => viewer.ws.once("close", resolve));
  await request(`/boards/${target}/invites/${invite.id}`, "DELETE", {
    revision: invite.revision,
  });
  await closed;
  const denied = await request(
    `/boards/${target}/ticket`,
    "POST",
    {},
    { cookie: "", "x-guest-token": invite.token },
  );
  assert.equal(denied.status, 403);
});

test("hand queue supports guest readers, idempotent acknowledgments, reconnect and board isolation", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Hand queue" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", {
      title: "Other hand queue",
    })
  ).data.id;
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const guest = { cookie: "", "x-guest-token": invite.token };
  const sockets = [];
  t.after(() => sockets.forEach((c) => c.ws.terminate()));
  async function open(id, headers = {}) {
    const ticket = (await request(`/boards/${id}/ticket`, "POST", {}, headers))
      .data.ticket;
    const ws = new WebSocket(
      base.replace("http", "ws") + "/live?ticket=" + ticket,
      { origin },
    );
    const messages = [];
    ws.on("message", (raw) => messages.push(JSON.parse(raw)));
    const client = {
      ws,
      messages,
      wait(predicate) {
        return new Promise((resolve, reject) => {
          const poll = setInterval(() => {
            const result = messages.find(predicate);
            if (result) {
              clearInterval(poll);
              clearTimeout(timeout);
              resolve(result);
            }
          }, 5);
          const timeout = setTimeout(() => {
            clearInterval(poll);
            reject(Error("Missing hand event"));
          }, 3000);
        });
      },
    };
    sockets.push(client);
    client.id = (await client.wait((m) => m.type === "welcome")).id;
    return client;
  }
  const owner = await open(target),
    viewer = await open(target, guest),
    isolated = await open(other);
  await isolated.wait((m) => m.type === "presence");
  const hand = (client, raised) =>
    client.ws.send(JSON.stringify({ type: "hand", raised }));
  const peer = (m, id) =>
    m.type === "presence" ? m.members.find((p) => p.id === id) : null;
  hand(viewer, true);
  const first = await owner.wait((m) => peer(m, viewer.id)?.hand);
  const original = peer(first, viewer.id).hand;
  assert.equal(peer(first, viewer.id).role, "viewer");
  assert.match(peer(first, viewer.id).name, /^Gast /);
  assert.ok(original.raisedAt <= first.serverNow);
  hand(owner, true);
  const both = await owner.wait((m) => peer(m, owner.id)?.hand);
  const ownerHand = peer(both, owner.id).hand;
  assert.ok(original.raisedAt < ownerHand.raisedAt);
  owner.messages.length = 0;
  hand(viewer, true);
  const repeated = await owner.wait((m) => peer(m, viewer.id)?.hand);
  assert.deepEqual(peer(repeated, viewer.id).hand, original);
  viewer.ws.send(JSON.stringify({ type: "reaction", kind: "idea" }));
  viewer.ws.send(
    JSON.stringify({
      type: "presence",
      cursor: { x: 50, y: 10 },
      selection: [],
    }),
  );
  const unchanged = await owner.wait(
    (m) => peer(m, viewer.id)?.cursor?.x === 50,
  );
  assert.deepEqual(peer(unchanged, viewer.id).hand, original);
  assert.equal(peer(unchanged, viewer.id).reaction.kind, "idea");
  owner.messages.length = 0;
  hand(viewer, false);
  await owner.wait((m) => peer(m, viewer.id)?.hand === null);
  hand(viewer, true);
  const renewed = await owner.wait(
    (m) =>
      peer(m, viewer.id)?.hand?.id !== original.id && peer(m, viewer.id)?.hand,
  );
  assert.ok(peer(renewed, viewer.id).hand.raisedAt > ownerHand.raisedAt);
  const renewedHand = peer(renewed, viewer.id).hand;
  async function complete(client, peerId, handId) {
    const requestId = randomUUID();
    client.ws.send(
      JSON.stringify({ type: "complete-hand", requestId, peerId, handId }),
    );
    return client.wait(
      (message) =>
        message.type === "hand-completed" && message.requestId === requestId,
    );
  }
  assert.equal(
    (await complete(viewer, owner.id, ownerHand.id)).status,
    "forbidden",
  );
  assert.equal(
    (await complete(isolated, viewer.id, renewedHand.id)).status,
    "stale",
  );
  assert.equal((await complete(owner, viewer.id, original.id)).status, "stale");
  owner.messages.length = 0;
  assert.equal(
    (await complete(owner, viewer.id, renewedHand.id)).status,
    "completed",
  );
  const lowered = await viewer.wait(
    (message) =>
      message.type === "hand-lowered" && message.handId === renewedHand.id,
  );
  assert.equal(typeof lowered.by, "string");
  const completed = await owner.wait(
    (message) => peer(message, viewer.id)?.hand === null,
  );
  assert.deepEqual(peer(completed, owner.id).hand, ownerHand);
  assert.equal(
    (await complete(owner, viewer.id, renewedHand.id)).status,
    "stale",
  );
  hand(viewer, true);
  const raisedAgain = await owner.wait(
    (message) =>
      peer(message, viewer.id)?.hand &&
      peer(message, viewer.id).hand.id !== renewedHand.id,
  );
  assert.ok(peer(raisedAgain, viewer.id).hand.raisedAt > ownerHand.raisedAt);
  assert.ok(!isolated.messages.some((m) => m.members?.some((p) => p.hand)));
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements,
    [],
  );
  owner.messages.length = 0;
  viewer.ws.close();
  await owner.wait(
    (m) => m.type === "presence" && !m.members.some((p) => p.id === viewer.id),
  );
  const reconnected = await open(target, guest);
  const fresh = await reconnected.wait((m) => peer(m, reconnected.id));
  assert.equal(peer(fresh, reconnected.id).hand, null);
  const invalidClosed = new Promise((resolve) =>
    reconnected.ws.once("close", resolve),
  );
  reconnected.ws.send(
    JSON.stringify({ type: "hand", raised: false, target: owner.id }),
  );
  assert.equal(await invalidClosed, 1008);
  const revoked = await open(target, guest);
  hand(revoked, true);
  await owner.wait((m) => peer(m, revoked.id)?.hand);
  const closed = new Promise((resolve) => revoked.ws.once("close", resolve));
  await request(`/boards/${target}/invites/${invite.id}`, "DELETE", {
    revision: invite.revision,
  });
  await closed;
  assert.equal(
    (await request(`/boards/${target}/ticket`, "POST", {}, guest)).status,
    403,
  );
});

test("file renaming is live, revision checked, board scoped and preserves bytes and image references", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Rename library" })
  ).data.id;
  const other = (
    await request(`/teams/${team}/boards`, "POST", {
      title: "Other rename library",
    })
  ).data.id;
  const path = `/boards/${target}/files`;
  const invite = (
    await request(`/boards/${target}/invites`, "POST", { role: "viewer" })
  ).data;
  const headers = { cookie: "", "x-guest-token": invite.token };
  const writer = (
    await request(`/boards/${target}/invites`, "POST", { role: "editor" })
  ).data;
  const editHeaders = { cookie: "", "x-guest-token": writer.token };
  const uploaded = (
    await request(path, "POST", {
      name: "Budget.PDF",
      data: Buffer.from("unchanged attachment bytes").toString("base64"),
    })
  ).data;
  const filePath = `${path}/${uploaded.id}`;
  const ticket = (
    await request(`/boards/${target}/ticket`, "POST", {}, headers)
  ).data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const change = new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Missing rename invalidation")),
      3000,
    );
    ws.on("message", (raw) => {
      const message = JSON.parse(raw);
      if (message.type === "files") {
        clearTimeout(timeout);
        resolve(message);
      }
    });
  });
  const before = (await request(path)).data[0];
  assert.equal(before.revision, 0);
  const renamed = await request(
    filePath,
    "PATCH",
    { stem: "Zürich Budget", revision: 0 },
    editHeaders,
  );
  assert.equal(renamed.status, 200);
  assert.deepEqual(renamed.data, {
    id: uploaded.id,
    name: "Zürich Budget.PDF",
    revision: 1,
  });
  assert.deepEqual(await change, { type: "files" });
  const after = (await request(path, "GET", undefined, headers)).data[0];
  assert.deepEqual(
    { ...after, name: before.name, revision: before.revision },
    before,
  );
  assert.equal(after.name, "Zürich Budget.PDF");
  assert.equal((await request(filePath)).data, "unchanged attachment bytes");
  const download = await fetch(base + "/api" + filePath, {
    headers: { cookie },
  });
  assert.match(
    download.headers.get("content-disposition"),
    /Z%C3%BCrich%20Budget.PDF/,
  );
  assert.equal(
    (await request(filePath, "PATCH", { stem: "Stale", revision: 0 })).status,
    409,
  );
  assert.equal(
    (await request(filePath, "DELETE", { revision: 0 })).status,
    409,
  );
  assert.equal(
    (await request(filePath, "PATCH", { stem: "Denied", revision: 1 }, headers))
      .status,
    403,
  );
  assert.equal(
    (
      await request(
        filePath,
        "PATCH",
        { stem: "Denied", revision: 1 },
        { cookie: "" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(`/boards/${other}/files/${uploaded.id}`, "PATCH", {
        stem: "Wrong board",
        revision: 1,
      })
    ).status,
    404,
  );
  for (const body of [
    { stem: "a/b", revision: 1 },
    { stem: "a".repeat(178), revision: 1 },
    { stem: "Valid", revision: 1, name: "inject" },
  ])
    assert.equal((await request(filePath, "PATCH", body)).status, 400);
  const same = await request(filePath, "PATCH", {
    stem: "Zürich Budget",
    revision: 1,
  });
  assert.equal(same.data.revision, 1);
  // Returning to the original name must not make an old form valid again.
  assert.equal(
    (await request(filePath, "PATCH", { stem: "Budget", revision: 1 })).data
      .revision,
    2,
  );
  assert.equal(
    (await request(filePath, "PATCH", { stem: "Lost update", revision: 0 }))
      .status,
    409,
  );
  const data = await sharp({
    create: { width: 4, height: 3, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const image = (
    await request(`/boards/${target}/images`, "POST", {
      name: "Image.png",
      data: data.toString("base64"),
    })
  ).data;
  const item = { ...shape("rename-image"), type: "image", assetId: image.id };
  await request(`/boards/${target}/scene`, "PUT", { elements: [item] });
  const scene = (await request(`/boards/${target}`)).data.scene;
  const imageBefore = (
    await db.query("SELECT data,storage_key FROM attachments WHERE id=$1", [
      image.id,
    ])
  ).rows[0];
  assert.equal(imageBefore.data, null);
  const storedBytes = await readFile(assetStore.file(imageBefore.storage_key));
  assert.equal(
    (
      await request(`${path}/${image.id}`, "PATCH", {
        stem: "Plan",
        revision: 0,
      })
    ).data.name,
    "Plan.webp",
  );
  assert.deepEqual((await request(`/boards/${target}`)).data.scene, scene);
  assert.deepEqual(
    (
      await db.query("SELECT data,storage_key FROM attachments WHERE id=$1", [
        image.id,
      ])
    ).rows[0],
    imageBefore,
  );
  assert.deepEqual(
    await readFile(assetStore.file(imageBefore.storage_key)),
    storedBytes,
  );
  assert.equal(
    (await request(`${path}/${image.id}`, "DELETE", { revision: 1 })).status,
    409,
  );
  assert.equal(
    (await request(path)).data.find((f) => f.id === uploaded.id).revision,
    2,
  );
  await request(`/boards/${target}/invites/${writer.id}`, "DELETE", {
    revision: writer.revision,
  });
  assert.equal(
    (
      await request(
        filePath,
        "PATCH",
        { stem: "Revoked", revision: 2 },
        editHeaders,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(filePath, "DELETE", { revision: 2 })).status,
    200,
  );
  assert.equal(
    (await request(filePath, "PATCH", { stem: "Removed", revision: 2 })).status,
    404,
  );
});

test(
  "concurrent file renames exceeding the PostgreSQL pool accept one revision without starvation",
  { skip: !process.env.WIBO_TEST_DATABASE_URL, timeout: 10000 },
  async () => {
    const target = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Concurrent rename",
      })
    ).data.id;
    const path = `/boards/${target}/files`;
    const uploaded = (
      await request(path, "POST", { name: "File.txt", data: "" })
    ).data;
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) => `Name ${index}`).map((stem) =>
        request(`${path}/${uploaded.id}`, "PATCH", { stem, revision: 0 }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 11);
    const current = (await request(path)).data[0];
    assert.equal(current.revision, 1);
    assert.equal(current.name, results.find((r) => r.status === 200).data.name);
    // pg-mem cannot re-apply CREATE TABLE IF NOT EXISTS; verify restart schema on PostgreSQL.
    await db.query(
      await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
    );
    assert.deepEqual((await request(path)).data[0], current);
  },
);

test("template metadata edits protect revisions, roles, team boundaries and immutable contents", async () => {
  const teamId = (
    await request("/teams", "POST", { name: "Template metadata" })
  ).data.id;
  const source = (
    await request(`/teams/${teamId}/boards`, "POST", {
      title: "Snapshot source",
    })
  ).data.id;
  await request(`/boards/${source}/scene`, "PUT", {
    elements: [{ ...shape("protected-template"), lock: "all" }],
    files: {},
  });
  const basePath = `/teams/${teamId}/templates`;
  const created = await request(basePath, "POST", {
    title: "Original",
    description: "Alte Beschreibung",
    boardId: source,
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.revision, 0);
  const path = `${basePath}/${created.data.id}`;
  const before = (await request(path)).data;
  const patch = {
    title: " Zürich Workshop ",
    description: "<script>Nur Text</script>\nAnleitung",
    revision: 0,
  };
  assert.equal(
    (await request(path, "PATCH", { title: "Kein Stand", description: "" }))
      .status,
    400,
  );
  assert.equal(
    (await request(path, "PATCH", { ...patch, scene: {} })).status,
    400,
  );
  assert.equal(
    (
      await request(
        `/teams/${team}/templates/${created.data.id}`,
        "PATCH",
        patch,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(path, "PATCH", patch, {
        cookie: "",
        "x-guest-token": guest,
      })
    ).status,
    401,
  );
  const builtin = (await request(basePath)).data.find((row) => row.builtin);
  assert.equal(
    (
      await request(
        `${basePath}/${encodeURIComponent(builtin.id)}`,
        "PATCH",
        patch,
      )
    ).status,
    422,
  );
  const user = (
    await request("/users", "POST", {
      name: "Template collaborator",
      email: "template-metadata@example.org",
      password: "template-metadata-password",
    })
  ).data;
  const login = await request("/login", "POST", {
    email: "template-metadata@example.org",
    password: "template-metadata-password",
  });
  const collaborator = { cookie: login.cookie.split(";")[0] };
  await request(`/teams/${teamId}/members`, "POST", {
    email: "template-metadata@example.org",
    role: "viewer",
  });
  assert.equal((await request(path, "PATCH", patch, collaborator)).status, 403);
  let membership = (await request(`/teams/${teamId}/members`)).data.find(
    (row) => row.id === user.id,
  );
  assert.equal(
    (
      await request(`/teams/${teamId}/members/${user.id}`, "PUT", {
        role: "editor",
        revision: membership.revision,
      })
    ).status,
    200,
  );
  const updated = await request(path, "PATCH", patch, collaborator);
  assert.equal(updated.status, 200);
  assert.equal(updated.data.title, "Zürich Workshop");
  assert.equal(updated.data.revision, 1);
  const after = (await request(path)).data;
  assert.deepEqual(after.scene, before.scene);
  for (const field of ["created", "objectCount", "imageCount", "archived"])
    assert.equal(after[field], before[field]);
  assert.equal(
    (await request(path, "PATCH", { ...patch, revision: 1 })).data.revision,
    1,
  );
  assert.equal(
    (await request(path, "PATCH", { archived: true, revision: 0 })).status,
    409,
  );
  assert.equal(
    (await request(path, "PATCH", { archived: true, revision: 1 })).data
      .revision,
    2,
  );
  assert.equal(
    (await request(path, "PATCH", { ...patch, revision: 1 })).status,
    409,
  );
  const archivedEdit = await request(path, "PATCH", {
    title: "Archivname",
    description: "",
    revision: 2,
  });
  assert.equal(archivedEdit.data.archived, true);
  assert.equal(archivedEdit.data.revision, 3);
  assert.equal(
    (await request(`${path}/boards`, "POST", { title: "Unavailable" })).status,
    409,
  );
  assert.equal(
    (await request(path, "PATCH", { archived: false, revision: 2 })).status,
    409,
  );
  assert.equal(
    (await request(path, "PATCH", { archived: false, revision: 3 })).data
      .revision,
    4,
  );
  const instantiated = await request(`${path}/boards`, "POST", {
    title: "New copy",
  });
  assert.equal(instantiated.status, 201);
  assert.equal(
    (await request(`/boards/${instantiated.data.id}`)).data.scene.elements[0]
      .lock,
    "all",
  );
  assert.equal(
    (await request(basePath)).data.find((row) => row.id === created.data.id)
      .title,
    "Archivname",
  );
  membership = (await request(`/teams/${teamId}/members`)).data.find(
    (row) => row.id === user.id,
  );
  await request(`/teams/${teamId}/members/${user.id}`, "DELETE", {
    revision: membership.revision,
  });
  assert.equal(
    (
      await request(
        path,
        "PATCH",
        { title: "Denied", description: "", revision: 4 },
        collaborator,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(path, "GET", undefined, collaborator)).status,
    403,
  );
  assert.deepEqual((await request(path)).data.scene, before.scene);
});

test(
  "concurrent template metadata and archive commands serialize beyond the PostgreSQL pool",
  { skip: !process.env.WIBO_TEST_DATABASE_URL, timeout: 10000 },
  async () => {
    const path = `/teams/${team}/templates`;
    const created = (
      await request(path, "POST", {
        title: "Concurrent template",
        description: "",
        boardId: board,
      })
    ).data;
    const url = `${path}/${created.id}`;
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        request(
          url,
          "PATCH",
          index % 2
            ? { title: `Version ${index}`, description: "", revision: 0 }
            : { archived: true, revision: 0 },
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 11);
    const current = (await request(url)).data;
    assert.equal(current.revision, 1);
    await db.query(
      await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
    );
    assert.deepEqual((await request(url)).data, current);
  },
);

test("comment editing binds account and guest authorship to a board and broadcasts revisions", async (t) => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Edit comments" })
  ).data.id;
  const path = `/boards/${target}`;
  const identity = await request(`${path}/comment-author`);
  assert.equal(identity.status, 200);
  assert.match(identity.data.actorKey, /^[a-f0-9]{64}$/);
  assert.equal(
    (await request(`${path}/comment-author`)).data.actorKey,
    identity.data.actorKey,
  );
  assert.notEqual(
    (await request(`/boards/${board}/comment-author`)).data.actorKey,
    identity.data.actorKey,
  );
  assert.equal(
    (await request(`${path}/comment-author`, "GET", undefined, { cookie: "" }))
      .status,
    403,
  );
  const invite = (await request(`${path}/invites`, "POST", { role: "editor" }))
    .data;
  const guestHeaders = { cookie: "", "x-guest-token": invite.token };
  const guestAuthor = await request(
    `${path}/comment-author`,
    "GET",
    undefined,
    guestHeaders,
  );
  assert.equal(guestAuthor.status, 200);
  assert.match(guestAuthor.cookie, /HttpOnly/);
  assert.match(guestAuthor.cookie, /^wibo_comment=/);
  guestHeaders.cookie = guestAuthor.cookie.split(";")[0];
  assert.equal(
    (await request(`${path}/comment-author`, "GET", undefined, guestHeaders))
      .data.actorKey,
    guestAuthor.data.actorKey,
  );
  assert.notEqual(guestAuthor.data.actorKey, identity.data.actorKey);
  assert.ok(
    !guestAuthor.data.actorKey.includes(guestHeaders.cookie.split("=")[1]),
  );
  const id = randomUUID();
  const created = await request(`${path}/comments`, "POST", {
    action: "create",
    id,
    objectId: null,
    body: "Original",
  });
  assert.equal(created.status, 200);
  assert.equal(
    created.data.threads[0].messages[0].authorKey,
    identity.data.actorKey,
  );
  const edit = {
    action: "edit",
    threadId: id,
    messageId: id,
    version: 1,
    body: "Korrigiert",
  };
  assert.equal(
    (await request(`${path}/comments`, "POST", edit, guestHeaders)).status,
    403,
  );
  assert.equal(
    (
      await request(`${path}/comments`, "POST", {
        ...edit,
        authorKey: identity.data.actorKey,
      })
    ).status,
    400,
  );
  const replyId = randomUUID();
  const replied = await request(
    `${path}/comments`,
    "POST",
    { action: "reply", threadId: id, id: replyId, body: "Gastantwort" },
    guestHeaders,
  );
  assert.equal(replied.status, 200);
  const guestMessage = replied.data.threads[0].messages[1];
  assert.equal(guestMessage.authorKey, guestAuthor.data.actorKey);
  const guestEdit = { ...edit, messageId: replyId, body: "Gastkorrektur" };
  assert.equal(
    (await request(`${path}/comments`, "POST", guestEdit)).status,
    403,
  );
  assert.equal(
    (
      await request(`${path}/comments`, "POST", guestEdit, {
        ...guestHeaders,
        cookie: "",
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(`${path}/comments`, "POST", guestEdit, guestHeaders)).status,
    200,
  );
  const ticket = (await request(`${path}/ticket`, "POST", {})).data.ticket;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const streamed = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("No edit event")), 3000);
    ws.on("message", (raw) => {
      const event = JSON.parse(raw);
      if (event.type === "comments") {
        clearTimeout(timeout);
        resolve(event.comments);
      }
    });
  });
  const edited = await request(`${path}/comments`, "POST", edit);
  assert.equal(edited.status, 200);
  assert.deepEqual(await streamed, edited.data);
  const message = edited.data.threads[0].messages[0];
  assert.equal(message.version, 2);
  assert.equal(message.body, "Korrigiert");
  assert.equal(
    message.createdAt,
    created.data.threads[0].messages[0].createdAt,
  );
  assert.ok(message.editedAt >= message.createdAt);
  assert.equal((await request(`${path}/comments`, "POST", edit)).status, 409);
  assert.deepEqual(
    (await request(`${path}/comments`, "POST", { ...edit, version: 2 })).data,
    edited.data,
  );
  assert.equal(
    (
      await request(`${path}/comments`, "POST", {
        ...edit,
        messageId: randomUUID(),
      })
    ).status,
    404,
  );
  const viewer = (await request(`${path}/invites`, "POST", { role: "viewer" }))
    .data;
  assert.equal(
    (
      await request(
        `${path}/comments`,
        "POST",
        { ...guestEdit, version: 2 },
        { ...guestHeaders, "x-guest-token": viewer.token },
      )
    ).status,
    403,
  );
  assert.deepEqual((await request(`${path}/comments`)).data, edited.data);
});

test(
  "parallel edits accept one revision while unrelated replies survive PostgreSQL serialization",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const target = (
      await request(`/teams/${team}/boards`, "POST", {
        title: "Concurrent edits",
      })
    ).data.id;
    const path = `/boards/${target}/comments`;
    const id = randomUUID();
    await request(path, "POST", {
      action: "create",
      id,
      objectId: null,
      body: "Start",
    });
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, n) =>
        request(path, "POST", {
          action: "edit",
          threadId: id,
          messageId: id,
          version: 1,
          body: `Edit ${n}`,
        }),
      ),
    );
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 4);
    const both = await Promise.all([
      request(path, "POST", {
        action: "edit",
        threadId: id,
        messageId: id,
        version: 2,
        body: "Final",
      }),
      request(path, "POST", {
        action: "reply",
        threadId: id,
        id: randomUUID(),
        body: "Independent",
      }),
    ]);
    assert.ok(both.every((r) => r.status === 200));
    const state = (await request(path)).data;
    assert.equal(state.revision, 4);
    assert.equal(state.threads[0].messages[0].version, 3);
    assert.equal(state.threads[0].messages[0].body, "Final");
    assert.equal(state.threads[0].messages[1].body, "Independent");
  },
);

test("cropped image metadata persists and locked crops are rejected by the scene API", async () => {
  const target = (
    await request(`/teams/${team}/boards`, "POST", { title: "Crop API" })
  ).data.id;
  const png = await sharp({
    create: { width: 100, height: 80, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  const asset = (
    await request(`/boards/${target}/images`, "POST", {
      name: "Crop.png",
      data: png.toString("base64"),
    })
  ).data;
  const crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
  let item = {
    ...shape("cropped-image"),
    type: "image",
    assetId: asset.id,
    crop,
  };
  const save = () =>
    request(`/boards/${target}/scene`, "PUT", { elements: [item] });
  assert.equal((await save()).status, 200);
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements[0].crop,
    crop,
  );
  item = { ...item, version: 2, lock: "position" };
  assert.equal((await save()).status, 200);
  item = { ...item, version: 3, crop: { x: 0, y: 0, width: 0.5, height: 1 } };
  assert.equal((await save()).status, 409);
  assert.deepEqual(
    (await request(`/boards/${target}`)).data.scene.elements[0].crop,
    crop,
  );
  item = { ...item, version: 4, crop, lock: "none" };
  assert.equal((await save()).status, 200);
  item = { ...item, version: 5, crop: undefined };
  assert.equal((await save()).status, 200);
  assert.equal(
    (await request(`/boards/${target}`)).data.scene.elements[0].crop,
    undefined,
  );
  item = { ...item, version: 6, crop: { x: 0.8, y: 0, width: 0.5, height: 1 } };
  assert.equal((await save()).status, 400);
});

test("system diagnostics require instance administration and public health reveals only readiness and package version", async () => {
  const version = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  ).version;
  const health = await request("/health", "GET", undefined, { cookie: "" });
  assert.equal(health.status, 200);
  assert.deepEqual(health.data, { ok: true, version });
  assert.equal(
    (await request("/admin/system", "GET", undefined, { cookie: "" })).status,
    401,
  );
  const created = await request("/users", "POST", {
    name: "Diagnostics reader",
    email: "diagnostics@example.org",
    password: "diagnostics-test-password",
  });
  assert.equal(created.status, 201);
  const member = await request("/login", "POST", {
    email: "diagnostics@example.org",
    password: "diagnostics-test-password",
  });
  assert.equal(member.status, 200);
  assert.equal(
    (
      await request("/admin/system", "GET", undefined, {
        cookie: member.cookie.split(";")[0],
      })
    ).status,
    403,
  );
  const response = await fetch(base + "/api/admin/system", {
    headers: { cookie },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const status = await response.json();
  assert.equal(status.version, version);
  assert.equal(status.ready, true);
  assert.equal(status.files.configured, true);
  assert.equal(status.backup.configured, false);
  assert.equal(status.backup.offsite.enabled, false);
  assert.ok(status.process.rssBytes > 0);
  assert.equal(typeof status.process.liveConnections, "number");
  assert.equal(typeof status.mail.failed, "number");
  assert.equal(typeof status.disk.low, "boolean");
  const usage = status.usage.find((entry) => entry.kind === "attachments");
  const rows = (await db.query("SELECT size FROM attachments")).rows;
  assert.equal(usage.count, rows.length);
  assert.equal(
    usage.bytes,
    rows.reduce((total, row) => total + row.size, 0),
  );
  assert.doesNotMatch(JSON.stringify(status), /storage_key|password|\/data\//);
});
