import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";
import { contourStyle, strokePaint } from "../shared/stroke-style.mjs";
import { formatContours } from "../src/contour-format.ts";
import { EditorHistory, allowedChange, duplicate } from "../src/editor.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
  mergeScene,
} from "../server/scene.mjs";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { copyVersionScene } from "../shared/versions.mjs";
import { cloneTemplate } from "../shared/templates.mjs";
import {
  beginCreation,
  creationPreview,
  prepareCreatedItem,
} from "../src/creation.ts";
import { eraserHits } from "../src/freehand.ts";
import { renderSvg } from "../src/export.ts";
const pen = () =>
  makeStroke(
    "pen",
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    [],
  );
const shape = (type = "box") => ({
  ...newItem(type, 0, 0),
  width: 200,
  height: 120,
  text: "",
});
const rich = {
  strokeWidth: 8,
  strokeStyle: "dashed",
  stroke: "#ff0000",
  fillStyle: "none",
};
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;
const render = (items) =>
  renderSvg(
    { elements: items, files: {} },
    items,
    new Map(),
    (s) => s.length * 8,
    false,
  );

test("legacy contour defaults retain distinct widths and do not create artificial edits", () => {
  const items = [
    shape(),
    pen(),
    makeStroke(
      "line",
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      [],
    ),
  ];
  assert.deepEqual(
    items.map((i) => strokePaint(i).width),
    [2, 3, 2.5],
  );
  for (const item of items)
    assert.deepEqual(formatContours([item], [item], contourStyle(item)), []);
  assert.equal(strokePaint(pen()).dotRadius, 2);
});

test("schema restricts fill and contours to supported types and rejects unsafe values", () => {
  for (const type of ["box", "ellipse", "diamond"])
    assert.ok(
      sceneSchema.safeParse({ elements: [{ ...shape(type), ...rich }] })
        .success,
    );
  for (const type of ["rectangle", "text", "frame"]) {
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...shape(type), strokeWidth: 8 }] })
        .success,
      false,
    );
    assert.equal(
      sceneSchema.safeParse({
        elements: [{ ...shape(type), fillStyle: "none" }],
      }).success,
      false,
    );
  }
  assert.equal(
    sceneSchema.safeParse({ elements: [{ ...pen(), fillStyle: "none" }] })
      .success,
    false,
  );
  assert.equal(
    sceneSchema.safeParse({ elements: [{ ...shape(), startMarker: "circle" }] })
      .success,
    false,
  );
  const item = shape();
  for (const patch of [
    { strokeWidth: 0 },
    { strokeWidth: 12.5 },
    { strokeWidth: 2.2 },
    { strokeWidth: NaN },
    { strokeStyle: "url(bad)" },
    { fillStyle: "url(bad)" },
    { stroke: "red" },
    { color: "#000000" },
    { strokeWidth: undefined },
  ])
    assert.throws(() => formatContours([item], [item], patch));
});

test("both lock modes protect every contour property on client and server including combined unlocks", () => {
  for (const lock of ["all", "position"]) {
    const item = { ...shape(), lock };
    for (const [key, value] of Object.entries(rich))
      for (const extra of [{}, { lock: "none" }]) {
        const next = update(item, { [key]: value, ...extra });
        assert.equal(allowedChange(item, next), false);
        assert.equal(serverAllows(item, next), false);
        assert.throws(
          () => mergeScene({ elements: [item] }, { elements: [next] }),
          /gesperrt/,
        );
      }
    assert.throws(() => formatContours([item], [item], rich), /gesperrt/);
    // Explicit defaults are semantically equal to legacy fields, even on locked shapes/pens.
    for (const old of [item, { ...pen(), lock }]) {
      const next = update(old, {
        strokeWidth: strokePaint(old).width,
        strokeStyle: "solid",
        ...(old.type === "box" ? { fillStyle: "solid" } : {}),
      });
      assert.ok(allowedChange(old, next));
      assert.ok(serverAllows(old, next));
    }
  }
});

test("mixed contour editing only fills shapes and retains unrelated live values", () => {
  const a = shape(),
    b = pen(),
    current = update(a, { x: 30, text: "Remote", color: "#abcdef" });
  const changes = formatContours([current, b], [a, b], rich);
  assert.equal(changes[0].fillStyle, "none");
  assert.equal(changes[1].fillStyle, undefined);
  assert.equal(changes[1].strokeWidth, 8);
  for (const key of ["x", "text", "color"])
    assert.equal(changes[0][key], current[key]);
  assert.deepEqual(
    formatContours([a, b], [a, b], { fillStyle: "none" }).map((i) => i.id),
    [a.id],
  );
});

test("contour drafts reject touched live conflicts and stale objects without partial mutation", () => {
  const a = shape(),
    b = shape("ellipse");
  for (const patch of [
    { strokeWidth: 4 },
    { type: "diamond" },
    { isDeleted: true },
    { lock: "position" },
  ]) {
    const scene = [a, update(b, patch)],
      before = structuredClone(scene);
    assert.throws(() => formatContours(scene, [a, b], { strokeWidth: 8 }));
    assert.deepEqual(scene, before);
  }
  assert.throws(() => formatContours([a], [a, b], rich));
  assert.deepEqual(formatContours([a], [a], {}), []);
  assert.equal(
    formatContours([{ ...a, fillStyle: "solid" }], [a], {
      fillStyle: "none",
    })[0].fillStyle,
    "none",
  );
});

