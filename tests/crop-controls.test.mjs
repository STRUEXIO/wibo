import test from "node:test";
import assert from "node:assert/strict";
import {
  fitCropRatio,
  moveCrop,
  resizeCrop,
  tidyCrop,
} from "../src/crop-controls.ts";
import { imageCropSchema } from "../shared/image-crop.mjs";
const full = { x: 0, y: 0, width: 1, height: 1 };
const valid = (c) =>
  assert.ok(imageCropSchema.safeParse(c).success, JSON.stringify(c));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
test("crop presets preserve center and physical aspect ratio on portrait and landscape images", () => {
  for (const [w, h] of [
    [240, 120],
    [120, 240],
    [1000, 1000],
  ])
    for (const ratio of [1, 4 / 3, 3 / 2, 16 / 9, 9 / 16, w / h]) {
      const source = { x: 0.1, y: 0.2, width: 0.7, height: 0.6 },
        c = fitCropRatio(source, w, h, ratio);
      valid(c);
      near((c.width * w) / (c.height * h), ratio);
      near(c.x + c.width / 2, source.x + source.width / 2);
      near(c.y + c.height / 2, source.y + source.height / 2);
      assert.ok(
        c.width <= source.width + 1e-9 && c.height <= source.height + 1e-9,
      );
    }
});
test("crop movement clamps inside the original and keeps dimensions", () => {
  const c = { x: 0.2, y: 0.3, width: 0.4, height: 0.5 };
  assert.deepEqual(moveCrop(c, -100, 100), {
    x: 0,
    y: 0.5,
    width: 0.4,
    height: 0.5,
  });
  assert.deepEqual(moveCrop(c, 100, -100), {
    x: 0.6,
    y: 0,
    width: 0.4,
    height: 0.5,
  });
  assert.deepEqual(moveCrop(full, 100, 100), full);
});
test("all crop corners preserve the opposite anchor and prevent flipping beyond boundaries", () => {
  const c = { x: 0.2, y: 0.3, width: 0.4, height: 0.5 };
  for (const corner of ["nw", "ne", "sw", "se"])
    for (const x of [-100, 0, 0.4, 0.9, 100])
      for (const y of [-100, 0, 0.5, 0.9, 100]) {
        const resized = resizeCrop(c, corner, x, y, 400, 200);
        valid(resized);
        near(
          corner.includes("w") ? resized.x + resized.width : resized.x,
          corner.includes("w") ? c.x + c.width : c.x,
        );
        near(
          corner.includes("n") ? resized.y + resized.height : resized.y,
          corner.includes("n") ? c.y + c.height : c.y,
        );
      }
});
test("locked crop ratio survives repeated resizing moving and percentage roundtrips", () => {
  for (const [w, h] of [
    [240, 120],
    [120, 240],
  ])
    for (const ratio of [1, 4 / 3, 3 / 2, 16 / 9, 9 / 16]) {
      let c = fitCropRatio(full, w, h, ratio);
      for (let n = 0; n < 100; n++) {
        const corner = ["nw", "ne", "sw", "se"][n % 4];
        c = resizeCrop(
          c,
          corner,
          Math.sin(n * 3),
          Math.cos(n * 5),
          w,
          h,
          ratio,
        );
        valid(c);
        near((c.width * w) / (c.height * h), ratio);
        c = moveCrop(c, Math.sin(n) * 0.1, Math.cos(n) * 0.1);
        valid(c);
        const right = Math.max(0, (1 - c.x - c.width) * 100),
          bottom = Math.max(0, (1 - c.y - c.height) * 100);
        c = tidyCrop({
          x: c.x,
          y: c.y,
          width: (100 - c.x * 100 - right) / 100,
          height: (100 - c.y * 100 - bottom) / 100,
        });
        valid(c);
      }
    }
});
test("crop controls reject malformed input and impossible tiny presets", () => {
  assert.throws(() => fitCropRatio(full, 0, 100, 1));
  assert.throws(() => fitCropRatio(full, 100, 100, Infinity));
  assert.throws(
    () => fitCropRatio({ x: 0, y: 0, width: 0.01, height: 0.01 }, 400, 200, 1),
    /klein/,
  );
  assert.throws(() => moveCrop(full, NaN, 0));
  assert.throws(() => resizeCrop(full, "bad", 0, 0, 100, 100));
  assert.throws(() => resizeCrop(full, "nw", 0, 0, 100, 100, -1));
});
