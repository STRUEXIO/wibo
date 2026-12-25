import test from "node:test";
import assert from "node:assert/strict";
import { CameraHistory, zoomCamera } from "../src/camera-history.ts";
const size = { width: 1000, height: 700 };
const a = { x: 80, y: -30, z: 0.5 },
  b = { x: -600, y: 320, z: 1.5 };
const center = (v, s = size) => ({
  x: (s.width / 2 - v.x) / v.z,
  y: (s.height / 2 - v.y) / v.z,
});

test("camera jumps restore earlier views without changing their source objects", () => {
  const history = new CameraHistory(),
    original = structuredClone(a);
  history.remember(a, b, size);
  assert.equal(history.length, 1);
  assert.deepEqual(history.back(b, size), a);
  assert.equal(history.length, 0);
  assert.equal(history.back(a, size), undefined);
  assert.deepEqual(a, original);
  assert.equal(new CameraHistory().length, 0);
});

test("returning after a viewport resize restores world centre and original zoom", () => {
  const history = new CameraHistory(),
    mobile = { width: 320, height: 620 };
  history.remember(a, b, size);
  const restored = history.back(b, mobile);
  assert.equal(restored.z, a.z);
  assert.deepEqual(center(restored, mobile), center(a));
});

test("history skips identical destinations and already revisited places and keeps only twenty jumps", () => {
  const history = new CameraHistory();
  history.remember(a, { ...a, x: a.x + 0.001 }, size);
  assert.equal(history.length, 0);
  history.remember(a, b, size);
  history.remember(a, b, size);
  assert.equal(history.length, 1);
  assert.equal(history.back(a, size), undefined);
  for (let i = 0; i < 25; i++)
    history.remember({ x: i, y: 0, z: 1 }, { x: i + 1, y: 0, z: 1 }, size);
  assert.equal(history.length, 20);
  let current = { x: 25, y: 0, z: 1 };
  for (let i = 24; i >= 5; i--) {
    current = history.back(current, size);
    assert.equal(current.x, i);
  }
  assert.equal(history.back(current, size), undefined);
});

test("invalid camera or viewport values never corrupt history", () => {
  const history = new CameraHistory();
  for (const invalid of [
    { ...a, z: 0 },
    { ...a, x: Infinity },
    { ...a, y: NaN },
  ]) {
    history.remember(invalid, b, size);
    history.remember(a, invalid, size);
  }
  history.remember(a, b, { width: 0, height: 700 });
  assert.equal(history.length, 0);
  history.remember(a, b, size);
  assert.equal(history.back(b, { width: 0, height: 700 }), undefined);
  assert.equal(history.length, 1);
  assert.deepEqual(history.back(b, size), a);
});

test("zoom controls retain the viewport centre and enforce existing zoom bounds", () => {
  for (const zoom of [0.01, 0.6, 1.2, 10]) {
    const result = zoomCamera(a, size, zoom);
    assert.deepEqual(center(result), center(a));
    assert.equal(result.z, Math.max(0.15, Math.min(3, zoom)));
  }
  assert.deepEqual(zoomCamera(a, size, a.z), a);
  assert.equal(zoomCamera(a, size, NaN), a);
  assert.equal(zoomCamera(a, { width: 0, height: 0 }, 2), a);
});
