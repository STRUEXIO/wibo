import test from "node:test";
import assert from "node:assert/strict";
import { imageNearViewport } from "../src/image-visibility.ts";

const size = { width: 1000, height: 600 };
const camera = { x: 0, y: 0, z: 1 };
const box = { x: 100, y: 100, width: 300, height: 200 };

test("images start near all four viewport edges, including partial intersections", () => {
  assert.equal(imageNearViewport(box, camera, size), true);
  for (const [x, y, expected] of [
    [1200, 100, true],
    [1201, 100, false],
    [-500, 100, true],
    [-501, 100, false],
    [100, 800, true],
    [100, 801, false],
    [100, -400, true],
    [100, -401, false],
  ])
    assert.equal(
      imageNearViewport({ ...box, x, y }, camera, size),
      expected,
      `${x},${y}`,
    );
  assert.equal(
    imageNearViewport(
      { x: -2000, y: -2000, width: 5000, height: 5000 },
      camera,
      size,
    ),
    true,
  );
});

test("panning and negative world coordinates use the actual camera transform", () => {
  const distant = { ...box, x: -5000, y: 6000 };
  assert.equal(imageNearViewport(distant, camera, size), false);
  assert.equal(
    imageNearViewport(distant, { x: 5100, y: -5900, z: 1 }, size),
    true,
  );
  assert.equal(imageNearViewport(box, { x: 2000, y: 0, z: 1 }, size), false);
});

test("prefetch margin stays 200 screen pixels at low and high zoom", () => {
  for (const z of [0.15, 0.5, 1, 3]) {
    assert.equal(
      imageNearViewport({ ...box, x: 1200 / z, y: 0 }, { ...camera, z }, size),
      true,
    );
    assert.equal(
      imageNearViewport({ ...box, x: 1201 / z, y: 0 }, { ...camera, z }, size),
      false,
    );
  }
});

test("resizing and zooming out activate previously distant images", () => {
  const distant = { ...box, x: 1700 };
  assert.equal(imageNearViewport(distant, camera, size), false);
  assert.equal(
    imageNearViewport(distant, camera, { width: 1800, height: 600 }),
    true,
  );
  assert.equal(imageNearViewport(distant, { ...camera, z: 0.5 }, size), true);
  assert.equal(
    imageNearViewport(box, camera, { width: 320, height: 740 }),
    true,
  );
});

test("unmeasured viewports and invalid geometry do not start speculative downloads", () => {
  for (const badSize of [
    { width: 0, height: 600 },
    { width: 1000, height: 0 },
    { width: NaN, height: 600 },
  ])
    assert.equal(imageNearViewport(box, camera, badSize), false);
  for (const badCamera of [
    { ...camera, z: 0 },
    { ...camera, z: -1 },
    { ...camera, x: Infinity },
    { ...camera, y: NaN },
  ])
    assert.equal(imageNearViewport(box, badCamera, size), false);
  for (const badBox of [
    { ...box, width: 0 },
    { ...box, height: -1 },
    { ...box, x: Infinity },
  ])
    assert.equal(imageNearViewport(badBox, camera, size), false);
});
