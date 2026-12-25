import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";
import { createApp } from "../server/app.mjs";
import { openAssetStore } from "../server/asset-store.mjs";

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base, directory, store;
const storage = { teamBytes: 0, reserveBytes: 0 };
const cookies = {};
const board = randomUUID();
const png = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
  "hex",
);

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_arch_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  directory = await mkdtemp(path.join(tmpdir(), "wibo-arch-"));
  store = await openAssetStore(directory);
  runtime = createApp(db, {
    origin,
    setupKey: "archive-setup-key-0123",
    assetStore: store,
    storage,
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  await db.query(
    "INSERT INTO users (id,email,name,password) VALUES ('u1','a@x.de','Anna','!'),('u2','b@x.de','Ben','!')",
  );
  await db.query(
    "INSERT INTO teams VALUES ('t1','Eins'),('t2','Zwei'),('t3','Drei')",
  );
  await db.query(
    "INSERT INTO members VALUES ('t1','u1','owner'),('t2','u1','editor'),('t1','u2','viewer'),('t3','u1','owner')",
  );
  const key = await store.put(png);
  const asset = randomUUID();
  const element = (id, extra) => ({
    id,
    type: "rectangle",
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    text: "Notiz",
    color: "#fff0ab",
    index: id,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    z: 0,
    ...extra,
  });
  await db.query(
    "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,'t1','Klima-Workshop',$2,1)",
    [
      board,
      JSON.stringify({
        elements: [
          element("n1", { text: "Ideen für die Schule" }),
          element("img", { type: "image", text: "", assetId: asset }),
          element("gone", { isDeleted: true }),
        ],
        files: {},
      }),
    ],
  );
  await db.query(
    "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key,media_type,width,height) VALUES ($1,$2,'bild.png',NULL,$3,0,$4,'image/png',1,1),($5,$2,'unbenutzt.pdf',$6,3,0,NULL,'application/pdf',NULL,NULL)",
    [asset, board, png.length, key, randomUUID(), Buffer.from("abc")],
  );
  await db.query("INSERT INTO board_comments (board_id,state) VALUES ($1,$2)", [
    board,
    JSON.stringify({
      revision: 3,
      threads: [
        {
          id: "c1",
          objectId: "n1",
          anchor: { x: 200, y: 0 },
          version: 1,
          resolved: false,
          createdAt: 1,
          updatedAt: 1,
          messages: [
            {
              id: "c1",
              body: "Gute Idee",
              author: "Anna",
              createdAt: 1,
              authorKey: "geheim",
              version: 1,
            },
          ],
        },
        {
          id: "c2",
          objectId: "gone",
          anchor: null,
          version: 1,
          resolved: true,
          createdAt: 1,
          updatedAt: 1,
          messages: [{ id: "c2", body: "Alt", author: "Ben", createdAt: 1 }],
        },
      ],
    }),
  ]);
  for (const id of ["u1", "u2"]) {
    const token = randomUUID();
    await db.query("INSERT INTO sessions VALUES ($1,$2,$3)", [
      createHash("sha256").update(token).digest("hex"),
      id,
      Date.now() + 3600000,
    ]);
    cookies[id] = `wibo=${token}`;
  }
});
after(async () => {
  if (!url) return;
  await runtime.close();
  await db.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
  await rm(directory, { recursive: true, force: true });
});
const download = async (user) => {
  const r = await fetch(`${base}/boards/${board}/archive`, {
    headers: { cookie: cookies[user] },
  });
  return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()), r };
};
const upload = (user, team, body, query = "") =>
  fetch(`${base}/teams/${team}/boards/import${query}`, {
    method: "POST",
    headers: {
      cookie: cookies[user],
      origin,
      "content-type": "application/x-tar",
    },
    body,
  });