test("contour undo and redo preserve remote content and recognize conflicting styles", () => {
  const scene = [shape(), pen()],
    changes = formatContours(scene, scene, rich),
    history = new EditorHistory();
  history.record(scene, changes);
  const remote = apply(scene, changes).map((i) =>
    update(i, { x: 80, text: "Remote" }),
  );
  const undo = apply(remote, history.step(remote).items);
  for (const item of undo)
    assert.deepEqual(
      contourStyle(item),
      contourStyle(scene.find((original) => original.id === item.id)),
    );
  assert.ok(undo.every((i) => i.x === 80 && i.text === "Remote"));
  const redo = apply(undo, history.step(undo, true).items);
  assert.ok(redo.every((i) => i.strokeWidth === 8));
  const conflict = history.step(
    redo.map((i) => update(i, { strokeWidth: 12 })),
  );
  assert.equal(conflict.conflicts, 2);
  assert.ok(conflict.items.every((i) => i.strokeWidth === 12));
});

test("contours survive duplication clipboard templates and saved versions", () => {
  const item = { ...shape(), ...rich },
    scene = { elements: [item], files: {} };
  const payload = parseClipboard(
    copyObjects([item], [item.id], randomUUID(), "http://localhost:8097").text,
  );
  const copies = [
    duplicate([item])[0],
    pasteObjects(payload, { x: 500, y: 500 }, { elements: [], files: {} })[0],
    cloneTemplate(scene, new Map(), randomUUID).elements[0],
    copyVersionScene(scene, new Map(), randomUUID).elements[0],
  ];
  assert.ok(copies.every((i) => i.id !== item.id));
  assert.deepEqual(
    copies.map(contourStyle),
    copies.map(() => rich),
  );
});

test("new pen strokes capture settings once and preserve them through preview and commit", () => {
  const settings = {
    stroke: "#ff0000",
    strokeWidth: 10,
    strokeStyle: "dotted",
  };
  const draft = beginCreation("pen", { x: 0, y: 0 }, settings);
  draft.points.push({ x: 100, y: 100 });
  settings.strokeWidth = 2;
  const shown = creationPreview(draft, { x: 100, y: 100 }, [], {
    zoom: 1,
    snapping: true,
    free: false,
    proportional: false,
    smooth: true,
  }).item;
  const saved = prepareCreatedItem([], shown);
  assert.equal(saved.strokeWidth, 10);
  assert.equal(saved.stroke, "#ff0000");
  assert.equal(saved.strokeStyle, "dotted");
  assert.ok(sceneSchema.safeParse({ elements: [saved] }).success);
  assert.equal(
    beginCreation("box", { x: 0, y: 0 }, settings).base.strokeWidth,
    undefined,
  );
});

test("eraser includes the visible edge of thick strokes while retaining zoom semantics", () => {
  const item = { ...pen(), strokeWidth: 12 };
  assert.deepEqual(eraserHits([item], { x: 50, y: 17 }, { x: 50, y: 17 }, 1), [
    item,
  ]);
  assert.deepEqual(
    eraserHits([item], { x: 50, y: 19 }, { x: 50, y: 19 }, 1),
    [],
  );
  assert.deepEqual(eraserHits([item], { x: 50, y: 11 }, { x: 50, y: 11 }, 2), [
    item,
  ]);
  assert.deepEqual(
    eraserHits([item], { x: 50, y: 13 }, { x: 50, y: 13 }, 2),
    [],
  );
});

test("SVG and raster exports preserve transparent interiors colored outlines dots and pen widths", async () => {
  const item = { ...shape(), ...rich, strokeStyle: "solid" },
    result = render([item]);
  assert.match(result.svg, /fill="none" stroke="#ff0000" stroke-width="8"/);
  const { data, info } = await sharp(Buffer.from(result.svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixel = (x, y) => [
    ...data.subarray(
      ((y - result.box.y) * info.width + x - result.box.x) * 4,
      ((y - result.box.y) * info.width + x - result.box.x) * 4 + 4,
    ),
  ];
  assert.equal(pixel(100, 60)[3], 0);
  assert.deepEqual(pixel(100, 0), [255, 0, 0, 255]);
  for (const type of ["ellipse", "diamond"])
    assert.match(
      render([{ ...shape(type), ...rich }]).svg,
      /stroke-dasharray="32 24"/,
    );
  const dots = render([
    { ...pen(), strokeWidth: 12, strokeStyle: "dotted" },
  ]).svg;
  assert.match(dots, /stroke-width="12"/);
  assert.match(dots, /stroke-dasharray="0 36"/);
  const dot = makeStroke("pen", [{ x: 0, y: 0 }], []);
  assert.match(render([{ ...dot, strokeWidth: 12 }]).svg, /r="6"/);
});
