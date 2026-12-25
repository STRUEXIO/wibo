import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { newItem, update, merge } from "../src/model.ts";
import { fitTextItems } from "../src/text-fit.ts";
import { textBox, textFormat } from "../src/text-format.ts";
import { EditorHistory, allowedChange, duplicate } from "../src/editor.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
} from "../server/scene.mjs";
import { makeStroke, endpoints } from "../src/geometry.ts";
import { renderSvg, wrapText } from "../src/export.ts";
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;
const note = (type = "rectangle") => ({
  ...newItem(type, 100, 200),
  width: 240,
  height: 80,
  text: "Ein Gedanke",
});

test("text fit grows or shrinks supported text shapes while keeping width top edge and grouping", () => {
  for (const type of ["rectangle", "text", "box", "ellipse", "diamond"]) {
    const item = { ...note(type), groupPath: ["outer", "inner"], fontSize: 24 };
    const [grown] = fitTextItems([item], [item], () => 140.2);
    assert.equal(grown.height, type === "diamond" ? 285 : 171);
    assert.ok(textBox(grown).height >= 142.2);
    for (const key of ["width", "x", "y", "groupPath", "fontSize", "text"])
      assert.deepEqual(grown[key], item[key]);
    const [shrunk] = fitTextItems([grown], [grown], () => 33.6);
    assert.equal(shrunk.height, type === "diamond" ? 72 : 64);
    assert.ok(sceneSchema.safeParse({ elements: [shrunk] }).success);
  }
});

test("empty text keeps one line and an already fitting element creates no command", () => {
  const item = { ...note(), text: "", fontSize: 10 };
  const [fitted] = fitTextItems([item], [item], () => 0);
  assert.equal(fitted.height, 44);
  assert.deepEqual(
    fitTextItems([fitted], [fitted], () => 0),
    [],
  );
  assert.deepEqual(
    fitTextItems([], [], () => {
      throw new Error("unexpected measurement");
    }),
    [],
  );
});

test("saving edited text and fitting height is one update and one undo with live fields preserved", () => {
  const original = note(),
    current = update(original, {
      x: 350,
      y: 400,
      color: "#ffffff",
      textColor: "#ff0000",
      verticalAlign: "bottom",
    });
  let measuredText;
  const changes = fitTextItems(
    [current],
    [original],
    (item) => {
      measuredText = item.text;
      return 90;
    },
    "Neue\nZeilen",
  );
  assert.equal(measuredText, "Neue\nZeilen");
  assert.equal(changes[0].version, current.version + 1);
  assert.equal(changes[0].height, 120);
  assert.equal(changes[0].text, "Neue\nZeilen");
  assert.equal(changes[0].x, 350);
  assert.equal(changes[0].textColor, "#ff0000");
  const history = new EditorHistory();
  history.record([current], changes);
  const remote = [update(changes[0], { color: "#ffd5c5" })];
  const undo = apply(remote, history.step(remote).items);
  assert.equal(undo[0].text, original.text);
  assert.equal(undo[0].height, original.height);
  assert.equal(undo[0].color, "#ffd5c5");
  const redo = apply(undo, history.step(undo, true).items);
  assert.equal(redo[0].height, 120);
  assert.equal(redo[0].text, "Neue\nZeilen");
});

test("both locks and unsupported or missing objects reject the entire fit before measurement", () => {
  const a = note(),
    b = note();
  for (const patch of [
    { lock: "position" },
    { lock: "all" },
    { isDeleted: true },
    { type: "box" },
  ]) {
    const current = [a, update(b, patch)];
    let calls = 0;
    assert.throws(() =>
      fitTextItems(current, [a, b], () => {
        calls++;
        return 150;
      }),
    );
    assert.equal(calls, 0);
  }
  for (const lock of ["all", "position"]) {
    const locked = { ...a, lock },
      changed = update(locked, { height: 300 });
    assert.equal(allowedChange(locked, changed), false);
    assert.equal(serverAllows(locked, changed), false);
  }
  for (const type of ["line", "arrow", "frame", "image", "pen"]) {
    const item = note(type);
    assert.throws(() => fitTextItems([item], [item], () => 100));
  }
  assert.throws(() => fitTextItems([a], [a, b], () => 100));
});

test("fitting rejects concurrent text dimensions and font metrics but accepts explicit default styles", () => {
  const original = note();
  for (const patch of [
    { text: "Fremder Text" },
    { width: 300 },
    { height: 200 },
    { fontSize: 40 },
    { fontWeight: 700 },
    { fontStyle: "italic" },
  ]) {
    const current = update(original, patch);
    assert.throws(
      () => fitTextItems([current], [original], () => 50, "Mein Entwurf"),
      /inzwischen/,
    );
  }
  assert.deepEqual(
    fitTextItems(
      [{ ...original, fontSize: 18, fontWeight: 400, fontStyle: "normal" }],
      [original],
      () => 50,
    ),
    [],
  );
});

