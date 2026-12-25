import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { newDb } from "pg-mem";
import pg from "pg";
import WebSocket from "ws";
import { createApp } from "../server/app.mjs";
import {
  canEdit,
  canComment,
  effectiveBoardRole,
  boardCapabilities,
} from "../shared/permissions.mjs";
let db,
  adminDb,
  schema,
  runtime,
  base,
  cookie,
  team,
  editor,
  viewer,
  outsider,
  commenter;
const origin = "http://localhost:5173",
  secret = "version-test-password";
test("permission helpers fail closed and preserve owner and explicit board denial", () => {
  for (const value of [null, undefined, "", "unknown", "none"]) {
    assert.equal(canEdit(value), false);
    assert.equal(canComment(value), false);
  }
  assert.equal(canComment("commenter"), true);
  assert.equal(canEdit("commenter"), false);
  assert.equal(effectiveBoardRole("editor", "none"), null);
  assert.equal(effectiveBoardRole(null, "editor"), null);
  assert.equal(effectiveBoardRole("owner", "none"), "owner");
  assert.equal(effectiveBoardRole("viewer", null), "viewer");
});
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
    schema = "wibo_permissions_" + randomUUID().replaceAll("-", "");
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
  for (const role of ["editor", "viewer", "commenter", "outsider"]) {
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
  ({ editor, viewer, commenter, outsider } = sessions);
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

async function permission(id, name) {
  const response = await request(`/boards/${id}/permissions`);
  assert.equal(response.status, 200);
  return response.data.find((m) => m.name === name);
}
async function setPermission(id, member, role, headers = {}) {
  return request(
    `/boards/${id}/permissions/${member.id}`,
    "PUT",
    { role, revision: member.revision, memberRevision: member.member_revision },
    headers,
  );
}
const guestHeaders = (token) => ({ cookie: "", "x-guest-token": token });

test("live sharing checks workshop capability rather than the preset role and keeps the public protocol unchanged", async (t) => {
  const id = await board();
  for (const [name, role, credentials, allowed] of [
    ["editor", "editor", editor, false],
    ["viewer", "viewer", viewer, true],
  ]) {
    assert.equal(
      (
        await customize(id, name, role, {
          content: false,
          comments: false,
          files: false,
          workshop: allowed,
        })
      ).status,
      200,
    );
    const ticket = await request(
      `/boards/${id}/ticket`,
      "POST",
      {},
      credentials,
    );
    const ws = new WebSocket(
      base.replace("http", "ws") + "/live?ticket=" + ticket.data.ticket,
      { origin },
    );
    t.after(() => ws.terminate());
    const observed = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("presence timeout")), 4000);
      ws.on("message", (raw) => {
        const message = JSON.parse(raw.toString());
        if (message.type !== "presence") return;
        const peer = message.members.find(
          (p) => p.name === name && p.cursor?.x === 123,
        );
        if (peer) {
          clearTimeout(timeout);
          resolve(peer);
        }
      });
    });
    await once(ws, "open");
    const view = { kind: "canvas", x: 0, y: 0, width: 100, height: 100 };
    ws.send(
      JSON.stringify({
        type: "presence",
        cursor: { x: 123, y: 0 },
        selection: [],
        view,
      }),
    );
    const peer = await observed;
    assert.deepEqual(peer.view, allowed ? view : null);
    assert.equal("canShare" in peer, false);
    ws.terminate();
  }
});

async function customize(id, name, role, capabilities) {
  const member = await permission(id, name);
  return request(`/boards/${id}/permissions/${member.id}`, "PUT", {
    role,
    capabilities,
    revision: member.revision,
    memberRevision: member.member_revision,
  });
}

test("capabilities preserve defaults, deny malformed values and cannot constrain owners or revive blocked roles", () => {
  assert.deepEqual(boardCapabilities("editor"), {
    content: true,
    comments: true,
    files: true,
    workshop: true,
  });
  assert.deepEqual(boardCapabilities("commenter"), {
    content: false,
    comments: true,
    files: false,
    workshop: false,
  });
  assert.deepEqual(
    boardCapabilities("owner", { content: false }),
    boardCapabilities("editor"),
  );
  assert.deepEqual(
    boardCapabilities(null, { content: true }),
    boardCapabilities("viewer"),
  );
  assert.deepEqual(
    boardCapabilities("editor", { content: "true", comments: 1 }),
    boardCapabilities("viewer"),
  );
});

