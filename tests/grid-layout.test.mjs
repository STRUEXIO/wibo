import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import { gridDraft, gridPreview, arrangeGrid } from "../src/grid-layout.ts";
import { group, EditorHistory, allowedChange } from "../src/editor.ts";
import { allowedChange as serverAllows } from "../server/scene.mjs";
import { makeStroke, endpoints } from "../src/geometry.ts";
const box = (x, y = 0, width = 100, height = 80) => ({
  ...newItem("box", x, y),
  width,
  height,
});
const ids = (items) => items.map((i) => i.id);
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;
const options = { columns: 2, gapX: 40, gapY: 30, order: "vertical" };
const byId = (items, id) => items.find((i) => i.id === id);

test("grid preview uses widest columns tallest rows and a fixed top-left anchor", () => {
  const items = [
    box(-100, -80, 120, 70),
    box(500, -50, 220, 40),
    box(10, 200, 180, 110),
    box(700, 300, 90, 50),
  ];
  const draft = gridDraft(items, ids(items)),
    snapshot = structuredClone(draft);
  const result = gridPreview(draft, options);
  assert.deepEqual(
    result.placements.map((p) => [p.after.x, p.after.y]),
    [
      [-100, -80],
      [120, -80],
      [-100, 20],
      [120, 20],
    ],
  );
  assert.deepEqual(result.box, { x: -100, y: -80, width: 440, height: 210 });
  assert.equal(result.changes.length, 3);
  assert.deepEqual(draft, snapshot);
  for (const item of result.changes) {
    assert.equal(item.version, byId(items, item.id).version);
    assert.equal(item.width, byId(items, item.id).width);
  }
});

test("rows columns incomplete final rows and zero gaps have deterministic ordering", () => {
  const a = box(600, 0),
    b = box(200, 200),
    c = box(0, 400),
    items = [a, b, c];
  const draft = gridDraft(items, [c.id, a.id, b.id, a.id]);
  const vertical = gridPreview(draft, options),
    horizontal = gridPreview(draft, { ...options, order: "horizontal" });
  assert.deepEqual(
    vertical.placements.map((p) => p.key),
    [a.id, b.id, c.id],
  );
  assert.deepEqual(
    horizontal.placements.map((p) => p.key),
    [c.id, b.id, a.id],
  );
  const column = gridPreview(draft, { ...options, columns: 1, gapY: 0 });
  assert.deepEqual(
    column.placements.map((p) => p.after.y),
    [0, 80, 160],
  );
  const row = gridPreview(draft, { ...options, columns: 3, gapX: 0 });
  assert.deepEqual(
    row.placements.map((p) => p.after.x),
    [0, 100, 200],
  );
  assert.equal(row.rows, 1);
});

test("nested groups move as intact units while standalone items enter their own cells", () => {
  const grouped = group(group([box(400, 200), box(540, 240, 80)])),
    first = box(0, 0),
    last = box(900, 400);
  const scene = [first, ...grouped, last],
    draft = gridDraft(scene, ids(scene));
  assert.equal(draft.units.length, 3);
  const next = apply(scene, arrangeGrid(scene, draft, options));
  const a = byId(next, grouped[0].id),
    b = byId(next, grouped[1].id);
  assert.equal(a.x, 140);
  assert.equal(a.y, 0);
  assert.equal(b.x - a.x, 140);
  assert.equal(b.y - a.y, 40);
  assert.deepEqual(a.groupPath, grouped[0].groupPath);
  assert.equal(byId(next, last.id).y, 150);
});

test("frames include nested contents once and overlapping frames share one unit", () => {
  const frame = { ...newItem("frame", 400, 200), width: 400, height: 300 },
    nested = { ...newItem("frame", 430, 240), width: 250, height: 200 },
    child = box(450, 300, 90, 60),
    first = box(0, 0);
  const scene = [first, frame, nested, child],
    draft = gridDraft(scene, [first.id, frame.id, child.id]);
  assert.equal(draft.units.length, 2);
  assert.equal(draft.units.flatMap((u) => u.items).length, 4);
  const changes = arrangeGrid(scene, draft, options),
    next = apply(scene, changes);
  assert.equal(new Set(changes.map((i) => i.id)).size, changes.length);
  assert.equal(byId(next, frame.id).x, 140);
  assert.equal(byId(next, child.id).x, 190);
  assert.equal(byId(next, child.id).y, 100);
  const overlap = { ...newItem("frame", 420, 200), width: 400, height: 300 };
  assert.equal(
    gridDraft([...scene, overlap], [frame.id, overlap.id, first.id]).units
      .length,
    2,
  );
});

test("position-only locks permit pure movement and full locks in implicit contents reject the command", () => {
  const a = box(0),
    b = { ...box(400, 100), lock: "position" },
    scene = [a, b];
  const [changed] = arrangeGrid(scene, gridDraft(scene, ids(scene)), options);
  assert.ok(allowedChange(b, changed));
  assert.ok(serverAllows(b, changed));
  const frame = { ...newItem("frame", 400, 200), width: 300, height: 250 },
    child = { ...box(450, 260), lock: "all" };
  const locked = [a, frame, child],
    draft = gridDraft(locked, [a.id, frame.id]);
  assert.throws(() => gridPreview(draft, options), /gesperrte/);
  assert.throws(() => arrangeGrid(locked, draft, options), /gesperrte/);
  const current = [a, update(b, { lock: "all" })];
  assert.throws(
    () => arrangeGrid(current, gridDraft(scene, ids(scene)), options),
    /gesperrte/,
  );
});

