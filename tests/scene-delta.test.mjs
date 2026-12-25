import test from "node:test";
import assert from "node:assert/strict";
import { confirmScene, unsavedChanges } from "../src/scene-delta.ts";
import { merge } from "../src/model.ts";

const item = (id, version, versionNonce = 1) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  text: id,
  color: "#fff",
  index: id,
  version,
  versionNonce,
  isDeleted: false,
});

test("only objects the server has not confirmed are sent", () => {
  const stamps = new Map();
  const board = {
    elements: Array.from({ length: 2000 }, (_, n) => item(`o${n}`, 1)),
    files: {},
  };
  confirmScene(stamps, board);
  assert.deepEqual(unsavedChanges(stamps, board), []);
  // Local edit of one object and a new object.
  let local = merge(board, {
    elements: [item("o7", 2, 5), item("neu", 1)],
    files: {},
  });
  assert.deepEqual(
    unsavedChanges(stamps, local)
      .map((i) => i.id)
      .sort(),
    ["neu", "o7"],
  );
  // The save reply confirms them; a later edit during the request stays pending.
  confirmScene(stamps, { elements: [item("o7", 2, 5), item("neu", 1)] });
  local = merge(local, { elements: [item("o7", 3, 9)], files: {} });
  assert.deepEqual(
    unsavedChanges(stamps, local).map((i) => i.id),
    ["o7"],
  );
});

test("live updates and out-of-order replies never mark local edits as saved", () => {
  const stamps = new Map();
  confirmScene(stamps, { elements: [item("a", 4, 2)] });
  // An older live message arriving late does not lower the confirmed version.
  confirmScene(stamps, { elements: [item("a", 3, 1)] });
  assert.deepEqual(stamps.get("a"), [4, 2]);
  // Same version, different nonce (concurrent edit elsewhere) counts as unsaved.
  assert.deepEqual(
    unsavedChanges(stamps, { elements: [item("a", 4, 7)] }).map((i) => i.id),
    ["a"],
  );
  // Deleted objects are tombstones and are sent like any other change.
  assert.equal(
    unsavedChanges(stamps, {
      elements: [{ ...item("a", 5, 1), isDeleted: true }],
    }).length,
    1,
  );
});
