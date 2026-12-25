import test from "node:test";
import assert from "node:assert/strict";
import { newItem, merge } from "../src/model.ts";
import {
  emptyLayerFilter,
  layerIndex,
  filterLayers,
  selectLayers,
  layerTitle,
} from "../src/layer-list.ts";
const item = (index, patch = {}) => ({
  ...newItem("rectangle", 0, 0),
  index,
  ...patch,
});
const filter = (items, patch = {}, selected = []) =>
  filterLayers(
    layerIndex(items),
    { ...emptyLayerFilter, ...patch },
    selected,
  ).map((i) => i.id);

test("layer list follows actual stacking including legacy z and index ties without mutating input", () => {
  const items = [
    item("a", { z: 2 }),
    item("b"),
    item("c", { z: -1 }),
    item("b"),
    item("e", { z: 20, isDeleted: true }),
  ];
  const original = structuredClone(items);
  const expected = merge(
    { elements: [], files: {} },
    { elements: items, files: {} },
  )
    .elements.filter((i) => !i.isDeleted)
    .reverse();
  assert.deepEqual(layerIndex(items).ordered, expected);
  assert.deepEqual(items, original);
});

test("nested groups include exact descendants across interleaved stacking, never unrelated siblings", () => {
  const items = [
    item("a", { groupPath: ["outer", "inner"], z: 4 }),
    item("b", { groupPath: ["other"], z: 3 }),
    item("c", { groupPath: ["outer"], z: 2 }),
    item("d", { groupPath: ["outer", "inner"], z: 1 }),
  ];
  const index = layerIndex(items);
  assert.deepEqual(
    index.groups.get("outer").items.map((i) => i.id),
    [items[0].id, items[2].id, items[3].id],
  );
  assert.deepEqual(filter(items, { group: "inner" }), [
    items[0].id,
    items[3].id,
  ]);
  assert.equal(index.groups.get("inner").path, "Gruppe 1 / Gruppe 2");
  assert.equal(index.groups.get("other").name, "Gruppe 3");
});

test("group names survive reordering and deletion and exclude tombstones from membership", () => {
  const items = [
    item("a", { groupPath: ["first"] }),
    item("b", { groupPath: ["second"] }),
    item("c", { groupPath: ["second"] }),
  ];
  const before = layerIndex(items);
  const after = layerIndex([
    { ...items[2], z: 100 },
    { ...items[0], isDeleted: true },
    items[1],
  ]);
  assert.equal(after.groups.has("first"), false);
  assert.equal(
    after.groups.get("second").name,
    before.groups.get("second").name,
  );
  assert.equal(after.groups.get("second").items.length, 2);
  assert.deepEqual(filter(items, { group: "missing" }), []);
});

test("search combines case-insensitive words across full text, type, lock and group", () => {
  const a = item("a", {
    text: "Überblick\nPlanung für Köln",
    lock: "position",
    groupPath: ["team"],
  });
  const b = item("b", { text: "Planung", type: "box" });
  assert.deepEqual(
    filter([a, b], { query: "  KÖLN   notizzettel GRUPPE 1 verschieben " }),
    [a.id],
  );
  assert.deepEqual(filter([a, b], { query: "Planung" }), [b.id, a.id]);
  assert.deepEqual(filter([a, b], { query: "Planung fehlt" }), []);
  assert.deepEqual(filter([a, b], { query: " \n " }), [b.id, a.id]);
  assert.equal(layerTitle({ ...a, text: "  " }), "Notizzettel");
});

test("type, both lock modes, legacy unlocked and selected-only filters compose", () => {
  const items = [
    item("a"),
    item("b", { lock: "none" }),
    item("c", { lock: "all" }),
    item("d", { lock: "position" }),
    item("e", { lock: "all", type: "box" }),
  ];
  assert.deepEqual(filter(items, { lock: "none" }), [items[1].id, items[0].id]);
  assert.deepEqual(filter(items, { lock: "locked", type: "rectangle" }), [
    items[3].id,
    items[2].id,
  ]);
  assert.deepEqual(
    filter(items, { lock: "all", selectedOnly: true }, [
      items[2].id,
      items[3].id,
    ]),
    [items[2].id],
  );
  assert.deepEqual(filter(items, { lock: "position" }), [items[3].id]);
  assert.deepEqual(filter(items, { selectedOnly: true }, ["removed"]), []);
});

test("selection reaches individual locked group members and additive toggle preserves others", () => {
  const items = [
    item("a", { lock: "all", groupPath: ["g"] }),
    item("b", { lock: "position", groupPath: ["g"] }),
    item("c"),
  ];
  const [a, b, c] = items.map((i) => i.id);
  assert.deepEqual(selectLayers(items, [c], [a], false), [a]);
  assert.deepEqual(selectLayers(items, [c], [a], true), [c, a]);
  assert.deepEqual(selectLayers(items, [c, a], [a], true), [c]);
  assert.deepEqual(selectLayers(items, [c, a], [a, b], true), [c, a, b]);
  assert.deepEqual(selectLayers(items, [c, a, b], [a, b], true), [c]);
});

test("selection drops deleted targets and stale selected ids, deduplicates, and does not mutate", () => {
  const items = [item("a"), item("b", { isDeleted: true })];
  const selected = [items[0].id, items[1].id, "unknown"];
  assert.deepEqual(
    selectLayers(items, selected, [items[1].id, "unknown"], true),
    [items[0].id],
  );
  assert.deepEqual(
    selectLayers(items, selected, [items[0].id, items[0].id], false),
    [items[0].id],
  );
  assert.equal(selected.length, 3);
});

test("live changes update filters without changing object content or filter state", () => {
  const a = item("a", { text: "Original", groupPath: ["g"] });
  const settings = {
    ...emptyLayerFilter,
    query: "original",
    lock: "none",
    group: "g",
  };
  assert.equal(filterLayers(layerIndex([a]), settings, []).length, 1);
  assert.equal(
    filterLayers(layerIndex([{ ...a, lock: "all" }]), settings, []).length,
    0,
  );
  assert.equal(
    filterLayers(layerIndex([{ ...a, text: "Neu" }]), settings, []).length,
    0,
  );
  assert.equal(
    filterLayers(layerIndex([{ ...a, groupPath: [] }]), settings, []).length,
    0,
  );
  assert.equal(a.text, "Original");
  assert.equal(settings.group, "g");
});

test("large lists keep full search and group membership beyond rendered pages", () => {
  const items = Array.from({ length: 10000 }, (_, n) =>
    item(String(n).padStart(5, "0"), {
      text: `Notiz ${n}`,
      groupPath: ["g"],
      z: n,
    }),
  );
  const index = layerIndex(items);
  assert.equal(index.ordered.length, 10000);
  assert.equal(index.groups.get("g").items.length, 10000);
  assert.deepEqual(
    filterLayers(index, { ...emptyLayerFilter, query: "Notiz 1234" }, []).map(
      (i) => i.id,
    ),
    [items[1234].id],
  );
  assert.equal(
    selectLayers(
      items,
      [],
      index.groups.get("g").items.map((i) => i.id),
      false,
    ).length,
    10000,
  );
});
