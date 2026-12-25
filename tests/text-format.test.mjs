import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { newItem, update, merge } from "../src/model.ts";
import {
  textFormat,
  textCss,
  textBox,
  formatTextItems,
} from "../src/text-format.ts";
import { textStyleDefaults } from "../shared/text-style.mjs";
import { EditorHistory, allowedChange } from "../src/editor.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
} from "../server/scene.mjs";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { copyVersionScene } from "../shared/versions.mjs";
import { cloneTemplate } from "../shared/templates.mjs";
import { renderSvg } from "../src/export.ts";
const rich = {
  fontSize: 32,
  fontWeight: 700,
  fontStyle: "italic",
  textAlign: "center",
  verticalAlign: "middle",
  textColor: "#734ba1",
};

test("legacy text has stable defaults and shared text boxes preserve shape padding", () => {
  const item = newItem("rectangle", 0, 0);
  assert.deepEqual(textFormat(item), textStyleDefaults);
  assert.equal(textCss(item).fontSize, 18);
  assert.equal(textCss(item).marginTop, 0);
  assert.deepEqual(textBox(item), { x: 16, y: 14, width: 168, height: 132 });
  assert.deepEqual(textBox({ ...item, type: "diamond" }), {
    x: 44,
    y: 40,
    width: 112.00000000000001,
    height: 80,
  });
  const normalized = sceneSchema.parse({ elements: [item] }).elements[0];
  assert.equal(normalized.fontSize, undefined);
  assert.deepEqual(textFormat(normalized), textStyleDefaults);
});

test("text style schema rejects unsafe, out-of-range and unsupported-type formatting", () => {
  const item = newItem("rectangle", 0, 0);
  assert.ok(
    sceneSchema.safeParse({ elements: [{ ...item, ...rich }] }).success,
  );
  for (const patch of [
    { fontSize: 7 },
    { fontSize: 97 },
    { fontSize: 12.5 },
    { fontSize: Infinity },
    { fontWeight: 650 },
    { fontStyle: "url(bad)" },
    { textAlign: "justify" },
    { verticalAlign: "baseline" },
    { textColor: "red;display:none" },
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...item, ...patch }] }).success,
      false,
    );
  for (const type of ["frame", "line", "arrow"])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...item, type, ...rich }] }).success,
      false,
    );
  assert.throws(() => formatTextItems([item], [item], { text: "Not a style" }));
});

test("both lock modes protect every text style on client and server, including combined unlock attempts", () => {
  for (const lock of ["all", "position"]) {
    const item = { ...newItem("rectangle", 0, 0), lock };
    for (const [key, value] of Object.entries(rich)) {
      for (const extra of [{}, { lock: "none" }]) {
        const next = update(item, { [key]: value, ...extra });
        assert.equal(allowedChange(item, next), false, key);
        assert.equal(serverAllows(item, next), false, key);
      }
    }
    assert.ok(allowedChange(item, update(item, { ...textStyleDefaults })));
    assert.ok(serverAllows(item, update(item, { ...textStyleDefaults })));
    assert.ok(serverAllows(item, update(item, { lock: "none" })));
  }
});

test("mixed selections keep untouched styles and use latest text and geometry", () => {
  const a = newItem("rectangle", 0, 0),
    b = { ...newItem("text", 300, 0), fontSize: 40, textColor: "#ff0000" };
  const latest = update(a, { text: "Remote text", x: 88 });
  const result = formatTextItems([latest, b], [a, b], { textAlign: "center" });
  assert.equal(result.length, 2);
  assert.equal(result[0].text, "Remote text");
  assert.equal(result[0].x, 88);
  assert.deepEqual(
    result.map((i) => textFormat(i).fontSize),
    [18, 40],
  );
  assert.deepEqual(
    result.map((i) => textFormat(i).textColor),
    ["#283e32", "#ff0000"],
  );
  assert.ok(result.every((i) => i.textAlign === "center"));
  assert.deepEqual(formatTextItems([a], [a], { fontSize: 18 }), []);
});

