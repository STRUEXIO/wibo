import test from "node:test";
import assert from "node:assert/strict";
import { agendaSchedule, agendaClock } from "../src/agenda-schedule.ts";
import { agendaEntries } from "../src/agenda-navigation.ts";
import { newItem } from "../src/model.ts";

const frame = (order, minutes, patch = {}) => ({
  ...newItem("frame", order * 500, 0),
  text: `Abschnitt ${order + 1}`,
  frameOrder: order,
  frameMinutes: minutes,
  ...patch,
});

test("schedule follows the complete presentation order without changing the scene", () => {
  const items = [frame(2, 5), frame(0, 10), frame(1, 20)];
  const original = JSON.stringify(items);
  const result = agendaSchedule(items, "09:30");
  assert.equal(result.valid, true);
  assert.deepEqual(
    [...result.entries.values()],
    [
      { start: 570, end: 580 },
      { start: 580, end: 600 },
      { start: 600, end: 605 },
    ],
  );
  assert.equal(result.end, 605);
  const filtered = agendaEntries(items, "Abschnitt 3");
  assert.equal(result.entries.get(filtered[0].frame.id).start, 600);
  assert.equal(JSON.stringify(items), original);
});

test("missing duration keeps its known start and prevents invented later times", () => {
  const items = [frame(0, 10), frame(1), frame(2, 20), frame(3, 5)];
  const result = agendaSchedule(items, "10:00");
  assert.deepEqual(
    [...result.entries.values()],
    [
      { start: 600, end: 610 },
      { start: 610, end: undefined },
      { start: undefined, end: undefined },
      { start: undefined, end: undefined },
    ],
  );
  assert.equal(result.end, undefined);
  items[1].frameMinutes = 15;
  assert.equal(agendaSchedule(items, "10:00").end, 650);
});

test("reordering, duration edits and deletion recalculate from the live scene", () => {
  const a = frame(0, 10, { lock: "all" });
  const b = frame(1, 20, { lock: "position" });
  assert.equal(agendaSchedule([b, a], "00:00").entries.get(b.id).start, 10);
  const changed = { ...b, frameOrder: -1, frameMinutes: 30 };
  const reordered = agendaSchedule([a, changed], "00:00");
  assert.equal(reordered.entries.get(a.id).start, 30);
  assert.equal(reordered.end, 40);
  const removed = agendaSchedule(
    [a, { ...changed, isDeleted: true }, newItem("box", 0, 0)],
    "00:00",
  );
  assert.equal(removed.entries.size, 1);
  assert.equal(removed.end, 10);
});

test("midnight and multiple days are explicit, independent of local dates or DST", () => {
  const result = agendaSchedule([frame(0, 20), frame(1, 45)], "23:50");
  assert.equal(
    agendaClock([...result.entries.values()][0].end),
    "00:10 (+1 Tag)",
  );
  assert.equal(agendaClock(result.end), "00:55 (+1 Tag)");
  assert.equal(agendaClock(2880 + 60), "01:00 (+2 Tage)");
  assert.equal(agendaClock(0), "00:00");
  assert.equal(agendaClock(1439), "23:59");
});

test("empty or malformed start times do not expose a misleading plan", () => {
  for (const start of [
    "",
    "9:00",
    "24:00",
    "12:60",
    "-1:00",
    "12:00:30",
    " 09:00",
    "garbage",
  ]) {
    const result = agendaSchedule([frame(0, 10)], start);
    assert.equal(result.valid, false);
    assert.equal(result.entries.size, 0);
    assert.equal(result.end, undefined);
  }
  assert.equal(agendaSchedule([], "09:00").end, undefined);
  for (const value of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => agendaClock(value));
});

test("invalid durations also block subsequent times, including zero and fractions", () => {
  for (const minutes of [0, -1, 121, 1.5, NaN, Infinity]) {
    const result = agendaSchedule([frame(0, minutes), frame(1, 5)], "09:00");
    assert.deepEqual(
      [...result.entries.values()],
      [
        { start: 540, end: undefined },
        { start: undefined, end: undefined },
      ],
    );
    assert.equal(result.end, undefined);
  }
});
