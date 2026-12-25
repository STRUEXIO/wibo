import test from "node:test";
import assert from "node:assert/strict";
import { newItem, merge } from "../src/model.ts";
import {
  layoutSelection,
  layoutUnits,
  layoutAvailability,
} from "../src/layout.ts";
import { group, EditorHistory, allowedChange } from "../src/editor.ts";
import { carryFrameContents } from "../src/frames.ts";
import { makeStroke, endpoints } from "../src/geometry.ts";
const box = (x, y = 0, width = 100, height = 80) => ({
  ...newItem("box", x, y),
  width,
  height,
});
const ids = (items) => items.map((i) => i.id);
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;

test("right and bottom alignment use outer bounds with unequal sizes and preserve the other axis", () => {
  const items = [
    box(-120, -80, 60, 30),
    box(50, 100, 120, 90),
    box(260, 20, 40, 50),
  ];
  for (const [action, axis, size, edge, other] of [
    ["right", "x", "width", 300, "y"],
    ["bottom", "y", "height", 190, "x"],
  ]) {
    const result = apply(items, layoutSelection(items, ids(items), action));
    for (const item of result) {
      const original = items.find((i) => i.id === item.id);
      assert.equal(item[axis] + item[size], edge);
      assert.equal(item[other], original[other]);
      assert.equal(item[size], original[size]);
    }
    assert.deepEqual(layoutSelection(result, ids(result), action), []);
  }
  assert.throws(
    () => layoutSelection(items, ids(items), "invalid"),
    /Unbekannte/,
  );
});

test("trailing-edge alignment retains nested group offsets and carries frame contents once", () => {
  const grouped = group(group([box(0, 0, 40, 30), box(60, 50, 30, 20)]));
  const frame = { ...newItem("frame", 200, 100), width: 200, height: 200 };
  const child = box(220, 150, 20, 20);
  const scene = [...grouped, frame, child, box(600, 500, 50, 50)];
  const changed = layoutSelection(scene, ids(scene), "bottom");
  const after = apply(scene, carryFrameContents(scene, changed));
  assert.equal(changed.length, 4);
  const a = after.find((i) => i.id === grouped[0].id),
    b = after.find((i) => i.id === grouped[1].id);
  assert.equal(a.y, 480);
  assert.equal(b.y, 530);
  assert.equal(b.y - a.y, 50);
  assert.equal(b.x - a.x, 60);
  assert.deepEqual(a.groupPath, grouped[0].groupPath);
  assert.equal(after.find((i) => i.id === frame.id).y, 350);
  assert.equal(after.find((i) => i.id === child.id).y, 400);
  assert.equal(after.find((i) => i.id === child.id).version, child.version + 1);
});

test("layout availability counts independent groups and frame contents and honors nested locks", () => {
  const grouped = group([box(0), box(120), box(240)]);
  const onlyGroup = layoutAvailability(grouped, ids(grouped));
  assert.equal(onlyGroup.count, 1);
  assert.match(onlyGroup.alignReason, /mindestens 2/);
  assert.match(onlyGroup.distributeReason, /mindestens 3/);
  const other = { ...box(600), lock: "position" };
  const pair = layoutAvailability(
    [...grouped, other],
    [grouped[0].id, other.id],
  );
  assert.equal(pair.count, 2);
  assert.equal(pair.alignReason, undefined);
  assert.match(pair.distributeReason, /mindestens 3/);
  const locked = grouped.map((i, n) => (n === 2 ? { ...i, lock: "all" } : i));
  assert.match(
    layoutAvailability([...locked, other], [grouped[0].id, other.id])
      .alignReason,
    /gesperrte/,
  );
  assert.throws(
    () =>
      layoutSelection([...locked, other], [grouped[0].id, other.id], "right"),
    /gesperrte/,
  );
});

test("distribution equalizes edge gaps with unequal sizes and fixed outer objects", () => {
  const items = [box(0, 10, 100), box(150, 20, 60), box(500, 30, 200)];
  const changes = layoutSelection(items, ids(items), "horizontal");
  assert.equal(changes.length, 1);
  assert.equal(changes[0].id, items[1].id);
  assert.equal(changes[0].x, 270);
  assert.equal(changes[0].y, 20);
  assert.equal(changes[0].width, 60);
  assert.equal(changes[0].x - 100, 500 - changes[0].x - 60);
  const history = new EditorHistory();
  history.record(items, changes);
  const after = apply(items, changes);
  const undo = history.step(after);
  assert.equal(undo.items[0].x, 150);
  assert.equal(history.step(apply(after, undo.items), true).items[0].x, 270);
});

