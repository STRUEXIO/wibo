import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { newItem, update } from "../src/model.ts";
import {
  styleRange,
  textRuns,
  plainText,
  listRange,
} from "../shared/rich-text.mjs";
import { centerOf, rotatePoint, visualBox } from "../shared/rotation.mjs";
import { rotationChanges } from "../src/rotation.ts";
import { itemTextChanges } from "../src/item-text.ts";
import { resizeBox, resizeCorner, geometryChanges } from "../src/resize.ts";
import { anchor, endpoints, makeStroke, findBinding } from "../src/geometry.ts";
import {
  bounds,
  EditorHistory,
  duplicate,
  allowedChange,
} from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
import { renderSvg, exportBounds, exportTextRuns } from "../src/export.ts";
import { cropImage } from "../src/image-crop.ts";
import { eraserHits } from "../src/freehand.ts";
import { formatTextItems } from "../src/text-format.ts";
import { compareVersionScenes } from "../src/version-comparison.ts";

test("version comparison identifies rotation and inline marks even when plain text is unchanged", () => {
  const a = newItem("text", 0, 0),
    b = { ...a, rotation: 90, richText: [{ text: a.text, underline: true }] };
  const [change] = compareVersionScenes(
    { elements: [a], files: {} },
    { elements: [b], files: {} },
  );
  assert.equal(change.kind, "changed");
  assert.deepEqual(
    change.fields.map((f) => f.label),
    ["Drehung", "Teilformatierung"],
  );
});

test("whole-object formatting clears only matching inline overrides and detects concurrent edits", () => {
  const a = {
    ...newItem("text", 0, 0),
    text: "Text",
    richText: [
      {
        text: "Text",
        bold: true,
        italic: true,
        underline: true,
        color: "#aa0000",
      },
    ],
  };
  const [b] = formatTextItems([a], [a], {
    fontWeight: 400,
    textColor: "#000000",
  });
  assert.deepEqual(b.richText, [
    { text: "Text", italic: true, underline: true },
  ]);
  assert.throws(
    () =>
      formatTextItems(
        [update(a, { richText: [{ text: "Text", bold: false }] })],
        [a],
        { fontWeight: 400 },
      ),
    /inzwischen/,
  );
  assert.deepEqual(formatTextItems([a], [a], { textAlign: "left" }), []);
});

