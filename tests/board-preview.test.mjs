import test from "node:test";
import assert from "node:assert/strict";
import {
  boardPreview,
  previewImagePlaceholder,
  previewImageLimit,
  previewObjectLimit,
} from "../src/board-preview.ts";
import { newItem } from "../src/model.ts";
import { makeStroke, connectorPath } from "../src/geometry.ts";
import { filterBoards, defaultLibraryView } from "../src/board-library.ts";
const scene = (...elements) => ({ elements, files: {} });

test("preview excludes tombstones, preserves locked objects and visual order without mutation", () => {
  const a = { ...newItem("rectangle", 20, 30), z: 3, lock: "all" };
  const b = {
    ...newItem("text", -100, -50),
    z: -1,
    text: "<script>Klartext</script>",
  };
  const removed = { ...newItem("frame", 10000, 10000), isDeleted: true };
  const input = scene(a, removed, b),
    before = structuredClone(input);
  const plan = boardPreview(input);
  assert.deepEqual(
    plan.elements.map((i) => i.id),
    [b.id, a.id],
  );
  assert.equal(plan.total, 2);
  assert.equal(plan.box.x, -100);
  assert.equal(plan.box.y, -50);
  assert.equal(plan.elements[0].text, b.text);
  assert.deepEqual(input, before);
});

test("empty preview has finite bounds and removed frame scopes fall back to the full board", () => {
  const empty = boardPreview(scene());
  assert.deepEqual(empty.box, { x: 0, y: 0, width: 640, height: 360 });
  assert.equal(empty.total, 0);
  const box = newItem("rectangle", 80, 20);
  const plan = boardPreview(scene(box), "removed-frame");
  assert.equal(plan.frame, undefined);
  assert.equal(plan.total, 1);
});

test("preview caps drawing work but calculates whole-board extent before truncation", () => {
  const elements = Array.from(
    { length: previewObjectLimit + 2 },
    (_, index) => ({ ...newItem("rectangle", index * 300, 0), z: index }),
  );
  const plan = boardPreview(scene(...elements));
  assert.equal(plan.elements.length, previewObjectLimit);
  assert.equal(plan.total, previewObjectLimit + 2);
  assert.equal(plan.truncated, true);
  assert.ok(plan.box.width > elements.at(-1).x);
});

test("frame preview follows presentation geometry and can reach objects outside the capped whole-board slice", () => {
  const elements = Array.from({ length: previewObjectLimit + 1 }, (_, i) => ({
    ...newItem("rectangle", i * 300, 0),
    z: i,
  }));
  const frame = {
    ...newItem("frame", elements.at(-1).x - 10, -10),
    width: 270,
    height: 240,
    z: -1,
    frameOrder: 1,
  };
  const other = { ...newItem("frame", 0, 0), frameOrder: 0 };
  const plan = boardPreview(scene(...elements, frame, other), frame.id);
  assert.equal(plan.frame.id, frame.id);
  assert.deepEqual(
    plan.frames.map((i) => i.id),
    [other.id, frame.id],
  );
  assert.ok(plan.elements.some((i) => i.id === elements.at(-1).id));
  assert.equal(plan.truncated, false);
  assert.deepEqual(plan.box, frame);
});

test("bound connectors use live targets beyond the rendered subset", () => {
  const a = newItem("rectangle", 100, 20),
    b = newItem("rectangle", 600, 20);
  const line = makeStroke(
    "arrow",
    [
      { x: 300, y: 100 },
      { x: 600, y: 100 },
    ],
    [a, b],
  );
  line.startBinding = { id: a.id, side: "right" };
  line.endBinding = { id: b.id, side: "left" };
  a.x = -500;
  a.z = 1000;
  b.z = 1000;
  line.z = -1;
  const filler = Array.from({ length: previewObjectLimit }, () =>
    newItem("rectangle", 0, 0),
  );
  const input = scene(a, b, line, ...filler),
    plan = boardPreview(input);
  assert.equal(plan.truncated, true);
  assert.ok(
    !plan.elements.some((item) => item.id === a.id || item.id === b.id),
  );
  const projected = plan.elements.find((i) => i.id === line.id);
  const points = connectorPath(line, input.elements);
  assert.equal(projected.x, Math.min(...points.map((p) => p.x)));
  assert.ok(plan.box.x <= a.x);
});

test("image requests are explicitly bounded and placeholders preserve source geometry", () => {
  const elements = Array.from({ length: 25 }, (_, index) => ({
    ...newItem("image", index * 500, 0),
    assetId: `asset-${index}`,
    text: `Beispiel ${index}`,
    index: String(index).padStart(3, "0"),
  }));
  const plan = boardPreview(scene(...elements));
  assert.equal(plan.images, 25);
  assert.equal(plan.imageIds.size, previewImageLimit);
  const before = structuredClone(elements[0]);
  const placeholder = previewImagePlaceholder(elements[0]);
  assert.equal(placeholder.type, "box");
  assert.equal(placeholder.text, "Bild: Beispiel 0");
  for (const key of ["x", "y", "width", "height", "id"])
    assert.equal(placeholder[key], before[key]);
  assert.deepEqual(elements[0], before);
});

test("board search runs across the full collection regardless of display mode or page size", () => {
  const boards = Array.from({ length: 45 }, (_, i) => ({
    id: String(i),
    title: `Board ${i}`,
    project_id: null,
    updated: i,
    favorite: false,
    metadata_version: 0,
  }));
  boards[0].title = "Letzte Zürich-Idee";
  const view = {
    ...defaultLibraryView,
    query: "zurich letzte",
    layout: "list",
    limit: 20,
  };
  assert.deepEqual(
    filterBoards(boards, [], view).map((b) => b.id),
    ["0"],
  );
  assert.deepEqual(
    filterBoards(boards, [], { ...view, layout: "cards", limit: 40 }),
    filterBoards(boards, [], view),
  );
});
