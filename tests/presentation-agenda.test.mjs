import test from "node:test";
import assert from "node:assert/strict";
import { agendaRemaining, agendaEntries } from "../src/agenda-navigation.ts";
import { agendaSchedule, agendaTimeLabel } from "../src/agenda-schedule.ts";
import { newItem } from "../src/model.ts";

const frame = (order, minutes, patch = {}) => ({
  ...newItem("frame", order * 500, 0),
  text: `Abschnitt ${order + 1}`,
  frameOrder: order,
  frameMinutes: minutes,
  ...patch,
});

test("remaining plan includes the entire current section and all following sections", () => {
  const items = [frame(2, 15), frame(0, 10), frame(1, 20)];
  const before = JSON.stringify(items);
  assert.deepEqual(agendaRemaining(items, items[2].id), {
    count: 2,
    minutes: 35,
    unplanned: 0,
  });
  assert.deepEqual(agendaRemaining(items, items[0].id), {
    count: 1,
    minutes: 15,
    unplanned: 0,
  });
  assert.equal(JSON.stringify(items), before);
});

test("unplanned remaining durations are counted without treating missing past times as remaining", () => {
  const items = [frame(0), frame(1, 20), frame(2), frame(3, 15)];
  assert.deepEqual(agendaRemaining(items, items[1].id), {
    count: 3,
    minutes: 35,
    unplanned: 1,
  });
  assert.deepEqual(agendaRemaining(items, items[3].id), {
    count: 1,
    minutes: 15,
    unplanned: 0,
  });
  const timing = agendaSchedule(items, "09:00");
  assert.equal(
    agendaTimeLabel(timing.entries.get(items[1].id)),
    "Uhrzeit offen · vorherige Zeitvorgabe fehlt",
  );
});

test("live order and duration changes recalculate remaining plan while locks remain included", () => {
  const a = frame(0, 10, { lock: "all" });
  const b = frame(1, 20, { lock: "position" });
  const c = frame(2, 15);
  assert.deepEqual(agendaRemaining([a, b, c], b.id), {
    count: 2,
    minutes: 35,
    unplanned: 0,
  });
  assert.deepEqual(
    agendaRemaining([a, { ...b, frameOrder: -1, frameMinutes: 30 }, c], b.id),
    { count: 3, minutes: 55, unplanned: 0 },
  );
  assert.deepEqual(agendaRemaining([a, b, { ...c, isDeleted: true }], b.id), {
    count: 1,
    minutes: 20,
    unplanned: 0,
  });
});

test("search does not redefine current section, remaining duration or personal clock", () => {
  const items = [frame(0, 10), frame(1, 20), frame(2, 15)];
  const matches = agendaEntries(items, "Abschnitt 3");
  assert.equal(matches.length, 1);
  assert.deepEqual(agendaRemaining(items, items[1].id), {
    count: 2,
    minutes: 35,
    unplanned: 0,
  });
  assert.equal(
    agendaTimeLabel(
      agendaSchedule(items, "23:50").entries.get(matches[0].frame.id),
    ),
    "00:20 (+1 Tag) – 00:35 (+1 Tag)",
  );
  assert.equal(agendaTimeLabel({ start: 600 }), "Ab 10:00 · Ende offen");
});

test("missing or removed active frames have no invented remaining plan", () => {
  const a = frame(0, 10);
  assert.equal(agendaRemaining([a]), undefined);
  assert.equal(agendaRemaining([a], "missing"), undefined);
  assert.equal(agendaRemaining([{ ...a, isDeleted: true }], a.id), undefined);
  const note = newItem("box", 0, 0);
  assert.equal(agendaRemaining([note], note.id), undefined);
  assert.equal(agendaRemaining([], a.id), undefined);
});
