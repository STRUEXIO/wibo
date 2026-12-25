import test from "node:test";
import assert from "node:assert/strict";
import { update } from "../src/model.ts";
import { duplicate } from "../src/editor.ts";
import {
  hiddenMindmapIds,
  collapsedCount,
  mindmapOutline,
  mindmapFromOutline,
  addTopic,
  arrangeMindmaps,
  layoutMindmap,
  newMindmap,
  subtree,
  withMindmapSubtrees,
  MINDMAP_GAP_X,
} from "../src/mindmap.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { cloneTemplate } from "../shared/templates.mjs";

const apply = (scene, changes) => {
  const map = new Map(scene.map((i) => [i.id, i]));
  for (const c of changes) map.set(c.id, c);
  return [...map.values()];
};
const add = (scene, target, mode) => {
  const { node, changes } = addTopic(scene, target, mode);
  const next = apply(scene, arrangeMindmaps(scene, changes));
  return { scene: next, node: next.find((i) => i.id === node.id) };
};
const get = (scene, id) => scene.find((i) => i.id === id);
const valid = (scene) =>
  sceneSchema.safeParse({ elements: scene, files: {} }).success;

function sample() {
  const root = { ...newMindmap({ x: 0, y: 0 }), index: "0" };
  let scene = [root];
  const a = add(scene, root, "child");
  scene = a.scene;
  const b = add(scene, root, "child");
  scene = b.scene;
  const a1 = add(scene, get(scene, a.node.id), "child");
  scene = a1.scene;
  const a2 = add(scene, get(scene, a1.node.id), "sibling");
  scene = a2.scene;
  return {
    root,
    scene,
    a: a.node.id,
    b: b.node.id,
    a1: a1.node.id,
    a2: a2.node.id,
  };
}

test("topics are added on balanced sides with connecting lines", () => {
  const { root, scene, a, b, a1, a2 } = sample();
  assert.ok(valid(scene));
  assert.equal(get(scene, a).mindmapSide, "right");
  assert.equal(get(scene, b).mindmapSide, "left");
  const r = get(scene, root.id);
  assert.equal(get(scene, a).x, r.x + r.width + MINDMAP_GAP_X);
  assert.equal(get(scene, b).x + get(scene, b).width, r.x - MINDMAP_GAP_X);
  // a1 and a2 to the right of a, a2 below a1, centered around a.
  const A = get(scene, a),
    A1 = get(scene, a1),
    A2 = get(scene, a2);
  assert.equal(A1.x, A.x + A.width + MINDMAP_GAP_X);
  assert.ok(A2.y > A1.y);
  const mid = (A1.y + A2.y + A2.height) / 2;
  assert.ok(Math.abs(mid - (A.y + A.height / 2)) < 1);
  const lines = scene.filter((i) => i.mindmapEdge);
  assert.equal(lines.length, 4);
  assert.ok(
    lines.some(
      (l) =>
        l.startBinding.id === a &&
        l.endBinding.id === a1 &&
        l.routing === "orthogonal",
    ),
  );
});

test("siblings can be inserted between existing topics", () => {
  let { scene, a1, a2 } = sample();
  const between = add(scene, get(scene, a1), "sibling");
  scene = between.scene;
  const order = [a1, between.node.id, a2].map((id) => get(scene, id).y);
  assert.deepEqual(
    [...order].sort((x, y) => x - y),
    order,
  );
  assert.throws(
    () =>
      addTopic(
        scene,
        scene.find((i) => i.mindmapRoot),
        "sibling",
      ),
    /zentrale Thema/,
  );
});

test("deleting a topic removes its branch and lines and closes the gap", () => {
  const { scene, a, a1, a2, b, root } = sample();
  const changes = arrangeMindmaps(scene, [
    update(get(scene, a), { isDeleted: true }),
  ]);
  const next = apply(scene, changes);
  for (const id of [a, a1, a2]) assert.equal(get(next, id).isDeleted, true);
  assert.equal(get(next, b).isDeleted, false);
  assert.equal(next.filter((i) => i.mindmapEdge && !i.isDeleted).length, 1);
  assert.equal(subtree(next, root.id).length, 2);
});

test("growing a topic re-lays out its tree; dragging takes the branch along", () => {
  const { scene, a, a1, a2 } = sample();
  const before = get(scene, a2).y;
  const next = apply(
    scene,
    arrangeMindmaps(scene, [update(get(scene, a1), { height: 200 })]),
  );
  assert.ok(get(next, a2).y > before);
  const moving = withMindmapSubtrees(scene, [get(scene, a)]).map((i) => i.id);
  assert.deepEqual(moving.sort(), [a, a1, a2].sort());
});

test("a first-level topic dropped on the other side switches sides", () => {
  const { scene, a, root } = sample();
  const r = get(scene, root.id);
  const dropped = update(get(scene, a), { x: r.x - 400 });
  const next = apply(scene, arrangeMindmaps(scene, [dropped]));
  const A = get(next, a);
  assert.equal(A.mindmapSide, "left");
  assert.equal(A.x + A.width, r.x - MINDMAP_GAP_X);
});

