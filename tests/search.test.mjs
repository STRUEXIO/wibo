import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createApp } from "../server/app.mjs";
import { excerpt } from "../server/search.mjs";

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base;
const cookies = {};

const item = (id, text, extra = {}) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  text,
  color: "#fff0ab",
  index: id,
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  z: 0,
  ...extra,
});

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_search_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: "search-setup-key-0123" });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  const sql = (q, a) => db.query(q, a);
  for (const [id, email] of [
    ["u1", "a@x.de"],
    ["u2", "b@x.de"],
    ["u3", "c@x.de"],
  ])
    await sql(
      "INSERT INTO users (id,email,name,password) VALUES ($1,$2,$1,'!')",
      [id, email],
    );
  await sql("INSERT INTO teams VALUES ('t1','Team Eins'),('t2','Team Zwei')");
  await sql(
    "INSERT INTO members VALUES ('t1','u1','owner'),('t1','u2','viewer'),('t2','u3','owner')",
  );
  const scene = (els) => JSON.stringify({ elements: els, files: {} });
  await sql(
    "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,'t1','Workshop Klima',$2,2),($3,'t1','Planung',$4,1),($5,'t2','Fremd',$6,3)",
    [
      "b1",
      scene([
        item("n1", "Ideen zum Klimaschutz in der Schule"),
        item("n2", "Gelöschte Klima-Notiz", { isDeleted: true }),
        item("f1", "Phase Klima", { type: "frame" }),
      ]),
      "b2",
      scene([
        item("n3", "100% Ökostrom_bis 2030"),
        item("t1", "", {
          type: "table",
          tableCells: [
            ["Posten", "Betrag"],
            ["Klimabudget", "5000"],
          ],
          tableHeader: true,
        }),
      ]),
      "b3",
      scene([item("n4", "Klima geheim")]),
    ],
  );
  await sql(
    "INSERT INTO board_permissions (board_id,user_id,role,revision) VALUES ('b2','u2','none','r')",
  );
  await sql(
    "INSERT INTO attachments (id,board_id,name,data,size,created) VALUES ('a1','b2','Klimabericht.pdf',$1,1,0)",
    [Buffer.from("x")],
  );
  await sql("INSERT INTO board_comments (board_id,state) VALUES ('b2',$1)", [
    JSON.stringify({
      revision: 1,
      threads: [
        {
          id: "th1",
          objectId: "n3",
          resolved: false,
          messages: [{ id: "m1", body: "Wie messen wir das Klima-Ziel?" }],
        },
      ],
    }),
  ]);
  for (const id of ["u1", "u2", "u3"]) {
    const token = randomUUID();
    await sql("INSERT INTO sessions VALUES ($1,$2,$3)", [
      (await import("node:crypto"))
        .createHash("sha256")
        .update(token)
        .digest("hex"),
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
const search = async (user, q, extra = "") => {
  const r = await fetch(`${base}/search?q=${encodeURIComponent(q)}${extra}`, {
    headers: { cookie: cookies[user] },
  });
  return { status: r.status, data: await r.json() };
};

test(
  "search finds titles, objects, frames, files and comments across a user's boards",
  { skip: !url },
  async () => {
    const { data } = await search("u1", "klima");
    assert.deepEqual(
      data.boards.map((b) => b.board.id),
      ["b1", "b2"],
    );
    const [b1, b2] = data.boards;
    assert.equal(b1.titleMatch, true);
    assert.deepEqual(b1.hits.map((h) => [h.kind, h.id]).sort(), [
      ["frame", "f1"],
      ["object", "n1"],
    ]);
    assert.deepEqual(b2.hits.map((h) => h.kind).sort(), [
      "comment",
      "file",
      "object",
    ]);
    const cell = b2.hits.find((h) => h.kind === "object");
    assert.deepEqual([cell.id, cell.type], ["t1", "table"]);
    assert.match(cell.text, /Klimabudget/);
    assert.equal(b2.hits.find((h) => h.kind === "comment").id, "n3");
    assert.equal(b1.board.teamName, "Team Eins");
  },
);

test(
  "permissions: board exceptions and other teams stay hidden",
  { skip: !url },
  async () => {
    assert.deepEqual(
      (await search("u2", "klima")).data.boards.map((b) => b.board.id),
      ["b1"],
    );
    assert.deepEqual(
      (await search("u3", "klima")).data.boards.map((b) => b.board.id),
      ["b3"],
    );
    assert.deepEqual((await search("u1", "klima", "&team=t2")).data.boards, []);
    const anonymous = await fetch(`${base}/search?q=klima`);
    assert.equal(anonymous.status, 401);
  },
);

test(
  "wildcards are literal and short queries are rejected",
  { skip: !url },
  async () => {
    assert.equal((await search("u1", "100%")).data.boards[0].board.id, "b2");
    assert.equal((await search("u1", "_bis")).data.boards.length, 1);
    assert.equal((await search("u1", "%")).status, 400);
    assert.deepEqual((await search("u1", "%_")).data.boards, []);
  },
);

test("excerpts center on the match", () => {
  const text = "a ".repeat(100) + "Treffer" + " b".repeat(100);
  const short = excerpt(text, "treffer", 40);
  assert.ok(short.includes("Treffer"));
  assert.ok(short.startsWith("…") && short.endsWith("…"));
  assert.equal(excerpt("kurz", "x"), "kurz");
});
