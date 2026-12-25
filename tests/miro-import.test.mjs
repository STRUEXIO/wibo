import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { createServer } from "node:http";
import pg from "pg";
import sharp from "sharp";
import { createApp } from "../server/app.mjs";
import { miroBoardId, htmlText, miroToScene } from "../server/miro-import.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";

const frame = {
  id: "f1",
  type: "frame",
  data: { title: "Ideen", format: "custom", type: "freeform" },
  style: { fillColor: "#ffffffff" },
  position: { x: 0, y: 0, origin: "center", relativeTo: "canvas_center" },
  geometry: { width: 1000, height: 600 },
};
const items = [
  {
    id: "s1",
    type: "sticky_note",
    data: {
      content: "<p>Erste &amp; <strong>beste</strong></p><p>Idee</p>",
      shape: "square",
    },
    style: {
      fillColor: "light_green",
      textAlign: "center",
      textAlignVertical: "middle",
    },
    position: {
      x: 150,
      y: 150,
      origin: "center",
      relativeTo: "parent_top_left",
    },
    geometry: { width: 200, height: 200 },
    parent: { id: "f1" },
  },
  frame,
  {
    id: "sh1",
    type: "shape",
    data: { content: "Entscheidung?", shape: "rhombus" },
    style: {
      fillColor: "#ffd6c2",
      fillOpacity: "1.0",
      borderColor: "#1a1a1a",
      borderStyle: "dashed",
      fontSize: "24",
    },
    position: { x: 800, y: 0, origin: "center", relativeTo: "canvas_center" },
    geometry: { width: 200, height: 100 },
  },
  {
    id: "t1",
    type: "text",
    data: { content: "Überschrift<br>Zeile 2" },
    style: { fontSize: "300", color: "#ff0000" },
    position: {
      x: -800,
      y: -400,
      origin: "center",
      relativeTo: "canvas_center",
    },
    geometry: { width: 300 },
  },
  {
    id: "c1",
    type: "card",
    data: { title: "Aufgabe", description: "<p>Details</p>" },
    position: { x: 0, y: 600, origin: "center", relativeTo: "canvas_center" },
    geometry: { width: 320, height: 94 },
  },
  {
    id: "e1",
    type: "embed",
    data: {},
    position: { x: 0, y: 0 },
    geometry: { width: 10, height: 10 },
  },
];
const connectors = [
  {
    id: "k1",
    shape: "elbowed",
    startItem: { id: "s1" },
    endItem: { id: "sh1" },
    style: { strokeColor: "#ff0000", endStrokeCap: "stealth" },
    captions: [{ content: "<p>ja</p>" }],
  },
  { id: "k2", startItem: { id: "s1" }, endItem: { id: "missing" } },
];

