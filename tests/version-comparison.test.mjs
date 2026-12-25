import test from "node:test";
import assert from "node:assert/strict";
import {
  compareVersionScenes,
  findVersionChanges,
} from "../src/version-comparison.ts";
import { newItem } from "../src/model.ts";
import { textStyleDefaults } from "../shared/text-style.mjs";
const item = (id, patch = {}) => ({
  ...newItem("rectangle", 10, 20),
  id,
  index: id,
  text: id,
  versionNonce: 1,
  ...patch,
});
const scene = (...elements) => ({ elements, files: {} });
const compare = (a, b) => compareVersionScenes(scene(...a), scene(...b));

test("version comparison distinguishes new, deleted, changed and identical objects without mutating input", () => {
  const old = [
    item("same"),
    item("edit"),
    item("deleted"),
    item("tombstone", { isDeleted: true }),
  ];
  const next = [
    item("same", { version: 40, versionNonce: 9 }),
    item("edit", { text: "Korrigiert" }),
    item("deleted", { isDeleted: true }),
    item("new"),
  ];
  const originals = structuredClone([old, next]);
  const rows = compare(old, next);
  assert.equal(rows.length, 4);
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.id, row.kind])), {
    deleted: "removed",
    edit: "changed",
    same: "unchanged",
    new: "added",
  });
  assert.deepEqual(rows.find((row) => row.id === "edit").fields, [
    { label: "Text / Beschriftung", before: "edit", after: "Korrigiert" },
  ]);
  assert.deepEqual([old, next], originals);
  assert.deepEqual(compare([], []), []);
  assert.equal(compare([item("deleted")], [])[0].kind, "removed");
  assert.equal(
    compare([item("restored", { isDeleted: true })], [item("restored")])[0]
      .kind,
    "added",
  );
});

test("explicit default styles, null bindings, color case and counters are semantically identical", () => {
  const old = item("one", { color: "#FFAA00" });
  const next = {
    ...old,
    ...textStyleDefaults,
    color: "#ffaa00",
    textColor: "#283E32",
    stroke: "#34564C",
    strokeWidth: 2,
    strokeStyle: "solid",
    fillStyle: "solid",
    routing: "straight",
    startMarker: "auto",
    endMarker: "auto",
    lock: "none",
    groupPath: [],
    points: [],
    startBinding: null,
    endBinding: null,
    frameDescription: "",
    version: 99,
    versionNonce: 0,
    z: 100,
    index: "renumbered",
  };
  assert.equal(compare([old], [next])[0].kind, "unchanged");
  for (const [type, width] of [
    ["pen", 3],
    ["line", 2.5],
    ["arrow", 2.5],
    ["box", 2],
  ]) {
    const old = item(type, { type });
    assert.equal(
      compare([old], [{ ...old, strokeWidth: width }])[0].kind,
      "unchanged",
    );
  }
});

test("relative stacking ignores inserted objects and renumbering but detects reordered shared objects", () => {
  const old = [item("a"), item("b"), item("c")];
  const next = [
    item("a", { z: 10 }),
    item("new", { z: 15 }),
    item("b", { z: 20 }),
    item("c", { z: 30 }),
  ];
  assert.equal(
    compare(old, next).filter((row) => row.kind === "changed").length,
    0,
  );
  const reversed = compare(old, [
    item("a", { z: 3 }),
    item("b", { z: 2 }),
    item("c", { z: 1 }),
  ]);
  assert.equal(reversed.filter((row) => row.kind === "changed").length, 2);
  assert.equal(reversed.find((row) => row.id === "b").kind, "unchanged");
  assert.match(
    reversed.find((row) => row.id === "a").fields[0].label,
    /Stapelreihenfolge/,
  );
});

test("agenda comparison follows effective order including legacy defaults and ignores insertions", () => {
  const a = item("a", { type: "frame" }),
    b = item("b", { type: "frame" });
  assert.ok(
    compare(
      [a, b],
      [
        { ...a, frameOrder: 0 },
        { ...b, frameOrder: 1 },
      ],
    ).every((r) => r.kind === "unchanged"),
  );
  const next = [
    { ...a, frameOrder: 0 },
    item("new", { type: "frame", frameOrder: 1 }),
    { ...b, frameOrder: 2 },
  ];
  assert.equal(
    compare([a, b], next).filter((r) => r.kind === "changed").length,
    0,
  );
  const changed = compare(
    [a, b],
    [
      { ...a, frameOrder: 2 },
      { ...b, frameOrder: 0 },
    ],
  );
  assert.ok(
    changed.every((r) =>
      r.fields.some((f) => f.label.includes("Agendareihenfolge")),
    ),
  );
});

