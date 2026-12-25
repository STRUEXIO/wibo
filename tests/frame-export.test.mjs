import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { newItem } from "../src/model.ts";
import { group } from "../src/editor.ts";
import { exportFrames, frameExportPages } from "../src/frame-export.ts";
import { renderSvg } from "../src/export.ts";

const frame = (x, y, width, height, order) => ({
  ...newItem("frame", x, y, "#ffffff"),
  width,
  height,
  frameOrder: order,
});
test("frame PDF pages follow agenda and only explicitly selected live frames", () => {
  const a = frame(0, 0, 600, 300, 2),
    b = frame(800, 0, 300, 600, 1),
    nested = frame(40, 50, 200, 120, 3);
  const deleted = { ...frame(0, 0, 100, 100, 0), isDeleted: true };
  const all = [a, b, nested, deleted, newItem("text", 50, 90)];
  assert.deepEqual(
    exportFrames(all).map((i) => i.id),
    [b.id, a.id, nested.id],
  );
  assert.deepEqual(
    frameExportPages(all, [a.id]).map((p) => p.frame.id),
    [a.id],
  );
  assert.ok(
    frameExportPages(all, [a.id])[0].items.some((i) => i.id === nested.id),
  );
  assert.throws(() => frameExportPages(all, []), /mindestens/);
  assert.throws(() => frameExportPages(all, [deleted.id]), /mindestens/);
  assert.throws(
    () =>
      frameExportPages(
        Array.from({ length: 31 }, (_, n) => frame(n * 100, 0, 80, 80, n)),
      ),
    /30/,
  );
});
test("frame pages crop crossing objects and do not expand groups beyond frame boundaries", async () => {
  const f = frame(100, 200, 600, 300, 0);
  const [inside, outside] = group([
    {
      ...newItem("box", 650, 260, "#ff0000"),
      width: 200,
      height: 80,
      stroke: "#ff0000",
      z: 1,
    },
    { ...newItem("box", 1000, 260, "#0000ff"), width: 100, height: 80, z: 1 },
  ]);
  inside.lock = "all";
  const removed = { ...newItem("box", 200, 250), isDeleted: true };
  const all = [f, inside, outside, removed],
    saved = structuredClone(all);
  const [p] = frameExportPages(all);
  assert.deepEqual(
    p.items.map((i) => i.id),
    [f.id, inside.id],
  );
  const output = renderSvg(
    { elements: all, files: {} },
    p.items,
    new Map(),
    (s, size) => s.length * size * 0.5,
    true,
    p.box,
  );
  const { data, info } = await sharp(Buffer.from(output.svg))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 600);
  assert.equal(info.height, 300);
  const offset = (100 * info.width + 590) * info.channels;
  assert.deepEqual([...data.subarray(offset, offset + 3)], [255, 0, 0]);
  assert.deepEqual(all, saved);
});
test("frame pages reject excessive visible objects without truncating", () => {
  const f = frame(0, 0, 600, 300, 0);
  assert.throws(
    () =>
      frameExportPages([
        f,
        ...Array.from({ length: 2000 }, () => newItem("box", 50, 80)),
      ]),
    /2.000/,
  );
});
