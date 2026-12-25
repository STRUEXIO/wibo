import test from "node:test";
import assert from "node:assert/strict";
import {
  beginCreation,
  creationPreview,
  lineEnd,
  prepareCreatedItem,
} from "../src/creation.ts";
import { newItem, update, merge } from "../src/model.ts";
import { EditorHistory } from "../src/editor.ts";
import { endpoints } from "../src/geometry.ts";
import { sceneSchema } from "../server/scene.mjs";
const options = { zoom: 1, snapping: false, free: false, proportional: false };
const preview = (draft, end, scene = [], patch = {}) =>
  creationPreview(draft, end, scene, { ...options, ...patch });
const box = (i) => [i.x, i.y, i.width, i.height];

test("shape drawing keeps its starting corner in all four quadrants and uses the same item identity", () => {
  for (const tool of ["box", "shape", "diamond", "frame"]) {
    const draft = beginCreation(tool, { x: 500, y: 500 });
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const result = preview(draft, {
        x: 500 + sx * 200,
        y: 500 + sy * 150,
      }).item;
      assert.deepEqual(box(result), [
        sx < 0 ? 300 : 500,
        sy < 0 ? 350 : 500,
        200,
        150,
      ]);
      assert.equal(result.id, draft.base.id);
      assert.equal(result.version, 1);
      assert.ok(sceneSchema.safeParse({ elements: [result] }).success);
    }
  }
});

test("square and circle drawing remain proportional in all quadrants including frame minimum size", () => {
  for (const tool of ["box", "shape", "diamond", "frame"]) {
    const draft = beginCreation(tool, { x: 500, y: 500 });
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const result = preview(
          draft,
          { x: 500 + sx * 200, y: 500 + sy * 150 },
          [],
          { proportional: true },
        ).item;
        assert.deepEqual(box(result), [
          sx < 0 ? 300 : 500,
          sy < 0 ? 300 : 500,
          200,
          200,
        ]);
      }
  }
  const draft = beginCreation("frame", { x: 500, y: 500 });
  assert.deepEqual(
    box(preview(draft, { x: 490, y: 490 }, [], { proportional: true }).item),
    [380, 380, 120, 120],
  );
});

test("click defaults and drag thresholds use screen pixels at every zoom without preview/commit identity changes", () => {
  for (const zoom of [0.2, 1, 3]) {
    const draft = beginCreation("box", { x: 100, y: 100 });
    const click = preview(draft, { x: 100 + 7 / zoom, y: 100 }, [], {
      zoom,
    }).item;
    assert.deepEqual(box(click), [100, 100, 200, 160]);
    const drag = preview(draft, { x: 100 + 9 / zoom, y: 100 }, [], {
      zoom,
    }).item;
    assert.equal(drag.width, Math.max(20, 9 / zoom));
    assert.equal(drag.height, 20);
    const committed = prepareCreatedItem([], drag);
    assert.equal(committed.id, click.id);
    assert.deepEqual(box(committed), box(drag));
    assert.deepEqual(
      box(
        preview(draft, { x: 100, y: 100 }, [], { zoom, proportional: true })
          .item,
      ),
      [100, 100, 200, 200],
    );
  }
});

test("drawing snaps both start and moving corner to existing edges and Alt disables both", () => {
  const target = {
    ...newItem("box", 100, 100),
    width: 300,
    height: 300,
    lock: "all",
  };
  const draft = beginCreation("box", { x: 96, y: 97 }),
    scene = [target];
  const result = preview(draft, { x: 397, y: 396 }, scene, { snapping: true });
  assert.deepEqual(box(result.item), [100, 100, 300, 300]);
  assert.deepEqual(
    result.guides.map((g) => [g.axis, g.at]),
    [
      ["x", 100],
      ["y", 100],
      ["x", 400],
      ["y", 400],
    ],
  );
  const free = preview(draft, { x: 397, y: 396 }, scene, {
    snapping: true,
    free: true,
  });
  assert.deepEqual(box(free.item), [96, 97, 301, 299]);
  assert.deepEqual(free.guides, []);
  assert.deepEqual(target.lock, "all");
});

test("square snapping retains the ratio, uses zoom tolerance and ignores removed references", () => {
  const target = { ...newItem("box", 200, 200), width: 100, height: 100 };
  const draft = beginCreation("shape", { x: 0, y: 0 });
  const result = preview(draft, { x: 197, y: 148 }, [target], {
    snapping: true,
    proportional: true,
  });
  assert.deepEqual(box(result.item), [0, 0, 200, 200]);
  assert.equal(
    preview(draft, { x: 197, y: 148 }, [target], {
      snapping: true,
      proportional: true,
      zoom: 3,
    }).item.width,
    197,
  );
  assert.equal(
    preview(draft, { x: 197, y: 148 }, [{ ...target, isDeleted: true }], {
      snapping: true,
      proportional: true,
    }).item.width,
    197,
  );
});

test("live alignment references are read again and preview never mutates scene or draft", () => {
  const target = { ...newItem("box", 200, 200), width: 100, height: 100 };
  const draft = beginCreation("box", { x: 0, y: 0 }),
    original = structuredClone(draft),
    scene = [target],
    snapshot = structuredClone(scene);
  assert.equal(
    preview(draft, { x: 197, y: 148 }, scene, { snapping: true }).item.width,
    200,
  );
  assert.equal(
    preview(draft, { x: 197, y: 148 }, [update(target, { x: 240 })], {
      snapping: true,
    }).item.width,
    197,
  );
  assert.deepEqual(draft, original);
  assert.deepEqual(scene, snapshot);
});

