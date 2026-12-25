import test from "node:test";
import assert from "node:assert/strict";
import { mergeScene, sceneChanges, sceneSchema } from "../server/scene.mjs";
import { merge } from "../src/model.ts";
const item = (id, version = 1, patch = {}) => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 200,
  height: 160,
  text: id,
  color: "#fff0ab",
  version,
  versionNonce: 100,
  isDeleted: false,
  index: id,
  ...patch,
});
const scene = (...elements) => sceneSchema.parse({ elements, files: {} });
function commit(current, incoming) {
  const saved = mergeScene(current, incoming);
  const changes = sceneChanges(current, saved);
  assert.deepEqual(merge(current, JSON.parse(JSON.stringify(changes))), saved);
  return { saved, changes };
}
test("a single edit broadcasts one object and preserves the full board for GET/PUT", () => {
  const current = scene(
    ...Array.from({ length: 1000 }, (_, n) => item(`shape-${n}`)),
  );
  const { saved, changes } = commit(
    current,
    scene(item("shape-7", 2, { text: "Neu · 😀" })),
  );
  assert.equal(saved.elements.length, 1000);
  assert.deepEqual(
    changes.elements.map((item) => item.id),
    ["shape-7"],
  );
  assert.ok(
    JSON.stringify(changes).length < JSON.stringify(saved).length / 100,
  );
});
test("unchanged, stale and equal losing versions produce no live payload", () => {
  const current = scene(item("a", 3, { versionNonce: 50 }));
  for (const incoming of [
    scene(),
    scene(...structuredClone(current.elements)),
    scene(item("a", 2)),
    scene(item("a", 3, { versionNonce: 70 })),
  ])
    assert.equal(commit(current, incoming).changes.elements.length, 0);
});
test("new objects, tombstones and explicit undo restoration all propagate", () => {
  const initial = scene(item("a"));
  const created = commit(initial, scene(item("b"))).saved;
  const removed = commit(created, scene(item("a", 2, { isDeleted: true })));
  assert.equal(removed.changes.elements[0].isDeleted, true);
  const restored = commit(removed.saved, scene(item("a", 3)));
  assert.equal(restored.changes.elements[0].isDeleted, false);
  assert.equal(restored.saved.elements.length, 2);
});
test("group, layer, lock and connection updates remain complete object snapshots", () => {
  const current = scene(
    item("a"),
    item("b"),
    item("c", 1, {
      type: "arrow",
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    }),
  );
  const { changes } = commit(
    current,
    scene(
      item("a", 2, { groupPath: ["outer", "inner"], lock: "all", z: 20 }),
      item("c", 2, {
        type: "arrow",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        startBinding: { id: "b", side: "right" },
      }),
    ),
  );
  assert.equal(changes.elements.length, 2);
  assert.deepEqual(changes.elements.find((i) => i.id === "a").groupPath, [
    "outer",
    "inner",
  ]);
  assert.equal(changes.elements.find((i) => i.id === "c").startBinding.id, "b");
});
test("reordered, repeated and equal-version competing events converge in the actual client merge", () => {
  const initial = scene(item("a"), item("b"));
  let current = initial;
  const events = [];
  for (const input of [
    scene(item("a", 2, { versionNonce: 90 })),
    scene(item("b", 2)),
    scene(item("a", 2, { versionNonce: 20 })),
    scene(item("a", 3, { isDeleted: true })),
  ]) {
    const result = commit(current, input);
    current = result.saved;
    events.push(result.changes);
  }
  for (const order of [
    events,
    [...events].reverse(),
    [events[2], events[0], events[3], events[1], events[3]],
  ]) {
    let received = initial;
    for (const event of order)
      received = merge(received, structuredClone(event));
    assert.deepEqual(received, current);
  }
});
test("a reconnect snapshot fills missed objects and tolerates delayed live events", () => {
  const initial = scene(item("a"));
  const first = commit(initial, scene(item("b")));
  const second = commit(first.saved, scene(item("a", 2)));
  let received = merge(initial, second.changes);
  assert.equal(received.elements.length, 1);
  received = merge(received, JSON.parse(JSON.stringify(second.saved)));
  received = merge(received, first.changes);
  assert.deepEqual(received, second.saved);
});
test("a full stale submission only broadcasts accepted winners, never rejected input", () => {
  const current = scene(item("a", 4), item("b", 3));
  const incoming = scene(item("a", 1), item("b", 4), item("b", 2), item("c"));
  const { changes } = commit(current, incoming);
  assert.deepEqual(
    changes.elements.map((item) => item.id),
    ["b", "c"],
  );
  assert.equal(changes.elements[0].version, 4);
});
test("locked invalid writes fail before a broadcast delta is produced", () => {
  for (const lock of ["all", "position"]) {
    const current = scene(item("a", 1, { lock }));
    assert.throws(
      () => commit(current, scene(item("a", 2, { lock, text: "Forbidden" }))),
      { status: 409 },
    );
    const unlocked = commit(current, scene(item("a", 2, { lock: "none" })));
    assert.equal(unlocked.changes.elements[0].lock, "none");
  }
});
