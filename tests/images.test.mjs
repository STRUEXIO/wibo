import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { prepareImage } from "../server/images.mjs";
import { imageItem, resizeImage } from "../src/images.ts";
import { duplicate, EditorHistory, allowedChange } from "../src/editor.ts";
import { update } from "../src/model.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
const create = () =>
  sharp({
    create: {
      width: 120,
      height: 80,
      channels: 4,
      background: { r: 40, g: 130, b: 100, alpha: 0.5 },
    },
  });
test("PNG JPEG and WebP are decoded and normalized with valid dimensions", async () => {
  for (const format of ["png", "jpeg", "webp"]) {
    const input = await create()[format]().toBuffer(),
      output = await prepareImage(input),
      metadata = await sharp(output.data).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(output.width, 120);
    assert.equal(output.height, 80);
    assert.equal(metadata.exif, undefined);
    if (format !== "jpeg") assert.equal(metadata.hasAlpha, true);
  }
});
test("large image edges shrink to 4096 while preserving aspect ratio", async () => {
  const input = await sharp({
    create: { width: 5000, height: 1000, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const result = await prepareImage(input);
  assert.equal(result.width, 4096);
  assert.equal(result.height, 819);
});
test("active formats, malformed raster data and excessive bytes/pixels are rejected", async () => {
  for (const input of [
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
    ),
    Buffer.from("<html>evil</html>"),
    Buffer.from([255, 216, 255, 0, 0]),
  ])
    await assert.rejects(prepareImage(input), { status: 422 });
  await assert.rejects(prepareImage(Buffer.alloc(5 * 1024 * 1024 + 1)), {
    status: 413,
  });
  const huge = await sharp({
    create: { width: 5000, height: 5000, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await assert.rejects(prepareImage(huge), { status: 422 });
});
test("image placement and resizing preserve proportions including minimum and maximum sizes", () => {
  const item = imageItem(
    { id: crypto.randomUUID(), name: "Example", width: 1200, height: 600 },
    { x: 500, y: 400 },
  );
  assert.equal(item.width, 480);
  assert.equal(item.height, 240);
  assert.equal(item.x, 260);
  for (const [dx, dy] of [
    [100, 10],
    [-100, 0],
    [0, -100],
    [-99999, -99999],
    [99999, 99999],
  ]) {
    const resized = resizeImage(item, dx, dy);
    assert.equal(resized.width / resized.height, 2);
    assert.ok(resized.width <= 10000 && resized.height >= 1);
  }
});
test("image references survive copy/history and cannot bypass either lock", () => {
  const item = imageItem(
    { id: crypto.randomUUID(), name: "Example", width: 1200, height: 600 },
    { x: 500, y: 400 },
  );
  assert.equal(duplicate([item])[0].assetId, item.assetId);
  const h = new EditorHistory(),
    resized = update(item, resizeImage(item, 100, 100));
  h.record([item], [resized]);
  assert.equal(h.step([resized]).items[0].width, item.width);
  for (const lock of ["all", "position"]) {
    const old = { ...item, lock },
      changed = update(old, { assetId: crypto.randomUUID() });
    assert.equal(allowedChange(old, changed), false);
    assert.equal(serverAllows(old, changed), false);
  }
  assert.equal(sceneSchema.safeParse({ elements: [item] }).success, true);
  for (const patch of [
    { assetId: undefined },
    { assetId: "https://external.test/image.png" },
    { type: "box" },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...item, ...patch }] }).success,
      false,
    );
});
