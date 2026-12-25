import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update } from "../src/model.ts";
import { colorSurfaces } from "../src/object-color.ts";
import { sceneSchema } from "../server/scene.mjs";

test("surface color changes preserve concurrent text, geometry, grouping and transparent fill", () => {
  const original = {
    ...newItem("box", 10, 20),
    fillStyle: "none",
    stroke: "#111111",
    groupPath: [crypto.randomUUID()],
  };
  const current = update(original, { text: "Live edit", x: 70 });
  const [colored] = colorSurfaces([current], [original], "#AABBCC");
  assert.equal(colored.color, "#aabbcc");
  assert.equal(colored.text, "Live edit");
  assert.equal(colored.x, 70);
  assert.equal(colored.stroke, "#111111");
  assert.equal(colored.fillStyle, "none");
  assert.deepEqual(colored.groupPath, original.groupPath);
  assert.equal(colored.version, current.version + 1);
  assert.equal(sceneSchema.safeParse({ elements: [colored] }).success, true);
});

test("surface color fails atomically on locks, deletion, type changes and competing colors", () => {
  const a = newItem("rectangle", 0, 0),
    b = newItem("ellipse", 200, 0);
  for (const patch of [
    { lock: "all" },
    { lock: "position" },
    { isDeleted: true },
    { type: "diamond" },
    { color: "#000000" },
  ]) {
    const current = [a, update(b, patch)];
    const before = structuredClone(current);
    assert.throws(() => colorSurfaces(current, [a, b], "#abcdef"));
    assert.deepEqual(current, before);
  }
  assert.throws(() => colorSurfaces([a], [a, b], "#abcdef"));
});

test("surface palette skips non-surface objects and equivalent colors without creating history noise", () => {
  const items = [
    newItem("rectangle", 0, 0, "#AABBCC"),
    newItem("line", 0, 0),
    newItem("image", 0, 0),
    newItem("pen", 0, 0),
  ];
  assert.deepEqual(colorSurfaces(items, items, "#aabbcc"), []);
  const changes = colorSurfaces(items, items, "#123456");
  assert.deepEqual(
    changes.map((i) => i.id),
    [items[0].id],
  );
  for (const value of ["red", "#abc", "#12345678", "url(x)", "#gggggg"])
    assert.throws(() => colorSurfaces(items, items, value));
});