test("format draft rejects touched-field conflicts, deletion, locking and invalid values without partial changes", () => {
  const a = newItem("rectangle", 0, 0),
    b = newItem("rectangle", 300, 0);
  for (const patch of [
    { fontSize: 24 },
    { lock: "position" },
    { isDeleted: true },
    { type: "frame" },
  ]) {
    const current = [a, update(b, patch)];
    const before = structuredClone(current);
    assert.throws(() => formatTextItems(current, [a, b], { fontSize: 32 }));
    assert.deepEqual(current, before);
  }
  assert.throws(() => formatTextItems([a], [a, b], { fontSize: 32 }));
  assert.throws(() => formatTextItems([a], [a], { fontSize: NaN }));
});

test("format undo/redo is one command, preserves foreign fields and detects conflicting styles", () => {
  const original = [newItem("rectangle", 0, 0), newItem("text", 300, 0)];
  const changed = formatTextItems(original, original, rich);
  const history = new EditorHistory();
  history.record(original, changed);
  const remote = changed.map((i) => update(i, { text: "Later" }));
  const undo = history.step(remote);
  assert.equal(undo.items.length, 2);
  assert.ok(undo.items.every((i) => i.text === "Later"));
  assert.deepEqual(textFormat(undo.items[0]), textStyleDefaults);
  const redo = history.step(undo.items, true);
  assert.deepEqual(textFormat(redo.items[0]), rich);
  const conflict = history.step(
    redo.items.map((i) => update(i, { fontSize: 48 })),
  );
  assert.equal(conflict.conflicts, 2);
  assert.ok(
    conflict.items.every((i) => i.fontSize === 48 && i.fontWeight === 400),
  );
});

test("object clipboard, templates and saved versions preserve formatting with independent IDs", () => {
  const item = { ...newItem("rectangle", 0, 0), ...rich },
    scene = { elements: [item], files: {} };
  const payload = parseClipboard(
    copyObjects([item], [item.id], randomUUID(), "http://localhost:8097").text,
  );
  const copies = [
    pasteObjects(payload, { x: 500, y: 500 }, { elements: [], files: {} })[0],
    cloneTemplate(scene, new Map(), randomUUID).elements[0],
    copyVersionScene(scene, new Map(), randomUUID).elements[0],
  ];
  assert.equal(new Set([item, ...copies].map((i) => i.id)).size, 4);
  for (const copy of copies) assert.deepEqual(textFormat(copy), rich);
});

test("SVG and PNG use text color, size, weight, italic, alignment and the shared clipping box", async () => {
  const item = {
    ...newItem("rectangle", 0, 0),
    ...rich,
    text: "WiBo",
    width: 300,
    height: 200,
  };
  const calls = [];
  const render = (node) =>
    renderSvg(
      { elements: [node], files: {} },
      [node],
      new Map(),
      (text, size, weight, italic) => {
        calls.push({ size, weight, italic });
        return text.length * size * 0.6;
      },
    );
  const result = render(item);
  assert.ok(calls.every((c) => c.size === 32 && c.weight === 700 && c.italic));
  assert.match(
    result.svg,
    /font-size="32" font-weight="700" font-style="italic" text-anchor="middle" fill="#734ba1"/,
  );
  assert.match(result.svg, /<tspan x="150" y="109.6">WiBo/);
  assert.match(
    render({ ...item, textAlign: "right", verticalAlign: "bottom" }).svg,
    /<tspan x="284" y="173.2">/,
  );
  const png = await sharp(Buffer.from(result.svg)).png().toBuffer();
  const { data, info } = await sharp(png)
    .raw()
    .toBuffer({ resolveWithObject: true });
  let purple = 0;
  for (let i = 0; i < data.length; i += info.channels)
    if (
      Math.abs(data[i] - 115) < 15 &&
      Math.abs(data[i + 1] - 75) < 15 &&
      Math.abs(data[i + 2] - 161) < 15
    )
      purple++;
  assert.ok(purple > 10, "formatted glyphs render in the chosen text color");
});
