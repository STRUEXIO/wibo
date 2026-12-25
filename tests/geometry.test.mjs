import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update } from "../src/model.ts";
import {
  makeStroke,
  endpoints,
  findBinding,
  renderBox,
  connectorPath,
  rewireEndpoint,
} from "../src/geometry.ts";
import { duplicate, EditorHistory, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
test("arrows support every drag direction and flat lines", () => {
  for (const end of [
    { x: 0, y: 0 },
    { x: 0, y: 80 },
    { x: 100, y: 0 },
    { x: 100, y: 80 },
    { x: 40, y: 20 },
  ]) {
    const start = { x: 40, y: 20 },
      a = makeStroke("arrow", [start, end], []);
    assert.deepEqual(endpoints(a, []), [start, end]);
    assert.equal(sceneSchema.safeParse({ elements: [a] }).success, true);
  }
});

test("orthogonal routes preserve endpoints and avoid the two target interiors in all side combinations", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 400, 300);
  for (const start of ["left", "right", "top", "bottom"]) {
    for (const end of ["left", "right", "top", "bottom"]) {
      const arrow = {
        ...newItem("arrow", 0, 0),
        routing: "orthogonal",
        startBinding: { id: a.id, side: start },
        endBinding: { id: b.id, side: end },
      };
      const path = connectorPath(arrow, [a, b]),
        [p, q] = endpoints(arrow, [a, b]),
        box = renderBox(arrow, [a, b]);
      assert.deepEqual(path[0], p);
      assert.deepEqual(path.at(-1), q);
      for (let n = 1; n < path.length; n++) {
        const p = path[n - 1],
          q = path[n];
        assert.ok(p.x === q.x || p.y === q.y, "axis-aligned segment");
        for (const target of [a, b]) {
          const crosses =
            p.x === q.x
              ? p.x > target.x &&
                p.x < target.x + target.width &&
                Math.max(p.y, q.y) > target.y &&
                Math.min(p.y, q.y) < target.y + target.height
              : p.y > target.y &&
                p.y < target.y + target.height &&
                Math.max(p.x, q.x) > target.x &&
                Math.min(p.x, q.x) < target.x + target.width;
          assert.equal(crosses, false, `${start} → ${end} intersects target`);
        }
      }
      for (const p of path)
        assert.ok(
          p.x >= box.x &&
            p.x <= box.x + box.width &&
            p.y >= box.y &&
            p.y <= box.y + box.height,
        );
      assert.deepEqual(connectorPath(arrow, [a, b]), path, "deterministic");
    }
  }
});

test("orthogonal free, coincident, deleted and overlapping targets stay finite", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 40, 20);
  for (const points of [
    [
      { x: 50, y: 50 },
      { x: 50, y: 50 },
    ],
    [
      { x: 400, y: 600 },
      { x: 0, y: 0 },
    ],
  ]) {
    const arrow = { ...makeStroke("arrow", points, []), routing: "orthogonal" };
    for (const item of [
      arrow,
      {
        ...arrow,
        startBinding: { id: a.id, side: "right" },
        endBinding: { id: b.id, side: "left" },
      },
    ]) {
      const path = connectorPath(item, [a, { ...b, isDeleted: true }]);
      assert.ok(
        path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
      );
      for (let n = 1; n < path.length; n++)
        assert.ok(path[n].x === path[n - 1].x || path[n].y === path[n - 1].y);
    }
  }
});

test("editing an endpoint preserves the other live anchor, can rebind or detach, and supports undo", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 400, 0),
    c = newItem("diamond", 700, 300);
  const arrow = {
    ...makeStroke(
      "arrow",
      [
        { x: 200, y: 80 },
        { x: 400, y: 80 },
      ],
      [a, b],
    ),
    routing: "orthogonal",
  };
  const scene = [update(a, { x: 20 }), b, c, arrow];
  const changed = update(
    arrow,
    rewireEndpoint(arrow, scene, 1, { x: 700, y: 380 }),
  );
  assert.equal(changed.endBinding.id, c.id);
  assert.deepEqual(changed.startBinding, arrow.startBinding);
  assert.deepEqual(endpoints(changed, scene)[0], { x: 220, y: 80 });
  const detached = update(
    changed,
    rewireEndpoint(changed, scene, 1, { x: 702, y: 381 }, false),
  );
  assert.equal(detached.endBinding, null);
  assert.deepEqual(endpoints(detached, scene)[1], { x: 702, y: 381 });
  assert.equal(detached.routing, "orthogonal");
  const h = new EditorHistory();
  h.record([arrow], [changed]);
  const undone = h.step([changed]).items[0];
  assert.deepEqual(undone.endBinding, arrow.endBinding);
  assert.deepEqual(
    h.step([undone], true).items[0].endBinding,
    changed.endBinding,
  );
  assert.equal(sceneSchema.safeParse({ elements: [changed] }).success, true);
});

