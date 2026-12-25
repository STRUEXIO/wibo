import test from "node:test";
import assert from "node:assert/strict";
import { newItem } from "../src/model.ts";
import {
  alignStart,
  datePosition,
  isoWeek,
  slotDate,
  slotIndex,
  slotLabel,
  timelineColumns,
} from "../src/timeline.ts";
import {
  arrangeKanbans,
  editTimeline,
  kanbanCards,
  newTimeline,
  KANBAN_PAD,
} from "../src/kanban.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { renderSvg } from "../src/export.ts";

const apply = (scene, changes) => {
  const map = new Map(scene.map((i) => [i.id, i]));
  for (const c of changes) map.set(c.id, c);
  return [...map.values()];
};
const note = (x, y, text) => ({ ...newItem("rectangle", x, y), text });
const valid = (elements) =>
  sceneSchema.safeParse({ elements, files: {} }).success;

test("dates: aligned starts, slots, ISO weeks and German labels", () => {
  assert.equal(alignStart("2026-11-11", "week"), "2026-11-09");
  assert.equal(alignStart("2026-11-15", "week"), "2026-11-09");
  assert.equal(alignStart("2026-11-11", "month"), "2026-11-01");
  const week = { start: "2026-11-09", unit: "week", count: 8 };
  assert.equal(slotDate(week, 3), "2026-11-30");
  assert.equal(slotIndex(week, "2026-11-29"), 2);
  assert.equal(slotIndex(week, "2026-11-08"), -1);
  assert.equal(isoWeek("2026-11-09"), 46);
  assert.equal(isoWeek("2027-01-01"), 53);
  assert.equal(isoWeek("2027-01-04"), 1);
  assert.equal(slotLabel(week, 0), "KW 46 · 9.11.");
  const month = { start: "2026-11-01", unit: "month", count: 4 };
  assert.equal(slotLabel(month, 2), "Januar 2027");
  assert.equal(slotIndex(month, "2027-02-28"), 3);
  const day = { start: "2026-11-09", unit: "day", count: 7 };
  assert.equal(slotLabel(day, 6), "So 15.11.");
  assert.equal(datePosition(week, "2026-11-12"), 3 / 7);
  assert.equal(timelineColumns(day).length, 7);
});

test("a new timeline is a valid frame; schema guards the timeline", () => {
  const t = newTimeline({ x: 0, y: 0 }, [], {
    start: "2026-11-09",
    unit: "week",
    count: 8,
  });
  assert.equal(t.width, 1760);
  assert.ok(valid([t]));
  assert.equal(
    valid([{ ...t, timeline: { ...t.timeline, count: 41 } }]),
    false,
  );
  assert.equal(
    valid([{ ...t, timeline: { ...t.timeline, start: "11.11.2026" } }]),
    false,
  );
  assert.equal(
    valid([{ ...t, kanbanColumns: [{ id: "a", title: "A" }] }]),
    false,
  );
  assert.equal(
    valid([{ ...newItem("rectangle", 0, 0), timeline: t.timeline }]),
    false,
  );
});

test("cards snap into date slots like kanban columns", () => {
  const t = {
    ...newTimeline({ x: 0, y: 0 }, [], {
      start: "2026-11-09",
      unit: "week",
      count: 4,
    }),
    x: 0,
    y: 0,
  };
  const a = note(500, 120, "Einladung");
  const scene = apply([t], arrangeKanbans([t], [a]));
  const placed = scene.find((i) => i.id === a.id);
  assert.equal(placed.x, 440 + KANBAN_PAD);
  assert.deepEqual(
    kanbanCards(t, scene).map((c) => c.map((i) => i.text)),
    [[], [], ["Einladung"], []],
  );
});

test("changing start or unit keeps the cards' dates", () => {
  let t = {
    ...newTimeline({ x: 0, y: 0 }, [], {
      start: "2026-11-09",
      unit: "week",
      count: 4,
    }),
    x: 0,
    y: 0,
  };
  let scene = [t];
  scene = apply(scene, arrangeKanbans(scene, [note(500, 120, "KW 48")]));
  scene = apply(scene, arrangeKanbans(scene, [note(700, 120, "KW 49")]));
  // Two weeks earlier: the cards move two slots to the right.
  scene = apply(
    scene,
    editTimeline(t, { start: "2026-10-26", unit: "week", count: 6 }, scene),
  );
  t = scene.find((i) => i.id === t.id);
  assert.equal(t.width, 6 * 220);
  assert.deepEqual(
    kanbanCards(t, scene).map((c) => c.map((i) => i.text)),
    [[], [], [], [], ["KW 48"], ["KW 49"]],
  );
  // Months: KW 48 and KW 49 both start in November.
  scene = apply(
    scene,
    editTimeline(t, { start: "2026-11-11", unit: "month", count: 2 }, scene),
  );
  t = scene.find((i) => i.id === t.id);
  assert.equal(t.timeline.start, "2026-11-01");
  assert.deepEqual(
    kanbanCards(t, scene).map((c) => c.map((i) => i.text)),
    [["KW 48", "KW 49"], []],
  );
  assert.ok(valid(scene));
  assert.throws(
    () =>
      editTimeline(t, { start: "2026-11-01", unit: "day", count: 41 }, scene),
    /1 bis 40/,
  );
});

test("export shows the date labels", () => {
  const t = newTimeline({ x: 0, y: 0 }, [], {
    start: "2026-11-01",
    unit: "month",
    count: 3,
  });
  const svg = renderSvg(
    { elements: [t], files: {} },
    [t],
    new Map(),
    (s, size) => s.length * size * 0.5,
    true,
  ).svg;
  assert.match(svg, />November 2026</);
  assert.match(svg, />Januar 2027</);
});

test("wide cards become bars over several periods; others pack below", () => {
  const t = {
    ...newTimeline({ x: 0, y: 0 }, [], {
      start: "2026-11-09",
      unit: "week",
      count: 4,
    }),
    x: 0,
    y: 0,
  };
  let scene = [t];
  // A bar starting in week 1 dragged to ~2 periods wide.
  const bar = { ...note(10, 100, "Projektphase"), width: 430 };
  scene = apply(scene, arrangeKanbans(scene, [bar]));
  const placedBar = scene.find((i) => i.id === bar.id);
  assert.deepEqual(
    [placedBar.x, placedBar.width],
    [KANBAN_PAD, 2 * 220 - 2 * KANBAN_PAD],
  );
  // A card dropped into week 2 (covered by the bar) goes below it.
  const card = note(250, 300, "Termin");
  scene = apply(scene, arrangeKanbans(scene, [card]));
  const placedCard = scene.find((i) => i.id === card.id);
  assert.equal(placedCard.x, 220 + KANBAN_PAD);
  assert.equal(placedCard.y, placedBar.y + placedBar.height + 12);
  // Week 3 is free: a card there starts at the top.
  const free = note(500, 300, "Frei");
  scene = apply(scene, arrangeKanbans(scene, [free]));
  assert.equal(scene.find((i) => i.id === free.id).y, placedBar.y);
  // Bars never run past the last period.
  const long = { ...note(700, 100, "Lang"), width: 2000 };
  scene = apply(scene, arrangeKanbans(scene, [long]));
  const placedLong = scene.find((i) => i.id === long.id);
  assert.equal(placedLong.x + placedLong.width, 4 * 220 - KANBAN_PAD);
});