test("45-degree lines cover all octants, exact axes and bounded extreme lengths", () => {
  for (const end of [
    { x: 200, y: 5 },
    { x: 200, y: 180 },
    { x: 5, y: 200 },
    { x: -180, y: 200 },
    { x: -200, y: 5 },
    { x: -200, y: -180 },
    { x: 5, y: -200 },
    { x: 200, y: -180 },
  ]) {
    const p = lineEnd({ x: 0, y: 0 }, end, true);
    const angle = Math.atan2(p.y, p.x) / (Math.PI / 4);
    assert.ok(Math.abs(angle - Math.round(angle)) < 1e-10);
  }
  assert.equal(lineEnd({ x: 0, y: 0 }, { x: 1, y: 200 }, true).x, 0);
  const huge = lineEnd({ x: 0, y: 0 }, { x: 200000, y: 200000 }, true);
  assert.ok(Math.abs(huge.x - 10000) < 1e-8);
  assert.ok(Math.abs(huge.y - 10000) < 1e-8);
});

test("connector drawing binds normally but Alt, disabled magnet and angle constraint create free endpoints", () => {
  const target = { ...newItem("box", 100, 100), width: 200, height: 100 };
  const draft = beginCreation("arrow", { x: 100, y: 150 }),
    end = { x: 500, y: 350 };
  const bound = preview(draft, end, [target], { snapping: true }).item;
  assert.equal(bound.startBinding.id, target.id);
  for (const patch of [
    { free: true, snapping: true },
    { snapping: false },
    { snapping: true, proportional: true },
  ]) {
    const free = preview(draft, end, [target], patch).item;
    assert.equal(free.startBinding, null);
    assert.equal(free.endBinding, null);
    const [a, b] = endpoints(free, [target]);
    if (patch.proportional)
      assert.ok(Math.abs(Math.abs(b.x - a.x) - Math.abs(b.y - a.y)) < 1e-8);
    assert.equal(free.id, draft.base.id);
  }
});

test("line tap has a stable default and pen points survive preview and final preparation", () => {
  const line = beginCreation("line", { x: 10, y: 20 });
  assert.deepEqual(endpoints(preview(line, { x: 10, y: 20 }).item, []), [
    { x: 10, y: 20 },
    { x: 210, y: 120 },
  ]);
  const pen = beginCreation("pen", { x: 10, y: 20 });
  pen.points.push({ x: 30, y: 70 }, { x: 50, y: 40 });
  const result = preview(pen, { x: 50, y: 40 }).item;
  assert.equal(result.id, pen.base.id);
  assert.equal(result.points.length, 3);
  assert.deepEqual(box(prepareCreatedItem([], result)), [10, 20, 40, 50]);
});

test("creation preparation enforces tombstone capacity, unique ids and schema limits before commit", () => {
  const item = beginCreation("box", { x: 100, y: 100 }).base;
  assert.throws(
    () =>
      prepareCreatedItem(
        Array.from({ length: 10000 }, () => ({ ...item, isDeleted: true })),
        item,
      ),
    /10.000/,
  );
  assert.throws(() => prepareCreatedItem([item], item), /existiert/);
  for (const patch of [
    { x: 1000001 },
    { y: NaN },
    { width: 10001 },
    { height: 0 },
  ])
    assert.throws(
      () => prepareCreatedItem([], { ...item, ...patch }),
      /überschreitet/,
    );
  assert.throws(
    () => preview(beginCreation("box", { x: 0, y: 0 }), { x: NaN, y: 0 }),
    /ungültig/,
  );
  assert.throws(
    () =>
      preview(beginCreation("box", { x: 0, y: 0 }), { x: 10, y: 10 }, [], {
        zoom: 0,
      }),
    /ungültig/,
  );
});

test("frames are placed below visible objects and ordinary drawings above without changing locked objects", () => {
  const scene = [
    { ...newItem("rectangle", 0, 0), z: 8, lock: "all" },
    { ...newItem("frame", 0, 0), z: -6 },
    { ...newItem("box", 0, 0), z: 99, isDeleted: true },
  ];
  const snapshot = structuredClone(scene);
  assert.equal(
    prepareCreatedItem(scene, beginCreation("frame", { x: 50, y: 50 }).base).z,
    -7,
  );
  assert.equal(
    prepareCreatedItem(scene, beginCreation("box", { x: 50, y: 50 }).base).z,
    9,
  );
  assert.deepEqual(scene, snapshot);
});

test("one creation is one undo/redo command and independent remote changes survive", () => {
  const existing = newItem("rectangle", 0, 0),
    draft = beginCreation("shape", { x: 300, y: 300 });
  const created = prepareCreatedItem(
    [existing],
    preview(draft, { x: 500, y: 450 }, [], { proportional: true }).item,
  );
  const history = new EditorHistory();
  history.record([existing], [created]);
  const scene = [update(existing, { text: "Live" }), created],
    undo = history.step(scene).items;
  assert.equal(undo.length, 1);
  assert.equal(undo[0].id, created.id);
  assert.equal(undo[0].isDeleted, true);
  const current = merge(
    { elements: scene, files: {} },
    { elements: undo, files: {} },
  ).elements;
  assert.equal(current.find((i) => i.id === existing.id).text, "Live");
  const redo = history.step(current, true).items;
  assert.equal(redo[0].isDeleted, false);
  assert.deepEqual(box(redo[0]), box(created));
});