const item = () => ({
  ...newItem("text", 10, 20),
  text: "Hallo Welt",
  width: 200,
  height: 100,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
test("partial styles round-trip, retain plain text and reject unsafe or mismatching input", () => {
  const a = item(),
    richText = styleRange(textRuns(a), 6, 10, {
      bold: true,
      italic: true,
      underline: true,
      color: "#aa0000",
    });
  const [b] = itemTextChanges([a], a, a.text, richText);
  assert.equal(plainText(b.richText), a.text);
  assert.equal(b.richText[0].bold, undefined);
  assert.equal(b.richText[1].bold, true);
  assert.equal(
    sceneSchema.safeParse({ elements: [b], files: {} }).success,
    true,
  );
  for (const patch of [
    { richText: [{ text: "wrong" }] },
    { richText: [{ text: a.text, color: "url(javascript:1)" }] },
    { richText: [{ text: a.text, html: "<script>" }] },
    { type: "frame" },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...b, ...patch }], files: {} })
        .success,
      false,
    );
  const c = update(b, { text: "Hallo Erde" });
  assert.equal(plainText(c.richText), c.text);
  assert.equal(c.richText.at(-1).bold, true);
  assert.throws(
    () => itemTextChanges([c], b, "anderer Text", [{ text: "anderer Text" }]),
    /inzwischen/,
  );
});
test("list commands preserve marks, span selected paragraphs and toggle off", () => {
  const runs = [{ text: "eins", bold: true }, { text: "\nzwei" }];
  const list = listRange(runs, 0, 9, "number");
  assert.equal(plainText(list.runs), "1. eins\n2. zwei");
  assert.equal(list.runs.find((r) => r.text.includes("eins")).bold, true);
  assert.equal(
    plainText(listRange(list.runs, 0, list.end, "number").runs),
    "eins\nzwei",
  );
  assert.equal(
    plainText(listRange([{ text: "\nabc" }], 0, 0, "bullet").runs),
    "• \nabc",
  );
});
test("both locks protect rotation and rich text on client and server", () => {
  for (const lock of ["all", "position"]) {
    const a = { ...item(), lock };
    for (const patch of [
      { rotation: 45 },
      { richText: [{ text: a.text, bold: true }] },
    ]) {
      assert.equal(allowedChange(a, update(a, patch)), false);
      assert.equal(serverAllows(a, update(a, patch)), false);
    }
    assert.throws(() => rotationChanges([a], a, 45), /Sperre/);
    assert.throws(
      () => itemTextChanges([a], a, a.text, [{ text: a.text, bold: true }]),
      /entsperren/,
    );
  }
});
test("undo keeps text and formatting atomic, preserves unrelated remote fields and restores rotation", () => {
  const a = item(),
    b = update(a, {
      text: "Neu",
      richText: [{ text: "Neu", bold: true }],
      rotation: 30,
    });
  const history = new EditorHistory();
  history.record([a], [b]);
  const remote = update(b, { color: "#ff0000" }),
    [back] = history.step([remote]).items;
  assert.equal(back.text, a.text);
  assert.equal(back.richText, undefined);
  assert.equal(back.rotation, undefined);
  assert.equal(back.color, "#ff0000");
  const [redo] = history.step([back], true).items;
  assert.equal(redo.rotation, 30);
  assert.equal(redo.richText[0].bold, true);
  const h = new EditorHistory();
  h.record([a], [b]);
  const changed = update(b, { text: "Fremd" });
  const result = h.step([changed]);
  assert.ok(result.conflicts);
  assert.equal(result.items[0].text, "Fremd");
  assert.equal(plainText(result.items[0].richText), "Fremd");
  const copy = duplicate([b])[0];
  assert.deepEqual(copy.richText, b.richText);
  assert.equal(copy.rotation, 30);
});
test("rotation follows shape anchors, selection bounds and endpoint bindings", () => {
  const a = { ...item(), rotation: 90 };
  const top = anchor(a, "top");
  close(top.x, 160);
  close(top.y, 70);
  assert.equal(findBinding([a], top)?.side, "top");
  const arrow = {
    ...makeStroke("arrow", [top, { x: 400, y: 400 }], [a]),
    startBinding: { id: a.id, side: "top" },
  };
  close(endpoints(arrow, [a])[0].x, top.x);
  const b = bounds([a]);
  close(b.x, 60);
  close(b.y, -30);
  close(b.width, 100);
  close(b.height, 200);
  const exported = exportBounds([a], [a]);
  close(exported.width, 148);
  close(exported.height, 248);
  assert.equal(rotationChanges([a], a, -90)[0].rotation, 270);
  assert.throws(
    () => rotationChanges([update(a, { x: 11 })], a, 45),
    /inzwischen/,
  );
  assert.equal(
    sceneSchema.safeParse({ elements: [{ ...a, type: "frame" }], files: {} })
      .success,
    false,
  );
});
test("rotated resizing keeps the opposite world corner fixed, also for proportional images", () => {
  for (const angle of [15, 90, 225])
    for (const corner of ["nw", "ne", "sw", "se"]) {
      const a = { ...item(), rotation: angle };
      const other = { nw: "se", ne: "sw", sw: "ne", se: "nw" }[corner];
      const fixed = resizeCorner(a, other),
        b = { ...a, ...resizeBox(a, corner, { x: 35, y: 55 }) };
      const after = resizeCorner(b, other);
      close(after.x, fixed.x);
      close(after.y, fixed.y);
    }
  const a = {
      ...item(),
      type: "image",
      rotation: 45,
      assetId: crypto.randomUUID(),
    },
    b = resizeBox(a, "se", { x: 80, y: 40 });
  close(b.width / b.height, 2);
  const [g] = geometryChanges([a], a, { rotation: -90 });
  assert.equal(g.rotation, 270);
});
test("rotated crops preserve the visible image content in world space and eraser follows pen rotation", () => {
  const a = {
    ...item(),
    type: "image",
    rotation: 90,
    assetId: crypto.randomUUID(),
  };
  const expected = rotatePoint({ x: a.x + 50, y: a.y + 25 }, centerOf(a), 90);
  const [b] = cropImage([a], a, { x: 0, y: 0, width: 0.5, height: 0.5 });
  close(centerOf(b).x, expected.x);
  close(centerOf(b).y, expected.y);
  const pen = {
    ...makeStroke(
      "pen",
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      [],
    ),
    rotation: 90,
  };
  const point = rotatePoint({ x: 0, y: 0 }, centerOf(pen), 90);
  assert.equal(eraserHits([pen], point, point, 1).length, 1);
});
test("SVG/raster export retains escaped partial styles and rotation; PDF text metadata follows rotation", async () => {
  const a = {
    ...item(),
    text: "<Test> klar",
    rotation: 35,
    richText: [
      { text: "<Test>", bold: true, underline: true, color: "#aa0000" },
      { text: " klar", italic: true },
    ],
  };
  const scene = { elements: [a], files: {} };
  const { svg } = renderSvg(
    scene,
    [a],
    new Map(),
    (s, n) => s.length * n * 0.5,
    true,
  );
  assert.match(svg, /rotate\(35 100 50\)/);
  assert.match(svg, /&lt;Test&gt;/);
  assert.match(svg, /text-decoration="underline"/);
  assert.match(svg, /font-style="italic"/);
  const image = await sharp(Buffer.from(svg)).png().toBuffer();
  assert.ok(image.length > 100);
  const run = exportTextRuns(scene, [a])[0];
  assert.equal(run.rotation, 35);
  assert.deepEqual(run.rotationCenter, centerOf(a));
});
