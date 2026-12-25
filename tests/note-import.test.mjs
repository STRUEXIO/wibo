import test from "node:test";
import assert from "node:assert/strict";
import { planNotes, noteItems, isBoardClipboard } from "../src/note-import.ts";
import { newItem, emptyScene, merge } from "../src/model.ts";
import { EditorHistory, bounds } from "../src/editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

test("single notes preserve paragraphs, markup, formulas and internal spacing as literal text", () => {
  const input = "  <script>alert(1)</script>\r\n\r\n=SUM(A1:A2)\t  Text  ";
  const plan = planNotes(input, "single");
  assert.equal(plan.notes.length, 1);
  assert.equal(
    plan.notes[0].text,
    "<script>alert(1)</script>\n\n=SUM(A1:A2)\t  Text",
  );
  assert.equal(plan.columns, 1);
});

test("line import normalizes line endings, skips blanks and wraps in reading order", () => {
  const plan = planNotes(" A\r\n \r\nB\rC\nD\nE ", "lines", 2);
  assert.deepEqual(
    plan.notes.map((n) => [n.text, n.row, n.column]),
    [
      ["A", 0, 0],
      ["B", 0, 1],
      ["C", 1, 0],
      ["D", 1, 1],
      ["E", 2, 0],
    ],
  );
  assert.equal(plan.rows, 3);
  assert.equal(plan.columns, 2);
});

test("TSV preserves inner empty cells and rows while trimming empty outer margins", () => {
  const plan = planNotes("\t\t\n\tA\t\tB\n\t\t\n\tC\tD\t\n\t\t", "table");
  assert.deepEqual(
    plan.notes.map((n) => [n.text, n.row, n.column]),
    [
      ["A", 0, 0],
      ["B", 0, 2],
      ["C", 2, 0],
      ["D", 2, 1],
    ],
  );
  assert.equal(plan.columns, 3);
  assert.equal(plan.rows, 3);
});

test("TSV supports quoted tabs, multiline cells and escaped quotes, rejects broken quotes", () => {
  const plan = planNotes('"A\tB"\t"C\r\nD"\n"He said ""yes"""\tE\n', "table");
  assert.deepEqual(
    plan.notes.map((n) => n.text),
    ["A\tB", "C\nD", 'He said "yes"', "E"],
  );
  assert.throws(() => planNotes('"Unfinished', "table"), /nicht geschlossen/);
  assert.throws(() => planNotes('"Closed"suffix', "table"), /Tabulator/);
});

test("note, text, grid and column limits reject the full import instead of silently truncating", () => {
  assert.throws(() => planNotes(" \t\n", "table"), /mindestens eine/);
  assert.throws(() => planNotes("a".repeat(50001), "single"), /50.000/);
  assert.throws(() => planNotes("a".repeat(5001), "lines"), /5.000/);
  assert.throws(
    () => planNotes(Array(101).fill("a").join("\n"), "lines"),
    /100 Notizen/,
  );
  for (const columns of [0, 9, 1.5, NaN])
    assert.throws(() => planNotes("a", "lines", columns), /Spalten/);
  assert.throws(
    () => planNotes("a" + "\t".repeat(100) + "b", "table"),
    /100 Zeilen/,
  );
  assert.throws(
    () => planNotes("a" + "\n".repeat(100) + "b", "table"),
    /100 Zeilen/,
  );
  assert.equal(
    planNotes(Array(100).fill("a".repeat(499)).join("\n"), "lines").notes
      .length,
    100,
  );
});

test("new notes are independently editable, centered and stacked above existing locked objects", () => {
  const locked = {
    ...newItem("rectangle", 40, 60),
    z: 7,
    lock: "all",
    groupPath: ["group"],
  };
  const scene = { elements: [locked], files: {} };
  const snapshot = structuredClone(scene);
  const a = noteItems(
    "A\nB\nC\nD",
    "lines",
    2,
    "#c8eadb",
    { x: 1000, y: 500 },
    scene,
  );
  const b = noteItems("A", "single", 1, "#fff0ab", { x: 0, y: 0 }, scene);
  assert.deepEqual(scene, snapshot);
  assert.ok(
    a.every(
      (n) =>
        n.type === "rectangle" &&
        n.color === "#c8eadb" &&
        !n.lock &&
        !n.groupPath,
    ),
  );
  assert.equal(new Set([...a, ...b, locked].map((n) => n.id)).size, 6);
  assert.deepEqual(
    a.map((n) => n.z),
    [8, 9, 10, 11],
  );
  const box = bounds(a);
  assert.equal(box.x + box.width / 2, 1000);
  assert.equal(box.y + box.height / 2, 500);
  assert.ok(sceneSchema.safeParse({ elements: a, files: {} }).success);
});

test("placement honors scene capacity including tombstones and rejects invalid geometry or stacking", () => {
  const deleted = { ...newItem("text", 0, 0), isDeleted: true };
  assert.throws(
    () =>
      noteItems(
        "A\nB",
        "lines",
        2,
        "#fff0ab",
        { x: 0, y: 0 },
        { elements: Array(9999).fill(deleted), files: {} },
      ),
    /10.000/,
  );
  assert.throws(
    () =>
      noteItems("A", "single", 1, "#fff0ab", { x: -1000000, y: 0 }, emptyScene),
    /Position/,
  );
  assert.throws(
    () =>
      noteItems(
        "A",
        "single",
        1,
        "#fff0ab",
        { x: 0, y: 0 },
        { elements: [{ ...deleted, z: 1000000000 }], files: {} },
      ),
    /Position/,
  );
});

test("bulk insertion is one undo/redo command and preserves concurrent unrelated content", () => {
  const notes = noteItems(
    "A\nB\nC",
    "lines",
    3,
    "#fff0ab",
    { x: 0, y: 0 },
    emptyScene,
  );
  const history = new EditorHistory();
  history.record([], notes);
  const remote = newItem("text", 900, 900);
  const current = { elements: [...notes, remote], files: {} };
  const undone = merge(current, {
    elements: history.step(current.elements).items,
    files: {},
  });
  assert.deepEqual(
    undone.elements.filter((i) => !i.isDeleted),
    [remote],
  );
  const redone = merge(undone, {
    elements: history.step(undone.elements, true).items,
    files: {},
  });
  assert.equal(redone.elements.filter((i) => !i.isDeleted).length, 4);
  assert.deepEqual(
    redone.elements.find((i) => i.id === remote.id),
    remote,
  );
});

test("clipboard routing keeps valid and malformed WiBo envelopes on the object validation path", () => {
  assert.ok(isBoardClipboard('{"format":"wibo/clipboard","version":1}'));
  assert.ok(isBoardClipboard(' { "format" : "wibo/clipboard", broken'));
  assert.equal(isBoardClipboard('{"format":"some other format"}'), false);
  assert.equal(isBoardClipboard("A normal note"), false);
});