test("comparison covers geometry, text styling, nesting, locks, images, links and workshop metadata", () => {
  const a = item("all", { groupPath: ["outer", "inner"], assetId: "first" });
  const b = {
    ...a,
    x: 90,
    y: 80,
    width: 300,
    height: 200,
    color: "#000000",
    stroke: "#ff0000",
    strokeWidth: 5,
    strokeStyle: "dotted",
    fillStyle: "none",
    fontSize: 24,
    fontWeight: 700,
    fontStyle: "italic",
    textAlign: "right",
    verticalAlign: "bottom",
    textColor: "#ffffff",
    groupPath: ["other", "inner"],
    lock: "position",
    link: "https://example.com/",
    assetId: "second",
    frameMinutes: 10,
    frameDescription: "Gemeinsam planen",
  };
  const fields = compare([a], [b])[0].fields;
  for (const label of [
    "Position X",
    "Position Y",
    "Breite",
    "Höhe",
    "Farbe",
    "Konturfarbe",
    "Konturbreite",
    "Linienmuster",
    "Füllung",
    "Schriftgröße",
    "Schriftgewicht",
    "Schriftstil",
    "Textausrichtung",
    "Vertikale Textausrichtung",
    "Textfarbe",
    "Gruppierung",
    "Sperre",
    "Weblink",
    "Bildreferenz",
    "Geplante Minuten",
    "Rahmenanleitung",
  ])
    assert.ok(
      fields.some((f) => f.label === label),
      label,
    );
  assert.notEqual(
    fields.find((f) => f.label === "Gruppierung").before,
    fields.find((f) => f.label === "Gruppierung").after,
  );
  assert.equal(
    fields.find((f) => f.label === "Bildreferenz").after,
    "Bildreferenz 2",
  );
});

test("bindings and pen points compare canonical values independently of object key order", () => {
  const target = item("target");
  const line = item("line", {
    type: "arrow",
    startBinding: { id: "target", side: "left" },
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ],
  });
  const same = {
    ...line,
    startBinding: { side: "left", id: "target" },
    points: [
      { y: 0, x: 0 },
      { y: 20, x: 10 },
    ],
  };
  assert.ok(
    compare([target, line], [target, same]).every(
      (r) => r.kind === "unchanged",
    ),
  );
  const next = {
    ...line,
    startBinding: { id: "target", side: "right" },
    endBinding: { id: "target", side: "top" },
    points: [
      { x: 0, y: 0 },
      { x: 11, y: 20 },
    ],
    routing: "orthogonal",
    startMarker: "diamond",
    endMarker: "circle",
  };
  const fields = compare([target, line], [target, next]).find(
    (r) => r.id === "line",
  ).fields;
  for (const label of [
    "Verbindungsanfang",
    "Verbindungsende",
    "Freihandpunkte",
    "Verbindungsverlauf",
    "Startsymbol",
    "Endsymbol",
  ])
    assert.ok(fields.some((f) => f.label === label));
  assert.match(
    fields.find((f) => f.label === "Verbindungsanfang").after,
    /Objekt 2 · Rechts/,
  );
});

test("search includes previous and new text and property labels across all result pages", () => {
  const old = Array.from({ length: 55 }, (_, n) => item(`object-${n}`));
  old[54].text = "Zürich vor dem Workshop";
  const next = structuredClone(old);
  next[54].text = "Zuständigkeit: Béla";
  next[54].lock = "all";
  const rows = compare(old, next);
  assert.equal(
    findVersionChanges(rows, "zurich bela sperre", "changed")[0].id,
    "object-54",
  );
  assert.equal(findVersionChanges(rows, ".*", "all").length, 0);
  assert.equal(findVersionChanges(rows, "", "differences").length, 1);
  assert.equal(findVersionChanges(rows, "", "unchanged").length, 54);
  assert.equal(findVersionChanges(rows, "zurich", "removed").length, 0);
});

test("full text and large scenes are compared before UI truncation and paging", () => {
  const old = Array.from({ length: 10000 }, (_, n) => item(`id-${n}`));
  old[9999].text = "x".repeat(1000) + "vorher";
  const next = structuredClone(old);
  next[9999].text = "x".repeat(1000) + "nachher";
  const rows = compare(old, next);
  assert.equal(rows.length, 10000);
  const changed = findVersionChanges(rows, "nachher", "differences");
  assert.equal(changed.length, 1);
  assert.equal(changed[0].fields[0].before, old[9999].text);
  assert.equal(changed[0].fields[0].after, next[9999].text);
});

test("type changes remain discoverable under both old and new object names", () => {
  const old = item("shape", { type: "ellipse", text: "" });
  const rows = compare([old], [{ ...old, type: "diamond" }]);
  assert.equal(findVersionChanges(rows, "ellipse raute", "changed").length, 1);
});
