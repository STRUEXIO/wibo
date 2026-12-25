import test from "node:test";
import assert from "node:assert/strict";
import {
  changeableTypes,
  canChangeType,
  typePreview,
  changeItemTypes,
} from "../src/item-type.ts";
import { newItem, update, merge } from "../src/model.ts";
import { EditorHistory } from "../src/editor.ts";
import { sceneSchema, mergeScene } from "../server/scene.mjs";
import { endpoints } from "../src/geometry.ts";
import { boardCommands } from "../src/board-commands.ts";
const scene = (elements) => ({ elements, files: {} });
const styled = (type) => ({
  ...newItem(type, 100, 200),
  text: "Zürich\nVollständiger Text",
  color: "#c8eadb",
  stroke: "#123456",
  fontSize: 24,
  fontWeight: 700,
  fontStyle: "italic",
  textAlign: "right",
  verticalAlign: "middle",
  textColor: "#345678",
  groupPath: ["outer", "inner"],
  z: 7,
  link: "https://example.org/",
  ...(["box", "ellipse", "diamond"].includes(type)
    ? { strokeWidth: 4, strokeStyle: "dashed", fillStyle: "none" }
    : {}),
});

test("all supported type pairs retain identity, content, geometry, formatting, groups and links with valid type-specific paint", () => {
  for (const from of changeableTypes)
    for (const to of changeableTypes) {
      const original = styled(from);
      const before = structuredClone(original);
      const changes = changeItemTypes([original], [original], to);
      if (from === to) {
        assert.equal(changes.length, 0);
        continue;
      }
      assert.equal(changes.length, 1);
      const result = changes[0];
      assert.equal(result.type, to);
      for (const key of [
        "id",
        "text",
        "x",
        "y",
        "width",
        "height",
        "color",
        "stroke",
        "fontSize",
        "fontWeight",
        "fontStyle",
        "textAlign",
        "verticalAlign",
        "textColor",
        "groupPath",
        "z",
        "index",
        "link",
      ])
        assert.deepEqual(result[key], original[key]);
      if (["text", "rectangle"].includes(to))
        for (const key of ["strokeWidth", "strokeStyle", "fillStyle"])
          assert.equal(result[key], undefined);
      assert.ok(sceneSchema.safeParse(scene(changes)).success);
      assert.equal(
        mergeScene(scene([original]), scene(changes)).elements[0].type,
        to,
      );
      assert.deepEqual(original, before);
    }
});

test("preview never changes versions or source and same-type operations do not create history", () => {
  const item = styled("box"),
    before = structuredClone(item);
  const preview = typePreview(item, "text");
  assert.equal(preview.version, item.version);
  assert.equal(preview.versionNonce, item.versionNonce);
  assert.deepEqual(item, before);
  assert.deepEqual(changeItemTypes([item], [item], "box"), []);
  assert.throws(() => typePreview(item, "image"), /Nur Notizzettel/);
});

test("conversion preserves newly received unrelated changes and shape paint when still supported", () => {
  const original = styled("box");
  const current = update(original, {
    text: "Neue Fassung",
    x: 800,
    width: 340,
    color: "#ffffff",
    fontSize: 40,
    groupPath: ["neu"],
    strokeWidth: 8,
  });
  const [result] = changeItemTypes([current], [original], "ellipse");
  for (const key of [
    "text",
    "x",
    "width",
    "color",
    "fontSize",
    "groupPath",
    "strokeWidth",
  ])
    assert.deepEqual(result[key], current[key]);
  assert.equal(result.version, current.version + 1);
  assert.throws(
    () => changeItemTypes([current], [original], "text"),
    /Kontur oder Füllung/,
  );
});

test("current locks, deleted objects, changed types and newly removed paint reject the entire conversion on client and server", () => {
  const a = styled("box"),
    b = styled("ellipse");
  for (const patch of [
    { lock: "all" },
    { lock: "position" },
    { isDeleted: true },
    { type: "diamond" },
  ]) {
    const current = [a, update(b, patch)];
    assert.throws(
      () => changeItemTypes(current, [a, b], "text"),
      /entfernt|gesperrt|inzwischen/,
    );
    assert.equal(current[0].type, "box");
  }
  const changes = changeItemTypes([a], [a], "text");
  for (const lock of ["all", "position"])
    assert.throws(
      () => mergeScene(scene([{ ...a, lock }]), scene(changes)),
      /gesperrt/,
    );
  assert.throws(() => changeItemTypes([], [a], "text"), /entfernt/);
});

