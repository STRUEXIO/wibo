import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke, endpoints } from "../src/geometry.ts";
import { connectionSelectionChanges } from "../src/connection-edit.ts";
import { EditorHistory } from "../src/editor.ts";
import { sceneSchema } from "../server/scene.mjs";
const line = () =>
  makeStroke(
    "arrow",
    [
      { x: 50, y: 40 },
      { x: 300, y: 120 },
    ],
    [],
  );
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("routing multiple connections preserves current geometry, text and explicit markers", () => {
  const a = line(),
    b = line(),
    note = newItem("rectangle", 700, 0);
  const current = update(a, {
    text: "Live",
    endMarker: "diamond",
    stroke: "#123456",
    x: a.x + 20,
  });
  const scene = [current, b, note];
  const changes = connectionSelectionChanges(
    scene,
    [a, b, a, note],
    "orthogonal",
  );
  assert.equal(changes.length, 2);
  assert.ok(changes.every((i) => i.routing === "orthogonal"));
  const changed = changes.find((i) => i.id === a.id);
  for (const key of ["text", "endMarker", "stroke", "x", "points"])
    assert.deepEqual(changed[key], current[key]);
  const next = apply(scene, changes);
  assert.deepEqual(connectionSelectionChanges(next, next, "orthogonal"), []);
  assert.throws(
    () => connectionSelectionChanges(next, [a, b], "straight"),
    /inzwischen/,
  );
  assert.throws(
    () => connectionSelectionChanges(scene, [a], "invalid"),
    /Unbekannte/,
  );
});

test("reverse swaps endpoints and bindings while preserving style and supports undo redo", () => {
  const target = newItem("box", 0, 0);
  const a = {
    ...line(),
    startBinding: { id: target.id, side: "right" },
    startMarker: "circle",
    endMarker: "arrow",
    routing: "orthogonal",
    groupPath: [crypto.randomUUID()],
  };
  const b = line(),
    scene = [target, a, b],
    originals = [a, b];
  const before = endpoints(a, scene),
    changes = connectionSelectionChanges(scene, originals, "reverse");
  const next = apply(scene, changes),
    changed = next.find((i) => i.id === a.id);
  assert.deepEqual(endpoints(changed, next), [before[1], before[0]]);
  assert.deepEqual(changed.endBinding, a.startBinding);
  assert.equal(changed.startBinding, null);
  for (const key of ["startMarker", "endMarker", "routing", "groupPath"])
    assert.deepEqual(changed[key], a[key]);
  assert.ok(sceneSchema.safeParse({ elements: changes }).success);
  const history = new EditorHistory();
  history.record(scene, changes);
  const undo = history.step(next),
    restored = apply(next, undo.items);
  assert.deepEqual(
    endpoints(
      restored.find((i) => i.id === a.id),
      restored,
    ),
    before,
  );
  const redo = apply(restored, history.step(restored, true).items);
  assert.deepEqual(
    endpoints(
      redo.find((i) => i.id === a.id),
      redo,
    ),
    [before[1], before[0]],
  );
});

test("detach keeps visible endpoints, ignores free connectors and retains moved targets", () => {
  const target = { ...newItem("box", 0, 0), x: 80 };
  const a = { ...line(), startBinding: { id: target.id, side: "right" } },
    b = line(),
    scene = [target, a, b];
  const points = endpoints(a, scene),
    changes = connectionSelectionChanges(scene, [a, b], "detach");
  assert.equal(changes.length, 1);
  assert.equal(changes[0].startBinding, null);
  assert.equal(changes[0].endBinding, null);
  assert.deepEqual(endpoints(changes[0], apply(scene, changes)), points);
  assert.deepEqual(
    connectionSelectionChanges([changes[0]], [changes[0]], "detach"),
    [],
  );
});

test("quick connection actions reject entire selection on both locks, deletion and stale endpoints", () => {
  const a = line(),
    b = line();
  for (const action of ["straight", "orthogonal", "reverse", "detach"])
    for (const patch of [
      { lock: "position" },
      { lock: "all" },
      { isDeleted: true },
      { type: "line" },
    ]) {
      const scene = [a, update(b, patch)],
        before = structuredClone(scene);
      assert.throws(() => connectionSelectionChanges(scene, [a, b], action));
      assert.deepEqual(scene, before);
    }
  assert.throws(() => connectionSelectionChanges([a], [a, b], "reverse"));
  assert.throws(
    () =>
      connectionSelectionChanges([update(a, { x: a.x + 50 })], [a], "reverse"),
    /inzwischen/,
  );
});
