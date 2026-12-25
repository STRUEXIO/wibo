import test from "node:test";
import assert from "node:assert/strict";
import { newItem } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";
import { group } from "../src/editor.ts";
import { selectCanvasItem } from "../src/canvas-selection.ts";
const arrow = (target) => ({
  ...makeStroke(
    "arrow",
    [
      { x: 200, y: 80 },
      { x: 400, y: 200 },
    ],
    [],
  ),
  startBinding: { id: target.id, side: "right" },
});

test("bound connections add to and toggle out of an existing canvas selection", () => {
  const note = newItem("rectangle", 0, 0),
    link = arrow(note),
    scene = [note, link];
  const selected = selectCanvasItem(scene, [note.id], link.id, "toggle");
  assert.deepEqual(selected, [note.id, link.id]);
  assert.deepEqual(selectCanvasItem(scene, selected, link.id, "toggle"), [
    note.id,
  ]);
  assert.deepEqual(
    selectCanvasItem(scene, selected, link.id, "preserve"),
    selected,
  );
  assert.deepEqual(selectCanvasItem(scene, selected, link.id, "replace"), [
    link.id,
  ]);
});

test("selecting a connector inside nested groups includes peers without selecting unrelated anchors", () => {
  const anchor = newItem("box", 0, 0),
    other = newItem("box", 800, 0);
  const grouped = group(group([arrow(anchor), newItem("rectangle", 300, 200)]));
  const scene = [anchor, ...grouped, other],
    peers = grouped.map((i) => i.id);
  assert.deepEqual(selectCanvasItem(scene, [], grouped[0].id), peers);
  const chosen = selectCanvasItem(scene, [other.id], grouped[0].id, "toggle");
  assert.deepEqual(new Set(chosen), new Set([other.id, ...peers]));
  assert.deepEqual(selectCanvasItem(scene, chosen, grouped[1].id, "toggle"), [
    other.id,
  ]);
});

test("partially selected groups are completed before toggling and deleted peers never return", () => {
  const grouped = group([
    newItem("box", 0, 0),
    newItem("box", 200, 0),
    newItem("box", 400, 0),
  ]);
  const scene = grouped.map((i, n) =>
    n === 2 ? { ...i, isDeleted: true } : i,
  );
  const result = selectCanvasItem(
    scene,
    [grouped[0].id, grouped[0].id, grouped[2].id, "missing"],
    grouped[0].id,
    "toggle",
  );
  assert.deepEqual(result, [grouped[0].id, grouped[1].id]);
  assert.deepEqual(
    selectCanvasItem(scene, result, grouped[0].id, "toggle"),
    [],
  );
});

test("full locks reject direct selection while position locks and locked group members retain safety context", () => {
  const locked = { ...newItem("box", 0, 0), lock: "all" },
    moving = { ...newItem("box", 300, 0), lock: "position" };
  assert.deepEqual(
    selectCanvasItem([locked, moving], [moving.id], locked.id, "replace"),
    [moving.id],
  );
  assert.deepEqual(selectCanvasItem([locked, moving], [], moving.id), [
    moving.id,
  ]);
  const peers = group([locked, moving]);
  assert.deepEqual(
    selectCanvasItem(peers, [], peers[1].id),
    peers.map((i) => i.id),
  );
  assert.deepEqual(selectCanvasItem(peers, [peers[1].id], "removed"), [
    peers[1].id,
  ]);
});