test("unsupported types, duplicate IDs and the 200-object limit reject whole operations", () => {
  const item = styled("box");
  for (const type of ["image", "frame", "pen", "line", "arrow"]) {
    const invalid = newItem(type, 0, 0);
    assert.equal(canChangeType(invalid), false);
    assert.throws(
      () => changeItemTypes([item, invalid], [item, invalid], "text"),
      /nicht umgewandelt/,
    );
  }
  assert.throws(() => changeItemTypes([item], [], "text"), /1 bis 200/);
  assert.throws(
    () => changeItemTypes([item], [item, item], "text"),
    /unterschiedliche/,
  );
  const many = Array.from({ length: 201 }, (_, i) => ({
    ...item,
    id: `n${i}`,
  }));
  assert.throws(() => changeItemTypes(many, many, "text"), /200/);
  assert.equal(changeItemTypes(many, many.slice(0, 200), "text").length, 200);
});

test("bound connectors retain identifiers and anchor coordinates after changing target shapes", () => {
  const a = styled("rectangle"),
    b = { ...styled("box"), x: 600 };
  const line = {
    ...newItem("arrow", 0, 0),
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
  };
  const all = [a, b, line];
  const old = endpoints(line, all);
  const changed = changeItemTypes(all, [a, b], "diamond");
  const merged = merge(scene(all), scene(changed));
  assert.deepEqual(endpoints(line, merged.elements), old);
  assert.deepEqual(
    merged.elements.find((i) => i.id === line.id),
    line,
  );
});

test("type undo and redo restore raw optional paint atomically and remain valid while preserving remote text and positions", () => {
  for (const target of ["text", "rectangle"]) {
    const original = styled("ellipse");
    const [changed] = changeItemTypes([original], [original], target);
    const history = new EditorHistory();
    history.record([original], [changed]);
    const current = update(changed, { text: "Fremder Text", x: 999 });
    const undo = history.step([current]);
    assert.equal(undo.conflicts, 0);
    assert.ok(sceneSchema.safeParse(scene(undo.items)).success);
    assert.equal(undo.items[0].strokeWidth, 4);
    assert.equal(undo.items[0].fillStyle, "none");
    assert.equal(undo.items[0].text, "Fremder Text");
    const redo = history.step(undo.items, true);
    assert.ok(sceneSchema.safeParse(scene(redo.items)).success);
    assert.equal(redo.items[0].type, target);
    assert.equal(redo.items[0].strokeWidth, undefined);
    assert.equal(redo.items[0].fillStyle, undefined);
    assert.equal(redo.items[0].x, 999);
  }
});

test("type history skips conflicting type or paint changes and current locks without creating partial invalid items", () => {
  const original = styled("rectangle");
  const [changed] = changeItemTypes([original], [original], "box");
  for (const patch of [
    { type: "ellipse" },
    { strokeWidth: 6 },
    { fillStyle: "none" },
    { lock: "all" },
    { lock: "position" },
  ]) {
    const history = new EditorHistory();
    history.record([original], [changed]);
    const current = update(changed, patch);
    const result = history.step([current]);
    assert.equal(result.items.length, 0);
    assert.equal(result.conflicts, 1);
  }
});

test("type command explains unavailable viewer, lock, unsupported and empty selections", () => {
  const item = styled("rectangle");
  const command = (items, selected = items.map((i) => i.id), writable = true) =>
    boardCommands({ items, selected, writable, undo: false, redo: false }).find(
      (c) => c.id === "item-type",
    );
  assert.equal(command([item]).disabledReason, undefined);
  assert.match(
    command([item], [item.id], false).disabledReason,
    /Schreibrechten/,
  );
  assert.match(command([item], []).disabledReason, /auswählen/);
  assert.match(
    command([{ ...item, lock: "position" }]).disabledReason,
    /gesperrt/,
  );
  assert.match(
    command([newItem("frame", 0, 0)]).disabledReason,
    /Nur Notizzettel/,
  );
});
