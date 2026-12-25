import test from "node:test";
import assert from "node:assert/strict";
import {
  parseTable,
  readTable,
  decodeTableFile,
  TABLE_FILE_LIMIT,
} from "../src/table-import.ts";
import { noteItems, planNotes } from "../src/note-import.ts";
import { newItem, merge } from "../src/model.ts";
import { EditorHistory } from "../src/editor.ts";
const utf8 = (text) => new TextEncoder().encode(text);

test("CSV parses BOM, CRLF, quoted delimiters, multiline fields, escaped quotes and trailing empty cells", () => {
  assert.deepEqual(
    parseTable(
      '\uFEFFName;Idee;\r\n"Zürich; West";"Zeile 1\r\nZeile 2";\r\n"Er sagt ""ja""";=SUM(A1:A2);',
      ";",
    ),
    [
      ["Name", "Idee", ""],
      ["Zürich; West", "Zeile 1\nZeile 2", ""],
      ['Er sagt "ja"', "=SUM(A1:A2)", ""],
    ],
  );
  assert.deepEqual(parseTable('"<script>"\t"a\tb"\n', "\t"), [
    ["<script>", "a\tb"],
    [""],
  ]);
});

test("automatic detection prefers regular records, ignores quoted punctuation and requires a choice for ambiguity", () => {
  for (const delimiter of [",", ";", "\t"]) {
    const source = `Name${delimiter}Wert\nZürich${delimiter}42`;
    assert.equal(readTable(source, "auto").delimiter, delimiter);
  }
  assert.equal(
    readTable("Name;Wert\nPreis;1,25\nRest;3,50", "auto").delimiter,
    ";",
  );
  assert.equal(
    readTable('Name;Text\nOrt;"Komma, bleibt"', "auto").delimiter,
    ";",
  );
  assert.throws(() => readTable("A,B;C\nD,E;F", "auto"), /nicht eindeutig/);
  assert.deepEqual(readTable("A,B;C\nD,E;F", ";").rows, [
    ["A,B", "C"],
    ["D,E", "F"],
  ]);
  assert.equal(readTable("Eine Spalte\nNoch eine", "auto").rows.length, 2);
});

test("malformed quoting and invalid delimiters fail instead of silently changing cells", () => {
  for (const text of ['"offen', '"zu"rest,x', 'un"quoted,x'])
    assert.throws(() => parseTable(text, ","), /Anführungszeichen/);
  assert.throws(() => readTable('"offen', "auto"), /nicht lesbar/);
  assert.throws(() => parseTable("a|b", "|"), /Trennzeichen/);
  for (const text of ["a\0b", '"a\0b"'])
    assert.throws(() => readTable(text, ","), /Nullzeichen/);
});

test("file decoding accepts UTF-8 BOM and Unicode but rejects unsupported, oversized, binary or incorrectly encoded files", () => {
  assert.equal(
    decodeTableFile("Ideen.CSV", utf8("\uFEFFZürich,😀")),
    "Zürich,😀",
  );
  assert.equal(decodeTableFile("ideen.tsv", utf8("A\tB")), "A\tB");
  assert.throws(
    () => decodeTableFile("ideen.xlsx", utf8("A,B")),
    /CSV- oder TSV/,
  );
  assert.throws(
    () => decodeTableFile("ideen.csv", new Uint8Array(TABLE_FILE_LIMIT + 1)),
    /200 kB/,
  );
  assert.throws(
    () => decodeTableFile("ideen.csv", Uint8Array.of(0xc3, 0x28)),
    /UTF-8/,
  );
  assert.throws(
    () => decodeTableFile("ideen.csv", Uint8Array.of(65, 0, 66, 0)),
    /Nullzeichen/,
  );
  assert.throws(
    () => decodeTableFile("ideen.csv", utf8("a".repeat(50001))),
    /50.000/,
  );
  assert.equal(
    decodeTableFile("ideen.csv", utf8("é".repeat(50000))).length,
    50000,
  );
});

test("CSV notes skip the first record on request and preserve inner empty columns and rows", () => {
  const source = "Titel;Leer;Ergebnis\nA;;B\n;;\nC;D;";
  const options = { delimiter: ";", skipHeader: true };
  const plan = planNotes(source, "csv", 3, options);
  assert.deepEqual(plan, {
    notes: [
      { text: "A", row: 0, column: 0 },
      { text: "B", row: 0, column: 2 },
      { text: "C", row: 2, column: 0 },
      { text: "D", row: 2, column: 1 },
    ],
    rows: 3,
    columns: 3,
  });
  assert.equal(planNotes(source, "csv").notes.length, 7);
  assert.equal(planNotes("\nA,B", "csv", 3, options).notes[0].text, "A,B");
  assert.throws(
    () => planNotes("Kopf,Zeile", "csv", 3, { ...options, delimiter: "," }),
    /mindestens eine/,
  );
});

test("CSV import enforces whole-import limits after header omission and never truncates", () => {
  const options = { delimiter: ",", skipHeader: true };
  assert.equal(
    planNotes(Array(101).fill("a").join("\n"), "csv", 3, options).notes.length,
    100,
  );
  assert.throws(
    () => planNotes(Array(102).fill("a").join("\n"), "csv", 3, options),
    /100 Notizen/,
  );
  assert.throws(() => planNotes('"' + "a".repeat(5001) + '"', "csv"), /5.000/);
  assert.throws(() => planNotes("a".repeat(50001), "csv"), /50.000/);
  assert.throws(
    () => planNotes("a" + ",".repeat(100) + "b", "csv"),
    /100 Zeilen/,
  );
  assert.throws(
    () => planNotes("a" + "\n".repeat(100) + "b", "csv"),
    /100 Zeilen/,
  );
});

test("CSV placement revalidates the same preview and forms one undo/redo command while preserving other objects", () => {
  const locked = { ...newItem("rectangle", 5, 6), lock: "all", z: 9 };
  const scene = { elements: [locked], files: {} };
  const before = structuredClone(scene);
  const options = { delimiter: ";", skipHeader: true };
  const source = 'Kopf;Text\nZürich;"Mehr\nzeilig"';
  const plan = planNotes(source, "csv", 3, options);
  const items = noteItems(
    source,
    "csv",
    3,
    "#c8eadb",
    { x: 0, y: 0 },
    scene,
    options,
  );
  assert.deepEqual(
    items.map((i) => i.text),
    plan.notes.map((n) => n.text),
  );
  assert.deepEqual(
    items.map((i) => i.z),
    [10, 11],
  );
  assert.deepEqual(scene, before);
  const history = new EditorHistory();
  history.record([], items);
  const current = { ...scene, elements: [...scene.elements, ...items] };
  const undone = merge(current, {
    elements: history.step(current.elements).items,
    files: {},
  });
  assert.deepEqual(
    undone.elements.filter((i) => !i.isDeleted),
    [locked],
  );
  const redone = merge(undone, {
    elements: history.step(undone.elements, true).items,
    files: {},
  });
  assert.equal(redone.elements.filter((i) => !i.isDeleted).length, 3);
  assert.throws(
    () =>
      noteItems(
        source,
        "csv",
        3,
        "#c8eadb",
        { x: 0, y: 0 },
        { elements: Array(9999).fill(locked), files: {} },
        options,
      ),
    /10.000/,
  );
});
