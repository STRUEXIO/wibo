import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraView,
  sharedViewSchema,
  visibleSharedView,
} from "../shared/workshop.mjs";

test("shared canvas camera preserves the visible rectangle at different zoom levels", () => {
  assert.deepEqual(
    cameraView({ x: 150, y: -200, z: 2 }, { width: 1000, height: 700 }),
    { kind: "canvas", x: -75, y: 100, width: 500, height: 350 },
  );
  const camera = { x: -600, y: 125, z: 0.25 },
    size = { width: 390, height: 844 };
  const box = cameraView(camera, size);
  assert.equal(box.x * camera.z + camera.x, 0);
  assert.equal((box.x + box.width) * camera.z + camera.x, size.width);
  assert.equal((box.y + box.height) * camera.z + camera.y, size.height);
});
test("unready or malformed viewports cannot be shared", () => {
  for (const z of [0, -1, NaN, Infinity])
    assert.equal(
      cameraView({ x: 0, y: 0, z }, { width: 390, height: 844 }),
      null,
    );
  assert.equal(
    cameraView({ x: 0, y: 0, z: 1 }, { width: 0, height: 844 }),
    null,
  );
  for (const view of [
    { kind: "frame", frameId: "" },
    { kind: "frame", frameId: "a", boardId: "other" },
    { kind: "canvas", x: 0, y: 0, width: Infinity, height: 10 },
    { kind: "canvas", x: 2000001, y: 0, width: 10, height: 10 },
  ])
    assert.equal(sharedViewSchema.safeParse(view).success, false);
});
test("shared views expire and viewers cannot publish even a valid frame", () => {
  const view = { kind: "frame", frameId: "slide-1" };
  for (const role of ["owner", "editor"]) {
    assert.deepEqual(
      visibleSharedView({ role, updatedAt: 5000, view }, 14999),
      view,
    );
    assert.equal(
      visibleSharedView({ role, updatedAt: 5000, view }, 15000),
      null,
    );
  }
  assert.equal(
    visibleSharedView({ role: "viewer", updatedAt: 5000, view }, 5001),
    null,
  );
  assert.equal(
    visibleSharedView({ role: "commenter", updatedAt: 5000, view }, 5001),
    null,
  );
  assert.equal(
    visibleSharedView(
      { role: "editor", canShare: false, updatedAt: 5000, view },
      5001,
    ),
    null,
  );
  assert.deepEqual(
    visibleSharedView(
      { role: "viewer", canShare: true, updatedAt: 5000, view },
      5001,
    ),
    view,
  );
  assert.equal(
    visibleSharedView({ role: "editor", updatedAt: 5000, view: null }, 5001),
    null,
  );
});