test("layout is stable", () => {
  const { scene, root } = sample();
  assert.deepEqual(layoutMindmap(get(scene, root.id), scene), []);
});

test("copies keep their structure; a copied branch becomes its own map", () => {
  const { scene, a, a1, a2, root } = sample();
  const branch = scene.filter(
    (i) =>
      [a, a1, a2].includes(i.id) ||
      (i.mindmapEdge && [a1, a2].includes(i.endBinding.id)),
  );
  const copy = duplicate(branch, scene);
  const top = copy.find((i) => i.mindmapRoot);
  assert.ok(top);
  assert.equal(copy.filter((i) => i.mindmapParent === top.id).length, 2);
  assert.equal(copy.filter((i) => i.mindmapEdge).length, 2);
  const whole = cloneTemplate({ elements: scene, files: {} }, new Map(), () =>
    crypto.randomUUID(),
  );
  const ids = new Set(whole.elements.map((i) => i.id));
  assert.ok(
    whole.elements
      .filter((i) => i.mindmapParent)
      .every((i) => ids.has(i.mindmapParent)),
  );
  assert.equal(whole.elements.filter((i) => i.mindmapRoot).length, 1);
  assert.ok(!whole.elements.some((i) => i.id === root.id));
});

test("schema rejects mindmap fields on wrong objects", () => {
  const root = newMindmap({ x: 0, y: 0 });
  assert.equal(valid([{ ...root, mindmapParent: "x" }]), false);
  assert.equal(valid([{ ...root, type: "frame", text: "" }]), false);
  assert.equal(
    valid([{ ...root, mindmapRoot: undefined, mindmapParent: root.id }]),
    false,
  );
});

test("lines follow a topic that switched sides", () => {
  const { scene, a, a1, root } = sample();
  const r = get(scene, root.id);
  const next = apply(
    scene,
    arrangeMindmaps(scene, [update(get(scene, a), { x: r.x - 400 })]),
  );
  const toA = next.find((i) => i.mindmapEdge && i.endBinding.id === a);
  assert.deepEqual(
    [toA.startBinding.side, toA.endBinding.side],
    ["left", "right"],
  );
  const toA1 = next.find((i) => i.mindmapEdge && i.endBinding.id === a1);
  assert.deepEqual(
    [toA1.startBinding.side, toA1.endBinding.side],
    ["left", "right"],
  );
});

test("collapsing hides a branch, frees its room and opens again on new subtopics", () => {
  const { scene, a, a1, a2, root } = sample();
  const collapsed = apply(
    scene,
    arrangeMindmaps(scene, [update(get(scene, a), { mindmapCollapsed: true })]),
  );
  const hidden = hiddenMindmapIds(collapsed);
  assert.ok(hidden.has(a1) && hidden.has(a2) && !hidden.has(a));
  assert.equal([...hidden].length, 4); // two topics + two lines
  assert.equal(collapsedCount(collapsed, a), 2);
  // a sits centered on the root's right side again (its branch takes no room).
  const r = get(collapsed, root.id),
    A = get(collapsed, a);
  assert.equal(A.y + A.height / 2, r.y + r.height / 2);
  const { changes } = addTopic(collapsed, get(collapsed, a), "child");
  assert.equal(changes.find((i) => i.id === a).mindmapCollapsed, undefined);
});

test("outlines round-trip between text and mindmaps", () => {
  const items = mindmapFromOutline(
    "MINT-Tag\n- Programm\n\t- Workshops\n\t- Bühne\n- Organisation\n    1. Raum\n",
    { x: 0, y: 0 },
  );
  assert.ok(valid(items));
  const root = items.find((i) => i.mindmapRoot);
  assert.equal(root.text, "MINT-Tag");
  assert.equal(items.filter((i) => i.mindmapEdge).length, 5);
  const outline = mindmapOutline(items, root.id);
  assert.equal(
    outline,
    "MINT-Tag\n  Programm\n    Workshops\n    Bühne\n  Organisation\n    Raum",
  );
  assert.throws(() => mindmapFromOutline("  \n", { x: 0, y: 0 }), /mindestens/);
});

test("the mindmap starter template is laid out and copyable", async () => {
  const { builtinTemplates } = await import("../shared/templates.mjs");
  const t = builtinTemplates.find((t) => t.id === "builtin:mindmap");
  const root = t.scene.elements.find((i) => i.mindmapRoot);
  assert.deepEqual(layoutMindmap(root, t.scene.elements), []);
  const copy = cloneTemplate(t.scene, new Map(), () => crypto.randomUUID());
  const ids = new Set(copy.elements.map((i) => i.id));
  assert.ok(
    copy.elements
      .filter((i) => i.mindmapEdge)
      .every((i) => ids.has(i.startBinding.id) && ids.has(i.endBinding.id)),
  );
});
