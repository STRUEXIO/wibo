import test from "node:test";
import assert from "node:assert/strict";
import { newItem } from "../src/model.ts";
import {
  newTable,
  insertRow,
  insertColumn,
  removeRow,
  removeColumn,
  pasteCells,
  resizedTable,
  tableText,
  tableMarkdown,
  checkTable,
  columnFractions,
  dragColumnBorder,
  reshapeExtras,
} from "../src/table.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { findBoardItems } from "../src/navigation.ts";
import { renderSvg } from "../src/export.ts";
import { contentExport, contentSnapshot } from "../src/content-export.ts";

const valid = (elements) =>
  sceneSchema.safeParse({ elements, files: {} }).success;

test("a new table is a valid 3×3 grid with header row", () => {
  const t = newTable({ x: 0, y: 0 });
  assert.equal(t.type, "table");
  assert.deepEqual([t.tableCells.length, t.tableCells[0].length], [3, 3]);
  assert.deepEqual([t.width, t.height, t.x, t.y], [480, 120, -240, -60]);
  assert.equal(t.tableHeader, true);
  assert.ok(valid([t]));
});

test("schema guards table cells", () => {
  const t = newTable({ x: 0, y: 0 });
  assert.equal(valid([{ ...t, tableCells: undefined }]), false);
  assert.equal(valid([{ ...t, tableCells: [["a", "b"], ["c"]] }]), false);
  assert.equal(
    valid([{ ...newItem("rectangle", 0, 0), tableCells: [["x"]] }]),
    false,
  );
  assert.equal(
    valid([{ ...newItem("rectangle", 0, 0), tableHeader: true }]),
    false,
  );
  assert.equal(valid([{ ...t, tableCells: Array(51).fill(["x"]) }]), false);
  assert.equal(
    valid([
      { ...t, tableCells: Array(30).fill(Array(20).fill("x".repeat(40))) },
    ]),
    false,
  );
});

test("rows and columns can be inserted and removed within limits", () => {
  let cells = [
    ["a", "b"],
    ["c", "d"],
  ];
  cells = insertRow(cells, 1);
  assert.deepEqual(cells, [
    ["a", "b"],
    ["", ""],
    ["c", "d"],
  ]);
  cells = insertColumn(cells, 0);
  assert.deepEqual(cells[0], ["", "a", "b"]);
  cells = removeColumn(removeRow(cells, 1), 0);
  assert.deepEqual(cells, [
    ["a", "b"],
    ["c", "d"],
  ]);
  assert.throws(() => removeRow([["x"]], 0), /letzte Zeile/);
  assert.throws(() => removeColumn([["x"]], 0), /letzte Spalte/);
  assert.throws(
    () => insertColumn([Array(20).fill("")], 0),
    /1 bis 20 Spalten/,
  );
  assert.throws(() => checkTable([["x".repeat(1001)]]), /höchstens 1000/);
});

test("spreadsheet clipboard fills cells and grows the table", () => {
  const cells = [
    ["Name", "Rolle"],
    ["", ""],
  ];
  const next = pasteCells(cells, 1, 1, "Leitung\tBudget\nTechnik\tZeit\n");
  assert.deepEqual(next, [
    ["Name", "Rolle", ""],
    ["", "Leitung", "Budget"],
    ["", "Technik", "Zeit"],
  ]);
  assert.equal(pasteCells(cells, 0, 0, "nur Text"), undefined);
  assert.deepEqual(pasteCells(cells, 0, 0, '"mit\nUmbruch"\tx')[0], [
    "mit\nUmbruch",
    "x",
  ]);
});

test("existing rows and columns keep their size when the grid changes", () => {
  const t = { ...newTable({ x: 0, y: 0 }), width: 600, height: 90 };
  assert.deepEqual(resizedTable(t, insertRow(t.tableCells, 3)), {
    width: 600,
    height: 120,
  });
  assert.deepEqual(resizedTable(t, removeColumn(t.tableCells, 0)), {
    width: 400,
    height: 90,
  });
});

test("tables are found, read and exported as text, markdown and SVG", () => {
  const t = newTable({ x: 0, y: 0 }, 2, 2, [
    ["Posten", "Betrag | €"],
    ["Klimabudget", "5000"],
  ]);
  assert.equal(tableText(t), "Posten · Betrag | € · Klimabudget · 5000");
  assert.deepEqual(
    findBoardItems([t], "klimabudget", "all").map((i) => i.id),
    [t.id],
  );
  assert.equal(
    tableMarkdown(t),
    "| Posten | Betrag \\| € |\n| --- | --- |\n| Klimabudget | 5000 |",
  );
  const svg = renderSvg(
    { elements: [t], files: {} },
    [t],
    new Map(),
    (s, size) => s.length * size * 0.5,
    true,
  ).svg;
  for (const word of ["Posten", "Klimabudget", "5000"])
    assert.match(svg, new RegExp(`>${word}</tspan>`));
  const exported = contentExport(
    contentSnapshot("Board", { elements: [t], files: {} }, [], 0),
    {
      scope: "board",
      kind: "all",
      order: "position",
      format: "text",
      includeEmpty: false,
    },
  );
  assert.match(exported.text, /\| Klimabudget \| 5000 \|/);
});

test("column widths: fractions, border drag with minimum, schema shape", () => {
  const t = { ...newTable({ x: 0, y: 0 }), width: 600 };
  assert.deepEqual(columnFractions(t), [1 / 3, 1 / 3, 1 / 3]);
  const widths = dragColumnBorder(t, 0, 100);
  assert.deepEqual(widths, [50, 16.67, 33.33]);
  const narrow = dragColumnBorder(t, 0, 1000);
  assert.equal(Math.round((narrow[1] / 100) * 600), 40);
  const wide = { ...t, tableColumnWidths: widths };
  assert.deepEqual(
    columnFractions(wide).map((f) => Math.round(f * 600)),
    [300, 100, 200],
  );
  assert.ok(valid([wide]));
  assert.equal(valid([{ ...t, tableColumnWidths: [1, 2] }]), false);
});

test("cell colors are rendered, exported and kept in shape", () => {
  const t = {
    ...newTable({ x: 0, y: 0 }, 2, 2, [
      ["a", "b"],
      ["c", "d"],
    ]),
    tableCellColors: [
      ["", "#ffe0d6"],
      ["", ""],
    ],
  };
  assert.ok(valid([t]));
  assert.equal(valid([{ ...t, tableCellColors: [["#ffe0d6"]] }]), false);
  assert.equal(
    valid([
      {
        ...t,
        tableCellColors: [
          ["red", ""],
          ["", ""],
        ],
      },
    ]),
    false,
  );
  const svg = renderSvg(
    { elements: [t], files: {} },
    [t],
    new Map(),
    (s, size) => s.length * size * 0.5,
    true,
  ).svg;
  assert.match(svg, /fill="#ffe0d6"/);
  const grown = reshapeExtras(t, insertRow(t.tableCells, 2));
  assert.deepEqual(grown.tableCellColors, [
    ["", "#ffe0d6"],
    ["", ""],
    ["", ""],
  ]);
  assert.equal(
    reshapeExtras(t, t.tableCells, {
      colors: [
        ["", ""],
        ["", ""],
      ],
    }).tableCellColors,
    undefined,
  );
});
