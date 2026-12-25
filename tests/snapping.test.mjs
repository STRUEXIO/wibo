import test from "node:test";
import assert from "node:assert/strict";
import { snapMove, snapTargets } from "../src/snapping.ts";
import { newItem, update } from "../src/model.ts";
import { bounds, group, allowedChange, EditorHistory } from "../src/editor.ts";
import { withFrameContents, carryFrameContents } from "../src/frames.ts";

const box = { x: 0, y: 0, width: 100, height: 80 };
const target = { id: "target", x: 300, y: 200, width: 100, height: 80 };

test("movement snaps independently to edges and centers with correctly extended guides", () => {
  const result = snapMove(box, [target], { x: 296, y: 197 }, 1);
  assert.deepEqual(result.delta, { x: 300, y: 200 });
  assert.deepEqual(result.guides, [
    { axis: "x", at: 300, from: 192, to: 288 },
    { axis: "y", at: 200, from: 292, to: 408 },
  ]);
  const center = snapMove({ ...box, width: 40 }, [target], { x: 328, y: 0 }, 1);
  assert.equal(center.delta.x, 330);
  assert.equal(center.guides[0].at, 350);
  assert.equal(snapMove(box, [target], { x: 203, y: 0 }, 1).delta.x, 200);
});

test("snap tolerance stays six screen pixels at each zoom and releases beyond it", () => {
  for (const zoom of [0.15, 0.5, 1, 3]) {
    // Large shapes keep alternative edges outside the capture range.
    const reference = { ...target, x: 1000, y: 0, width: 1000 };
    const moving = { ...box, width: 1000 };
    assert.equal(
      snapMove(moving, [reference], { x: 1000 - 5 / zoom, y: 0 }, zoom).delta.x,
      1000,
    );
    assert.equal(
      snapMove(moving, [reference], { x: 1000 - 7 / zoom, y: 0 }, zoom).delta.x,
      1000 - 7 / zoom,
    );
  }
});

test("distant references, removed objects and moving contents cannot attract a selection", () => {
  const moving = newItem("rectangle", 0, 0);
  const deleted = { ...newItem("box", 1, 0), isDeleted: true };
  const locked = { ...newItem("image", 2, 0), lock: "all" };
  const stroke = newItem("pen", 3, 0);
  const connector = newItem("arrow", 4, 0);
  assert.deepEqual(
    snapTargets(
      [moving, deleted, locked, stroke, connector],
      new Set([moving.id]),
    ),
    [locked],
  );
  const result = snapMove(box, [{ ...target, y: 1000 }], { x: 297, y: 0 }, 1);
  assert.deepEqual(result, { delta: { x: 297, y: 0 }, guides: [] });
});

test("closest reference wins and ties are stable when scene order changes", () => {
  const targets = [
    { ...target, id: "a", x: 302 },
    { ...target, id: "b", x: 298 },
  ];
  assert.equal(snapMove(box, targets, { x: 300, y: 0 }, 1).delta.x, 298);
  assert.deepEqual(
    snapMove(box, targets, { x: 300, y: 0 }, 1),
    snapMove(box, [...targets].reverse(), { x: 300, y: 0 }, 1),
  );
  assert.equal(snapMove(box, targets, { x: 301.5, y: 0 }, 1).delta.x, 302);
});

test("group movement preserves offsets and position locks in one undo step", () => {
  const items = group([newItem("box", 0, 0), newItem("box", 250, 40)]).map(
    (i) => ({ ...i, lock: "position" }),
  );
  const result = snapMove(
    bounds(items),
    [{ ...target, x: 600 }],
    { x: 596, y: 0 },
    1,
  );
  const next = items.map((i) =>
    update(i, { x: i.x + result.delta.x, y: i.y + result.delta.y }),
  );
  assert.equal(next[0].x, 600);
  assert.equal(next[1].x - next[0].x, 250);
  assert.ok(next.every((i, n) => allowedChange(items[n], i)));
  const history = new EditorHistory();
  history.record(items, next);
  assert.deepEqual(
    history.step(next).items.map((i) => i.x),
    [0, 250],
  );
  assert.equal(allowedChange({ ...items[0], lock: "all" }, next[0]), false);
});

test("nested frame contents move once and are excluded from alignment references", () => {
  const frame = newItem("frame", 0, 0);
  const child = newItem("box", 80, 80);
  const nested = { ...newItem("frame", 40, 40), width: 400, height: 300 };
  const outside = newItem("box", 900, 0);
  const scene = [frame, child, nested, outside];
  const moving = withFrameContents(scene, [frame]);
  assert.equal(moving.length, 3);
  const targets = snapTargets(scene, new Set(moving.map((i) => i.id)));
  assert.deepEqual(targets, [outside]);
  const { delta } = snapMove(bounds(moving), targets, { x: 258, y: 0 }, 1);
  assert.equal(delta.x, 260);
  const next = carryFrameContents(
    scene,
    moving.map((i) => update(i, { x: i.x + delta.x, y: i.y + delta.y })),
  );
  assert.equal(next.find((i) => i.id === child.id).x, 340);
});

test("negative coordinates and disabled/invalid zoom do not produce invalid guides", () => {
  assert.equal(
    snapMove(box, [{ ...target, x: -300, y: 0 }], { x: -297, y: 0 }, 1).delta.x,
    -300,
  );
  for (const zoom of [0, -1, NaN, Infinity])
    assert.deepEqual(snapMove(box, [target], { x: 296, y: 0 }, zoom), {
      delta: { x: 296, y: 0 },
      guides: [],
    });
});