test("measurement limits and scene capacity for the command fail without partial mutation", () => {
  const a = note(),
    b = note(),
    scene = [a, b],
    before = structuredClone(scene);
  for (const height of [NaN, Infinity, -1, 10000])
    assert.throws(() =>
      fitTextItems(scene, scene, (item) => (item.id === a.id ? 100 : height)),
    );
  assert.deepEqual(scene, before);
  const narrow = { ...a, width: 30 };
  assert.throws(() => fitTextItems([narrow], [narrow], () => 50), /schmal/);
  assert.throws(
    () => fitTextItems([a], [a], () => 50, "x".repeat(5001)),
    /5.000/,
  );
  assert.throws(() => fitTextItems(scene, scene, () => 50, "one text"));
  const many = Array.from({ length: 201 }, () => note());
  assert.throws(() => fitTextItems(many, many, () => 50), /200/);
  assert.equal(
    fitTextItems(many.slice(0, 200), many.slice(0, 200), () => 100).length,
    200,
  );
  assert.equal(fitTextItems([a], [a, a], () => 100).length, 1);
});

test("batch fit retains different fonts and sizes and undoes all heights together", () => {
  const scene = [
    note(),
    {
      ...note(),
      width: 300,
      fontSize: 30,
      fontWeight: 700,
      fontStyle: "italic",
    },
  ];
  const changes = fitTextItems(
    scene,
    scene,
    (item) => textFormat(item).fontSize * 1.4 * 3,
  );
  assert.deepEqual(
    changes.map((item) => item.height),
    [106, 156],
  );
  const history = new EditorHistory();
  history.record(scene, changes);
  const undone = apply(changes, history.step(changes).items);
  assert.ok(undone.every((item) => item.height === 80));
  assert.equal(undone.find((item) => item.id === scene[1].id).fontSize, 30);
});

test("bound connectors follow fitted target edges without rewriting stored connection geometry", () => {
  const item = note(),
    target = note("box");
  target.x = 600;
  const connector = makeStroke(
    "arrow",
    [
      { x: 220, y: 280 },
      { x: 720, y: 200 },
    ],
    [item, target],
  );
  const scene = [item, target, connector],
    raw = structuredClone(connector);
  const changes = fitTextItems(scene, [item], () => 170);
  assert.equal(changes.length, 1);
  const after = apply(scene, changes);
  assert.deepEqual(
    after.find((i) => i.id === connector.id),
    raw,
  );
  assert.equal(endpoints(connector, after)[0].y, 400);
  assert.equal(duplicate(changes, after)[0].height, changes[0].height);
});

test("text fitting leaves frame geometry and peers untouched when the content grows beyond its frame", () => {
  const item = note(),
    frame = { ...newItem("frame", 50, 100), width: 500, height: 250 },
    peer = note();
  const scene = [frame, item, peer],
    before = structuredClone(scene);
  const changes = fitTextItems(scene, [item], () => 600);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].height, 630);
  assert.deepEqual(scene, before);
});

test("fitted export includes the final text line with matching font metrics and rasterized glyphs", async () => {
  const item = {
    ...note(),
    text: "Erste Zeile\nZweite Zeile\nDritte Zeile\nLetzte Zeile",
    fontSize: 24,
    textColor: "#ff0000",
  };
  const measure = (s, size) => s.length * size * 0.55;
  const [fitted] = fitTextItems(
    [item],
    [item],
    (node) =>
      wrapText(node.text, textBox(node).width, 5001, (s) =>
        measure(s, textFormat(node).fontSize),
      ).length *
      textFormat(node).fontSize *
      1.4,
  );
  const result = renderSvg(
    { elements: [fitted], files: {} },
    [fitted],
    new Map(),
    measure,
  );
  assert.match(result.svg, /Letzte Zeile<\/tspan>/);
  const { data, info } = await sharp(Buffer.from(result.svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let red = 0;
  const lastLineTop = Math.floor(item.y - result.box.y + 14 + 3 * 24 * 1.4);
  for (let y = lastLineTop; y < Math.min(lastLineTop + 34, info.height); y++)
    for (let x = 0; x < info.width; x++) {
      const p = (y * info.width + x) * 4;
      if (data[p] > 200 && data[p + 1] < 80 && data[p + 2] < 80) red++;
    }
  assert.ok(red > 10, "last line glyphs remain visible in PNG");
});
