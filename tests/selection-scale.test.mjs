import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import {
  scaleDraft,
  scalePreview,
  scaleSelection,
  scaleAnchors,
} from "../src/selection-scale.ts";
import { bounds, EditorHistory } from "../src/editor.ts";
import { endpoints, makeStroke } from "../src/geometry.ts";
import { sceneSchema, allowedChange } from "../server/scene.mjs";
const pair = () => [
  {
    ...newItem("rectangle", 100, 100),
    width: 100,
    height: 80,
    groupPath: ["outer", "inner"],
  },
  { ...newItem("box", 300, 200), width: 100, height: 80, groupPath: ["outer"] },
];
const draftFor = (scene) =>
  scaleDraft(
    scene,
    scene.map((i) => i.id),
  );
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;

test("selection scaling expands nested groups once and preserves relative geometry and identifiers", () => {
  const scene = pair(),
    original = structuredClone(scene),
    draft = scaleDraft(scene, [scene[0].id]);
  assert.equal(draft.items.length, 2);
  const changed = scaleSelection(scene, draft, 150, "nw", false);
  assert.deepEqual(
    changed.map((i) => [i.x, i.y, i.width, i.height]),
    [
      [100, 100, 150, 120],
      [400, 250, 150, 120],
    ],
  );
  assert.deepEqual(
    changed.map((i) => i.id),
    scene.map((i) => i.id),
  );
  assert.deepEqual(
    changed.map((i) => i.groupPath),
    scene.map((i) => i.groupPath),
  );
  assert.deepEqual(scene, original);
  assert.equal(changed[0].version, scene[0].version + 1);
});

test("all five anchors stay fixed during uniform scaling", () => {
  const scene = pair(),
    draft = draftFor(scene),
    b = draft.box;
  for (const anchor of Object.keys(scaleAnchors)) {
    const next = bounds(scalePreview(draft, 75, anchor, false));
    const fx = anchor === "center" ? 0.5 : anchor.endsWith("e") ? 1 : 0;
    const fy = anchor === "center" ? 0.5 : anchor.startsWith("s") ? 1 : 0;
    assert.equal(next.x + next.width * fx, b.x + b.width * fx);
    assert.equal(next.y + next.height * fy, b.y + b.height * fy);
    assert.equal(next.width, b.width * 0.75);
    assert.equal(next.height, b.height * 0.75);
  }
});

test("frame and nested contents scale once and retain membership; fixed title area prevents excessive shrinking", () => {
  const frame = { ...newItem("frame", 0, 0), width: 1000, height: 800 };
  const inner = { ...newItem("frame", 50, 80), width: 500, height: 400 };
  const child = { ...newItem("rectangle", 100, 150), width: 100, height: 100 };
  const scene = [frame, inner, child],
    draft = scaleDraft(scene, [frame.id, child.id]);
  assert.equal(draft.items.length, 3);
  const changed = scaleSelection(scene, draft, 200, "nw", false);
  assert.equal(changed[2].x, 200);
  assert.equal(changed[2].y, 300);
  assert.equal(changed[2].width, 200);
  assert.throws(() => scalePreview(draft, 25, "nw", false), /Titelbereich/);
  assert.ok(sceneSchema.safeParse({ elements: changed }).success);
});

test("images retain aspect ratio and pen normalized points scale with their bounds", () => {
  const image = {
    ...newItem("image", -200, -100),
    assetId: crypto.randomUUID(),
    width: 240,
    height: 80,
  };
  const pen = makeStroke(
    "pen",
    [
      { x: 70, y: 20 },
      { x: 100, y: 80 },
      { x: 200, y: 40 },
    ],
    [],
  );
  const scene = [image, pen],
    result = scaleSelection(scene, draftFor(scene), 125, "center", false);
  assert.equal(result[0].width / result[0].height, 3);
  assert.deepEqual(result[1].points, pen.points);
  assert.equal(result[1].width, pen.width * 1.25);
  assert.ok(sceneSchema.safeParse({ elements: result }).success);
});

test("internal bound connections follow scaled targets and horizontal free endpoints scale exactly", () => {
  const [a, b] = pair();
  const arrow = {
    ...makeStroke(
      "arrow",
      [
        { x: 200, y: 140 },
        { x: 300, y: 240 },
      ],
      [],
    ),
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
    routing: "orthogonal",
  };
  const free = makeStroke(
    "line",
    [
      { x: 100, y: 320 },
      { x: 300, y: 320 },
    ],
    [],
  );
  const scene = [a, b, arrow, free],
    result = scaleSelection(scene, draftFor(scene), 50, "nw", false);
  assert.deepEqual(endpoints(result[2], result), [
    { x: 150, y: 120 },
    { x: 200, y: 170 },
  ]);
  assert.deepEqual(endpoints(result[3], result), [
    { x: 100, y: 210 },
    { x: 200, y: 210 },
  ]);
  assert.equal(result[3].height, 1);
  assert.deepEqual(result[2].startBinding, arrow.startBinding);
  assert.equal(result[2].routing, "orthogonal");
  assert.ok(sceneSchema.safeParse({ elements: result }).success);
});

