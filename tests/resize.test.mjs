import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import {
  resizeBox,
  snapResize,
  resizeCorner,
  geometryChanges,
  corners,
} from "../src/resize.ts";
import { EditorHistory, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
const item = () => ({
  ...newItem("rectangle", 100, 200),
  width: 200,
  height: 100,
});
const geometry = (i) => ({ x: i.x, y: i.y, width: i.width, height: i.height });

test("all four corners retain the opposite corner and resizing northwest changes position", () => {
  const expected = {
    nw: { x: 120, y: 210, width: 180, height: 90 },
    ne: { x: 100, y: 210, width: 220, height: 90 },
    sw: { x: 120, y: 200, width: 180, height: 110 },
    se: { x: 100, y: 200, width: 220, height: 110 },
  };
  for (const corner of corners) {
    const resized = resizeBox(item(), corner, { x: 20, y: 10 });
    assert.deepEqual(resized, expected[corner]);
    const opposite = { nw: "se", ne: "sw", sw: "ne", se: "nw" }[corner];
    assert.deepEqual(
      resizeCorner(resized, opposite),
      resizeCorner(item(), opposite),
    );
  }
});

test("corner crossing clamps without flipping and respects frame minima and coordinate limits", () => {
  assert.deepEqual(resizeBox(item(), "nw", { x: 500, y: 500 }), {
    x: 240,
    y: 260,
    width: 60,
    height: 40,
  });
  const frame = { ...item(), type: "frame" };
  assert.deepEqual(resizeBox(frame, "se", { x: -500, y: -500 }), {
    x: 100,
    y: 200,
    width: 120,
    height: 80,
  });
  const tiny = { ...item(), width: 20, height: 15 };
  assert.deepEqual(resizeBox(tiny, "se", { x: -500, y: -500 }), geometry(tiny));
  for (const position of [-1000000, 1000000])
    for (const corner of corners) {
      const node = { ...item(), x: position, y: position };
      const result = {
        ...node,
        ...resizeBox(node, corner, { x: -2000000, y: -2000000 }),
      };
      assert.ok(sceneSchema.safeParse({ elements: [result] }).success);
      assert.ok(result.width <= 10000 && result.height <= 10000);
    }
  assert.deepEqual(
    resizeBox(item(), "se", { x: NaN, y: 10 }),
    geometry(item()),
  );
});

test("images and requested proportional scaling keep their ratio at every corner and size limit", () => {
  for (const type of ["image", "rectangle"])
    for (const corner of corners) {
      const node = { ...item(), type };
      for (const delta of [
        { x: 50, y: 5 },
        { x: -5000, y: 10000 },
        { x: 999999, y: 999999 },
      ]) {
        const result = resizeBox(node, corner, delta, type === "rectangle");
        assert.equal(result.width / result.height, 2);
        assert.ok(
          result.width <= 10000 &&
            result.height <= 10000 &&
            result.width >= 1 &&
            result.height >= 1,
        );
      }
    }
});

test("resizing snaps the moving corner, never the fixed edge, with six-screen-pixel tolerance", () => {
  const node = { ...item(), x: 0, y: 0, width: 100, height: 80 };
  const target = { id: "t", x: 300, y: 200, width: 100, height: 80 };
  const result = snapResize(node, "se", { x: 196, y: 117 }, [target], 1);
  assert.deepEqual(result.box, { x: 0, y: 0, width: 300, height: 200 });
  assert.deepEqual(
    result.guides.map((g) => [g.axis, g.at]),
    [
      ["x", 300],
      ["y", 200],
    ],
  );
  for (const zoom of [0.15, 0.5, 1, 3]) {
    const reference = { ...target, x: 1000, y: 0, width: 1000 };
    assert.equal(
      snapResize(node, "se", { x: 900 - 5 / zoom, y: 0 }, [reference], zoom).box
        .width,
      1000,
    );
    assert.equal(
      snapResize(node, "se", { x: 900 - 7 / zoom, y: 0 }, [reference], zoom).box
        .width,
      1000 - 7 / zoom,
    );
  }
  const fixed = snapResize(
    node,
    "se",
    { x: 30, y: 20 },
    [{ ...target, x: 2, width: 1, y: 0, height: 1 }],
    1,
  );
  assert.deepEqual(fixed.box, { x: 0, y: 0, width: 130, height: 100 });
  assert.deepEqual(fixed.guides, []);
});

test("proportional snapping chooses one consistent ratio and only displays satisfied guides", () => {
  const node = { ...item(), x: 0, y: 0 };
  const targets = [{ id: "t", x: 300, y: 180, width: 100, height: 80 }];
  const result = snapResize(node, "se", { x: 96, y: 47 }, targets, 1, true);
  assert.deepEqual(result.box, { x: 0, y: 0, width: 300, height: 150 });
  assert.equal(result.guides.length, 1);
  assert.equal(result.guides[0].axis, "x");
  const northwest = snapResize(
    { ...node, x: 300, y: 200 },
    "nw",
    { x: -96, y: -47 },
    [{ id: "n", x: 200, y: 150, width: 20, height: 20 }],
    1,
    true,
  );
  assert.equal(northwest.box.width / northwest.box.height, 2);
  assert.equal(northwest.box.x, 200);
  assert.equal(northwest.box.y, 150);
});

test("resize references are deterministic, distant guides ignored, impossible snaps rejected", () => {
  const node = { ...item(), x: 0, y: 0 };
  const targets = [
    { id: "a", x: 298, y: 0, width: 100, height: 100 },
    { id: "b", x: 302, y: 0, width: 100, height: 100 },
  ];
  assert.deepEqual(
    snapResize(node, "se", { x: 100, y: 0 }, targets, 1),
    snapResize(node, "se", { x: 100, y: 0 }, [...targets].reverse(), 1),
  );
  assert.equal(
    snapResize(node, "se", { x: 100, y: 0 }, targets, 1).box.width,
    298,
  );
  const far = snapResize(
    node,
    "se",
    { x: 96, y: 0 },
    [{ ...targets[0], y: 9000 }],
    1,
  );
  assert.equal(far.box.width, 296);
  assert.deepEqual(far.guides, []);
  const limited = snapResize(
    node,
    "se",
    { x: 20000, y: 0 },
    [{ id: "edge", x: 10003, y: 0, width: 100, height: 100 }],
    1,
  );
  assert.equal(limited.box.width, 10000);
  assert.ok(limited.guides.every((g) => g.axis !== "x"));
});

test("northwest resize is one undo command restoring both origin and dimensions", () => {
  const before = item(),
    after = update(before, resizeBox(before, "nw", { x: -50, y: -30 }));
  const history = new EditorHistory();
  history.record([before], [after]);
  const current = update(after, { text: "Remote text", fontSize: 32 });
  const undone = history.step([current]).items[0];
  assert.deepEqual(geometry(undone), geometry(before));
  assert.equal(undone.text, "Remote text");
  assert.equal(undone.fontSize, 32);
  assert.deepEqual(
    geometry(history.step([undone], true).items[0]),
    geometry(after),
  );
});

test("numeric edits preserve untouched current fields and reject stale touched coordinates", () => {
  const before = item(),
    current = update(before, { text: "Remote", x: 600, fontSize: 32 });
  const result = geometryChanges([current], before, { width: 400 })[0];
  assert.equal(result.x, 600);
  assert.equal(result.width, 400);
  assert.equal(result.text, "Remote");
  assert.equal(result.fontSize, 32);
  assert.throws(
    () => geometryChanges([current], before, { x: 300 }),
    /inzwischen/,
  );
  assert.throws(
    () => geometryChanges([], before, { width: 400 }),
    /nicht mehr/,
  );
  assert.throws(
    () =>
      geometryChanges([update(before, { isDeleted: true })], before, {
        width: 400,
      }),
    /nicht mehr/,
  );
});

test("numeric edits honor both locks and image proportions, rejecting invalid geometry atomically", () => {
  for (const lock of ["all", "position"]) {
    const node = { ...item(), lock };
    assert.throws(
      () => geometryChanges([node], node, { width: 400 }),
      /gesperrt/,
    );
    const next = update(node, resizeBox(node, "nw", { x: -20, y: -10 }));
    assert.equal(allowedChange(node, next), false);
    assert.equal(serverAllows(node, next), false);
  }
  const movable = { ...item(), lock: "position" };
  assert.equal(geometryChanges([movable], movable, { x: 500 })[0].x, 500);
  const editableNode = item();
  for (const patch of [
    { width: 0 },
    { height: 10001 },
    { x: 1000001 },
    { y: NaN },
  ])
    assert.throws(
      () => geometryChanges([editableNode], editableNode, patch),
      /gültige Maße/,
    );
  const image = {
    ...item(),
    type: "image",
    assetId: "11111111-1111-4111-8111-111111111111",
  };
  assert.throws(
    () => geometryChanges([image], image, { width: 400 }),
    /Seitenverhältnis/,
  );
  assert.equal(
    geometryChanges([image], image, { width: 400, height: 200 })[0].width,
    400,
  );
});

test("numeric frame moves carry contents once, resizing leaves contents in place, locked contents block movement", () => {
  const frame = { ...newItem("frame", 0, 0), width: 600, height: 400 };
  const child = newItem("rectangle", 50, 60),
    scene = [frame, child];
  const moved = geometryChanges(scene, frame, { x: 100, y: 200 });
  assert.equal(moved.find((i) => i.id === child.id).x, 150);
  assert.equal(moved.find((i) => i.id === child.id).y, 260);
  assert.deepEqual(
    geometryChanges(scene, frame, { width: 800 }).map((i) => i.id),
    [frame.id],
  );
  const locked = { ...child, lock: "all" };
  assert.throws(
    () => geometryChanges([frame, locked], frame, { x: 100 }),
    /gesperrt/,
  );
  assert.equal(
    geometryChanges([frame, locked], frame, { width: 800 }).length,
    1,
  );
  const history = new EditorHistory();
  history.record(scene, moved);
  const next = merge(
    { elements: scene, files: {} },
    { elements: moved, files: {} },
  );
  const undo = history.step(next.elements).items;
  assert.equal(undo.find((i) => i.id === child.id).x, 50);
  assert.equal(undo.find((i) => i.id === frame.id).x, 0);
});