test("Miro links, HTML text and object mapping", () => {
  assert.equal(
    miroBoardId("https://miro.com/app/board/uXjVN1a2b3c=/?share_link_id=1"),
    "uXjVN1a2b3c=",
  );
  assert.equal(miroBoardId("uXjVN1a2b3c="), "uXjVN1a2b3c=");
  assert.equal(miroBoardId("https://evil.example/../x y"), null);
  assert.equal(htmlText("<p>a &lt;b&gt;</p><ul><li>x</li></ul>"), "a <b>\n• x");
  const { elements, skipped, images } = miroToScene(items, connectors);
  assert.ok(sceneSchema.safeParse({ elements, files: {} }).success);
  assert.deepEqual(skipped, { embed: 1, connector: 1 });
  assert.equal(images.length, 0);
  const [f, note, shape, text, card, line] = elements;
  assert.deepEqual(
    [f.type, f.text, f.x, f.y, f.width],
    ["frame", "Ideen", -500, -300, 1000],
  );
  assert.ok(f.z < note.z);
  // Child of the frame: relative to its top-left corner (-500/-300).
  assert.deepEqual([note.type, note.x, note.y], ["rectangle", -450, -250]);
  assert.equal(note.text, "Erste & beste\nIdee");
  assert.equal(note.color, "#d5f692");
  assert.equal(note.verticalAlign, "middle");
  assert.deepEqual(
    [shape.type, shape.strokeStyle, shape.fontSize],
    ["diamond", "dashed", 24],
  );
  assert.deepEqual(
    [text.type, text.text, text.fontSize, text.textColor],
    ["text", "Überschrift\nZeile 2", 96, "#ff0000"],
  );
  assert.deepEqual([card.type, card.text], ["box", "Aufgabe\n\nDetails"]);
  assert.equal(line.type, "arrow");
  assert.equal(line.routing, "orthogonal");
  assert.equal(line.text, "ja");
  assert.deepEqual(
    [line.startBinding.id, line.endBinding.id],
    [note.id, shape.id],
  );
  assert.deepEqual(
    [line.startBinding.side, line.endBinding.side],
    ["right", "left"],
  );
});

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base, miro, cookie, png;
const requests = [];
before(async () => {
  if (!url) return;
  png = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#ff0000" },
  })
    .png()
    .toBuffer();
  miro = createServer((req, res) => {
    requests.push({ url: req.url, auth: req.headers.authorization });
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url === "/files/1.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(png);
    }
    if (req.headers.authorization !== "Bearer good-token-123")
      return json(401, {});
    const port = miro.address().port;
    const path = decodeURIComponent(req.url.split("?")[0]);
    const query = new URLSearchParams(req.url.split("?")[1] || "");
    if (path === "/v2/boards/uXjBoard1=")
      return json(200, { id: "uXjBoard1=", name: "Retro aus Miro" });
    if (path === "/v2/boards/uXjBoard1=/items")
      return query.get("cursor") === "p2"
        ? json(200, {
            data: [
              {
                id: "img1",
                type: "image",
                data: {
                  imageUrl: `http://127.0.0.1:${port}/v2/boards/uXjBoard1=/resources/images/1?format=preview`,
                  title: "Foto",
                },
                position: {
                  x: 500,
                  y: 500,
                  origin: "center",
                  relativeTo: "canvas_center",
                },
                geometry: { width: 400, height: 300 },
              },
              {
                id: "img2",
                type: "image",
                data: {
                  imageUrl: `http://127.0.0.1:${port}/v2/boards/uXjBoard1=/resources/images/2?format=preview`,
                },
                position: {
                  x: 900,
                  y: 500,
                  origin: "center",
                  relativeTo: "canvas_center",
                },
                geometry: { width: 400, height: 300 },
              },
            ],
          })
        : json(200, { data: items.slice(0, 3), cursor: "p2" });
    if (path === "/v2/boards/uXjBoard1=/connectors")
      return json(200, { data: connectors.slice(0, 1) });
    if (path === "/v2/boards/uXjBoard1=/resources/images/1") {
      assert.equal(query.get("format"), "original");
      return json(200, {
        type: "image",
        url: `http://127.0.0.1:${port}/files/1.png`,
      });
    }
    if (path === "/v2/boards/uXjBoard1=/resources/images/2")
      return json(404, {});
    if (path === "/files/1.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(png);
    }
    json(404, {});
  });
  await new Promise((r) => miro.listen(0, "127.0.0.1", r));
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_miro_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, {
    origin,
    setupKey: "miro-setup-key-01234567",
    miroOptions: { api: `http://127.0.0.1:${miro.address().port}/v2` },
    storage,
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  await db.query(
    "INSERT INTO users (id,email,name,password) VALUES ('u1','a@x.de','Anna','!'),('u2','b@x.de','Ben','!')",
  );
  await db.query("INSERT INTO teams VALUES ('t1','Team')");
  await db.query(
    "INSERT INTO members VALUES ('t1','u1','editor'),('t1','u2','viewer')",
  );
  for (const id of ["u1", "u2"]) {
    const token = randomUUID();
    await db.query("INSERT INTO sessions VALUES ($1,$2,$3)", [
      createHash("sha256").update(token).digest("hex"),
      id,
      Date.now() + 3600000,
    ]);
    if (id === "u1") cookie = `wibo=${token}`;
    else runtime.viewer = `wibo=${token}`;
  }
});
after(async () => {
  if (!url) return;
  await runtime.close();
  await db.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
  await new Promise((r) => miro.close(r));
});
const storage = { teamBytes: 0, reserveBytes: 0 };
const importMiro = (c, body) =>
  fetch(`${base}/teams/t1/boards/import/miro`, {
    method: "POST",
    headers: { cookie: c, origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test(
  "Miro board import over the API: pages, connectors, images, rights",
  { skip: !url },
  async () => {
    const bad = await importMiro(cookie, {
      board: "https://miro.com/app/board/uXjBoard1=/",
      token: "wrong-token-123",
    });
    assert.equal(bad.status, 422);
    assert.match((await bad.json()).error, /Token/);
    assert.equal(
      (
        await importMiro(runtime.viewer, {
          board: "uXjBoard1=",
          token: "good-token-123",
        })
      ).status,
      403,
    );
    const r = await importMiro(cookie, {
      board: "https://miro.com/app/board/uXjBoard1=/",
      token: "good-token-123",
    });
    assert.equal(r.status, 201);
    const result = await r.json();
    assert.equal(result.title, "Retro aus Miro");
    assert.deepEqual([result.images, result.missingImages], [1, 1]);
    const board = (
      await db.query("SELECT scene FROM boards WHERE id=$1", [result.id])
    ).rows[0];
    const types = board.scene.elements.map((e) => e.type).sort();
    assert.deepEqual(types, [
      "arrow",
      "box",
      "diamond",
      "frame",
      "image",
      "rectangle",
    ]);
    const placeholder = board.scene.elements.find((e) => e.type === "box");
    assert.match(placeholder.text, /nicht übernommen/);
    const files = (
      await db.query("SELECT * FROM attachments WHERE board_id=$1", [result.id])
    ).rows;
    assert.equal(files.length, 1);
    assert.equal(files[0].media_type, "image/webp");
    assert.equal(
      board.scene.elements.find((e) => e.type === "image").assetId,
      files[0].id,
    );
    // The token is only forwarded to Miro, not to the signed image link.
    assert.ok(
      requests.filter((q) => q.url.startsWith("/files/")).every((q) => !q.auth),
    );
  },
);

test(
  "Miro images count against the team quota together",
  { skip: !url },
  async () => {
    const boards = async () =>
      Number((await db.query("SELECT count(*) FROM boards")).rows[0].count);
    const before = await boards();
    try {
      storage.teamBytes = 1;
      const r = await importMiro(cookie, {
        board: "uXjBoard1=",
        token: "good-token-123",
      });
      assert.equal(r.status, 413);
      assert.match((await r.json()).error, /Speicherkontingent/);
      assert.equal(await boards(), before);
    } finally {
      storage.teamBytes = 0;
    }
  },
);
