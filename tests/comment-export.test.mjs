import test from "node:test";
import assert from "node:assert/strict";
import {
  discussionSnapshot,
  discussionEntries,
  discussionExport,
  discussionCsvCell,
} from "../src/comment-export.ts";
import { newItem } from "../src/model.ts";

const thread = (id, objectId = null, resolved = false) => ({
  id,
  objectId,
  resolved,
  version: 1,
  createdAt: 1000,
  updatedAt: 2000,
  anchor: null,
  messages: [
    {
      id,
      author: "Jörg",
      createdAt: 1000,
      body: 'Frage; mit "Zitat"\nNächste Zeile',
    },
    { id: `${id}-reply`, author: "Béla", createdAt: 2000, body: "Antwort" },
  ],
});
const snap = (
  threads,
  ids = threads.map((t) => t.id),
  current = undefined,
  items = [],
) =>
  discussionSnapshot(
    "Workshop",
    threads,
    items,
    ids,
    current,
    7,
    "Offen · Alle Bezüge",
    3000,
  );

test("edited timestamps are exported without author identity keys and snapshots remain stable", () => {
  const data = thread("edited");
  data.messages[0] = {
    ...data.messages[0],
    editedAt: 4000,
    version: 2,
    authorKey: "private-actor-key",
    body: "Korrigiert",
  };
  const snapshot = snap([data]);
  data.messages[0].body = "Later";
  for (const format of ["md", "csv"]) {
    const exported = discussionExport(snapshot, "all", format).text;
    assert.match(exported, /Bearbeitet \(UTC\)/);
    assert.match(exported, /1970-01-01T00:00:04.000Z/);
    assert.match(exported, /Korrigiert/);
    assert.doesNotMatch(exported, /private-actor-key|Later/);
  }
});

test("discussion export scopes include complete replies beyond the displayed page and exclude unrelated discussions", () => {
  const threads = Array.from({ length: 55 }, (_, i) => thread(`t${i}`));
  const snapshot = snap(threads, ["t40", "t54"], "t12");
  assert.equal(discussionEntries(snapshot, "all").length, 55);
  assert.deepEqual(
    new Set(discussionEntries(snapshot, "filtered").map((e) => e.thread.id)),
    new Set(["t40", "t54"]),
  );
  const filtered = discussionExport(snapshot, "filtered", "markdown");
  assert.equal(filtered.discussions, 2);
  assert.equal(filtered.messages, 4);
  assert.match(filtered.text, /Antwort/);
  assert.equal(discussionEntries(snapshot, "current")[0].thread.id, "t12");
  assert.equal(
    discussionExport(snap(threads, []), "filtered", "csv").messages,
    0,
  );
  assert.equal(discussionEntries(snap(threads), "current").length, 0);
});

test("export snapshot remains stable across new replies, resolution and object name changes without mutating source", () => {
  const threads = [thread("one", "card")];
  const item = {
    ...newItem("rectangle", 0, 0),
    id: "card",
    text: "Ursprünglicher Bezug",
  };
  const before = structuredClone({ threads, item });
  const snapshot = snap(threads, ["one"], "one", [item]);
  const result = discussionExport(snapshot, "all", "markdown");
  assert.deepEqual({ threads, item }, before);
  threads[0].messages[0].body = "Geändert";
  threads[0].resolved = true;
  item.text = "Anderer Bezug";
  assert.deepEqual(discussionExport(snapshot, "all", "markdown"), result);
  assert.match(result.text, /Ursprünglicher Bezug/);
  const refreshed = snap(threads, ["one"], "one", [item]);
  assert.match(discussionExport(refreshed, "all", "markdown").text, /Geändert/);
});

test("CSV quotes semicolons, embedded quotes and multiline Unicode while separating every message", () => {
  const snapshot = snap([thread("one"), thread("two", "gone", true)]);
  const csv = discussionExport(snapshot, "all", "csv");
  assert.ok(csv.text.startsWith('\ufeff"Board";"Exportiert (UTC)";'));
  assert.match(csv.text, /"Frage; mit ""Zitat""\nNächste Zeile"/);
  assert.match(csv.text, /"Béla";"1970-01-01T00:00:02.000Z";"Antwort"/);
  assert.match(csv.text, /"Erledigt";"Objekt entfernt";"gone"/);
  assert.match(csv.text, /"Offen";"Gesamtes Board";""/);
  assert.equal((csv.text.match(/"Kommentar"/g) || []).length, 2);
  assert.equal((csv.text.match(/"Antwort";"Béla"/g) || []).length, 2);
  assert.ok(csv.text.endsWith("\r\n"));
});

test("CSV text protection covers leading whitespace, control characters and every untrusted field", () => {
  for (const input of [
    "=1+1",
    "+123",
    "-2",
    "@SUM(A1)",
    "  =1",
    "\u0001=1",
    "\tplain",
    "\nline",
    "\rline",
    "\u00a0+3",
  ])
    assert.ok(discussionCsvCell(input).startsWith("\"'"), input);
  assert.equal(discussionCsvCell("normal = 2"), '"normal = 2"');
  const data = thread("=thread", "=object");
  data.messages[0] = {
    id: "=message",
    author: "=author",
    body: "=body",
    createdAt: 1000,
  };
  const snapshot = discussionSnapshot(
    "=title",
    [data],
    [],
    [data.id],
    undefined,
    1,
    "=filter",
    3000,
  );
  const csv = discussionExport(snapshot, "all", "csv").text;
  for (const field of [
    "title",
    "thread",
    "object",
    "message",
    "author",
    "body",
  ])
    assert.ok(csv.includes(`"'= ${field}"`.replace("= ", "=")));
});

test("Markdown preserves literal contributions with longer fences and escapes active inline markup", () => {
  const data = thread("one");
  data.messages[0].body =
    "```\n<script>alert(1)</script>\n````\n[Link](https://example.org)\n**Text**";
  data.messages[0].author = "<img src=x> [Name](url)\n# Titel";
  const snapshot = discussionSnapshot(
    "<script> & [Board](url)",
    [data],
    [],
    ["one"],
    undefined,
    1,
    "",
    3000,
  );
  const md = discussionExport(snapshot, "all", "markdown").text;
  assert.ok(md.includes("`````text\n" + data.messages[0].body + "\n`````"));
  assert.ok(md.includes("&lt;script&gt; &amp; \\[Board\\]\\(url\\)"));
  assert.ok(md.includes("&lt;img src=x&gt; \\[Name\\]\\(url\\) \\# Titel"));
  assert.equal(md.includes("### Kommentar · <img"), false);
});

test("exports retain full long content and produce bounded path-free filenames", () => {
  const threads = Array.from({ length: 20 }, (_, i) => {
    const data = thread(`t${i}`);
    data.messages[0].body = "ü".repeat(1900) + "ENDE";
    return data;
  });
  const snapshot = snap(threads);
  snapshot.title = '../A\\B:*?"<>|\u0001' + "x".repeat(200);
  for (const format of ["csv", "markdown"]) {
    const result = discussionExport(snapshot, "all", format);
    assert.ok(result.text.length > 12000);
    assert.equal((result.text.match(/ENDE/g) || []).length, 20);
    assert.ok(result.name.length < 130);
    assert.equal(/[<>:"/\\|?*\u0000-\u001f]/.test(result.name), false);
  }
});
