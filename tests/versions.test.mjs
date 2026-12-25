import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { versionScene, copyVersionScene } from "../shared/versions.mjs";
const shape = (id, patch = {}) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 20,
  width: 200,
  height: 100,
  text: "Stand",
  color: "#ffffff",
  index: id,
  version: 7,
  versionNonce: 42,
  isDeleted: false,
  ...patch,
});
test("saved versions support empty boards and the full 10000 object scene limit", () => {
  assert.deepEqual(versionScene({ elements: [], files: {} }), {
    elements: [],
    files: {},
  });
  assert.equal(
    versionScene({
      elements: Array.from({ length: 10000 }, (_, i) => shape(String(i))),
    }).elements.length,
    10000,
  );
});
test("version copies preserve locks, nesting, frame order, geometry and remap every reference", () => {
  const asset = randomUUID(),
    fresh = randomUUID();
  const scene = {
    elements: [
      shape("frame", {
        type: "frame",
        frameOrder: 3,
        lock: "all",
        groupPath: ["outer", "inner"],
        z: -5,
      }),
      shape("child", { lock: "position", groupPath: ["outer"] }),
      shape("line", {
        type: "arrow",
        startBinding: { id: "frame", side: "right" },
        endBinding: { id: "child", side: "left" },
        routing: "orthogonal",
      }),
      shape("image", { type: "image", assetId: asset }),
    ],
    files: {},
  };
  const before = structuredClone(scene),
    copy = copyVersionScene(scene, new Map([[asset, fresh]]), randomUUID),
    [frame, child, line, image] = copy.elements;
  assert.deepEqual(scene, before);
  assert.equal(frame.frameOrder, 3);
  assert.equal(frame.z, -5);
  assert.equal(frame.lock, "all");
  assert.equal(child.lock, "position");
  assert.equal(frame.groupPath[0], child.groupPath[0]);
  assert.notEqual(frame.groupPath[1], "inner");
  assert.equal(line.startBinding.id, frame.id);
  assert.equal(line.endBinding.id, child.id);
  assert.equal(image.assetId, fresh);
  assert.ok(
    copy.elements.every(
      (i) =>
        i.version === 1 &&
        i.versionNonce === 1 &&
        i.x === 10 &&
        !scene.elements.some((j) => i.id === j.id),
    ),
  );
  assert.throws(
    () => copyVersionScene(scene, new Map(), randomUUID),
    (e) => e.status === 409,
  );
});
test("saved versions omit tombstones and dangling bindings without mutating the board", () => {
  const scene = {
    elements: [
      shape("gone", { isDeleted: true }),
      shape("line", {
        type: "line",
        startBinding: { id: "gone", side: "top" },
        endBinding: { id: "missing", side: "left" },
      }),
    ],
  };
  const saved = versionScene(scene);
  assert.equal(saved.elements.length, 1);
  assert.equal(saved.elements[0].startBinding, null);
  assert.equal(saved.elements[0].endBinding, null);
  assert.equal(scene.elements[1].startBinding.id, "gone");
});
test("saved versions bound duplicate IDs, distinct images and encoded scene size", () => {
  assert.throws(
    () => versionScene({ elements: [shape("a"), shape("a")] }),
    (e) => e.status === 422,
  );
  assert.throws(
    () =>
      versionScene({
        elements: Array.from({ length: 41 }, (_, i) =>
          shape(String(i), { type: "image", assetId: randomUUID() }),
        ),
      }),
    (e) => e.status === 422,
  );
  const asset = randomUUID();
  assert.equal(
    versionScene({
      elements: Array.from({ length: 41 }, (_, i) =>
        shape(String(i), { type: "image", assetId: asset }),
      ),
    }).elements.length,
    41,
  );
  assert.throws(
    () =>
      versionScene({
        elements: Array.from({ length: 2400 }, (_, i) =>
          shape(String(i), { text: "x".repeat(5000) }),
        ),
      }),
    (e) => e.status === 422,
  );
});
