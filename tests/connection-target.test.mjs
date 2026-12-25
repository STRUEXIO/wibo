import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke, anchor, endpoints } from "../src/geometry.ts";
import {
  connectionDraft,
  connectionValues,
  connectionChanges,
  connectionTargets,
  connectionTargetLabel,
} from "../src/connection-edit.ts";
import { EditorHistory } from "../src/editor.ts";
import { sceneSchema, allowedChange } from "../server/scene.mjs";
function fixture() {
  const a = {
    ...newItem("box", 0, 0),
    text: "Planung Köln",
    width: 100,
    height: 80,
  };
  const b = {
    ...newItem("rectangle", 400, 100),
    text: "Umsetzung",
    width: 100,
    height: 80,
  };
  const c = {
    ...newItem("ellipse", 800, 200),
    text: "Abschluss",
    width: 100,
    height: 80,
  };
  const line = makeStroke(
    "arrow",
    [
      { x: 100, y: 40 },
      { x: 400, y: 140 },
    ],
    [],
  );
  const scene = [a, b, c, line];
  const draft = connectionDraft(scene, line),
    values = connectionValues(draft);
  return { a, b, c, line, scene, draft, values };
}
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;

test("both free endpoints bind to explicit target sides with current coordinates and unchanged style", () => {
  const f = fixture(),
    original = structuredClone(f.scene);
  f.values.attach = [
    { id: f.a.id, side: "top" },
    { id: f.b.id, side: "bottom" },
  ];
  f.values.routing = "orthogonal";
  const [next] = connectionChanges(f.scene, f.draft, f.values);
  assert.deepEqual(endpoints(next, f.scene), [
    anchor(f.a, "top"),
    anchor(f.b, "bottom"),
  ]);
  assert.deepEqual([next.startBinding, next.endBinding], f.values.attach);
  assert.equal(next.id, f.line.id);
  assert.equal(next.stroke, f.line.stroke);
  assert.equal(next.routing, "orthogonal");
  assert.deepEqual(f.scene, original);
  assert.doesNotThrow(() => sceneSchema.parse({ elements: [next] }));
});

test("target or side replacement retains the other current endpoint and unrelated live style", () => {
  const f = fixture();
  f.line.startBinding = { id: f.a.id, side: "right" };
  f.line.endBinding = { id: f.b.id, side: "left" };
  const draft = connectionDraft(f.scene, f.line),
    values = connectionValues(draft);
  values.attach = [{ id: f.c.id, side: "bottom" }, null];
  const latest = f.scene.map((i) =>
    i.id === f.b.id
      ? { ...i, y: 250 }
      : i.id === f.line.id
        ? { ...i, stroke: "#ff0000" }
        : i,
  );
  const [next] = connectionChanges(latest, draft, values);
  assert.deepEqual(next.startBinding, values.attach[0]);
  assert.deepEqual(next.endBinding, f.line.endBinding);
  assert.deepEqual(endpoints(next, latest)[1], anchor(latest[1], "left"));
  assert.equal(next.stroke, "#ff0000");
  values.attach = [{ id: f.a.id, side: "left" }, null];
  assert.deepEqual(
    connectionChanges(f.scene, draft, values)[0].startBinding,
    values.attach[0],
  );
});

test("newly selected target moves use its current anchor; locked targets are valid and untouched", () => {
  const f = fixture();
  f.values.attach = [{ id: f.c.id, side: "left" }, null];
  for (const lock of ["all", "position"]) {
    const latest = f.scene.map((i) =>
      i.id === f.c.id ? { ...i, x: 950, lock } : i,
    );
    const before = structuredClone(latest);
    const [next] = connectionChanges(latest, f.draft, f.values);
    assert.deepEqual(endpoints(next, latest)[0], anchor(latest[2], "left"));
    assert.deepEqual(latest, before);
  }
});

test("source endpoint, old anchor movement and rebinding changes conflict atomically", () => {
  const f = fixture();
  f.values.attach = [{ id: f.b.id, side: "top" }, null];
  assert.throws(
    () =>
      connectionChanges(
        f.scene.map((i) => (i.id === f.line.id ? { ...i, x: i.x + 5 } : i)),
        f.draft,
        f.values,
      ),
    /inzwischen/,
  );
  assert.throws(
    () =>
      connectionChanges(
        f.scene.map((i) =>
          i.id === f.line.id
            ? { ...i, startBinding: { id: f.a.id, side: "left" } }
            : i,
        ),
        f.draft,
        f.values,
      ),
    /inzwischen/,
  );
  f.line.startBinding = { id: f.a.id, side: "right" };
  const draft = connectionDraft(f.scene, f.line),
    values = connectionValues(draft);
  values.attach = [{ id: f.c.id, side: "top" }, null];
  assert.throws(
    () =>
      connectionChanges(
        f.scene.map((i) => (i.id === f.a.id ? { ...i, y: 30 } : i)),
        draft,
        values,
      ),
    /inzwischen/,
  );
});

