import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import {
  frameAround,
  frameContents,
  withFrameContents,
  carryFrameContents,
} from "../src/frames.ts";
import { group, duplicate, EditorHistory } from "../src/editor.ts";
import { endpoints, makeStroke, findBinding } from "../src/geometry.ts";
import { sceneSchema, mergeScene } from "../server/scene.mjs";
const box = (x, y) => newItem("box", x, y);

test("frame membership includes only fully enclosed items below the title", () => {
  const inside = box(40, 80),
    outside = box(600, 100),
    partial = box(550, 200),
    title = box(20, 10),
    deleted = { ...box(40, 80), isDeleted: true },
    frame = newItem("frame", 0, 0);
  assert.deepEqual(
    frameContents(frame, [frame, inside, outside, partial, title, deleted]).map(
      (i) => i.id,
    ),
    [inside.id],
  );
  assert.equal(findBinding([frame], { x: frame.x, y: frame.y }), null);
  const resized = update(frame, { width: 900 });
  assert.equal(
    frameContents(resized, [resized, inside, outside, partial]).length,
    3,
  );
  assert.equal(inside.width, 200);
});
test("a group crossing the frame boundary is never partially carried", () => {
  const [a, b] = group([box(40, 80), box(600, 80)]),
    frame = newItem("frame", 0, 0);
  assert.deepEqual(frameContents(frame, [frame, a, b]), []);
  const enclosed = update(frame, { width: 900 });
  assert.equal(frameContents(enclosed, [enclosed, a, b]).length, 2);
});
test("nested frames and overlapping explicit selections translate each object once", () => {
  const a = box(100, 140),
    inner = { ...newItem("frame", 60, 80), width: 300, height: 250 },
    outer = { ...newItem("frame", 0, 0), width: 800, height: 600 },
    scene = [outer, inner, a];
  assert.equal(withFrameContents(scene, [outer, inner, a]).length, 3);
  const changes = carryFrameContents(scene, [
    update(outer, { x: 30, y: 50 }),
    update(inner, { x: 90, y: 130 }),
  ]);
  assert.equal(changes.length, 3);
  assert.deepEqual(changes.find((i) => i.id === a.id).x, 130);
  const h = new EditorHistory();
  h.record(scene, changes);
  const undone = h.step(changes).items;
  assert.equal(undone.find((i) => i.id === a.id).x, 100);
  assert.equal(h.step(undone, true).items.find((i) => i.id === a.id).y, 190);
});
test("fully locked frame contents block a movement; move-only contents can travel", () => {
  const frame = newItem("frame", 0, 0),
    a = { ...box(40, 80), lock: "all" };
  assert.throws(
    () => carryFrameContents([frame, a], [update(frame, { x: 50 })]),
    /gesperrt/,
  );
  const movable = { ...a, lock: "position" },
    scene = { elements: [frame, movable], files: {} };
  const changes = carryFrameContents(scene.elements, [
    update(frame, { x: 50 }),
  ]);
  const saved = mergeScene(scene, { elements: changes, files: {} });
  assert.equal(saved.elements.find((i) => i.id === a.id).x, 90);
  assert.throws(
    () =>
      mergeScene(
        { elements: [frame, a], files: {} },
        { elements: changes, files: {} },
      ),
    /gesperrt/,
  );
});
test("a frame copy contains a separate diagram with remapped connectors", () => {
  const a = box(40, 80),
    b = box(400, 80),
    line = makeStroke(
      "arrow",
      [
        { x: 240, y: 160 },
        { x: 400, y: 160 },
      ],
      [a, b],
    );
  const frame = frameAround([a, b, line], [a, b, line]),
    scene = [frame, a, b, line];
  const copied = duplicate(withFrameContents(scene, [frame]), scene);
  assert.equal(copied.length, 4);
  const arrow = copied.find((i) => i.type === "arrow");
  assert.ok(copied.some((i) => i.id === arrow.startBinding.id));
  assert.notEqual(arrow.startBinding.id, a.id);
  assert.deepEqual(endpoints(arrow, copied)[0], { x: 270, y: 190 });
  assert.equal(sceneSchema.safeParse({ elements: copied }).success, true);
});
test("deleting or resizing a frame preserves its contents and history restores the frame", () => {
  const a = box(40, 80),
    frame = frameAround([a], [a]),
    scene = { elements: [frame, a], files: {} },
    h = new EditorHistory();
  const deleted = update(frame, { isDeleted: true });
  h.record(scene.elements, [deleted]);
  const saved = merge(scene, { elements: [deleted], files: {} });
  assert.equal(saved.elements.find((i) => i.id === a.id).isDeleted, false);
  assert.equal(h.step(saved.elements).items[0].isDeleted, false);
  assert.equal(
    carryFrameContents(scene.elements, [update(frame, { width: 800 })]).length,
    1,
  );
});
