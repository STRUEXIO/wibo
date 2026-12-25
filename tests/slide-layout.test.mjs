import test from "node:test";
import assert from "node:assert/strict";
import {
  frameRows,
  framesByPosition,
  insertSlideAfter,
  orderMatchesPosition,
  sortFramesByPosition,
} from "../src/slide-layout.ts";
import { orderedFrames } from "../src/frame-order.ts";
import { newItem } from "../src/model.ts";

let n = 0;
const frame = (x, y, text, extra = {}) => ({
  ...newItem("frame", x, y, "#ffffff"),
  width: 400,
  height: 225,
  text,
  index: String(++n).padStart(4, "0"),
  ...extra,
});
const apply = (items, changes) => {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const c of changes) byId.set(c.id, c);
  return [...byId.values()];
};
const names = (list) => list.map((f) => f.text);

test("rows read top to bottom and each row left to right", () => {
  // Created in a mixed order, like the board in the screenshot.
  const items = [
    frame(0, 300, "Messe 1"),
    frame(900, 0, "Rahmen"),
    frame(450, 300, "Messe 2"),
    frame(0, 0, "MV 1"),
    frame(900, 300, "Messe 3"),
    frame(450, 10, "MV 2"), // slightly lower: still the same row
  ];
  assert.deepEqual(names(framesByPosition(items)), [
    "MV 1",
    "MV 2",
    "Rahmen",
    "Messe 1",
    "Messe 2",
    "Messe 3",
  ]);
  assert.equal(frameRows(items).length, 2);
  assert.equal(orderMatchesPosition(items), false);
  const sorted = apply(items, sortFramesByPosition(items));
  assert.deepEqual(
    names(orderedFrames(sorted)),
    names(framesByPosition(items)),
  );
  assert.equal(orderMatchesPosition(sorted), true);
  assert.deepEqual(sortFramesByPosition(sorted), [], "already sorted");
});

test("nested detail frames follow their slide and deleted frames are ignored", () => {
  const outer = frame(0, 0, "Fazit", { width: 1600, height: 900 }),
    detail = frame(600, 500, "Detail"),
    gone = frame(-500, 0, "Gelöscht", { isDeleted: true }),
    next = frame(1700, 0, "Danke", { width: 1600, height: 900 });
  assert.deepEqual(names(framesByPosition([next, detail, gone, outer])), [
    "Fazit",
    "Detail",
    "Danke",
  ]);
});

test("locked frames block a reorder that would change them", () => {
  const items = [frame(500, 0, "B", { lock: "all" }), frame(0, 0, "A")];
  assert.throws(() => sortFramesByPosition(items), /gesperrte Rahmen/);
});

test("a new slide is inserted to the right and later slides move along", () => {
  const a = frame(0, 0, "Thema 1", { frameOrder: 0 }),
    b = frame(500, 0, "Folie 1.1", { frameOrder: 1 }),
    c = frame(1000, 0, "Folie 1.2", { frameOrder: 2 }),
    d = frame(0, 400, "Thema 2", { frameOrder: 3 });
  const note = { ...newItem("rectangle", 1050, 60), width: 100, height: 80 };
  const items = [a, b, c, d, note];
  const { changes, slide } = insertSlideAfter(items, b.id);
  const next = apply(items, changes);
  const byId = (id) => next.find((i) => i.id === id);
  assert.equal(slide.x, 500 + 400 + 100, "same gap as the row");
  assert.equal(slide.y, 0);
  assert.equal(slide.width, 400);
  assert.equal(slide.height, 225);
  assert.equal(slide.text, "Neue Folie");
  assert.equal(byId(c.id).x, 1000 + 500, "later slide moved by width + gap");
  assert.equal(byId(note.id).x, 1050 + 500, "content moves with its slide");
  assert.equal(byId(a.id).x, 0, "earlier slides stay");
  assert.equal(byId(d.id).x, 0, "other rows stay");
  assert.deepEqual(names(orderedFrames(next)), [
    "Thema 1",
    "Folie 1.1",
    "Neue Folie",
    "Folie 1.2",
    "Thema 2",
  ]);
  assert.equal(orderMatchesPosition(next), true);
});

test("the last slide of a row gets a default gap and locks are respected", () => {
  const a = frame(0, 0, "A", { width: 1600, height: 900, frameOrder: 0 });
  const { slide } = insertSlideAfter([a], a.id);
  assert.equal(slide.x, 1600 + 120);
  assert.equal(slide.frameOrder, 1);
  const locked = frame(500, 0, "B", { lock: "all", frameOrder: 1 });
  const first = frame(0, 0, "A", { frameOrder: 0 });
  assert.throws(
    () => insertSlideAfter([first, locked], first.id),
    /gesperrte Rahmen oder Inhalte/,
  );
  assert.throws(() => insertSlideAfter([first], "missing"), /Rahmen auswählen/);
});