test("deleted, missing or ineligible targets and invalid sides are rejected", () => {
  const f = fixture();
  for (const id of ["missing", f.line.id]) {
    f.values.attach = [{ id, side: "left" }, null];
    assert.throws(
      () => connectionChanges(f.scene, f.draft, f.values),
      /nicht mehr verfügbar/,
    );
  }
  f.values.attach = [{ id: f.c.id, side: "left" }, null];
  for (const patch of [
    { isDeleted: true },
    { type: "frame" },
    { type: "pen" },
    { type: "line" },
  ])
    assert.throws(
      () =>
        connectionChanges(
          f.scene.map((i) => (i.id === f.c.id ? { ...i, ...patch } : i)),
          f.draft,
          f.values,
        ),
      /nicht mehr verfügbar/,
    );
  f.values.attach = [{ id: f.c.id, side: "middle" }, null];
  assert.throws(
    () => connectionChanges(f.scene, f.draft, f.values),
    /nicht mehr verfügbar/,
  );
});

test("same binding is a no-op and does not overwrite an untouched received binding", () => {
  const f = fixture();
  f.line.startBinding = { id: f.a.id, side: "right" };
  const draft = connectionDraft(f.scene, f.line),
    values = connectionValues(draft);
  values.attach = [{ ...f.line.startBinding }, null];
  assert.deepEqual(connectionChanges(f.scene, draft, values), []);
  values.routing = "orthogonal";
  const latest = f.scene.map((i) =>
    i.id === f.line.id
      ? { ...i, startBinding: { id: f.c.id, side: "top" } }
      : i,
  );
  assert.deepEqual(connectionChanges(latest, draft, values)[0].startBinding, {
    id: f.c.id,
    side: "top",
  });
});

test("rebinding combines with other-end detachment and reversal in one action", () => {
  const f = fixture();
  f.line.endBinding = { id: f.b.id, side: "left" };
  const draft = connectionDraft(f.scene, f.line),
    values = connectionValues(draft);
  values.attach = [{ id: f.c.id, side: "right" }, null];
  values.detach[1] = true;
  values.points[1] = { x: 300, y: 500 };
  values.reverse = true;
  const [next] = connectionChanges(f.scene, draft, values);
  assert.equal(next.startBinding, null);
  assert.deepEqual(next.endBinding, values.attach[0]);
  assert.deepEqual(endpoints(next, f.scene), [
    { x: 300, y: 500 },
    anchor(f.c, "right"),
  ]);
  values.detach[0] = true;
  assert.throws(() => connectionChanges(f.scene, draft, values), /entweder/);
});

test("locks and geometry boundaries apply to target selection; hidden free-coordinate drafts are ignored", () => {
  const f = fixture();
  f.values.attach = [{ id: f.c.id, side: "right" }, null];
  for (const lock of ["all", "position"]) {
    const current = { ...f.line, lock };
    assert.throws(
      () =>
        connectionChanges(
          f.scene.map((i) => (i.id === f.line.id ? current : i)),
          f.draft,
          f.values,
        ),
      /gesperrt/,
    );
    assert.equal(
      allowedChange(current, { ...current, startBinding: f.values.attach[0] }),
      false,
    );
  }
  assert.throws(
    () =>
      connectionChanges(
        f.scene.map((i) => (i.id === f.c.id ? { ...i, x: 20000 } : i)),
        f.draft,
        f.values,
      ),
    /zu groß/,
  );
  f.values.points[0] = { x: NaN, y: Infinity };
  assert.equal(connectionChanges(f.scene, f.draft, f.values).length, 1);
});

test("a rebind undoes and redoes as one command while preserving unrelated live stroke", () => {
  const f = fixture();
  f.values.attach = [
    { id: f.a.id, side: "right" },
    { id: f.c.id, side: "left" },
  ];
  const changes = connectionChanges(f.scene, f.draft, f.values),
    history = new EditorHistory();
  history.record(f.scene, changes);
  let next = apply(f.scene, changes);
  next = apply(next, [
    update(
      next.find((i) => i.id === f.line.id),
      { stroke: "#123456" },
    ),
  ]);
  const restored = apply(next, history.step(next).items);
  assert.equal(
    restored.find((i) => i.id === f.line.id).startBinding ?? null,
    null,
  );
  const redone = apply(restored, history.step(restored, true).items).find(
    (i) => i.id === f.line.id,
  );
  assert.deepEqual(redone.startBinding, f.values.attach[0]);
  assert.deepEqual(redone.endBinding, f.values.attach[1]);
  assert.equal(redone.stroke, "#123456");
});

test("target search covers full text and type, excludes ineligible objects and retains chosen target beyond its page", () => {
  const f = fixture();
  const many = Array.from({ length: 120 }, (_, n) => ({
    ...newItem("rectangle", n * 20, 0),
    text: `Aufgabe ${n}`,
  }));
  const all = [
    ...many,
    ...f.scene,
    { ...newItem("box", 0, 0), isDeleted: true },
    { ...newItem("frame", 0, 0) },
    { ...newItem("pen", 0, 0) },
  ];
  const result = connectionTargets(all, "", f.c.id);
  assert.equal(result.count, 123);
  assert.equal(result.options.length, 81);
  assert.equal(result.selected.id, f.c.id);
  assert.equal(result.options[0].id, f.c.id);
  assert.deepEqual(
    connectionTargets(all, "KÖLN rechteck").options.map((i) => i.id),
    [f.a.id],
  );
  assert.equal(connectionTargets(all, "nichts", f.a.id).options[0].id, f.a.id);
  assert.equal(
    connectionTargets(all, "Aufgabe 119").options[0].id,
    many[119].id,
  );
  assert.match(connectionTargetLabel(f.a), /Planung Köln · Rechteck \(0, 0\)/);
});
