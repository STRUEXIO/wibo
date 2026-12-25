import test from "node:test";
import assert from "node:assert/strict";
import {
  captureRecovery,
  acknowledgeRecovery,
  readRecovery,
  writeRecovery,
  planRecovery,
  recoveryKey,
  recoveryLimit,
  recoveryText,
  prepareRecoveryReload,
} from "../src/local-recovery.ts";
import { newItem, update, merge } from "../src/model.ts";
import { mergeScene, sceneSchema } from "../server/scene.mjs";
const scene = (...elements) => ({ elements, files: {} });
const owner = "member-a",
  board = crypto.randomUUID(),
  now = Date.now();
function storage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
}
const copy = (before, after) =>
  captureRecovery(
    undefined,
    owner,
    board,
    scene(...(before ? [before] : [])),
    [after],
    now,
  );

test("journal captures only local changes, preserves original baseline and latest edit without mutation", () => {
  const a = newItem("rectangle", 0, 0),
    other = newItem("text", 300, 0),
    b = update(a, { text: "Erste Idee" }),
    c = update(b, { text: "Zürich\nZweite Idee" });
  const first = captureRecovery(
    undefined,
    owner,
    board,
    scene(a, other),
    [b],
    now,
  );
  const second = captureRecovery(
    first,
    owner,
    board,
    scene(b, other),
    [c],
    now,
  );
  assert.deepEqual(second.entries, [{ before: a, after: c }]);
  assert.equal(first.entries[0].after.text, "Erste Idee");
  assert.deepEqual(
    planRecovery(second, scene(a, update(other, { text: "Fremde Notiz" }))),
    [c],
  );
});
test("new objects retain a null baseline through subsequent edits and roundtrip with groups and bindings", () => {
  const a = { ...newItem("box", 10, 20), groupPath: ["outer", "inner"] },
    b = update(a, { text: "Neu" });
  const j = captureRecovery(copy(null, a), owner, board, scene(a), [b], now),
    s = storage();
  writeRecovery(s, j);
  const loaded = readRecovery(s, owner, board, now);
  assert.equal(loaded.entries[0].before, null);
  assert.deepEqual(
    planRecovery(loaded, scene()),
    sceneSchema.parse(scene(b)).elements,
  );
  assert.deepEqual(planRecovery(loaded, scene(b)), []);
  assert.deepEqual(mergeScene(scene(), scene(b)), scene(b));
});
test("successful acknowledgement removes only confirmed edits and rebases newer pending edits", () => {
  const a = newItem("rectangle", 0, 0),
    b = update(a, { text: "one" }),
    c = update(b, { text: "two" }),
    j = copy(a, c);
  const next = acknowledgeRecovery(j, scene(b), scene(c));
  assert.deepEqual(next.entries, [{ before: b, after: c }]);
  assert.deepEqual(planRecovery(next, scene(b)), [c]);
  const s = storage();
  writeRecovery(s, next);
  writeRecovery(s, acknowledgeRecovery(next, scene(c), scene(c)));
  assert.equal(readRecovery(s, owner, board), undefined);
});
test("lost successful responses and JSONB property reordering do not duplicate recovered objects", () => {
  const a = newItem("rectangle", 0, 0),
    b = update(a, { text: "Schon gespeichert" }),
    j = copy(a, b);
  const reversed = Object.fromEntries(Object.entries(b).reverse());
  assert.deepEqual(planRecovery(j, scene(reversed)), []);
  const before = Object.fromEntries(Object.entries(a).reverse());
  assert.deepEqual(planRecovery(j, scene(before)), [b]);
});
test("conflicts on any affected object reject the entire recovery, including tombstones and new-id collisions", () => {
  const a = newItem("rectangle", 0, 0),
    b = update(a, { text: "local" }),
    j = copy(a, b);
  for (const current of [
    scene(update(a, { text: "remote" })),
    scene(update(a, { isDeleted: true })),
    scene(),
  ])
    assert.throws(() => planRecovery(j, current), /inzwischen/);
  assert.throws(() => planRecovery(copy(null, b), scene(a)), /inzwischen/);
  assert.equal(j.entries[0].after.text, "local");
});
test("lock and version rules still apply to recovery while valid position-only changes remain possible", () => {
  for (const lock of ["all", "position"]) {
    const a = { ...newItem("rectangle", 0, 0), lock };
    assert.throws(
      () => planRecovery(copy(a, update(a, { text: "blocked" })), scene(a)),
      /Sperre/,
    );
  }
  const a = { ...newItem("rectangle", 0, 0), lock: "position" },
    b = update(a, { x: 100 });
  assert.deepEqual(planRecovery(copy(a, b), scene(a)), [b]);
  assert.throws(
    () => planRecovery(copy(a, { ...b, version: a.version }), scene(a)),
    /Version/,
  );
});
test("owner and board keys isolate recovery and envelopes cannot impersonate another scope", () => {
  const a = newItem("rectangle", 0, 0),
    j = copy(null, a),
    s = storage();
  writeRecovery(s, j);
  assert.equal(readRecovery(s, "member-b", board), undefined);
  assert.equal(readRecovery(s, owner, crypto.randomUUID()), undefined);
  s.setItem(
    recoveryKey(owner, board),
    JSON.stringify({ ...j, owner: "member-b" }),
  );
  assert.throws(() => readRecovery(s, owner, board), /ungültig/);
  assert.notEqual(recoveryKey("a:b", "c"), recoveryKey("a", "b:c"));
});
test("corrupt, stale, future and duplicate journals are rejected without deleting their bytes", () => {
  const a = newItem("rectangle", 0, 0),
    j = copy(null, a),
    s = storage(),
    key = recoveryKey(owner, board);
  for (const raw of [
    "{",
    JSON.stringify({ ...j, version: 2 }),
    JSON.stringify({ ...j, savedAt: now - 86400001 }),
    JSON.stringify({ ...j, savedAt: now + 60001 }),
    JSON.stringify({ ...j, entries: [...j.entries, ...j.entries] }),
    JSON.stringify({
      ...j,
      entries: [{ before: newItem("text", 0, 0), after: a }],
    }),
  ]) {
    s.setItem(key, raw);
    assert.throws(() => readRecovery(s, owner, board, now));
    assert.equal(s.getItem(key), raw);
  }
});
test("storage and size failures preserve the previous copy and propagate to the visible warning", () => {
  const a = newItem("rectangle", 0, 0),
    j = copy(null, a),
    s = storage();
  writeRecovery(s, j);
  const original = s.getItem(recoveryKey(owner, board));
  assert.throws(
    () =>
      writeRecovery(s, {
        ...j,
        entries: [
          { before: null, after: { ...a, text: "ü".repeat(recoveryLimit) } },
        ],
      }),
    /2 MB/,
  );
  assert.equal(s.getItem(recoveryKey(owner, board)), original);
  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
    removeItem() {
      throw new Error("blocked");
    },
  };
  assert.throws(() => readRecovery(blocked, owner, board), /blocked/);
  assert.throws(() => writeRecovery(blocked, j), /quota/);
  assert.throws(() => writeRecovery(blocked, { ...j, entries: [] }), /blocked/);
});
test("text rescue preserves Unicode and deleted text, excludes board credentials and file data", () => {
  const a = newItem("rectangle", 0, 0),
    b = update(a, { text: "Änderung\n😀 =SUM(A1)", isDeleted: true }),
    j = copy(a, b);
  const text = recoveryText(j);
  assert.match(text, /Änderung\n😀 =SUM\(A1\)/);
  assert.match(text, /lokal gelöscht/);
  assert.ok(!text.includes(owner));
  assert.ok(!text.includes(board));
});