test("routing is preserved when copying, undoable, validated and protected by both lock modes", () => {
  const item = newItem("arrow", 0, 0),
    routed = update(item, { routing: "orthogonal" });
  assert.equal(duplicate([routed])[0].routing, "orthogonal");
  const h = new EditorHistory();
  h.record([item], [routed]);
  assert.equal(h.step([routed]).items[0].routing, undefined);
  for (const lock of ["position", "all"]) {
    const locked = { ...item, lock };
    for (const patch of [
      { routing: "orthogonal" },
      rewireEndpoint(locked, [], 1, { x: 250, y: 200 }),
    ]) {
      assert.equal(allowedChange(locked, update(locked, patch)), false);
      assert.equal(serverAllows(locked, update(locked, patch)), false);
    }
  }
  for (const patch of [
    { routing: "bezier" },
    { type: "box", routing: "orthogonal" },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...item, ...patch }] }).success,
      false,
    );
});
test("bound arrows follow movement and resizing at stable side anchors", () => {
  const a = newItem("box", 10, 20),
    b = newItem("diamond", 500, 20),
    items = [a, b],
    arrow = makeStroke(
      "arrow",
      [
        { x: 210, y: 100 },
        { x: 500, y: 100 },
      ],
      items,
    );
  assert.equal(arrow.startBinding.id, a.id);
  assert.equal(arrow.endBinding.id, b.id);
  const moved = update(b, { x: 700, width: 300 });
  assert.deepEqual(endpoints(arrow, [a, moved])[1], { x: 700, y: 100 });
  assert.equal(renderBox(arrow, [a, moved]).width, 490);
});
test("deleted targets retain their final anchor without dangling visual jumps", () => {
  const a = newItem("box", 10, 20),
    arrow = makeStroke(
      "line",
      [
        { x: 210, y: 100 },
        { x: 400, y: 100 },
      ],
      [a],
    );
  const deleted = update(a, { x: 50, isDeleted: true });
  assert.deepEqual(endpoints(arrow, [deleted])[0], { x: 250, y: 100 });
  assert.equal(findBinding([deleted], { x: 250, y: 100 }), null);
});
test("copying a diagram remaps bindings; isolated connectors detach at visible position", () => {
  const a = newItem("box", 10, 20),
    b = newItem("ellipse", 500, 20),
    arrow = makeStroke(
      "arrow",
      [
        { x: 210, y: 100 },
        { x: 500, y: 100 },
      ],
      [a, b],
    );
  const copies = duplicate([a, b, arrow]);
  assert.equal(copies[2].startBinding.id, copies[0].id);
  assert.equal(copies[2].endBinding.id, copies[1].id);
  assert.deepEqual(endpoints(copies[2], copies), [
    { x: 240, y: 130 },
    { x: 530, y: 130 },
  ]);
  const [single] = duplicate([arrow], [update(a, { x: 40 }), b]);
  assert.equal(single.startBinding, null);
  assert.deepEqual(endpoints(single, [])[0], { x: 270, y: 130 });
});
test("freihand normalization, one point strokes, and history round trips", () => {
  const a = makeStroke(
    "pen",
    [
      { x: 30, y: 20 },
      { x: 10, y: 70 },
      { x: 40, y: 40 },
    ],
    [],
  );
  assert.equal(a.points.length, 3);
  assert.equal(sceneSchema.safeParse({ elements: [a] }).success, true);
  const h = new EditorHistory();
  h.record([], [a]);
  const deleted = h.step([a]).items;
  assert.equal(deleted[0].isDeleted, true);
  assert.deepEqual(h.step(deleted, true).items[0].points, a.points);
  assert.equal(
    sceneSchema.safeParse({
      elements: [makeStroke("pen", [{ x: 1, y: 1 }], [])],
    }).success,
    true,
  );
});
test("locks cover geometry, bindings and stroke; malformed geometry is rejected", () => {
  const a = {
    ...makeStroke(
      "pen",
      [
        { x: 0, y: 0 },
        { x: 5, y: 5 },
      ],
      [],
    ),
    lock: "position",
  };
  for (const patch of [
    { points: [{ x: 1, y: 0 }] },
    { stroke: "#ff0000" },
    { startBinding: { id: "x", side: "top" } },
  ]) {
    assert.equal(allowedChange(a, update(a, patch)), false);
    assert.equal(serverAllows(a, update(a, patch)), false);
  }
  for (const patch of [
    { points: [{ x: Infinity, y: 0 }] },
    { points: Array(2049).fill({ x: 0, y: 0 }) },
    { stroke: "url(evil)" },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...a, ...patch }] }).success,
      false,
    );
});
