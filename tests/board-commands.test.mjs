import test from "node:test";
import assert from "node:assert/strict";
import { newItem } from "../src/model.ts";
import { group } from "../src/editor.ts";
import {
  boardCommands,
  findCommands,
  stepCommand,
} from "../src/board-commands.ts";
const note = () => newItem("rectangle", 20, 80);
const context = (
  items = [],
  selected = items.map((i) => i.id),
  extra = {},
) => ({ items, selected, writable: true, undo: false, redo: false, ...extra });
const byId = (c, id) => boardCommands(c).find((command) => command.id === id);
const enabled = (c, id) => !byId(c, id).disabledReason;

test("arrangement commands distinguish movable locks, stack locks and independent groups", () => {
  const a = { ...note(), lock: "position" },
    b = { ...note(), x: 300 },
    c = { ...note(), x: 600 };
  const ctx = context([a, b, c]);
  for (const id of [
    "layout:right",
    "layout:bottom",
    "layout:horizontal",
    "layout:vertical",
  ])
    assert.ok(enabled(ctx, id), id);
  assert.equal(enabled(ctx, "stack:front"), false);
  const grouped = group([b, c]);
  assert.equal(enabled(context(grouped), "layout:right"), false);
  assert.equal(enabled(context([a, ...grouped]), "layout:horizontal"), false);
  const locked = [...grouped, { ...a, lock: "all" }];
  assert.equal(enabled(context(locked), "layout:bottom"), false);
  for (const id of ["layout:right", "stack:back"])
    assert.equal(
      enabled(context([a, b, c], undefined, { writable: false }), id),
      false,
    );
  const command = findCommands(boardCommands(ctx), "rechtsbündig ausrichten");
  assert.deepEqual(
    command.map((c) => c.id),
    ["layout:right"],
  );
});

