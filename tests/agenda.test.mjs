import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  agendaValues,
  agendaChanges,
  agendaSummary,
  agendaTimerPreset,
} from "../src/agenda.ts";
import { newItem, update, merge } from "../src/model.ts";
import { allowedChange, EditorHistory, duplicate } from "../src/editor.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
} from "../server/scene.mjs";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { cloneTemplate } from "../shared/templates.mjs";
import { copyVersionScene } from "../shared/versions.mjs";
import { renderSvg } from "../src/export.ts";
const frame = () => newItem("frame", 0, 0);
const input = (
  minutes = "15",
  description = "Gemeinsam Ideen sammeln.\nDanach priorisieren.",
) => ({ minutes, description });
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("agenda input preserves shared multiline instructions and treats blank fields as removal", () => {
  assert.deepEqual(agendaValues(input(" 015 ", "  Anleitung\nZwei  ")), {
    frameMinutes: 15,
    frameDescription: "  Anleitung\nZwei  ",
  });
  assert.deepEqual(agendaValues(input("", " \n ")), {
    frameMinutes: undefined,
    frameDescription: undefined,
  });
  for (const minutes of [
    "0",
    "121",
    "-1",
    "1.5",
    "1e1",
    "Infinity",
    "NaN",
    "+3",
    "9999",
  ])
    assert.throws(() => agendaValues(input(minutes)));
  assert.throws(() => agendaValues(input("1", "x".repeat(2001))));
  assert.equal(agendaValues(input("120", "x".repeat(2000))).frameMinutes, 120);
});
test("scene validation limits agenda metadata to frames and validates every field", () => {
  const f = frame();
  const valid = (i) =>
    sceneSchema.safeParse({ elements: [i], files: {} }).success;
  assert.ok(valid(f));
  assert.ok(valid({ ...f, frameMinutes: 120, frameDescription: "A" }));
  for (const patch of [
    { frameMinutes: 0 },
    { frameMinutes: 121 },
    { frameMinutes: 1.1 },
    { frameMinutes: null },
    { frameDescription: "" },
    { frameDescription: "  " },
    { frameDescription: "x".repeat(2001) },
    { frameDescription: null },
  ])
    assert.equal(valid({ ...f, ...patch }), false);
  for (const type of ["rectangle", "text", "box", "ellipse", "diamond"])
    assert.equal(
      valid({
        ...newItem(type, 0, 0),
        frameMinutes: 15,
        frameDescription: "A",
      }),
      false,
    );
});
test("agenda edits update only changed fields and preserve remote untouched planning and geometry", () => {
  const old = { ...frame(), frameMinutes: 15, frameDescription: "A" };
  const current = update(old, {
    frameMinutes: 20,
    x: 90,
    text: "Fremder Titel",
    color: "#abcdef",
  });
  const [changed] = agendaChanges([current], old, input("15", "B"));
  assert.equal(changed.frameMinutes, 20);
  assert.equal(changed.frameDescription, "B");
  assert.equal(changed.text, current.text);
  assert.equal(changed.x, 90);
  assert.equal(changed.color, current.color);
  assert.equal(changed.version, current.version + 1);
  assert.deepEqual(agendaChanges([current], old, input("15", "A")), []);
  const [removed] = agendaChanges([changed], changed, input("", ""));
  assert.equal(removed.frameMinutes, undefined);
  assert.equal(removed.frameDescription, undefined);
});
test("concurrent changes to edited planning fields reject the entire action", () => {
  const old = { ...frame(), frameMinutes: 15, frameDescription: "A" };
  for (const patch of [
    { frameMinutes: 20 },
    { frameDescription: "Remote" },
    { frameMinutes: undefined },
    { frameDescription: undefined },
  ]) {
    const current = update(old, patch),
      before = JSON.stringify(current);
    assert.throws(
      () => agendaChanges([current], old, input("30", "B")),
      /inzwischen/,
    );
    assert.equal(JSON.stringify(current), before);
  }
});
test("both lock modes reject agenda edits, removals and combined unlock bypass on client and server", () => {
  for (const lock of ["all", "position"]) {
    const f = { ...frame(), lock, frameMinutes: 15, frameDescription: "A" };
    assert.throws(() => agendaChanges([f], f, input()));
    for (const patch of [
      { frameMinutes: 20 },
      { frameDescription: "B" },
      { frameMinutes: undefined },
      { frameDescription: undefined },
      { lock: "none", frameMinutes: 20 },
    ]) {
      const next = update(f, patch);
      assert.equal(allowedChange(f, next), false);
      assert.equal(serverAllows(f, next), false);
    }
    assert.ok(serverAllows(f, update(f, { lock: "none" })));
  }
});
test("removed, changed-type and stale newly locked frames cannot be planned", () => {
  const f = frame();
  for (const items of [
    [],
    [{ ...f, isDeleted: true }],
    [{ ...f, type: "box" }],
    [{ ...f, lock: "all" }],
    [{ ...f, lock: "position" }],
  ])
    assert.throws(() => agendaChanges(items, f, input()));
});
test("agenda totals use presentation order, include only live frames and distinguish missing durations", () => {
  const a = { ...frame(), frameMinutes: 30, frameOrder: 2 },
    b = { ...frame(), frameOrder: 0 },
    c = { ...frame(), frameMinutes: 15, frameOrder: 1 };
  const summary = agendaSummary([
    a,
    { ...frame(), frameMinutes: 120, isDeleted: true },
    newItem("rectangle", 0, 0),
    b,
    c,
  ]);
  assert.deepEqual(
    summary.frames.map((f) => f.id),
    [b.id, c.id, a.id],
  );
  assert.equal(summary.totalMinutes, 45);
  assert.equal(summary.unplanned, 1);
  assert.deepEqual(agendaSummary([]), {
    frames: [],
    totalMinutes: 0,
    unplanned: 0,
  });
});
test("timer preparation uses current minutes and title without changing scene or starting a timer", () => {
  const f = { ...frame(), frameMinutes: 120, text: "Abschluss", lock: "all" },
    before = JSON.stringify(f);
  assert.deepEqual(agendaTimerPreset([f], f.id), {
    frameId: f.id,
    title: "Abschluss",
    seconds: 7200,
  });
  assert.equal(JSON.stringify(f), before);
  assert.equal(
    agendaTimerPreset([{ ...f, frameMinutes: 1 }], f.id).seconds,
    60,
  );
  for (const current of [
    undefined,
    { ...f, isDeleted: true },
    { ...f, type: "box" },
    { ...f, frameMinutes: undefined },
    { ...f, frameMinutes: 0 },
    { ...f, frameMinutes: 121 },
  ])
    assert.throws(() => agendaTimerPreset(current ? [current] : [], f.id));
});
test("planning changes and removal support joint undo redo while keeping unrelated remote edits", () => {
  const f = frame(),
    history = new EditorHistory(),
    changes = agendaChanges([f], f, input());
  history.record([f], changes);
  const current = [update(changes[0], { text: "Remote", x: 700 })];
  const undone = apply(current, history.step(current).items);
  assert.equal(undone[0].frameMinutes, undefined);
  assert.equal(undone[0].frameDescription, undefined);
  assert.equal(undone[0].text, "Remote");
  const redone = apply(undone, history.step(undone, true).items);
  assert.equal(redone[0].frameMinutes, 15);
  assert.equal(redone[0].x, 700);
  const removal = new EditorHistory(),
    removed = agendaChanges(redone, redone[0], input("", ""));
  removal.record(redone, removed);
  assert.equal(
    apply(removed, removal.step(removed).items)[0].frameDescription,
    input().description,
  );
  const conflict = history.step([
    update(redone[0], { frameMinutes: 25, frameDescription: "Remote" }),
  ]);
  assert.equal(conflict.items.length, 0);
});
test("copies clipboard templates and board versions preserve planning while static export omits it", () => {
  const f = {
      ...frame(),
      text: "Workshop",
      frameMinutes: 15,
      frameDescription: "Anleitung nur im Panel",
    },
    scene = { elements: [f], files: {} };
  const payload = parseClipboard(
    copyObjects([f], [f.id], randomUUID(), "http://localhost:8097").text,
  );
  const copies = [
    duplicate([f])[0],
    pasteObjects(payload, { x: 500, y: 500 }, { elements: [], files: {} })[0],
    cloneTemplate(scene, new Map(), randomUUID).elements[0],
    copyVersionScene(scene, new Map(), randomUUID).elements[0],
  ];
  assert.ok(
    copies.every(
      (c) =>
        c.id !== f.id &&
        c.frameMinutes === 15 &&
        c.frameDescription === f.frameDescription,
    ),
  );
  const result = renderSvg(scene, [f], new Map(), (s) => s.length * 8, false);
  assert.match(result.svg, /Workshop/);
  assert.doesNotMatch(result.svg, /Anleitung nur im Panel/);
});
