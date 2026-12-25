import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";
import { openAssetStore } from "../server/asset-store.mjs";
import { exportAssets, importAssets } from "../server/asset-archive.mjs";
import { byteRange, validateMedia } from "../server/media.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { mediaItem } from "../src/media.ts";
import { fileUsage, fileKind } from "../src/file-library.ts";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { transferClipboardImages } from "../src/clipboard-image-transfer.ts";
import { renderSvg } from "../src/export.ts";
import { mergeScene } from "../server/scene.mjs";
import { EditorHistory, allowedChange } from "../src/editor.ts";

let db, adminDb, schema, runtime, base, cookie, team, store, directory;
const origin = "http://localhost:5173";
const mp4 = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from("ftypisom"),
  Buffer.alloc(128, 17),
]);
async function req(path, method = "GET", body, headers = {}) {
  return fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      cookie: cookie || "",
      "content-type": "application/json",
      ...headers,
    },
    body:
      body === undefined
        ? undefined
        : Buffer.isBuffer(body)
          ? body
          : JSON.stringify(body),
  });
}
async function json(path, method = "GET", body, headers) {
  const res = await req(path, method, body, headers);
  const data = await res.json();
  assert.ok(res.ok, `${res.status}: ${JSON.stringify(data)}`);
  return data;
}
async function board() {
  return (await json(`/teams/${team}/boards`, "POST", { title: "Media test" }))
    .id;
}
async function upload(id, data = mp4, headers = {}) {
  return req(
    `/boards/${id}/media?name=Film.mp4&type=video%2Fmp4`,
    "POST",
    data,
    { "content-type": "application/octet-stream", ...headers },
  );
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_media_" + randomUUID().replaceAll("-", "");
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
  directory = await mkdtemp(join(tmpdir(), "wibo-media-test-"));
  store = await openAssetStore(directory);
  runtime = createApp(db, {
    origin,
    setupKey: "media-test-setup-key",
    assetStore: store,
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + runtime.server.address().port;
  const setup = await req("/setup", "POST", {
    name: "Owner",
    email: "owner@media.test",
    password: "media-test-password",
    key: "media-test-setup-key",
  });
  assert.equal(setup.status, 200);
  cookie = setup.headers.get("set-cookie").split(";")[0];
  team = (await json("/teams"))[0].id;
});
after(async () => {
  await runtime?.close();
  await db?.end();
  if (directory) await rm(directory, { recursive: true, force: true });
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});
test("media upload streams to the file volume; authenticated ranges, HEAD and restart preserve exact bytes", async () => {
  const id = await board(),
    uploadRes = await upload(id);
  assert.equal(uploadRes.status, 201);
  const asset = await uploadRes.json(),
    path = `/boards/${id}/media/${asset.id}`;
  const stored = (
    await db.query("SELECT * FROM attachments WHERE id=$1", [asset.id])
  ).rows[0];
  assert.equal(stored.data, null);
  assert.equal(stored.size, mp4.length);
  assert.deepEqual(await readFile(store.file(stored.storage_key)), mp4);
  for (const [range, start, end] of [
    ["bytes=0-9", 0, 9],
    ["bytes=12-", 12, mp4.length - 1],
    ["bytes=-8", mp4.length - 8, mp4.length - 1],
    ["bytes=0-9999", 0, mp4.length - 1],
  ]) {
    const res = await req(path, "GET", undefined, { range });
    assert.equal(res.status, 206);
    assert.equal(
      res.headers.get("content-range"),
      `bytes ${start}-${end}/${mp4.length}`,
    );
    assert.deepEqual(
      Buffer.from(await res.arrayBuffer()),
      mp4.subarray(start, end + 1),
    );
  }
  for (const range of [
    "bytes=999-",
    "bytes=-0",
    "bytes=10-2",
    "bytes=1-2,4-5",
    "bytes=-",
    "bytes=9007199254740992-",
  ]) {
    const res = await req(path, "GET", undefined, { range });
    assert.equal(res.status, 416);
    assert.equal(res.headers.get("content-range"), `bytes */${mp4.length}`);
  }
  const head = await req(path, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(mp4.length));
  assert.equal(await head.text(), "");
  assert.equal((await req(path, "GET", undefined, { cookie: "" })).status, 403);
  const another = await board();
  assert.equal((await req(`/boards/${another}/media/${asset.id}`)).status, 404);
  await runtime.close();
  runtime = createApp(db, {
    origin,
    setupKey: "media-test-setup-key",
    assetStore: await openAssetStore(directory),
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + runtime.server.address().port;
  assert.deepEqual(Buffer.from(await (await req(path)).arrayBuffer()), mp4);
});
test("viewer guest native-player grant is scoped, HttpOnly and rechecks revocation and expiry", async () => {
  const id = await board(),
    asset = await (await upload(id)).json();
  const invite = await json(`/boards/${id}/invites`, "POST", {
    role: "viewer",
  });
  const headers = { cookie: "", "x-guest-token": invite.token };
  assert.equal((await upload(id, mp4, headers)).status, 403);
  const session = await req(`/boards/${id}/media/session`, "POST", {}, headers);
  assert.equal(session.status, 200);
  const setCookie = session.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  assert.ok(!setCookie.includes(invite.token));
  const native = { cookie: setCookie.split(";")[0], range: "bytes=0-11" };
  assert.equal(
    (await req(`/boards/${id}/media/${asset.id}`, "GET", undefined, native))
      .status,
    206,
  );
  const other = await board(),
    otherAsset = await (await upload(other)).json();
  assert.equal(
    (
      await req(
        `/boards/${other}/media/${otherAsset.id}`,
        "GET",
        undefined,
        native,
      )
    ).status,
    403,
  );
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() - 1000,
    invite.id,
  ]);
  assert.equal(
    (await req(`/boards/${id}/media/${asset.id}`, "GET", undefined, native))
      .status,
    403,
  );
  await db.query("UPDATE invites SET expires=$1 WHERE id=$2", [
    Date.now() + 60000,
    invite.id,
  ]);
  await db.query("DELETE FROM invites WHERE id=$1", [invite.id]);
  assert.equal(
    (await req(`/boards/${id}/media/${asset.id}`, "GET", undefined, native))
      .status,
    403,
  );
});
test("media scene validation, locks, file usage and delete protection include all three layouts", async () => {
  const id = await board(),
    asset = await (await upload(id)).json();
  const items = ["bar", "window", "modal"].map((mode, n) => ({
    ...mediaItem(asset, n * 450, 0, mode),
    lock: n === 0 ? "all" : n === 1 ? "position" : "none",
  }));
  assert.ok(sceneSchema.safeParse({ elements: items, files: {} }).success);
  await json(`/boards/${id}/scene`, "PUT", { elements: items, files: {} });
  assert.equal(
    (await req(`/boards/${id}/files/${asset.id}`, "DELETE", {})).status,
    409,
  );
  assert.equal(fileUsage(items).get(asset.id).active, 3);
  assert.equal(fileKind({ ...asset }), "video");
  const wrong = { ...items[2], id: randomUUID(), type: "audio" };
  assert.equal(
    (await req(`/boards/${id}/scene`, "PUT", { elements: [wrong], files: {} }))
      .status,
    422,
  );
  assert.equal(
    sceneSchema.safeParse({
      elements: [{ ...items[2], type: "box" }],
      files: {},
    }).success,
    false,
  );
  assert.equal(
    sceneSchema.safeParse({
      elements: [{ ...items[2], playerMode: "unknown" }],
      files: {},
    }).success,
    false,
  );
});
test("media survives templates, saved versions, cross-board clipboard and archive restore without duplicating bytes", async (t) => {
  const id = await board(),
    asset = await (await upload(id)).json();
  const item = mediaItem(asset, 0, 0, "bar");
  await json(`/boards/${id}/scene`, "PUT", { elements: [item], files: {} });
  const version = await json(`/boards/${id}/versions`, "POST", {
    id: randomUUID(),
    title: "Media",
  });
  const copy = await json(
    `/boards/${id}/versions/${version.id}/copies`,
    "POST",
    { title: "Copy" },
  );
  const template = await json(`/teams/${team}/templates`, "POST", {
    title: "Media",
    description: "",
    boardId: id,
  });
  const fromTemplate = await json(
    `/teams/${team}/templates/${template.id}/boards`,
    "POST",
    { title: "Template copy" },
  );
  for (const destination of [copy.id, fromTemplate.id]) {
    const scene = (await json(`/boards/${destination}`)).scene;
    assert.equal(scene.elements[0].type, "video");
    assert.equal(scene.elements[0].playerMode, "bar");
    assert.notEqual(scene.elements[0].assetId, asset.id);
    assert.deepEqual(
      Buffer.from(
        await (
          await req(`/boards/${destination}/media/${scene.elements[0].assetId}`)
        ).arrayBuffer(),
      ),
      mp4,
    );
  }
  const dest = await board(),
    payload = parseClipboard(copyObjects([item], [item.id], id, origin).text);
  const transfer = await transferClipboardImages(payload, dest, {
    origin,
    signal: new AbortController().signal,
    canTransfer: () => true,
    progress: () => {},
    copyMedia: (source, asset) =>
      json(`/boards/${dest}/media/copy`, "POST", { source, asset }),
    download: () => {
      throw Error("No media buffering");
    },
  });
  assert.equal(transfer.ok, true);
  const pasted = pasteObjects(
    payload,
    { x: 0, y: 0 },
    { elements: [], files: {} },
    transfer.assets,
  );
  await json(`/boards/${dest}/scene`, "PUT", { elements: pasted, files: {} });
  assert.equal(pasted[0].playerMode, "bar");
  assert.notEqual(pasted[0].assetId, asset.id);
  const restoreDir = await mkdtemp(join(tmpdir(), "wibo-media-restore-"));
  t.after(() => rm(restoreDir, { recursive: true, force: true }));
  const target = await openAssetStore(restoreDir);
  await importAssets(target, exportAssets(store));
  assert.deepEqual(await target.entries(), await store.entries());
  for (const key of await target.entries())
    assert.deepEqual(
      await readFile(target.file(key)),
      await readFile(store.file(key)),
    );
});
test("uploads reject disguised files and bounded storage cleans failed or aborted streams", async () => {
  const id = await board();
  assert.equal(
    (await upload(id, Buffer.from("<html>not video</html>"))).status,
    422,
  );
  assert.equal(
    (
      await req(
        `/boards/${id}/media?name=test.mp4&type=text%2Fhtml`,
        "POST",
        mp4,
        { "content-type": "application/octet-stream" },
      )
    ).status,
    400,
  );
  const keys = await store.entries();
  await assert.rejects(
    store.ingest([mp4], { limit: 10, validate: () => {} }),
    /groß/,
  );
  async function* broken() {
    yield mp4;
    throw Error("Upload aborted");
  }
  await assert.rejects(
    store.ingest(broken(), { limit: 10000, validate: () => {} }),
    /aborted/,
  );
  assert.deepEqual(await store.entries(), keys);
  assert.equal(
    (await readdir(join(directory, "objects"))).some((n) =>
      n.startsWith(".pending-"),
    ),
    false,
  );
  assert.throws(() => validateMedia(mp4, mp4.length, "audio/wav"));
  assert.equal(byteRange("bytes=9007199254740992-", 100), false);
});

test("media exceeds the attachment limit, native downloads stream, and audio uses its own type", async () => {
  const id = await board();
  const large = Buffer.concat([mp4, Buffer.alloc(6 * 1024 * 1024)]);
  const uploaded = await upload(id, large);
  assert.equal(uploaded.status, 201);
  const asset = await uploaded.json();
  assert.equal(asset.size, large.length);
  const response = await req(
    `/boards/${id}/media/${asset.id}?download=1`,
    "GET",
    undefined,
    { range: "bytes=-16" },
  );
  assert.equal(response.status, 206);
  assert.match(
    response.headers.get("content-disposition"),
    /attachment;.*Film.mp4/,
  );
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    large.subarray(-16),
  );
  const wav = Buffer.alloc(44);
  wav.write("RIFF");
  wav.write("WAVE", 8);
  const audio = await req(
    `/boards/${id}/media?name=Test.wav&type=audio%2Fwav`,
    "POST",
    wav,
    { "content-type": "application/octet-stream" },
  );
  assert.equal(audio.status, 201);
  const record = await audio.json();
  const item = mediaItem(record, 0, 0, "bar");
  assert.equal(item.type, "audio");
  await json(`/boards/${id}/scene`, "PUT", { elements: [item], files: {} });
  assert.equal(
    (await req(`/boards/${id}/media/${record.id}`, "HEAD")).headers.get(
      "content-type",
    ),
    "audio/wav",
  );
});