test("selected external connections are explained; unselected external connections keep following", () => {
  const [a, b] = pair().map((i) => ({ ...i, groupPath: [] }));
  const arrow = {
    ...makeStroke(
      "arrow",
      [
        { x: 200, y: 140 },
        { x: 300, y: 240 },
      ],
      [],
    ),
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
  };
  const scene = [a, b, arrow];
  assert.throws(
    () =>
      scaleSelection(
        scene,
        scaleDraft(scene, [a.id, arrow.id]),
        150,
        "nw",
        false,
      ),
    /außerhalb/,
  );
  const changes = scaleSelection(
    scene,
    scaleDraft(scene, [a.id]),
    150,
    "nw",
    false,
  );
  assert.equal(changes.length, 1);
  assert.deepEqual(endpoints(arrow, apply(scene, changes)), [
    { x: 250, y: 160 },
    { x: 300, y: 240 },
  ]);
});

test("optional text scaling rounds size, respects font limits and preserves other styles", () => {
  const scene = pair().map((i) => ({
      ...i,
      fontSize: 19,
      fontWeight: 700,
      textColor: "#604080",
    })),
    draft = draftFor(scene);
  assert.equal(scaleSelection(scene, draft, 125, "nw", false)[0].fontSize, 19);
  const result = scaleSelection(scene, draft, 125, "nw", true);
  assert.equal(result[0].fontSize, 24);
  assert.equal(result[0].fontWeight, 700);
  assert.equal(result[0].textColor, "#604080");
  assert.throws(() => scalePreview(draft, 25, "nw", true), /Schrift/);
  assert.throws(() => scalePreview(draft, 1000, "nw", true), /Schrift/);
});

test("either lock blocks the entire action including implicit frame children and server rejects bypass", () => {
  for (const lock of ["all", "position"]) {
    const frame = { ...newItem("frame", 0, 0), width: 600, height: 400 };
    const child = { ...newItem("rectangle", 60, 70), lock },
      scene = [frame, child];
    assert.throws(
      () =>
        scaleSelection(scene, scaleDraft(scene, [frame.id]), 150, "nw", false),
      /gesperrte/,
    );
    assert.equal(allowedChange(child, update(child, { width: 300 })), false);
  }
  const scene = pair(),
    draft = draftFor(scene);
  assert.throws(
    () =>
      scaleSelection(
        [scene[0], { ...scene[1], lock: "all" }],
        draft,
        150,
        "nw",
        false,
      ),
    /gesperrte/,
  );
});

test("preview rejects invalid factors and geometry without changing sources; 100 percent is a no-op", () => {
  const scene = pair(),
    draft = draftFor(scene);
  for (const percent of [NaN, Infinity, 0, -2, 1001])
    assert.throws(() => scalePreview(draft, percent, "nw", false), /Prozent/);
  assert.deepEqual(scaleSelection(scene, draft, 100, "center", true), []);
  const large = [{ ...scene[0], width: 6000, groupPath: [] }];
  assert.throws(
    () => scalePreview(draftFor(large), 200, "nw", false),
    /zulässigen/,
  );
  const edge = [{ ...scene[0], x: 1000000, groupPath: [] }];
  assert.throws(
    () => scalePreview(draftFor(edge), 50, "se", false),
    /zulässigen/,
  );
});

test("stale geometry, removal, group membership and newly contained objects reject the whole draft", () => {
  const scene = pair(),
    draft = draftFor(scene);
  for (const patch of [
    { x: 101 },
    { width: 101 },
    { isDeleted: true },
    { groupPath: [] },
    { type: "ellipse" },
  ])
    assert.throws(
      () =>
        scaleSelection(
          [update(scene[0], patch), scene[1]],
          draft,
          150,
          "nw",
          false,
        ),
      /inzwischen/,
    );
  const newcomer = { ...newItem("rectangle", 700, 500), groupPath: ["outer"] };
  assert.throws(
    () => scaleSelection([...scene, newcomer], draft, 150, "nw", false),
    /inzwischen/,
  );
  const frame = newItem("frame", 0, 0),
    child = newItem("rectangle", 50, 70);
  const frameDraft = scaleDraft([frame], [frame.id]);
  assert.throws(
    () => scaleSelection([frame, child], frameDraft, 150, "nw", false),
    /inzwischen/,
  );
});

test("current text/color survive applying; font conflicts only when font is being scaled", () => {
  const scene = pair(),
    draft = draftFor(scene),
    latest = [
      update(scene[0], { text: "Live", color: "#abcdef", fontSize: 24 }),
      scene[1],
    ];
  const result = scaleSelection(latest, draft, 150, "nw", false);
  assert.equal(result[0].text, "Live");
  assert.equal(result[0].color, "#abcdef");
  assert.equal(result[0].fontSize, 24);
  assert.throws(
    () => scaleSelection(latest, draft, 150, "nw", true),
    /inzwischen/,
  );
});

test("one undo and redo cover all scaled objects and fonts while preserving later remote text", () => {
  const scene = pair(),
    history = new EditorHistory(),
    changes = scaleSelection(scene, draftFor(scene), 150, "center", true);
  history.record(scene, changes);
  let current = apply(scene, changes);
  current = apply(current, [
    update(
      current.find((i) => i.id === scene[0].id),
      { text: "Gemeinsam" },
    ),
  ]);
  const undone = history.step(current).items;
  assert.deepEqual(
    undone.map((i) => [i.x, i.y, i.width, i.height]),
    scene.map((i) => [i.x, i.y, i.width, i.height]),
  );
  assert.equal(undone[0].text, "Gemeinsam");
  const redone = history.step(apply(current, undone), true).items;
  assert.deepEqual(
    redone.map((i) => [i.x, i.y, i.width, i.height]),
    changes.map((i) => [i.x, i.y, i.width, i.height]),
  );
  assert.equal(redone[0].fontSize, 27);
  assert.equal(redone[0].text, "Gemeinsam");
});
