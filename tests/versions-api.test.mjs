import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAssetStore } from "../server/asset-store.mjs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { newDb } from "pg-mem";
import pg from "pg";
import sharp from "sharp";
import WebSocket from "ws";
import { createApp } from "../server/app.mjs";
let db, adminDb, schema, runtime, base, cookie, team, editor, viewer, outsider;
let assetDirectory;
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
const path = (id) => `/boards/${id}/versions`;
async function save(
  id,
  title = "Checkpoint",
  key = randomUUID(),
  headers = {},
) {
  return request(path(id), "POST", { id: key, title }, headers);
}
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
    schema = "wibo_versions_" + randomUUID().replaceAll("-", "");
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
  assetDirectory = await mkdtemp(join(tmpdir(), "wibo-version-assets-"));
  runtime = createApp(db, {
    origin,
    setupKey: "versions-test-setup-key",
    assetStore: await openAssetStore(assetDirectory),
  });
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
  if (assetDirectory)
    await rm(assetDirectory, { recursive: true, force: true });
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});
test("version access requires team membership; guests, viewers and editors have distinct rights", async () => {
  const id = await board(),
    saved = await save(id);
  assert.equal(saved.status, 201);
  const key = saved.data.id;
  const invite = (
    await request(`/boards/${id}/invites`, "POST", { role: "editor" })
  ).data;
  const guest = { cookie: "", "x-guest-token": invite.token };
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, guest)).data
      .canUseVersions,
    false,
  );
  assert.equal(
    (await request(`/boards/${id}`, "GET", undefined, viewer)).data
      .canUseVersions,
    true,
  );
  for (const headers of [
    guest,
    outsider,
    { ...outsider, "x-guest-token": invite.token },
  ]) {
    const expected = headers.cookie ? 403 : 401;
    for (const [suffix, method, body] of [
      ["", "GET"],
      [`/${key}`, "GET"],
      [`/${key}/images/${randomUUID()}`, "GET"],
      ["", "POST", { id: randomUUID(), title: "Denied" }],
      [`/${key}/copies`, "POST", { title: "Denied" }],
      [`/${key}`, "DELETE"],
    ])
      assert.equal(
        (await request(path(id) + suffix, method, body, headers)).status,
        expected,
      );
  }
  assert.equal((await request(path(id), "GET", undefined, viewer)).status, 200);
  assert.equal(
    (await request(path(id) + `/${key}`, "GET", undefined, viewer)).status,
    200,
  );
  assert.equal((await save(id, "Denied", randomUUID(), viewer)).status, 403);
  assert.equal(
    (
      await request(
        path(id) + `/${key}/copies`,
        "POST",
        { title: "Denied" },
        viewer,
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(path(id) + `/${key}`, "DELETE", undefined, editor)).status,
    403,
  );
  assert.equal(
    (await save(id, "Editor checkpoint", randomUUID(), editor)).status,
    201,
  );
  assert.equal(
    (
      await request(
        path(id) + `/${key}/copies`,
        "POST",
        { title: "Editor copy" },
        editor,
      )
    ).status,
    201,
  );
  const other = await board("Other");
  for (const [suffix, method, body] of [
    [`/${key}`, "GET"],
    [`/${key}/images/${randomUUID()}`, "GET"],
    [`/${key}/copies`, "POST", { title: "Denied" }],
  ])
    assert.equal(
      (await request(path(other) + suffix, method, body)).status,
      404,
    );
  await request(path(other) + `/${key}`, "DELETE");
  assert.equal((await request(path(id) + `/${key}`)).status, 200);
});
test("snapshots are immutable, named, idempotent and list metadata without scene contents", async () => {
  const id = await board();
  await scene(id, [shape("a"), shape("gone", { isDeleted: true })]);
  const key = randomUUID(),
    saved = await save(id, " Before workshop ", key);
  assert.equal(saved.status, 201);
  assert.equal(saved.data.title, "Before workshop");
  assert.equal(saved.data.objectCount, 1);
  await scene(id, [shape("a", { version: 2, text: "Changed" })]);
  assert.equal((await save(id, "Before workshop", key)).status, 200);
  assert.equal((await save(id, "Another name", key)).status, 409);
  assert.equal((await save(await board(), "Before workshop", key)).status, 409);
  const list = (await request(path(id))).data;
  assert.equal(list.length, 1);
  assert.ok(!("scene" in list[0]));
  assert.equal(list[0].author, "Owner");
  const detail = (await request(path(id) + `/${key}`)).data;
  assert.equal(detail.scene.elements[0].text, "Original");
  assert.equal(detail.scene.elements.length, 1);
  assert.equal(
    (
      await request(path(id), "POST", {
        id: randomUUID(),
        title: "Spoofed",
        scene: { elements: [] },
      })
    ).status,
    400,
  );
  assert.equal((await save(id, " ")).status, 400);
  const made = await request(path(id) + `/${key}/copies`, "POST", {
    title: "Restored",
  });
  assert.equal(made.status, 201);
  const copy = (await request(`/boards/${made.data.id}`)).data;
  assert.equal(copy.scene.elements[0].text, "Original");
  assert.notEqual(copy.scene.elements[0].id, "a");
  assert.equal(
    (await request(`/boards/${id}`)).data.scene.elements[0].text,
    "Changed",
  );
});
test("saved images survive source loss and version deletion without affecting restored boards", async (t) => {
  const id = await board(),
    png = await sharp({
      create: { width: 30, height: 20, channels: 3, background: "#246bce" },
    })
      .png()
      .toBuffer();
  const upload = await request(`/boards/${id}/images`, "POST", {
    name: "source.png",
    data: png.toString("base64"),
  });
  assert.equal(upload.status, 201);
  const asset = upload.data.id;
  await scene(id, [
    shape("image", { type: "image", assetId: asset }),
    shape("frame", {
      type: "frame",
      lock: "all",
      frameOrder: 2,
      groupPath: ["outer", "inner"],
    }),
    shape("child", { lock: "position", groupPath: ["outer"] }),
  ]);
  await request(`/boards/${id}/files`, "POST", {
    name: "private.txt",
    data: Buffer.from("not copied").toString("base64"),
  });
  await request(`/boards/${id}/comments`, "POST", {
    action: "create",
    id: randomUUID(),
    objectId: null,
    body: "Not copied",
  });
  const saved = await save(id);
  assert.equal(saved.status, 201);
  assert.equal(saved.data.imageCount, 1);
  const key = saved.data.id;
  const bytes = Buffer.from(
    await (
      await fetch(base + `/api/boards/${id}/images/${asset}`, {
        headers: { cookie },
      })
    ).arrayBuffer(),
  );
  const project = randomUUID();
  await db.query("INSERT INTO projects (id,team_id,title) VALUES ($1,$2,$3)", [
    project,
    team,
    "Current project",
  ]);
  await db.query("UPDATE boards SET project_id=$1 WHERE id=$2", [project, id]);
  await db.query("DELETE FROM attachments WHERE id=$1", [asset]);
  const made = await request(path(id) + `/${key}/copies`, "POST", {
    title: "Restored images",
  });
  assert.equal(made.status, 201);
  const copy = (await request(`/boards/${made.data.id}`)).data,
    image = copy.scene.elements.find((i) => i.type === "image");
  assert.equal(copy.project_id, project);
  assert.notEqual(image.assetId, asset);
  assert.deepEqual(copy.scene.elements.map((i) => i.lock).sort(), [
    "all",
    "none",
    "position",
  ]);
  assert.equal(
    copy.scene.elements.find((i) => i.lock === "all").groupPath[0],
    copy.scene.elements.find((i) => i.lock === "position").groupPath[0],
  );
  assert.notEqual(copy.scene.elements[1].groupPath[0], "outer");
  assert.equal((await request(`/boards/${copy.id}/files`)).data.length, 1);
  assert.equal(
    (await request(`/boards/${copy.id}/comments`)).data.threads.length,
    0,
  );
  assert.equal(
    (await request(`/boards/${copy.id}/timer`)).data.timer.status,
    "idle",
  );
  assert.equal((await request(`/boards/${copy.id}/voting`)).data.round, null);
  assert.equal((await request(`/boards/${copy.id}/invites`)).data.length, 0);
  await t.test(
    "PostgreSQL retains exact independently copied binary data",
    { skip: !process.env.WIBO_TEST_DATABASE_URL },
    async () => {
      for (const url of [
        `/api${path(id)}/${key}/images/${asset}`,
        `/api/boards/${copy.id}/images/${image.assetId}`,
      ]) {
        const response = await fetch(base + url, { headers: { cookie } });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      }
    },
  );
  assert.equal((await request(path(id) + `/${key}`, "DELETE")).status, 200);
  assert.equal((await request(path(id) + `/${key}`)).status, 404);
  assert.equal(
    (await db.query("SELECT id FROM version_assets WHERE version_id=$1", [key]))
      .rows.length,
    0,
  );
  assert.equal(
    (await request(`/boards/${copy.id}`)).data.scene.elements.length,
    3,
  );
  assert.equal((await request(`/boards/${id}`)).data.scene.elements.length, 3);
  assert.equal(
    (
      await fetch(base + `/api/boards/${copy.id}/images/${image.assetId}`, {
        headers: { cookie },
      })
    ).status,
    200,
  );
});
test("missing images fail atomically both when capturing and when restoring", async () => {
  const id = await board();
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({
      elements: [shape("image", { type: "image", assetId: randomUUID() })],
      files: {},
    }),
    id,
  ]);
  assert.equal((await save(id)).status, 409);
  assert.equal((await request(path(id))).data.length, 0);
  await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    JSON.stringify({ elements: [], files: {} }),
    id,
  ]);
  const saved = await save(id);
  assert.equal(saved.status, 201);
  await db.query("UPDATE board_versions SET scene=$1 WHERE id=$2", [
    JSON.stringify({
      elements: [shape("image", { type: "image", assetId: randomUUID() })],
      files: {},
    }),
    saved.data.id,
  ]);
  const before = await count("boards");
  assert.equal(
    (
      await request(path(id) + `/${saved.data.id}/copies`, "POST", {
        title: "Invalid",
      })
    ).status,
    409,
  );
  assert.equal(await count("boards"), before);
});
async function seed(id, n) {
  for (let i = 0; i < n; i++)
    await db.query(
      "INSERT INTO board_versions (id,board_id,title,scene,created,source_updated,author,object_count,image_count) VALUES ($1,$2,$3,$4,$5,$5,$6,0,0)",
      [
        randomUUID(),
        id,
        "Seed " + i,
        JSON.stringify({ elements: [], files: {} }),
        i,
        "Owner",
      ],
    );
}
test("30-version quota allows retries and is released only by authorized deletion", async () => {
  const id = await board();
  await seed(id, 29);
  const key = randomUUID();
  assert.equal((await save(id, "Last", key)).status, 201);
  assert.equal((await save(id, "Last", key)).status, 200);
  assert.equal((await save(id)).status, 422);
  assert.equal(
    (await request(path(id) + `/${key}`, "DELETE", undefined, viewer)).status,
    403,
  );
  assert.equal((await save(id)).status, 422);
  assert.equal((await request(path(id) + `/${key}`, "DELETE")).status, 200);
  assert.equal((await save(id)).status, 201);
  assert.equal((await request(path(id))).data.length, 30);
});
test(
  "PostgreSQL serializes quota competition and concurrent retries",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const id = await board();
    await seed(id, 29);
    const last = await Promise.all([save(id), save(id)]);
    assert.deepEqual(last.map((r) => r.status).sort(), [201, 422]);
    assert.equal((await request(path(id))).data.length, 30);
    const other = await board(),
      key = randomUUID();
    const same = await Promise.all([
      save(other, "Same", key),
      save(other, "Same", key),
    ]);
    assert.deepEqual(same.map((r) => r.status).sort(), [200, 201]);
    assert.equal((await request(path(other))).data.length, 1);
  },
);
test("live version invalidations reach team members but never invited guests", async (t) => {
  const id = await board(),
    invite = (
      await request(`/boards/${id}/invites`, "POST", { role: "viewer" })
    ).data;
  async function connect(headers) {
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
  const member = await connect(viewer),
    guest = await connect({ cookie: "", "x-guest-token": invite.token });
  const received = new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("No version invalidation")),
      3000,
    );
    member.ws.on("message", (raw) => {
      if (JSON.parse(raw.toString()).type === "versions") {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
  assert.equal((await save(id)).status, 201);
  await received;
  await new Promise((resolve) => {
    guest.ws.once("pong", resolve);
    guest.ws.ping();
  });
  assert.ok(!guest.messages.some((m) => m.type === "versions"));
  assert.ok(!member.messages.find((m) => m.type === "versions").scene);
});
