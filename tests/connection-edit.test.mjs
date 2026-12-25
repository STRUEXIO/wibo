import test from "node:test";
import assert from "node:assert/strict";
import {
  connectionDraft,
  connectionValues,
  connectionChanges,
  connectionMetrics,
} from "../src/connection-edit.ts";
import { endpoints, makeStroke } from "../src/geometry.ts";
import { newItem, update, merge } from "../src/model.ts";
import { EditorHistory } from "../src/editor.ts";
import { allowedChange, sceneSchema } from "../server/scene.mjs";
const free = () =>
  makeStroke(
    "arrow",
    [
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ],
    [],
  );
function boundFixture() {
  const a = { ...newItem("box", 0, 0), width: 100, height: 100 },
    b = { ...newItem("box", 300, 100), width: 100, height: 100 };
  const line = {
    ...free(),
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
  };
  return { a, b, line, scene: [a, b, line] };
}
const open = (scene, item) => {
  const draft = connectionDraft(scene, item);
  return { draft, values: connectionValues(draft) };
};

test("numeric endpoints normalize reversed, horizontal and vertical lines while retaining identity and style", () => {
  const item = { ...free(), stroke: "#123456", groupPath: ["group"] };
  for (const points of [
    [
      { x: 400, y: 200 },
      { x: 50, y: 100 },
    ],
    [
      { x: 20, y: 30 },
      { x: 200, y: 30 },
    ],
    [
      { x: 20, y: 30 },
      { x: 20, y: 180 },
    ],
  ]) {
    const { draft, values } = open([item], item);
    values.points = points;
    const [result] = connectionChanges([item], draft, values);
    assert.deepEqual(endpoints(result, []), points);
    assert.equal(result.id, item.id);
    assert.equal(result.stroke, item.stroke);
    assert.deepEqual(result.groupPath, item.groupPath);
    assert.equal(result.version, item.version + 1);
    assert.ok(sceneSchema.safeParse({ elements: [result] }).success);
  }
});

test("editing only one free coordinate preserves current unedited coordinates, style and routing", () => {
  const item = free(),
    { draft, values } = open([item], item);
  values.points[0].x = 80;
  const geometry = makeStroke(
    "arrow",
    [
      { x: 100, y: 120 },
      { x: 350, y: 250 },
    ],
    [],
  );
  const latest = update(item, {
    x: geometry.x,
    y: geometry.y,
    width: geometry.width,
    height: geometry.height,
    points: geometry.points,
    stroke: "#abcdef",
    routing: "orthogonal",
  });
  const [result] = connectionChanges([latest], draft, values);
  assert.deepEqual(endpoints(result, []), [
    { x: 80, y: 120 },
    { x: 350, y: 250 },
  ]);
  assert.equal(result.stroke, "#abcdef");
  assert.equal(result.routing, "orthogonal");
});

test("touched free coordinates or changed anchors conflict, but unchanged values are a no-op", () => {
  const item = free(),
    { draft, values } = open([item], item);
  assert.deepEqual(connectionChanges([item], draft, values), []);
  values.points[0].x = 80;
  assert.throws(
    () => connectionChanges([update(item, { x: 110 })], draft, values),
    /inzwischen/,
  );
  assert.throws(
    () =>
      connectionChanges(
        [update(item, { startBinding: { id: "new-target", side: "top" } })],
        draft,
        values,
      ),
    /inzwischen/,
  );
});

test("bound endpoints require explicit detachment; releasing one preserves the other anchor", () => {
  const { line, scene, b } = boundFixture(),
    { draft, values } = open(scene, line);
  values.points[0].x = 80;
  assert.throws(
    () => connectionChanges(scene, draft, values),
    /zuerst den Anker/,
  );
  values.detach[0] = true;
  const [result] = connectionChanges(scene, draft, values);
  assert.equal(result.startBinding, null);
  assert.deepEqual(result.endBinding, { id: b.id, side: "left" });
  assert.deepEqual(endpoints(result, scene), [
    { x: 80, y: 50 },
    { x: 300, y: 150 },
  ]);
});

test("detaching without moving records the current visible anchor and prevents a later fallback jump", () => {
  const { line, scene } = boundFixture(),
    { draft, values } = open(scene, line);
  values.detach = [true, true];
  const [result] = connectionChanges(scene, draft, values);
  assert.deepEqual(endpoints(result, []), draft.points);
  assert.equal(result.startBinding, null);
  assert.equal(result.endBinding, null);
  assert.notEqual(line.y, result.y);
});

test("an untouched bound endpoint follows a remote target move while detaching a moved target conflicts", () => {
  const { line, scene, a, b } = boundFixture(),
    { draft, values } = open(scene, line);
  values.detach[1] = true;
  values.points[1].y = 180;
  const current = [update(a, { x: 40 }), b, line];
  const [result] = connectionChanges(current, draft, values);
  assert.deepEqual(endpoints(result, current), [
    { x: 140, y: 50 },
    { x: 300, y: 180 },
  ]);
  values.detach[0] = true;
  assert.throws(() => connectionChanges(current, draft, values), /inzwischen/);
});

