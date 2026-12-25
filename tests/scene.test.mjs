import test from "node:test";
import assert from "node:assert/strict";
import { mergeScene, sceneSchema } from "../server/scene.mjs";
export const item = (id, version = 1, patch = {}) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 200,
  height: 160,
  text: "Idee",
  color: "#fff0ab",
  version,
  versionNonce: 100,
  isDeleted: false,
  index: id,
  ...patch,
});
test("concurrent changes to different objects survive", () => {
  const a = { elements: [item("a", 2)], files: {} },
    b = { elements: [item("b", 3)], files: {} };
  assert.deepEqual(mergeScene(a, b), mergeScene(b, a));
  assert.equal(mergeScene(a, b).elements.length, 2);
});
test("equal-version collisions converge regardless of delivery order", () => {
  const a = {
      elements: [item("a", 2, { text: "A", versionNonce: 50 })],
      files: {},
    },
    b = {
      elements: [item("a", 2, { text: "B", versionNonce: 70 })],
      files: {},
    };
  assert.deepEqual(mergeScene(a, b), mergeScene(b, a));
  assert.equal(mergeScene(a, b).elements[0].text, "A");
});
test("deleted items are not resurrected by stale clients", () => {
  const deleted = { elements: [item("a", 4, { isDeleted: true })], files: {} },
    stale = { elements: [item("a", 2)], files: {} };
  assert.equal(mergeScene(deleted, stale).elements[0].isDeleted, true);
});
test("malformed and active content are rejected", () => {
  for (const patch of [
    { x: Infinity },
    { color: "url(https://evil.test)" },
    { type: "iframe" },
    { width: -1 },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [item("x", 1, patch)] }).success,
      false,
    );
});