test("bound connectors follow anchors without geometry writes while free lines move normally", () => {
  const a = box(0),
    b = box(500, 200),
    scene = [a, b];
  const arrow = makeStroke(
    "arrow",
    [
      { x: 100, y: 40 },
      { x: 500, y: 240 },
    ],
    scene,
  );
  const free = makeStroke(
    "line",
    [
      { x: 800, y: 500 },
      { x: 900, y: 550 },
    ],
    [],
  );
  const all = [...scene, arrow, free],
    draft = gridDraft(all, ids(all)),
    changes = arrangeGrid(all, draft, options),
    next = apply(all, changes);
  assert.equal(draft.units.length, 3);
  assert.ok(!changes.some((i) => i.id === arrow.id));
  assert.deepEqual(endpoints(arrow, next), [
    { x: 100, y: 40 },
    { x: 140, y: 40 },
  ]);
  assert.ok(changes.some((i) => i.id === free.id));
  assert.deepEqual(byId(next, free.id).points, free.points);
  assert.throws(() => gridDraft([arrow], [arrow.id]), /mindestens zwei/);
});

test("received geometry deletion grouping and frame membership changes reject stale previews atomically", () => {
  const a = box(0),
    b = box(400, 100),
    scene = [a, b],
    draft = gridDraft(scene, ids(scene));
  for (const patch of [
    { x: 410 },
    { height: 100 },
    { groupPath: ["new-group"] },
    { type: "ellipse" },
    { isDeleted: true },
  ]) {
    const current = [a, update(b, patch)],
      before = structuredClone(current);
    assert.throws(() => arrangeGrid(current, draft, options));
    assert.deepEqual(current, before);
  }
  const frame = { ...newItem("frame", 400, 200), width: 300, height: 250 },
    framed = [a, frame],
    fd = gridDraft(framed, ids(framed));
  assert.throws(
    () => arrangeGrid([...framed, box(440, 260)], fd, options),
    /inzwischen/,
  );
  const grouped = group([b, box(520, 150)]),
    gs = [a, ...grouped],
    gd = gridDraft(gs, [a.id, b.id]);
  assert.throws(
    () =>
      arrangeGrid(
        [...gs, { ...box(800, 200), groupPath: grouped[0].groupPath }],
        gd,
        options,
      ),
    /inzwischen/,
  );
});

test("unrelated live content styles stacking and allowed lock transitions survive grid application", () => {
  const a = box(0),
    b = box(400, 100),
    scene = [a, b],
    draft = gridDraft(scene, ids(scene));
  const current = [
    a,
    update(b, {
      text: "Remote",
      color: "#123456",
      fontSize: 30,
      z: 80,
      lock: "position",
    }),
  ];
  const changes = arrangeGrid(current, draft, options),
    changed = byId(changes, b.id);
  assert.equal(changed.x, 140);
  for (const key of ["text", "color", "fontSize", "z", "lock"])
    assert.equal(changed[key], current[1][key]);
});

test("connector labels used in layout bounds cannot change under an open preview", () => {
  const a = box(0),
    line = {
      ...makeStroke(
        "line",
        [
          { x: 400, y: 100 },
          { x: 500, y: 100 },
        ],
        [],
      ),
      text: "Before",
    },
    scene = [a, line],
    draft = gridDraft(scene, ids(scene));
  assert.throws(
    () => arrangeGrid([a, update(line, { text: "After" })], draft, options),
    /inzwischen/,
  );
});

test("whole layout is one undo redo action and already arranged selections produce no writes", () => {
  const scene = [box(0), box(400, 100), box(800, 300)],
    draft = gridDraft(scene, ids(scene)),
    changes = arrangeGrid(scene, draft, options),
    history = new EditorHistory();
  history.record(scene, changes);
  const next = apply(scene, changes);
  assert.deepEqual(arrangeGrid(next, gridDraft(next, ids(next)), options), []);
  const remote = next.map((i) => update(i, { text: "Remote" })),
    undo = apply(remote, history.step(remote).items);
  for (const item of scene) {
    const restored = byId(undo, item.id);
    assert.equal(restored.x, item.x);
    assert.equal(restored.y, item.y);
    assert.equal(restored.text, "Remote");
  }
  const redo = apply(undo, history.step(undo, true).items);
  for (const item of next) {
    const restored = byId(redo, item.id);
    assert.equal(restored.x, item.x);
    assert.equal(restored.y, item.y);
  }
});

test("invalid settings size limits and board boundaries reject without changes", () => {
  const scene = [box(0), box(400, 100)],
    draft = gridDraft(scene, ids(scene));
  for (const patch of [
    { columns: 0 },
    { columns: 3 },
    { columns: 1.5 },
    { gapX: -1 },
    { gapY: 1001 },
    { gapX: NaN },
    { gapY: Infinity },
    { order: "random" },
  ])
    assert.throws(
      () => gridPreview(draft, { ...options, ...patch }),
      /gültige/,
    );
  const many = Array.from({ length: 201 }, (_, i) => box(i * 130));
  assert.throws(() => gridDraft(many, ids(many)), /200/);
  const frame = { ...newItem("frame", 0, 0), width: 1000, height: 1000 },
    inside = Array.from({ length: 200 }, () => box(50, 60, 10, 10));
  const outside = box(2000);
  assert.throws(
    () => gridDraft([frame, ...inside, outside], [frame.id, outside.id]),
    /200/,
  );
  const edge = [box(999990), box(999999, 300)],
    edgeDraft = gridDraft(edge, ids(edge));
  assert.throws(
    () => gridPreview(edgeDraft, { ...options, gapX: 1000 }),
    /Boardpositionen/,
  );
});
