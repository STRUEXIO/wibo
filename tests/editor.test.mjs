import test from "node:test";
import assert from "node:assert/strict";
import {
  EditorHistory,
  group,
  ungroup,
  expandGroups,
  allowedChange,
  align,
  inBox,
  selectionBox,
} from "../src/editor.ts";
import { newItem, update, merge } from "../src/model.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
} from "../server/scene.mjs";
const item = (x = 0, y = 0) => newItem("rectangle", x, y);
test("create, delete and redo work after server defaults were applied", () => {
  const a = item(),
    h = new EditorHistory();
  h.record([], [a]);
  const normalized = sceneSchema.parse({ elements: [a] }).elements;
  const undone = h.step(normalized);
  assert.equal(undone.items[0].isDeleted, true);
  assert.equal(h.step(undone.items, true).items[0].isDeleted, false);
});
test("undo preserves remote changes to unrelated fields and rejects same-field conflicts", () => {
  const a = item(),
    b = update(a, { x: 80 }),
    h = new EditorHistory();
  h.record([a], [b]);
  const remote = update(b, { text: "Remote" }),
    undo = h.step([remote]);
  assert.equal(undo.items[0].x, 0);
  assert.equal(undo.items[0].text, "Remote");
  h.record([a], [b]);
  assert.equal(h.step([update(b, { x: 99 })]).conflicts, 1);
});
test("one transaction undoes a multiple-object movement and redo restores it", () => {
  const a = item(),
    b = item(300),
    next = [update(a, { x: 50 }), update(b, { x: 350 })],
    h = new EditorHistory();
  h.record([a, b], next);
  const undone = h.step(next);
  assert.deepEqual(
    undone.items.map((i) => i.x),
    [0, 300],
  );
  assert.deepEqual(
    h.step(undone.items, true).items.map((i) => i.x),
    [50, 350],
  );
});
test("nested groups retain their children when outer group is removed", () => {
  const children = group([item(), item(200)]),
    nested = group([...children, item(400)]);
  assert.equal(expandGroups(nested, [nested[0].id]).length, 3);
  const result = ungroup(nested);
  assert.deepEqual(result[0].groupPath, children[0].groupPath);
  assert.equal(result[2].groupPath.length, 0);
  const h = new EditorHistory();
  h.record(children, nested.slice(0, 2));
  assert.deepEqual(
    h.step(JSON.parse(JSON.stringify(nested))).items[0].groupPath,
    children[0].groupPath,
  );
});
test("stack order uses explicit z values", () => {
  const a = { ...item(), z: 3 },
    b = { ...item(), z: -1 };
  assert.deepEqual(
    merge(
      { elements: [a], files: {} },
      { elements: [b], files: {} },
    ).elements.map((i) => i.id),
    [b.id, a.id],
  );
});
test("client and server enforce both lock modes including unlock-only transitions", () => {
  for (const lock of ["all", "position"]) {
    const a = { ...item(), lock };
    for (const patch of [
      { text: "X" },
      { width: 999 },
      { isDeleted: true },
      { groupPath: ["group"] },
      { z: 10 },
      { lock: "none", text: "X" },
    ]) {
      assert.equal(allowedChange(a, update(a, patch)), false);
      assert.equal(serverAllows(a, update(a, patch)), false);
    }
    assert.equal(serverAllows(a, update(a, { lock: "none" })), true);
    assert.equal(allowedChange(a, update(a, { x: 10 })), lock === "position");
    assert.equal(serverAllows(a, update(a, { x: 10 })), lock === "position");
  }
});
test("undo cannot modify a remotely locked element", () => {
  const a = item(),
    b = update(a, { text: "B" }),
    h = new EditorHistory();
  h.record([a], [b]);
  assert.equal(h.step([update(b, { lock: "all" })]).items.length, 0);
});
test("selection works in either drag direction and alignment preserves dimensions", () => {
  const a = item(10, 20),
    b = item(300, 40),
    box = selectionBox({ x: 600, y: 300 }, { x: 0, y: 0 });
  assert.ok(inBox(a, box));
  assert.ok(inBox(b, box));
  assert.deepEqual(
    align([a, b], "left").map((i) => [i.x, i.width]),
    [
      [10, 200],
      [10, 200],
    ],
  );
});
