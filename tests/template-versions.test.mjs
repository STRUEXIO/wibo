import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";
import { createApp } from "../server/app.mjs";

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base;
const cookies = {};
const board = randomUUID(),
  other = randomUUID();

const note = (id, text) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 200,
  height: 160,
  text,
  color: "#fff0ab",
  index: id,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  z: 0,
});
const scene = (...elements) => JSON.stringify({ elements, files: {} });

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_tplv_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: "tplv-setup-key-012345" });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  const sql = (q, a) => db.query(q, a);
  for (const [id, email, name] of [
    ["u1", "a@x.de", "Anna"],
    ["u2", "b@x.de", "Ben"],
  ])
    await sql(
      "INSERT INTO users (id,email,name,password) VALUES ($1,$2,$3,'!')",
      [id, email, name],
    );
  await sql("INSERT INTO teams VALUES ('t1','Team')");
  await sql(
    "INSERT INTO members VALUES ('t1','u1','owner'),('t1','u2','viewer')",
  );
  await sql(
    "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,'t1','Quelle',$2,1),($3,'t1','Andere',$4,1)",
    [
      board,
      scene(note("a", "Erste Fassung")),
      other,
      scene(note("b", "Fremd")),
    ],
  );
  for (const id of ["u1", "u2"]) {
    const token = randomUUID();
    await sql("INSERT INTO sessions VALUES ($1,$2,$3)", [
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
});
const call = async (user, method, path, body) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      cookie: cookies[user],
      origin,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const setBoard = (text) =>
  db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
    scene(note("a", text)),
    board,
  ]);

test(
  "templates keep a version history, restore non-destructively and remember board origins",
  { skip: !url },
  async () => {
    const created = await call("u1", "POST", "/teams/t1/templates", {
      title: "Retro",
      description: "",
      boardId: board,
    });
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.equal(created.data.version, 1);
    assert.equal(created.data.versionBy, "Anna");
    const path = `/teams/t1/templates/${id}`;

    // A board from version 1.
    const b1 = await call("u1", "POST", `${path}/boards`, { title: "Aus v1" });
    assert.equal(b1.status, 201);

    await setBoard("Zweite Fassung");
    const updated = await call("u1", "POST", `${path}/versions`, {
      boardId: board,
      note: "Fragen geschärft",
      revision: created.data.revision,
    });
    assert.equal(updated.status, 201);
    assert.equal(updated.data.version, 2);
    assert.equal(updated.data.versionNote, "Fragen geschärft");

    // Stale revision is refused.
    const stale = await call("u1", "POST", `${path}/versions`, {
      boardId: board,
      note: "",
      revision: created.data.revision,
    });
    assert.equal(stale.status, 409);

    const current = await call("u1", "GET", path);
    assert.equal(current.data.scene.elements[0].text, "Zweite Fassung");

    let versions = await call("u2", "GET", `${path}/versions`);
    assert.deepEqual(
      versions.data.map((v) => [v.version, v.current, v.boards, v.note]),
      [
        [2, true, 0, "Fragen geschärft"],
        [1, false, 1, ""],
      ],
    );
    const v1 = await call("u2", "GET", `${path}/versions/1`);
    assert.equal(v1.data.scene.elements[0].text, "Erste Fassung");

    // Viewers can look but not change.
    assert.equal(
      (
        await call("u2", "POST", `${path}/versions/1/restore`, {
          revision: updated.data.revision,
        })
      ).status,
      403,
    );
    const restored = await call("u1", "POST", `${path}/versions/1/restore`, {
      revision: updated.data.revision,
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.version, 3);
    assert.equal(restored.data.versionNote, "Wiederhergestellt aus Version 1");
    const b3 = await call("u1", "POST", `${path}/boards`, { title: "Aus v3" });
    const row = (
      await db.query(
        "SELECT scene,template_id,template_version FROM boards WHERE id=$1",
        [b3.data.id],
      )
    ).rows[0];
    assert.equal(row.scene.elements[0].text, "Erste Fassung");
    assert.deepEqual([row.template_id, row.template_version], [id, 3]);
    versions = await call("u1", "GET", `${path}/versions`);
    assert.deepEqual(
      versions.data.map((v) => v.version),
      [3, 2, 1],
    );
    assert.equal((await call("u1", "GET", `${path}/versions/99`)).status, 404);
  },
);

test(
  "history is limited to 20 versions and unused files are removed",
  { skip: !url },
  async () => {
    await db.query(
      "INSERT INTO attachments (id,board_id,name,data,size,created,media_type,width,height) VALUES ($1,$2,'bild.webp',$3,1,0,'image/webp',1,1)",
      [randomUUID(), board, Buffer.from("x")],
    );
    const asset = (
      await db.query("SELECT id FROM attachments WHERE board_id=$1", [board])
    ).rows[0].id;
    const image = {
      ...note("img", ""),
      type: "image",
      assetId: asset,
    };
    await db.query("UPDATE boards SET scene=$1 WHERE id=$2", [
      scene(note("a", "mit Bild"), image),
      board,
    ]);
    const created = await call("u1", "POST", "/teams/t1/templates", {
      title: "Mit Bild",
      description: "",
      boardId: board,
    });
    const path = `/teams/t1/templates/${created.data.id}`;
    let revision = created.data.revision;
    for (let i = 2; i <= 23; i++) {
      await setBoard(`Fassung ${i}`);
      const r = await call("u1", "POST", `${path}/versions`, {
        boardId: board,
        note: `Stand ${i}`,
        revision,
      });
      assert.equal(r.status, 201);
      revision = r.data.revision;
    }
    const versions = await call("u1", "GET", `${path}/versions`);
    assert.equal(versions.data.length, 20);
    assert.equal(versions.data[0].version, 23);
    assert.equal(versions.data.at(-1).version, 4);
    // Version 1 (the only one with the image) is gone, so is the file.
    const files = await db.query(
      "SELECT id FROM template_assets WHERE template_id=$1",
      [created.data.id],
    );
    assert.equal(files.rows.length, 0);
  },
);

test("built-in templates have no versions", { skip: !url }, async () => {
  const r = await call(
    "u1",
    "GET",
    "/teams/t1/templates/builtin:retro/versions",
  );
  assert.equal(r.status, 422);
});
