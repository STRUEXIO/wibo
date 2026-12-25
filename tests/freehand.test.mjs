import test from "node:test";
import assert from "node:assert/strict";
import {
  appendPenPoints,
  smoothPenPoints,
  eraserHits,
  erasePenItems,
} from "../src/freehand.ts";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";
import {
  beginCreation,
  creationPreview,
  prepareCreatedItem,
} from "../src/creation.ts";
import { EditorHistory } from "../src/editor.ts";
import { allowedChange, sceneSchema } from "../server/scene.mjs";
import { renderSvg } from "../src/export.ts";
const point = (x, y = 0) => ({ x, y });
const pen = (points = [point(0), point(100)]) => makeStroke("pen", points, []);
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;

test("sampling filters jitter in screen units and retains the exact release point", () => {
  const original = [point(0)];
  assert.deepEqual(appendPenPoints(original, [point(1), point(2)], 1), [
    point(0),
    point(2),
  ]);
  assert.deepEqual(appendPenPoints(original, [point(1)], 2), [
    point(0),
    point(1),
  ]);
  assert.deepEqual(appendPenPoints(original, [point(0.25)], 1, true), [
    point(0),
    point(0.25),
  ]);
  assert.deepEqual(
    appendPenPoints(original, [point(NaN), point(0)], 1, true),
    original,
  );
  assert.deepEqual(appendPenPoints(original, [point(10)], 0), original);
  assert.deepEqual(original, [point(0)]);
});

test("long strokes compact old samples without freezing or losing either endpoint", () => {
  const samples = Array.from({ length: 10000 }, (_, n) =>
    point(n * 2, Math.sin(n) * 4),
  );
  const points = appendPenPoints([], samples, 1, true);
  assert.ok(points.length <= 2048);
  assert.deepEqual(points[0], samples[0]);
  assert.deepEqual(points.at(-1), samples.at(-1));
  assert.ok(points.every((p, n) => !n || p.x > points[n - 1].x));
  assert.equal(samples.length, 10000);
});

test("smoothing reduces high frequency jitter and retains exact endpoints and a single dot", () => {
  const points = [
      point(0),
      point(10, 4),
      point(20, -4),
      point(30, 4),
      point(40),
    ],
    before = structuredClone(points);
  const result = smoothPenPoints(points);
  assert.deepEqual(result[0], points[0]);
  assert.deepEqual(result.at(-1), points.at(-1));
  assert.ok(Math.max(...result.map((p) => Math.abs(p.y))) < 4);
  assert.deepEqual(points, before);
  assert.deepEqual(smoothPenPoints([point(3, 4)]), [point(3, 4)]);
  assert.deepEqual(smoothPenPoints([point(0), point(100)]), [
    point(0),
    point(100),
  ]);
});

test("creation stores the same smoothed geometry shown by its preview and keeps smoothing optional", () => {
  const draft = beginCreation("pen", point(0));
  draft.points = [point(0), point(10, 8), point(20, -8), point(30)];
  const options = { zoom: 1, snapping: true, free: false, proportional: false };
  const raw = creationPreview(draft, point(30), [], options).item;
  const shown = creationPreview(draft, point(30), [], {
    ...options,
    smooth: true,
  }).item;
  assert.ok(shown.height < raw.height);
  const saved = prepareCreatedItem([], shown);
  assert.deepEqual(saved.points, shown.points);
  assert.equal(saved.id, draft.base.id);
  assert.equal(saved.startBinding, null);
  assert.ok(sceneSchema.safeParse({ elements: [saved] }).success);
  const svg = renderSvg(
    { elements: [saved], files: {} },
    [saved],
    new Map(),
    (s) => s.length * 8,
  ).svg;
  const points = saved.points
    .map((p) => `${p.x * saved.width},${p.y * saved.height}`)
    .join(" ");
  assert.ok(svg.includes(`points="${points}"`));
});

test("eraser intersects a swept segment even if both samples miss the stroke", () => {
  const item = pen([point(50, -100), point(50, 100)]);
  assert.deepEqual(eraserHits([item], point(0), point(100), 1), [item]);
  assert.deepEqual(eraserHits([item], point(0, 130), point(100, 130), 1), []);
  assert.deepEqual(eraserHits([item], point(50, -150), point(50, 150), 1), [
    item,
  ]);
});