test("direction reversal swaps both endpoints and bindings without changing the targets", () => {
  const { line, scene, a, b } = boundFixture(),
    { draft, values } = open(scene, line),
    snapshot = structuredClone(scene);
  values.reverse = true;
  const [result] = connectionChanges(scene, draft, values);
  assert.deepEqual(endpoints(result, scene), [
    draft.points[1],
    draft.points[0],
  ]);
  assert.deepEqual(result.startBinding, { id: b.id, side: "left" });
  assert.deepEqual(result.endBinding, { id: a.id, side: "right" });
  assert.deepEqual(scene, snapshot);
  const nextScene = [a, b, result],
    again = open(nextScene, result);
  again.values.reverse = true;
  assert.deepEqual(
    endpoints(
      connectionChanges(nextScene, again.draft, again.values)[0],
      nextScene,
    ),
    draft.points,
  );
  assert.throws(
    () => connectionChanges([update(a, { x: 10 }), b, line], draft, values),
    /inzwischen/,
  );
});

test("routing-only edits preserve raw geometry and bindings and detect concurrent routing changes", () => {
  const { line, scene } = boundFixture(),
    { draft, values } = open(scene, line);
  values.routing = "orthogonal";
  const [result] = connectionChanges(scene, draft, values);
  for (const key of [
    "x",
    "y",
    "width",
    "height",
    "points",
    "startBinding",
    "endBinding",
  ])
    assert.deepEqual(result[key], line[key]);
  assert.equal(result.routing, "orthogonal");
  assert.throws(
    () =>
      connectionChanges(
        [update(line, { routing: "orthogonal" })],
        draft,
        values,
      ),
    /Linienführung wurde/,
  );
});

test("either lock, deletion or type change blocks endpoint edits, reversal and routing", () => {
  const item = free(),
    { draft, values } = open([item], item);
  values.points[1].x = 400;
  values.reverse = true;
  values.routing = "orthogonal";
  const [proposed] = connectionChanges([item], draft, values);
  for (const lock of ["all", "position"]) {
    const locked = { ...item, lock };
    assert.throws(() => connectionChanges([locked], draft, values), /gesperrt/);
    assert.equal(allowedChange(locked, { ...proposed, lock }), false);
  }
  assert.throws(
    () => connectionChanges([], draft, values),
    /nicht mehr verfügbar/,
  );
  assert.throws(
    () => connectionChanges([{ ...item, isDeleted: true }], draft, values),
    /nicht mehr verfügbar/,
  );
  assert.throws(
    () => connectionChanges([{ ...item, type: "line" }], draft, values),
    /nicht mehr verfügbar/,
  );
});

test("invalid coordinates, excessive extents and invalid routing are rejected without mutating the draft", () => {
  const item = free(),
    { draft, values } = open([item], item),
    snapshot = structuredClone(draft);
  for (const x of [NaN, Infinity, 1000001, -1000001]) {
    values.points[0].x = x;
    assert.throws(
      () => connectionChanges([item], draft, values),
      /gültige Endpunkt/,
    );
  }
  values.points[0].x = -20000;
  assert.throws(() => connectionChanges([item], draft, values), /zu groß/);
  values.points[0].x = 100;
  values.routing = "unknown";
  assert.throws(
    () => connectionChanges([item], draft, values),
    /gültige Linienführung/,
  );
  assert.deepEqual(draft, snapshot);
});

test("distance and clockwise angle describe actual endpoints including zero length and reversal", () => {
  const points = [
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ],
    metric = connectionMetrics(points);
  assert.equal(metric.distance, 5);
  assert.ok(Math.abs(metric.angle - 53.130102354156) < 1e-10);
  assert.ok(
    Math.abs(connectionMetrics(points, true).angle - 233.130102354156) < 1e-10,
  );
  assert.deepEqual(
    connectionMetrics([
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ]),
    { distance: 0, angle: 0 },
  );
  assert.equal(
    connectionMetrics([
      { x: 0, y: 0 },
      { x: 0, y: -10 },
    ]).angle,
    270,
  );
});

test("one undo/redo restores coordinates, bindings, direction and routing while preserving remote color", () => {
  const { line, scene } = boundFixture(),
    { draft, values } = open(scene, line);
  values.detach[0] = true;
  values.points[0].x = 80;
  values.reverse = true;
  values.routing = "orthogonal";
  const changes = connectionChanges(scene, draft, values),
    history = new EditorHistory();
  history.record(scene, changes);
  let current = merge(
    { elements: scene, files: {} },
    { elements: changes, files: {} },
  ).elements;
  current = current.map((i) =>
    i.id === line.id ? update(i, { stroke: "#abcdef" }) : i,
  );
  const undo = history.step(current).items;
  assert.equal(undo.length, 1);
  assert.deepEqual(endpoints(undo[0], scene), draft.points);
  assert.deepEqual(undo[0].startBinding, line.startBinding);
  assert.equal(undo[0].stroke, "#abcdef");
  const restored = merge(
    { elements: current, files: {} },
    { elements: undo, files: {} },
  ).elements;
  const redo = history.step(restored, true).items;
  assert.deepEqual(endpoints(redo[0], scene), endpoints(changes[0], scene));
  assert.equal(redo[0].routing, "orthogonal");
  assert.equal(redo[0].stroke, "#abcdef");
});