test("all sixteen capability combinations independently authorize content, comments, files and workshop writes", async () => {
  const id = await board();
  for (let mask = 0; mask < 16; mask++) {
    const capabilities = {
      content: !!(mask & 1),
      comments: !!(mask & 2),
      files: !!(mask & 4),
      workshop: !!(mask & 8),
    };
    assert.equal(
      (await customize(id, "editor", "editor", capabilities)).status,
      200,
    );
    assert.deepEqual(
      (await request(`/boards/${id}`, "GET", undefined, editor)).data
        .capabilities,
      capabilities,
    );
    const summary = (
      await request(`/teams/${team}/boards`, "GET", undefined, editor)
    ).data.find((b) => b.id === id);
    assert.equal(summary.canEdit, capabilities.content);
    const timer = (
      await request(`/boards/${id}/timer`, "GET", undefined, editor)
    ).data.timer;
    for (const [key, url, method, body, status] of [
      [
        "content",
        `/boards/${id}/scene`,
        "PUT",
        { elements: [shape("cap", { version: mask + 1 })], files: {} },
        200,
      ],
      [
        "comments",
        `/boards/${id}/comments`,
        "POST",
        {
          action: "create",
          id: randomUUID(),
          objectId: null,
          body: "Feedback",
        },
        200,
      ],
      [
        "files",
        `/boards/${id}/files`,
        "POST",
        { name: `asset-${mask}.txt`, data: "eA==" },
        201,
      ],
      [
        "workshop",
        `/boards/${id}/timer`,
        "PUT",
        { action: "reset", revision: timer.revision },
        200,
      ],
    ])
      assert.equal(
        (await request(url, method, body, editor)).status,
        capabilities[key] ? status : 403,
        `${mask}:${key}`,
      );
  }
});

test("file-only permissions allow upload, rename and deletion without content or comment moderation", async () => {
  const id = await board();
  assert.equal(
    (
      await customize(id, "viewer", "viewer", {
        content: false,
        comments: false,
        files: true,
        workshop: false,
      })
    ).status,
    200,
  );
  const f = await request(
    `/boards/${id}/files`,
    "POST",
    { name: "Original.txt", data: "eA==" },
    viewer,
  );
  assert.equal(f.status, 201);
  assert.equal(
    (
      await request(
        `/boards/${id}/files/${f.data.id}`,
        "PATCH",
        { stem: "Neuer Name", revision: 0 },
        viewer,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/files/${f.data.id}`,
        "DELETE",
        { revision: 1 },
        viewer,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request(`/boards/${id}`, "PATCH", { title: "No" }, viewer)).status,
    403,
  );
});

test("content restrictions also guard snapshots, template sources and organization regardless of base editor role", async () => {
  const id = await board(),
    v = randomUUID();
  assert.equal(
    (
      await request(`/boards/${id}/versions`, "POST", {
        id: v,
        title: "Snapshot",
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await customize(id, "editor", "editor", {
        content: false,
        comments: true,
        files: true,
        workshop: true,
      })
    ).status,
    200,
  );
  for (const [url, method, body] of [
    [`/boards/${id}/versions`, "POST", { id: randomUUID(), title: "No" }],
    [`/boards/${id}/versions/${v}/copies`, "POST", { title: "No" }],
    [
      `/teams/${team}/templates`,
      "POST",
      { title: "No", description: "", boardId: id },
    ],
    [
      `/teams/${team}/boards/${id}/organization`,
      "PUT",
      { title: "No", projectId: null, revision: 0 },
    ],
  ])
    assert.equal((await request(url, method, body, editor)).status, 403, url);
  const thread = randomUUID();
  await request(`/boards/${id}/comments`, "POST", {
    action: "create",
    id: thread,
    objectId: null,
    body: "Review",
  });
  assert.equal(
    (
      await request(
        `/boards/${id}/comments`,
        "POST",
        { action: "resolve", threadId: thread, version: 1, resolved: true },
        editor,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await customize(id, "editor", "editor", {
        content: true,
        comments: true,
        files: true,
        workshop: false,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/comments`,
        "POST",
        { action: "resolve", threadId: thread, version: 2, resolved: false },
        editor,
      )
    ).status,
    403,
  );
});