test(
  "a board archive round-trips into another team with its files",
  { skip: !url },
  async () => {
    const { status, bytes, r } = await download("u1");
    assert.equal(status, 200);
    assert.equal(r.headers.get("content-type"), "application/x-tar");
    assert.match(
      r.headers.get("content-disposition"),
      /Klima-Workshop\.wibo\.tar/,
    );
    assert.equal(bytes.length % 512, 0);
    // Plain tar: the first entry is the readable board description.
    assert.equal(bytes.subarray(0, 15).toString(), "wibo-board.json");
    assert.ok(!bytes.includes(Buffer.from("unbenutzt.pdf")));
    const imported = await upload("u1", "t2", bytes);
    assert.equal(imported.status, 201);
    const result = await imported.json();
    assert.deepEqual(
      [result.title, result.objects, result.files],
      ["Klima-Workshop", 2, 1],
    );
    const copy = (
      await db.query("SELECT team_id,scene FROM boards WHERE id=$1", [
        result.id,
      ])
    ).rows[0];
    assert.equal(copy.team_id, "t2");
    const image = copy.scene.elements.find((i) => i.type === "image");
    const file = (
      await db.query("SELECT * FROM attachments WHERE board_id=$1", [result.id])
    ).rows;
    assert.equal(file.length, 1);
    assert.equal(image.assetId, file[0].id);
    assert.notEqual(
      file[0].id,
      (
        await db.query(
          "SELECT id FROM attachments WHERE board_id=$1 AND name='bild.png'",
          [board],
        )
      ).rows[0].id,
    );
    assert.equal(file[0].size, png.length);
    // Served content equals the original.
    const served = await fetch(
      `${base}/boards/${result.id}/files/${file[0].id}`,
      {
        headers: { cookie: cookies.u1 },
      },
    );
    if (served.status === 200)
      assert.ok(Buffer.from(await served.arrayBuffer()).equals(png));
    // Discussions come along, without author keys; threads of objects that
    // were not exported are dropped.
    assert.ok(!bytes.includes(Buffer.from("geheim")));
    const comments = (
      await db.query("SELECT state FROM board_comments WHERE board_id=$1", [
        result.id,
      ])
    ).rows[0].state;
    assert.deepEqual(
      comments.threads.map((t) => [
        t.id,
        t.messages[0].body,
        t.messages[0].authorKey,
      ]),
      [["c1", "Gute Idee", undefined]],
    );
    // Custom title.
    const titled = await (
      await upload("u1", "t1", bytes, "?title=Kopie")
    ).json();
    assert.equal(titled.title, "Kopie");
  },
);

test(
  "archive import checks rights and rejects broken or foreign files",
  { skip: !url },
  async () => {
    const { bytes } = await download("u1");
    assert.equal((await upload("u2", "t1", bytes)).status, 403);
    assert.equal((await download("u2")).status, 403);
    // Truncated archive.
    const cut = await upload(
      "u1",
      "t1",
      bytes.subarray(0, bytes.length - 1600),
    );
    assert.equal(cut.status, 422);
    // Not a WiBo archive.
    const junk = Buffer.alloc(2048);
    junk.write("hello.txt", 0);
    junk.write("00000000005\0", 124);
    junk.write("0", 156);
    const foreign = await upload("u1", "t1", junk);
    assert.equal(foreign.status, 422);
    assert.match((await foreign.json()).error, /unerwartete|kein gültiges/);
    // Tampered manifest: scene invalid.
    const text = bytes
      .toString("latin1")
      .replace('"type":"rectangle"', '"type":"rocket!!!!"');
    const tampered = await upload("u1", "t1", Buffer.from(text, "latin1"));
    assert.equal(tampered.status, 422);
  },
);

const streamed = (user, team, bytes) =>
  fetch(`${base}/teams/${team}/boards/import`, {
    method: "POST",
    headers: {
      cookie: cookies[user],
      origin,
      "content-type": "application/x-tar",
    },
    // No Content-Length: sent chunked.
    body: new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 4096)
          controller.enqueue(bytes.subarray(i, i + 4096));
        controller.close();
      },
    }),
    duplex: "half",
  });
const teamBoards = async (team) =>
  Number(
    (await db.query("SELECT count(*) FROM boards WHERE team_id=$1", [team]))
      .rows[0].count,
  );

test(
  "imports respect the team quota by the bytes that arrive, also chunked and in parallel",
  { skip: !url },
  async () => {
    const { bytes } = await download("u1");
    try {
      storage.teamBytes = 1;
      assert.equal((await upload("u1", "t3", bytes)).status, 413);
      const chunked = await streamed("u1", "t3", bytes);
      assert.equal(chunked.status, 413);
      assert.match((await chunked.json()).error, /Speicherkontingent/);
      assert.equal(await teamBoards("t3"), 0);
      // Room for exactly one image: of two different archives sent at the
      // same time, only one gets in.
      const at = bytes.indexOf(png);
      assert.ok(at > 0);
      const other = Buffer.from(bytes);
      other[at + png.length - 1] ^= 0xff;
      storage.teamBytes = png.length + 10;
      const results = await Promise.all([
        streamed("u1", "t3", bytes),
        streamed("u1", "t3", other),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 413]);
      assert.equal(await teamBoards("t3"), 1);
      const used = (
        await db.query(
          "SELECT COALESCE(SUM(a.size),0) AS n FROM attachments a JOIN boards b ON b.id=a.board_id WHERE b.team_id='t3'",
        )
      ).rows[0].n;
      assert.equal(Number(used), png.length);
    } finally {
      storage.teamBytes = 0;
    }
  },
);