test("file-only account permissions allow uploads but not scene changes; later revocation blocks reads", async () => {
  const email = "media-reader@example.org",
    password = "media-test-password";
  const user = await json("/users", "POST", {
    name: "Media reader",
    email,
    password,
  });
  await json(`/teams/${team}/members`, "POST", { email, role: "viewer" });
  const login = await req("/login", "POST", { email, password });
  const headers = { cookie: login.headers.get("set-cookie").split(";")[0] };
  const id = await board();
  assert.equal((await upload(id, mp4, headers)).status, 403);
  const members = await json(`/boards/${id}/permissions`);
  const member = members.find((m) => m.id === user.id);
  await json(`/boards/${id}/permissions/${member.id}`, "PUT", {
    role: "viewer",
    capabilities: {
      content: false,
      files: true,
      comments: false,
      workshop: false,
    },
    revision: member.revision,
    memberRevision: member.member_revision,
  });
  const asset = await (await upload(id, mp4, headers)).json();
  assert.ok(asset.id);
  assert.equal(
    (
      await req(
        `/boards/${id}/scene`,
        "PUT",
        { elements: [mediaItem(asset, 0, 0)], files: {} },
        headers,
      )
    ).status,
    403,
  );
  assert.equal(
    (await req(`/boards/${id}/media/${asset.id}`, "HEAD", undefined, headers))
      .status,
    200,
  );
  await db.query("DELETE FROM members WHERE user_id=$1 AND team_id=$2", [
    user.id,
    team,
  ]);
  assert.equal(
    (await req(`/boards/${id}/media/${asset.id}`, "HEAD", undefined, headers))
      .status,
    403,
  );
  const other = await board();
  assert.equal(
    (
      await req(
        `/boards/${other}/media/copy`,
        "POST",
        { source: id, asset: asset.id },
        headers,
      )
    ).status,
    403,
  );
});

