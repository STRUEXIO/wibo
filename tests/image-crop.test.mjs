import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { newItem, update } from "../src/model.ts";
import { cropImage } from "../src/image-crop.ts";
import { imageCropSchema, fullImageCrop } from "../shared/image-crop.mjs";
import { EditorHistory, duplicate, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
import { versionScene } from "../shared/versions.mjs";
import { compareVersionScenes } from "../src/version-comparison.ts";
import { renderSvg } from "../src/export.ts";
const image = () => ({
  ...newItem("image", 100, 200),
  assetId: crypto.randomUUID(),
  width: 400,
  height: 200,
});
const next = { x: 0.25, y: 0.1, width: 0.5, height: 0.8 };

test("image crop trims edges in place and reset restores the original without changing the asset", () => {
  const original = image(),
    [cropped] = cropImage([original], original, next);
  assert.deepEqual(
    [cropped.x, cropped.y, cropped.width, cropped.height],
    [200, 220, 200, 160],
  );
  assert.equal(cropped.assetId, original.assetId);
  const [restored] = cropImage([cropped], cropped, fullImageCrop);
  assert.deepEqual(
    [restored.x, restored.y, restored.width, restored.height],
    [100, 200, 400, 200],
  );
  assert.equal(restored.crop, undefined);
  assert.deepEqual(cropImage([original], original, fullImageCrop), []);
});
test("image crop validates geometry and applies only to images including server validation", () => {
  const original = image();
  for (const crop of [
    { ...next, x: -0.1 },
    { ...next, width: 0 },
    { ...next, width: 0.001 },
    { ...next, x: 0.9 },
    { ...next, y: NaN },
    { ...next, height: Infinity },
  ]) {
    assert.equal(imageCropSchema.safeParse(crop).success, false);
    assert.throws(() => cropImage([original], original, crop));
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...original, crop }] }).success,
      false,
    );
  }
  assert.equal(
    sceneSchema.safeParse({
      elements: [{ ...newItem("box", 0, 0), crop: next }],
    }).success,
    false,
  );
  assert.throws(
    () =>
      cropImage([{ ...original, width: 1 }], { ...original, width: 1 }, next),
    /Objektmaße/,
  );
});
test("image crop detects conflicting crops sizes and assets while keeping independent moves and text edits", () => {
  const original = image();
  for (const patch of [
    { isDeleted: true },
    { lock: "all" },
    { lock: "position" },
    { width: 500 },
    { height: 300 },
    { assetId: crypto.randomUUID() },
    { crop: next },
  ])
    assert.throws(
      () => cropImage([{ ...original, ...patch }], original, next),
      /inzwischen|gesperrt/,
    );
  assert.throws(() => cropImage([], original, next), /entfernt/);
  const [changed] = cropImage(
    [{ ...original, x: 150, text: "New description" }],
    original,
    next,
  );
  assert.equal(changed.x, 250);
  assert.equal(changed.text, "New description");
  for (const lock of ["all", "position"]) {
    const old = { ...original, lock },
      changed = update(old, { crop: next });
    assert.equal(allowedChange(old, changed), false);
    assert.equal(serverAllows(old, changed), false);
  }
});
test("image crop survives undo redo duplication saved versions and appears in version comparison", () => {
  const original = image(),
    [cropped] = cropImage([original], original, next),
    history = new EditorHistory();
  history.record([original], [cropped]);
  const undo = history.step([cropped]);
  assert.equal(undo.items[0].crop, undefined);
  const redo = history.step(undo.items, true);
  assert.deepEqual(redo.items[0].crop, next);
  assert.deepEqual(duplicate([cropped])[0].crop, next);
  assert.deepEqual(
    versionScene({ elements: [cropped], files: {} }).elements[0].crop,
    next,
  );
  const rows = compareVersionScenes(
    { elements: [original], files: {} },
    { elements: [{ ...original, crop: next }], files: {} },
  );
  assert.equal(rows[0].kind, "changed");
  assert.ok(rows[0].fields.some((f) => f.label === "Bildausschnitt"));
});
test("cropped SVG uses only the selected image region when rasterized and keeps original bytes", async () => {
  const red = await sharp({
    create: { width: 100, height: 100, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const png = await sharp({
    create: { width: 200, height: 100, channels: 3, background: "blue" },
  })
    .composite([{ input: red, left: 0, top: 0 }])
    .png()
    .toBuffer();
  const original = { ...image(), width: 200, height: 100 };
  const [cropped] = cropImage([original], original, {
    x: 0.5,
    y: 0,
    width: 0.5,
    height: 1,
  });
  const output = renderSvg(
    { elements: [cropped], files: {} },
    [cropped],
    new Map([
      [cropped.assetId, `data:image/png;base64,${png.toString("base64")}`],
    ]),
    () => 10,
    true,
  );
  assert.ok(output.svg.includes(png.toString("base64")));
  const { data, info } = await sharp(Buffer.from(output.svg))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const offset = (74 * info.width + 74) * info.channels;
  assert.deepEqual([...data.subarray(offset, offset + 3)], [0, 0, 255]);
});