test("read-only users retain navigation and existing links but cannot launch mutations or drawing", () => {
  const item = { ...note(), link: "https://example.org/", lock: "all" };
  const ctx = context([item], [item.id], {
    writable: false,
    undo: true,
    redo: true,
  });
  for (const id of [
    "search",
    "fit",
    "focus",
    "layers",
    "files",
    "export",
    "comments",
    "tool:select",
    "tool:hand",
    "link",
  ])
    assert.ok(enabled(ctx, id), id);
  for (const id of [
    "undo",
    "redo",
    "duplicate",
    "group",
    "ungroup",
    "replace",
    "text",
    "fit-text",
    "lock-all",
    "lock-position",
    "unlock",
    "notes",
    "tool:pen",
    "tool:note",
    "tool:eraser",
  ])
    assert.ok(!enabled(ctx, id), id);
  assert.ok(
    !enabled(
      context([{ ...item, link: undefined }], [item.id], { writable: false }),
      "link",
    ),
  );
});
test("missing and deleted selections disable object actions without disabling board navigation", () => {
  const item = { ...note(), isDeleted: true };
  const ctx = context([item]);
  for (const id of [
    "focus",
    "text",
    "duplicate",
    "group",
    "ungroup",
    "grid",
    "fit-text",
    "link",
    "unlock",
  ])
    assert.ok(!enabled(ctx, id), id);
  assert.ok(enabled(ctx, "search"));
  assert.ok(enabled(ctx, "replace"));
  assert.equal(
    new Set(boardCommands(ctx).map((c) => c.id)).size,
    boardCommands(ctx).length,
  );
});
test("both locks protect edits while unlock and opening a saved link stay available", () => {
  for (const lock of ["all", "position"]) {
    const item = { ...note(), lock, link: "https://example.org/" },
      ctx = context([item]);
    for (const id of ["text", "duplicate", "fit-text"])
      assert.ok(!enabled(ctx, id), id);
    for (const id of ["unlock", "lock-all", "lock-position", "link", "focus"])
      assert.ok(enabled(ctx, id), id);
    assert.ok(!enabled(context([{ ...item, link: undefined }]), "link"));
  }
});
test("duplicate and grid eligibility include implicit locked frame contents", () => {
  const frame = { ...newItem("frame", 0, 0), width: 400, height: 400 },
    child = { ...note(), lock: "all" },
    other = newItem("rectangle", 600, 0);
  let ctx = context([frame, child, other], [frame.id, other.id]);
  assert.ok(!enabled(ctx, "duplicate"));
  assert.ok(!enabled(ctx, "grid"));
  ctx = context(
    [frame, { ...child, lock: "position" }, other],
    [frame.id, other.id],
  );
  assert.ok(!enabled(ctx, "duplicate"));
  assert.ok(enabled(ctx, "grid"));
});
test("grouped peers constrain group edits, nesting depth, and independent grid units", () => {
  const a = { ...note(), groupPath: ["g"] },
    b = { ...note(), groupPath: ["g"], lock: "all" };
  assert.ok(!enabled(context([a, b], [a.id]), "ungroup"));
  assert.ok(!enabled(context([a, { ...b, lock: "none" }]), "grid"));
  const deep = {
      ...a,
      groupPath: Array.from({ length: 16 }, (_, n) => `g${n}`),
    },
    free = note();
  assert.ok(!enabled(context([deep, free]), "group"));
  assert.ok(enabled(context([note(), note()]), "group"));
});
test("history, presentation and text actions follow current scene capabilities", () => {
  assert.ok(!enabled(context(), "undo"));
  assert.ok(enabled(context([], [], { undo: true }), "undo"));
  assert.ok(!enabled(context([], [], { undo: true }), "redo"));
  assert.ok(enabled(context([], [], { redo: true }), "redo"));
  const frame = newItem("frame", 0, 0);
  assert.ok(enabled(context([frame]), "present"));
  assert.ok(!enabled(context([{ ...frame, isDeleted: true }]), "present"));
  const pen = { ...note(), type: "pen" };
  assert.ok(!enabled(context([pen]), "text"));
  assert.ok(!enabled(context([pen]), "fit-text"));
  const arrow = { ...note(), type: "arrow" };
  assert.ok(enabled(context([arrow]), "text"));
  assert.ok(!enabled(context([arrow]), "fit-text"));
});
test("command search matches multiple words, accents and synonyms but never executes or mutates", () => {
  const ctx = context(),
    commands = boardCommands(ctx),
    before = JSON.stringify(commands);
  assert.equal(findCommands(commands, " RUCKGANGIG ")[0].id, "undo");
  assert.equal(findCommands(commands, "raster anordnen")[0].id, "grid");
  assert.equal(findCommands(commands, "stift")[0].id, "tool:pen");
  assert.equal(findCommands(commands, "bearbeiten ersetzen")[0].id, "replace");
  assert.deepEqual(findCommands(commands, "unbekannteaktion"), []);
  assert.equal(findCommands(commands, "").length, commands.length);
  assert.equal(JSON.stringify(commands), before);
  const locked = boardCommands(context([{ ...note(), lock: "all" }]));
  const exact = findCommands(locked, "  Text   bearbeiten ");
  assert.deepEqual(
    exact.map((c) => c.id),
    ["text"],
  );
  assert.ok(exact[0].disabledReason);
  assert.equal(stepCommand(exact, undefined, 1), undefined);
});
test("keyboard navigation wraps and skips unavailable actions, including live invalidation", () => {
  const commands = [
    { id: "a" },
    { id: "b", disabledReason: "gesperrt" },
    { id: "c" },
  ];
  assert.equal(stepCommand(commands, undefined, 1), "a");
  assert.equal(stepCommand(commands, undefined, -1), "c");
  assert.equal(stepCommand(commands, "a", 1), "c");
  assert.equal(stepCommand(commands, "c", 1), "a");
  assert.equal(stepCommand(commands, "a", -1), "c");
  assert.equal(stepCommand(commands, "b", 1), "a");
  assert.equal(
    stepCommand([{ id: "a", disabledReason: "weg" }], "a", 1),
    undefined,
  );
  assert.equal(stepCommand([], undefined, -1), undefined);
});