test("strict custom permission payloads reject incomplete, unknown and inactive combinations and reset with inheritance", async () => {
  const id = await board();
  for (const [role, caps] of [
    ["editor", { content: true }],
    [
      "editor",
      {
        content: true,
        comments: true,
        files: true,
        workshop: true,
        admin: true,
      },
    ],
    [null, boardCapabilities("editor")],
    ["none", boardCapabilities("viewer")],
  ])
    assert.equal((await customize(id, "viewer", role, caps)).status, 400);
  assert.equal(
    (await customize(id, "viewer", "viewer", boardCapabilities("editor")))
      .status,
    200,
  );
  assert.equal((await customize(id, "viewer", null, null)).status, 200);
  assert.deepEqual(
    (await request(`/boards/${id}`, "GET", undefined, viewer)).data
      .capabilities,
    boardCapabilities("viewer"),
  );
});

test(
  "concurrent board permission changes serialize and accept exactly one reviewed revision",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board(),
      member = await permission(id, "viewer");
    const responses = await Promise.all([
      setPermission(id, member, "none"),
      setPermission(id, member, "editor"),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const current = await permission(id, "viewer");
    assert.ok(["none", "editor"].includes(current.override_role));
    assert.notEqual(current.revision, member.revision);
  },
);

test("commenter accounts and guest links can comment and edit their own posts but cannot mutate board, files or moderation", async () => {
  const id = await board();
  const issued = await request(path(id), "POST", {
    role: "commenter",
    label: "Feedback",
  });
  assert.equal(issued.status, 201);
  const guest = guestHeaders(issued.data.token);
  for (const headers of [commenter, guest]) {
    const author = await request(
      `/boards/${id}/comment-author`,
      "GET",
      undefined,
      headers,
    );
    const actor = { ...headers, cookie: headers.cookie || author.cookie };
    assert.equal(
      (await request(`/boards/${id}`, "GET", undefined, actor)).data.role,
      "commenter",
    );
    const threadId = randomUUID();
    const create = await request(
      `/boards/${id}/comments`,
      "POST",
      { action: "create", id: threadId, objectId: null, body: "Feedback" },
      actor,
    );
    assert.equal(create.status, 200);
    assert.equal(
      (
        await request(
          `/boards/${id}/comments`,
          "POST",
          {
            action: "edit",
            threadId,
            messageId: threadId,
            version: 1,
            body: "Präzisiert",
          },
          actor,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          `/boards/${id}/comments`,
          "POST",
          { action: "reply", threadId, id: randomUUID(), body: "Antwort" },
          actor,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          `/boards/${id}/comments`,
          "POST",
          { action: "resolve", threadId, version: 3, resolved: true },
          actor,
        )
      ).status,
      403,
    );
    for (const [suffix, method, body] of [
      ["scene", "PUT", { elements: [shape("forbidden")], files: {} }],
      ["files", "POST", { name: "x.txt", data: "eA==" }],
      ["images", "POST", { name: "x.png", data: "eA==" }],
      ["timer", "PUT", { action: "start", seconds: 60, revision: 0 }],
      ["voting", "POST", {}],
    ])
      assert.equal(
        (await request(`/boards/${id}/${suffix}`, method, body, actor)).status,
        403,
        suffix,
      );
    assert.equal(
      (await request(`/boards/${id}`, "PATCH", { title: "Forbidden" }, actor))
        .status,
      403,
    );
  }
  assert.equal(
    (
      await request(
        `/teams/${team}/boards`,
        "POST",
        { title: "Forbidden" },
        commenter,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/comments`,
        "POST",
        { action: "create", id: randomUUID(), objectId: null, body: "No" },
        viewer,
      )
    ).status,
    403,
  );
});

test("board exceptions restrict and elevate individual members without changing team membership or other boards", async () => {
  const id = await board(),
    other = await board();
  let m = await permission(id, "editor");
  assert.equal(m.effective_role, "editor");
  assert.equal((await setPermission(id, m, "commenter")).status, 200);
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, editor)).data.role,
    "commenter",
  );
  assert.equal(
    (await request(`/boards/${other}`, "GET", undefined, editor)).data.role,
    "editor",
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [], files: {} },
        editor,
      )
    ).status,
    403,
  );
  m = await permission(id, "viewer");
  assert.equal((await setPermission(id, m, "editor")).status, 200);
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [shape("allowed")], files: {} },
        viewer,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, viewer)).data
      .canCreateBoards,
    false,
  );
  assert.equal(
    (await request(`/boards/${other}`, "GET", undefined, viewer)).data.role,
    "viewer",
  );
  assert.equal(
    (await request(`/boards/${id}/invites`, "POST", { role: "viewer" }, viewer))
      .status,
    403,
  );
});

test("blocked board disappears from library and denies every read route including a supplied valid guest token", async () => {
  const id = await board();
  const file = await request(`/boards/${id}/files`, "POST", {
    name: "secret.txt",
    data: "eA==",
  });
  const versionId = randomUUID();
  assert.equal(
    (
      await request(`/boards/${id}/versions`, "POST", {
        id: versionId,
        title: "Snapshot",
      })
    ).status,
    201,
  );
  const token = (await request(path(id), "POST", { role: "editor" })).data
    .token;
  assert.equal(
    (await setPermission(id, await permission(id, "editor"), "none")).status,
    200,
  );
  const credentials = { ...editor, "x-guest-token": token };
  for (const suffix of [
    "",
    "/files",
    `/files/${file.data.id}`,
    "/comments",
    "/timer",
    "/voting",
    "/versions",
    `/versions/${versionId}`,
    `/versions/${versionId}/images/missing`,
  ])
    assert.equal(
      (await request(`/boards/${id}${suffix}`, "GET", undefined, credentials))
        .status,
      403,
      suffix,
    );
  assert.equal(
    (await request(`/boards/${id}/ticket`, "POST", {}, credentials)).status,
    403,
  );
  const list = await request(
    `/teams/${team}/boards`,
    "GET",
    undefined,
    credentials,
  );
  assert.equal(
    list.data.some((b) => b.id === id),
    false,
  );
  assert.equal(
    (
      await request(
        `/teams/${team}/boards/${id}/favorite`,
        "PUT",
        { favorite: true },
        credentials,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/teams/${team}/boards/${id}/organization`,
        "PUT",
        { title: "Leak", projectId: null, revision: 0 },
        credentials,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        `/teams/${team}/templates`,
        "POST",
        { title: "Leak", description: "", boardId: id },
        credentials,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guestHeaders(token)))
      .status,
    200,
  );
});

test("permission writes require owners and reject stale team revisions and inheritance ABA", async () => {
  const id = await board(),
    original = await permission(id, "viewer");
  for (const headers of [editor, viewer, commenter, outsider]) {
    assert.equal(
      (await request(`/boards/${id}/permissions`, "GET", undefined, headers))
        .status,
      403,
    );
    assert.equal(
      (await setPermission(id, original, "editor", headers)).status,
      403,
    );
  }
  const owner = await permission(id, "Owner");
  assert.equal((await setPermission(id, owner, "none")).status, 403);
  assert.equal((await setPermission(id, original, "commenter")).status, 200);
  assert.equal((await setPermission(id, original, "editor")).status, 409);
  const changed = await permission(id, "viewer");
  assert.equal((await setPermission(id, changed, null)).status, 200);
  assert.equal((await permission(id, "viewer")).effective_role, "viewer");
  assert.equal((await setPermission(id, original, "none")).status, 409);
  const latest = await permission(id, "viewer");
  assert.equal(
    (
      await request(`/teams/${team}/members/${latest.id}`, "PUT", {
        role: "commenter",
        revision: latest.member_revision,
      })
    ).status,
    200,
  );
  assert.equal((await setPermission(id, latest, "editor")).status, 409);
  const reset = await permission(id, "viewer");
  assert.equal(
    (
      await request(`/teams/${team}/members/${reset.id}`, "PUT", {
        role: "viewer",
        revision: reset.member_revision,
      })
    ).status,
    200,
  );
});

test("removing and readding membership does not revive previous board overrides", async () => {
  const id = await board();
  let m = await permission(id, "viewer");
  assert.equal((await setPermission(id, m, "editor")).status, 200);
  assert.equal(
    (
      await request(`/teams/${team}/members/${m.id}`, "DELETE", {
        revision: m.member_revision,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(`/teams/${team}/members`, "POST", {
        email: "viewer@example.org",
        role: "viewer",
      })
    ).status,
    200,
  );
  m = await permission(id, "viewer");
  assert.equal(m.override_role, null);
  assert.equal(m.effective_role, "viewer");
});

test("changed board permissions disconnect existing live sessions and reject old write requests", async (t) => {
  const id = await board();
  const ticket = await request(`/boards/${id}/ticket`, "POST", {}, editor);
  const ws = new WebSocket(
    base.replace("http", "ws") + "/live?ticket=" + ticket.data.ticket,
    { origin },
  );
  t.after(() => ws.terminate());
  await once(ws, "open");
  const closed = once(ws, "close");
  assert.equal(
    (await setPermission(id, await permission(id, "editor"), "none")).status,
    200,
  );
  const [code] = await closed;
  assert.equal(code, 1012);
  assert.equal(
    (
      await request(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [], files: {} },
        editor,
      )
    ).status,
    403,
  );
});

test("source board restrictions protect versions and template copies while team creation rights remain separate", async () => {
  const id = await board(),
    version = randomUUID();
  assert.equal(
    (
      await request(`/boards/${id}/versions`, "POST", {
        id: version,
        title: "Original",
      })
    ).status,
    201,
  );
  assert.equal(
    (await setPermission(id, await permission(id, "editor"), "commenter"))
      .status,
    200,
  );
  assert.equal(
    (await request(`/boards/${id}/versions`, "GET", undefined, editor)).status,
    200,
  );
  for (const [url, body] of [
    [`/boards/${id}/versions`, { id: randomUUID(), title: "No" }],
    [`/boards/${id}/versions/${version}/copies`, { title: "No" }],
    [`/teams/${team}/templates`, { title: "No", description: "", boardId: id }],
  ])
    assert.equal((await request(url, "POST", body, editor)).status, 403, url);
  assert.equal(
    (await setPermission(id, await permission(id, "viewer"), "editor")).status,
    200,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/versions`,
        "POST",
        { id: randomUUID(), title: "Allowed snapshot" },
        viewer,
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await request(
        `/boards/${id}/versions/${version}/copies`,
        "POST",
        { title: "No new team board" },
        viewer,
      )
    ).status,
    403,
  );
});

test(
  "schema upgrade expands legacy role checks without altering existing memberships and is repeatable",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    // All persisted members/invites here use legacy roles except the dedicated commenter.
    await db.query("UPDATE members SET role='viewer' WHERE role='commenter'");
    await db.query("UPDATE invites SET role='viewer' WHERE role='commenter'");
    await db.query("ALTER TABLE members DROP CONSTRAINT members_role_check");
    await db.query(
      "ALTER TABLE members ADD CONSTRAINT members_role_check CHECK(role IN ('owner','editor','viewer'))",
    );
    await db.query("ALTER TABLE invites DROP CONSTRAINT invites_role_check");
    await db.query(
      "ALTER TABLE invites ADD CONSTRAINT invites_role_check CHECK(role IN ('editor','viewer'))",
    );
    const before = (
      await db.query("SELECT user_id,role FROM members ORDER BY user_id")
    ).rows;
    const sql = await readFile(
      new URL("../server/schema.sql", import.meta.url),
      "utf8",
    );
    await db.query(sql);
    await db.query(sql);
    assert.deepEqual(
      (await db.query("SELECT user_id,role FROM members ORDER BY user_id"))
        .rows,
      before,
    );
    const member = (
      await db.query("SELECT id FROM users WHERE name='commenter'")
    ).rows[0];
    await db.query("UPDATE members SET role='commenter' WHERE user_id=$1", [
      member.id,
    ]);
    assert.equal(
      (await request(`/teams/${team}/members`)).data.find(
        (m) => m.id === member.id,
      ).role,
      "commenter",
    );
    const id = await board();
    assert.equal(
      (await request(path(id), "POST", { role: "commenter" })).status,
      201,
    );
  },
);
