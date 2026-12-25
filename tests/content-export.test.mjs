import test from "node:test";
import assert from "node:assert/strict";
import { contentExport, contentSnapshot } from "../src/content-export.ts";
import { parseTable } from "../src/table-import.ts";
import { newItem } from "../src/model.ts";
import { group } from "../src/editor.ts";
const defaults = {
  scope: "board",
  kind: "all",
  order: "position",
  includeEmpty: false,
  format: "csv",
};
const snapshot = (items, selected = [], title = "Workshop") =>
  contentSnapshot(
    title,
    { elements: items, files: {} },
    selected,
    1700000000000,
  );
const rows = (result) =>
  parseTable(result.text, ";").filter((row) => row.some(Boolean));

test("content snapshots are independent from subsequent edits, selection changes and input mutations", () => {
  const item = { ...newItem("rectangle", 20, 30), text: "Vorher" };
  const selected = [item.id];
  const saved = snapshot([item], selected);
  const original = structuredClone(saved);
  item.text = "Nachher";
  selected.length = 0;
  const result = contentExport(saved, { ...defaults, scope: "selection" });
  assert.equal(result.count, 1);
  assert.equal(rows(result)[1][5], "Vorher");
  assert.deepEqual(saved, original);
});

test("selection expands nested groups and frame contents, includes both lock modes, excludes removed and unrelated elements", () => {
  const frame = {
    ...newItem("frame", 0, 0),
    text: "Abschnitt",
    frameDescription: "Gemeinsam planen",
  };
  const children = group([
    newItem("rectangle", 30, 60),
    newItem("text", 300, 80),
  ]);
  children[0].lock = "all";
  children[0].text = "Idee";
  children[1].lock = "position";
  children[1].text = "Ergebnis";
  const removed = {
    ...newItem("text", 30, 70),
    isDeleted: true,
    text: "Entfernt",
  };
  const outside = { ...newItem("rectangle", 900, 900), text: "Außerhalb" };
  const all = [frame, ...children, removed, outside];
  const result = contentExport(snapshot(all, [frame.id]), {
    ...defaults,
    scope: "selection",
  });
  assert.equal(result.count, 3);
  assert.equal(rows(result)[1][6], "Gemeinsam planen");
  assert.deepEqual(
    rows(result)
      .slice(2)
      .map((row) => row[8]),
    ["Vollständig gesperrt", "Nur verschieben"],
  );
  assert.doesNotMatch(result.text, /Entfernt|Außerhalb/);
  assert.equal(
    contentExport(snapshot(all, [children[0].id]), {
      ...defaults,
      scope: "selection",
    }).count,
    2,
  );
});

test("position order uses visible geometry with stable ties; layer order is independent", () => {
  const topRight = { ...newItem("text", 300, 0), text: "Rechts", z: 1 };
  const bottom = { ...newItem("rectangle", 0, 300), text: "Unten", z: 0 };
  const topLeft = { ...newItem("rectangle", 0, 0), text: "Links", z: 3 };
  const tie = { ...newItem("rectangle", 0, 0), text: "Gleich", z: 4 };
  const saved = snapshot([topRight, bottom, tie, topLeft]);
  assert.deepEqual(
    rows(contentExport(saved, defaults))
      .slice(1)
      .map((row) => row[5]),
    ["Links", "Gleich", "Rechts", "Unten"],
  );
  assert.deepEqual(
    rows(contentExport(saved, { ...defaults, order: "layer" }))
      .slice(1)
      .map((row) => row[5]),
    ["Unten", "Rechts", "Links", "Gleich"],
  );
});

test("filters retain descriptions without titles, optionally include empty objects, and identify actual sticky notes", () => {
  const note = { ...newItem("rectangle", 0, 0), text: "Idee" };
  const empty = { ...newItem("rectangle", 300, 0), text: " \n " };
  const box = { ...newItem("box", 600, 0), text: "Form" };
  const frame = {
    ...newItem("frame", 0, 500),
    text: "",
    frameDescription: "Anleitung",
  };
  const saved = snapshot([note, empty, box, frame]);
  assert.equal(contentExport(saved, defaults).count, 3);
  assert.equal(contentExport(saved, { ...defaults, kind: "notes" }).count, 1);
  assert.equal(
    contentExport(saved, { ...defaults, kind: "notes", includeEmpty: true })
      .count,
    2,
  );
  assert.equal(
    contentExport(saved, { ...defaults, includeEmpty: true }).count,
    4,
  );
  assert.equal(contentExport(snapshot([empty]), defaults).count, 0);
});

test("CSV preserves multiline Unicode and quotes and protects every formula-like text field without leaking links or assets", () => {
  const item = {
    ...newItem("rectangle", 0, 0),
    text: '=HYPERLINK("x;y")\nZürich 😀',
    id: "@id",
    link: "https://example.com/#guest=secret",
    assetId: "private-asset",
    groupPath: ["private-group"],
  };
  const result = contentExport(snapshot([item], [], "+Board"), defaults);
  const cells = rows(result);
  assert.equal(result.text[0], "\uFEFF");
  assert.equal(cells[1][0], "'+Board");
  assert.equal(cells[1][5], `'${item.text}`);
  assert.equal(cells[1][9], "'@id");
  assert.doesNotMatch(
    result.text,
    /secret|private-asset|private-group|versionNonce/,
  );
  assert.equal(cells[0].length, 10);
  const special = { ...item, text: 'Normal; "Zitat"\nZürich 😀' };
  assert.equal(
    rows(contentExport(snapshot([special]), defaults))[1][5],
    special.text,
  );
});

test("plain text keeps long content, HTML and markdown literal and filenames stay usable", () => {
  const long = "<script>literal</script>\n# Überschrift\n" + "Z".repeat(4900);
  const item = { ...newItem("rectangle", 0, 0), text: long };
  const result = contentExport(snapshot([item], [], 'Plan:/\\*?"<>|'), {
    ...defaults,
    format: "text",
  });
  assert.ok(result.text.includes(long));
  assert.match(result.text, /Anzahl: 1/);
  assert.match(result.name, / - Inhalte\.txt$/);
  assert.doesNotMatch(result.name, /[<>:"/\\|?*\u0000-\u001f]/);
  assert.equal(result.mime, "text/plain;charset=utf-8");
});

test("scope and object limits fail the whole export; 2000 complete objects and content beyond the preview are retained", () => {
  assert.throws(() => contentExport(snapshot([]), defaults), /Keine Objekte/);
  const item = { ...newItem("rectangle", 0, 0), text: "Inhalt" };
  assert.throws(
    () =>
      contentExport(snapshot([item], ["missing"]), {
        ...defaults,
        scope: "selection",
      }),
    /Keine Objekte/,
  );
  const many = Array.from({ length: 2000 }, (_, i) => ({
    ...item,
    id: `n${i}`,
    text: `Eintrag ${i}`,
    z: i,
  }));
  const result = contentExport(snapshot(many), defaults);
  assert.equal(result.count, 2000);
  assert.ok(result.text.length > 12000);
  assert.ok(result.text.includes("Eintrag 1999"));
  assert.throws(
    () => contentExport(snapshot([...many, item]), defaults),
    /2.000/,
  );
});