test("vertical distribution works with negative positions and fractional gaps", () => {
  const items = [
    box(0, -300, 100, 80),
    box(20, -170, 100, 50),
    box(40, -10, 100, 60),
    box(60, 100, 100, 100),
  ];
  const next = apply(items, layoutSelection(items, ids(items), "vertical"));
  const sorted = next.sort((a, b) => a.y - b.y);
  const gaps = sorted
    .slice(1)
    .map((i, n) => i.y - sorted[n].y - sorted[n].height);
  assert.ok(gaps.every((g) => Math.abs(g - 70) < 1e-7));
  assert.equal(sorted[0].y, -300);
  assert.equal(sorted[3].y, 100);
  assert.deepEqual(layoutSelection(next, ids(next), "vertical"), []);
});

test("nested groups retain geometry when aligned or distributed", () => {
  const nested = group(group([box(120), box(240, 50, 80)]));
  const left = box(0, 90),
    right = box(800, 10);
  const scene = [left, ...nested, right];
  assert.equal(layoutUnits(scene, ids(scene)).length, 3);
  const changes = layoutSelection(scene, ids(scene), "horizontal");
  assert.deepEqual(
    changes.map((i) => i.x),
    [350, 470],
  );
  assert.deepEqual(
    changes.map((i) => i.groupPath),
    nested.map((i) => i.groupPath),
  );
  const aligned = apply(scene, layoutSelection(scene, ids(scene), "top"));
  const a = aligned.find((i) => i.id === nested[0].id),
    b = aligned.find((i) => i.id === nested[1].id);
  assert.equal(b.y - a.y, 50);
  assert.equal(b.x - a.x, 120);
  assert.throws(
    () => layoutSelection(nested, ids(nested), "horizontal"),
    /mindestens 3/,
  );
});

test("frames and explicitly selected nested children form one movable unit", () => {
  const frame = { ...newItem("frame", 200, 0), width: 300, height: 300 };
  const child = box(250, 100);
  const nested = { ...newItem("frame", 230, 50), width: 200, height: 200 };
  const scene = [box(0), frame, child, nested, box(1000)];
  assert.equal(layoutUnits(scene, ids(scene)).length, 3);
  const changes = layoutSelection(scene, ids(scene), "horizontal");
  const carried = carryFrameContents(scene, changes);
  assert.equal(carried.length, 3);
  assert.equal(carried.find((i) => i.id === frame.id).x, 400);
  assert.equal(carried.find((i) => i.id === child.id).x, 450);
  assert.equal(carried.find((i) => i.id === nested.id).x, 430);
});

test("overlapping frames sharing a child merge instead of moving it twice", () => {
  const a = { ...newItem("frame", 0, 0), width: 400, height: 300 };
  const b = { ...newItem("frame", 100, 0), width: 400, height: 300 };
  const child = box(150, 100);
  const scene = [a, b, child, box(800)];
  assert.equal(layoutUnits(scene, ids(scene)).length, 2);
  assert.throws(
    () => layoutSelection(scene, ids(scene), "horizontal"),
    /mindestens 3/,
  );
});

test("position-only locks allow layout but any fully locked contents reject it atomically", () => {
  const scene = [box(0), { ...box(150), lock: "position" }, box(500)];
  const changes = layoutSelection(scene, ids(scene), "horizontal");
  assert.equal(changes[0].x, 250);
  assert.ok(allowedChange(scene[1], changes[0]));
  const locked = scene.map((i, n) => (n === 1 ? { ...i, lock: "all" } : i));
  const before = JSON.stringify(locked);
  assert.throws(
    () => layoutSelection(locked, ids(locked), "horizontal"),
    /gesperrte/,
  );
  assert.equal(JSON.stringify(locked), before);
  const frame = newItem("frame", 0, 0);
  const framed = [frame, { ...box(50, 80), lock: "all" }, box(800)];
  assert.throws(
    () => layoutSelection(framed, [frame.id, framed[2].id], "left"),
    /gesperrte/,
  );
});

test("bound connectors follow targets and never count as a separate layout unit", () => {
  const scene = [box(0), box(150), box(600)];
  const arrow = makeStroke(
    "arrow",
    [
      { x: 250, y: 40 },
      { x: 600, y: 40 },
    ],
    scene,
  );
  const all = [...scene, arrow];
  assert.equal(layoutUnits(all, ids(all)).length, 3);
  const changes = layoutSelection(all, ids(all), "horizontal");
  assert.ok(!changes.some((i) => i.id === arrow.id));
  assert.equal(endpoints(arrow, apply(all, changes))[0].x, 400);
});

test("insufficient space is rejected; deleted items and repeated selections are ignored", () => {
  const scene = [box(0), box(50), box(100)];
  assert.throws(
    () => layoutSelection(scene, ids(scene), "horizontal"),
    /zu wenig Platz/,
  );
  assert.equal(layoutUnits(scene, [...ids(scene), ...ids(scene)]).length, 3);
  const withDeleted = [...scene, { ...box(300), isDeleted: true }];
  assert.equal(layoutUnits(withDeleted, ids(withDeleted)).length, 3);
  const adjacent = [box(0), box(100), box(200)];
  assert.deepEqual(layoutSelection(adjacent, ids(adjacent), "horizontal"), []);
});
