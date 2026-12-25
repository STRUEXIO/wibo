import test from "node:test";
import assert from "node:assert/strict";
import { boardExitBlockers, pendingTextEdit } from "../src/board-exit.ts";
const idle = {
  files: false,
  comments: false,
  text: false,
  operation: false,
  dirty: false,
  saving: false,
};
test("confirmed board and unchanged text allow leaving without a warning", () => {
  assert.deepEqual(boardExitBlockers(idle), []);
  assert.equal(pendingTextEdit(undefined, true), false);
  assert.equal(
    pendingTextEdit({ text: "Idee", originalText: "Idee" }, false),
    false,
  );
});
test("unsaved text including deletion whitespace and pending height changes is protected", () => {
  for (const [text, originalText, fit] of [
    ["Neu", "Alt", false],
    ["", "Alt", false],
    ["Idee ", "Idee", false],
    ["Idee", "Idee", true],
  ]) {
    const state = {
      ...idle,
      text: pendingTextEdit({ text, originalText }, fit),
    };
    assert.equal(boardExitBlockers(state)[0].kind, "text");
  }
});
test("pending edits and in-flight save both block even when the other flag is clear", () => {
  for (const state of [
    { dirty: true, saving: false },
    { dirty: false, saving: true },
    { dirty: true, saving: true },
  ])
    assert.deepEqual(
      boardExitBlockers({ ...idle, ...state }).map((b) => b.kind),
      ["save"],
    );
});
test("finishing one operation does not hide unrelated blockers", () => {
  const state = {
    ...idle,
    files: true,
    comments: true,
    text: true,
    operation: true,
    dirty: true,
  };
  assert.deepEqual(
    boardExitBlockers(state).map((b) => b.kind),
    ["files", "comments", "text", "operation", "save"],
  );
  state.files = false;
  assert.deepEqual(
    boardExitBlockers(state).map((b) => b.kind),
    ["comments", "text", "operation", "save"],
  );
  state.text = false;
  assert.ok(!boardExitBlockers(state).some((b) => b.kind === "text"));
  assert.ok(boardExitBlockers(state).some((b) => b.kind === "save"));
});
