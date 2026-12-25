import test from "node:test";
import assert from "node:assert/strict";
import { agendaEntries } from "../src/agenda-navigation.ts";
import { moveSlide, slideIndex } from "../src/presentation.ts";
import { newItem } from "../src/model.ts";

const frame = (text, order, patch = {}) => ({
  ...newItem("frame", order * 500, 0),
  text,
  frameOrder: order,
  ...patch,
});

test("agenda search finds normalized words in title and instructions beyond the first page", () => {
  const items = Array.from({ length: 25 }, (_, i) =>
    frame(`Abschnitt ${i + 1}`, i),
  );
  items[24].text = "Zürich";
  items[24].frameDescription = "Réserve gemeinsam besprechen";
  const before = JSON.stringify(items);
  assert.deepEqual(
    agendaEntries(items, "RESERVE zurich").map((e) => e.number),
    [25],
  );
  assert.equal(agendaEntries(items, "25")[0].frame.id, items[24].id);
  assert.equal(agendaEntries(items, "nicht vorhanden").length, 0);
  assert.equal(JSON.stringify(items), before);
});

test("filtered timing and ordinal refer to the full workshop, including hidden sections", () => {
  const items = [
    frame("Start", 0, { frameMinutes: 10 }),
    frame("Offen", 1),
    frame("Entscheidung", 2, { frameMinutes: 15 }),
    frame("Abschluss", 3, { frameMinutes: 5 }),
  ];
  assert.deepEqual(
    agendaEntries(items, "Abschluss").map(({ number, plannedBefore }) => ({
      number,
      plannedBefore,
    })),
    [{ number: 4, plannedBefore: 25 }],
  );
  assert.deepEqual(
    agendaEntries(items, "", "untimed").map(({ number, plannedBefore }) => ({
      number,
      plannedBefore,
    })),
    [{ number: 2, plannedBefore: 10 }],
  );
  assert.deepEqual(
    agendaEntries(items).map((e) => e.plannedBefore),
    [0, 10, 10, 25],
  );
});

test("planning filters combine with search and recognize blank instructions", () => {
  const items = [
    frame("Ideen", 0, { frameDescription: "Start", frameMinutes: 5 }),
    frame("Ideen sammeln", 1, { frameDescription: " \n " }),
    frame("Abschluss", 2),
  ];
  assert.deepEqual(
    agendaEntries(items, "ideen", "uninstructed").map((e) => e.number),
    [2],
  );
  assert.deepEqual(
    agendaEntries(items, "", "untimed").map((e) => e.number),
    [2, 3],
  );
  assert.equal(agendaEntries(items, "start", "uninstructed").length, 0);
});

test("navigation excludes tombstones and nonframes but preserves locked sections", () => {
  const items = [
    frame("Entfernt", 0, { isDeleted: true, frameMinutes: 120 }),
    frame("Voll gesperrt", 1, { lock: "all", frameMinutes: 10 }),
    { ...newItem("box", 0, 0), text: "Notiz" },
    frame("Nur verschieben", 2, { lock: "position" }),
  ];
  assert.deepEqual(
    agendaEntries(items).map(({ frame, number, plannedBefore }) => [
      frame.text,
      number,
      plannedBefore,
    ]),
    [
      ["Voll gesperrt", 1, 0],
      ["Nur verschieben", 2, 10],
    ],
  );
  assert.deepEqual(agendaEntries([]), []);
});

test("filtered reordering uses actual neighbors and recalculates timing and ordinals", () => {
  const items = [
    frame("Start", 0, { frameMinutes: 10 }),
    frame("Unsichtbar im Filter", 1, { frameMinutes: 20 }),
    frame("Ziel", 2),
  ];
  const target = agendaEntries(items, "Ziel")[0];
  const updates = moveSlide(items, target.frame.id, -1);
  const next = items.map(
    (item) => updates.find((u) => u.id === item.id) || item,
  );
  const result = agendaEntries(next, "Ziel")[0];
  assert.equal(result.number, 2);
  assert.equal(result.plannedBefore, 10);
  assert.equal(
    slideIndex(
      agendaEntries(next).map((e) => e.frame),
      target.frame.id,
    ),
    1,
  );
  items[1].lock = "all";
  assert.throws(
    () => moveSlide(items, target.frame.id, -1),
    /gesperrte Rahmen/,
  );
});

test("live changes replace matches without stale entries and retain literal markup", () => {
  const original = frame("<script>Plan</script>", 0, {
    frameDescription: "[Budget] .*",
  });
  assert.equal(agendaEntries([original], "[budget] .*").length, 1);
  assert.equal(
    agendaEntries(
      [{ ...original, frameDescription: "Neue Anleitung" }],
      "[budget]",
    ).length,
    0,
  );
  assert.equal(agendaEntries([{ ...original, isDeleted: true }]).length, 0);
  const untitled = frame("", 1);
  assert.equal(agendaEntries([untitled], "rahmen")[0].frame.id, untitled.id);
});