test("valid deletion, nested groups and connector references survive recovery without remapping", () => {
  const a = { ...newItem("box", 10, 20), groupPath: ["outer", "inner"] };
  const b = {
    ...newItem("arrow", 300, 100),
    startBinding: { id: a.id, side: "right" },
  };
  const deleted = update(a, { isDeleted: true });
  const j = captureRecovery(
      undefined,
      owner,
      board,
      scene(a),
      [deleted, b],
      now,
    ),
    s = storage();
  writeRecovery(s, j);
  const changes = planRecovery(readRecovery(s, owner, board, now), scene(a));
  const result = mergeScene(scene(a), scene(...changes));
  assert.equal(result.elements.find((i) => i.id === a.id).isDeleted, true);
  assert.deepEqual(
    result.elements.find((i) => i.id === b.id).startBinding,
    b.startBinding,
  );
  assert.deepEqual(
    result.elements.find((i) => i.id === a.id).groupPath,
    a.groupPath,
  );
});

test("recovery cannot exceed the shared board capacity and cannot smuggle envelope data", () => {
  const a = newItem("rectangle", 0, 0),
    j = copy(null, a),
    current = scene(
      ...Array.from({ length: 10000 }, (_, n) => ({
        ...a,
        id: "existing-" + n,
      })),
    );
  assert.throws(() => planRecovery(j, current), /Boardgrenzen/);
  const s = storage();
  s.setItem(
    recoveryKey(owner, board),
    JSON.stringify({
      ...j,
      token: "not retained",
      entries: [{ before: null, after: { ...a, password: "not retained" } }],
    }),
  );
  const loaded = readRecovery(s, owner, board, now);
  assert.equal(loaded.token, undefined);
  assert.equal(loaded.entries[0].after.password, undefined);
});

test("explicit recovery reload verifies roundtrip and refuses other drafts, active writes and stale copies", () => {
  const a = newItem("rectangle", 0, 0),
    b = update(a, { text: "Gerettet" }),
    j = copy(a, b),
    s = storage();
  const state = {
    dirty: true,
    saving: false,
    busy: false,
    commentDrafts: false,
    drafts: [],
  };
  prepareRecoveryReload(s, j, scene(b), state);
  assert.equal(readRecovery(s, owner, board).entries[0].after.text, "Gerettet");
  for (const patch of [
    { saving: true },
    { busy: true },
    { commentDrafts: true },
    { drafts: ["TextEditor"] },
    { dirty: false },
  ])
    assert.throws(() =>
      prepareRecoveryReload(s, j, scene(b), { ...state, ...patch }),
    );
  assert.throws(
    () =>
      prepareRecoveryReload(s, j, scene(update(b, { text: "Fremd" })), state),
    /passt nicht/,
  );
  const missing = update(a, { text: "Nicht geschrieben" });
  assert.throws(
    () =>
      prepareRecoveryReload(
        { ...s, setItem() {} },
        copy(a, missing),
        scene(missing),
        state,
      ),
    /vollständig geprüft/,
  );
  const corrupt = {
    ...s,
    getItem() {
      return "{";
    },
  };
  assert.throws(() => prepareRecoveryReload(corrupt, j, scene(b), state));
});