test("eraser uses actual polyline geometry instead of the bounding rectangle", () => {
  const item = pen([point(0), point(100), point(100, 100)]);
  assert.deepEqual(eraserHits([item], point(40, 60), point(60, 60), 1), []);
  assert.deepEqual(eraserHits([item], point(90, 50), point(90, 50), 1), [item]);
  const scaled = { ...item, x: 200, y: 300, width: 200, height: 50 };
  assert.deepEqual(eraserHits([scaled], point(390, 325), point(390, 325), 1), [
    scaled,
  ]);
});

test("eraser handles dots zero-length paths endpoint proximity and zoom consistently", () => {
  const dot = pen([point(0)]);
  assert.deepEqual(eraserHits([dot], point(13), point(13), 1), [dot]);
  assert.deepEqual(eraserHits([dot], point(15), point(15), 1), []);
  assert.deepEqual(eraserHits([dot], point(8), point(8), 2), [dot]);
  assert.deepEqual(eraserHits([dot], point(9), point(9), 2), []);
  assert.deepEqual(eraserHits([dot], point(-100), point(100), 1), [dot]);
  assert.deepEqual(eraserHits([dot], point(0), point(0), 0), []);
  assert.deepEqual(eraserHits([dot], point(NaN), point(0), 1), []);
  const repeated = pen([point(0), point(0), point(0)]);
  assert.deepEqual(eraserHits([repeated], point(0), point(0), 1), [repeated]);
});

test("eraser skips both locks deleted strokes and all other object types", () => {
  const item = pen(),
    scene = [
      item,
      { ...pen(), lock: "all" },
      { ...pen(), lock: "position" },
      { ...pen(), isDeleted: true },
      newItem("rectangle", 0, 0),
      makeStroke("line", [point(0), point(100)], []),
    ];
  assert.deepEqual(eraserHits(scene, point(50), point(50), 1), [item]);
  for (const lock of ["all", "position"]) {
    const locked = { ...item, lock };
    assert.throws(() => erasePenItems([locked], [item]), /gesperrt/);
    assert.equal(
      allowedChange(locked, update(locked, { isDeleted: true })),
      false,
    );
  }
});

test("erasing validates the current entire gesture and preserves group peers", () => {
  const a = { ...pen(), groupPath: ["group"] },
    b = pen(),
    peer = { ...newItem("rectangle", 200, 0), groupPath: ["group"] };
  for (const patch of [
    { x: 80 },
    { stroke: "#ff0000" },
    { groupPath: ["other"] },
    { lock: "all" },
  ]) {
    const scene = [a, update(b, patch), peer],
      before = structuredClone(scene);
    assert.throws(() => erasePenItems(scene, [a, b]), /inzwischen/);
    assert.deepEqual(scene, before);
  }
  assert.equal(erasePenItems([a, peer], [a, a, b]).length, 1);
  const changes = erasePenItems([a, b, peer], [a, b]);
  assert.ok(changes.every((item) => item.isDeleted));
  assert.deepEqual(changes[0].groupPath, ["group"]);
  assert.equal(peer.isDeleted, false);
  assert.throws(
    () =>
      erasePenItems(
        [],
        Array.from({ length: 201 }, () => pen()),
      ),
    /200/,
  );
});

test("one eraser gesture is one reversible tombstone command and preserves unrelated live changes", () => {
  const scene = [pen(), pen([point(0, 100), point(100, 100)])],
    history = new EditorHistory();
  const changes = erasePenItems(scene, scene);
  history.record(scene, changes);
  const peer = update(newItem("rectangle", 300, 0), { text: "Remote" });
  const after = [...apply(scene, changes), peer];
  const undo = apply(after, history.step(after).items);
  assert.ok(undo.every((item) => !item.isDeleted));
  assert.equal(undo.find((item) => item.id === peer.id).text, "Remote");
  const redo = apply(undo, history.step(undo, true).items);
  assert.ok(
    redo.filter((item) => item.type === "pen").every((item) => item.isDeleted),
  );
  assert.deepEqual(erasePenItems(redo, scene), []);
  const conflictHistory = new EditorHistory();
  conflictHistory.record(scene, changes);
  assert.equal(
    conflictHistory.step(
      changes.map((item) => update(item, { stroke: "#ff0000" })),
    ).conflicts,
    2,
  );
});