test("a guest revoked while uploading cannot commit a new attachment", async () => {
  const id = await board(),
    invite = await json(`/boards/${id}/invites`, "POST", { role: "editor" });
  const ingest = store.ingest;
  store.ingest = async (...args) => {
    const result = await ingest(...args);
    await db.query("DELETE FROM invites WHERE id=$1", [invite.id]);
    return result;
  };
  // The restart test created a new store object. Supply this instrumented store to the runtime.
  await runtime.close();
  runtime = createApp(db, {
    origin,
    setupKey: "media-test-setup-key",
    assetStore: store,
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + runtime.server.address().port;
  try {
    assert.equal(
      (await upload(id, mp4, { cookie: "", "x-guest-token": invite.token }))
        .status,
      403,
    );
  } finally {
    store.ingest = ingest;
  }
  assert.equal((await json(`/boards/${id}/files`)).length, 0);
});

test("media locks protect playback layout and static exports contain escaped placeholders", () => {
  const asset = {
    id: randomUUID(),
    name: "<Video & Audio>",
    media_type: "video/mp4",
  };
  const item = mediaItem(asset, 0, 0, "window");
  for (const lock of ["all", "position"]) {
    const original = { ...item, lock };
    assert.equal(
      allowedChange(original, { ...original, playerMode: "bar" }),
      false,
    );
    assert.throws(
      () =>
        mergeScene(
          { elements: [original], files: {} },
          {
            elements: [{ ...original, playerMode: "bar", version: 2 }],
            files: {},
          },
        ),
      /gesperrt/,
    );
  }
  const { svg } = renderSvg(
    { elements: [item], files: {} },
    [item],
    new Map(),
    (text) => text.length * 8,
  );
  assert.match(svg, /Auf dem Board abspielen/);
  assert.match(svg, /&lt;Video &amp; Audio&gt;/);
  assert.ok(!svg.includes("<video"));
  const history = new EditorHistory(),
    changed = { ...item, playerMode: "modal", version: 2 };
  history.record([item], [changed]);
  const undone = history.step([changed]);
  assert.equal(undone.items[0].playerMode, "window");
  assert.equal(history.step(undone.items, true).items[0].playerMode, "modal");
});
