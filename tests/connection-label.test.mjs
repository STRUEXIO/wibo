import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { newItem, update, merge } from "../src/model.ts";
import {
  makeStroke,
  connectorPath,
  endpoints,
  renderBox,
} from "../src/geometry.ts";
import {
  connectionLabel,
  pathMidpoint,
  labelTextWidth,
} from "../src/connection-label.ts";
import { itemTextChanges } from "../src/item-text.ts";
import { EditorHistory, duplicate } from "../src/editor.ts";
import { renderSvg, exportBounds } from "../src/export.ts";
import { copyObjects, pasteObjects, parseClipboard } from "../src/clipboard.ts";
import { cloneTemplate } from "../shared/templates.mjs";
import { copyVersionScene } from "../shared/versions.mjs";
import { allowedChange, sceneSchema } from "../server/scene.mjs";
const line = (text = "prüft") => ({
  ...makeStroke(
    "arrow",
    [
      { x: 100, y: 100 },
      { x: 120, y: 100 },
    ],
    [],
  ),
  text,
});
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;
const render = (items) =>
  renderSvg(
    { elements: items, files: {} },
    items,
    new Map(),
    (text, size) => text.length * size * 0.55,
    false,
  );

test("labels use half the actual route length including orthogonal, diagonal and degenerate paths", () => {
  assert.deepEqual(
    pathMidpoint([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 300 },
    ]),
    { x: 100, y: 100 },
  );
  assert.deepEqual(
    pathMidpoint([
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ]),
    { x: 50, y: 50 },
  );
  assert.deepEqual(
    pathMidpoint([
      { x: 3, y: 4 },
      { x: 3, y: 4 },
    ]),
    { x: 3, y: 4 },
  );
  assert.deepEqual(
    pathMidpoint([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ]),
    { x: 10, y: 0 },
  );
});

test("label wrapping preserves words and breaks, limits to three lines and adds ellipsis", () => {
  const route = [
    { x: 0, y: 0 },
    { x: 500, y: 0 },
  ];
  assert.deepEqual(connectionLabel({ text: "Ja\nNein" }, route).lines, [
    "Ja",
    "Nein",
  ]);
  const label = connectionLabel(
    {
      text: "Eine sehr lange Beschreibung mit vielen Wörtern, die mehr Platz braucht. ".repeat(
        6,
      ),
    },
    route,
  );
  assert.equal(label.lines.length, 3);
  assert.equal(label.truncated, true);
  assert.ok(label.lines[2].endsWith("…"));
  assert.ok(label.width <= 244);
  assert.ok(label.widths.every((width) => width <= 224));
  assert.equal(connectionLabel({ text: "  \r\n \t " }, route), undefined);
  assert.equal(connectionLabel({ text: "Text" }, []), undefined);
});

test("long words, unicode graphemes and control characters remain safe and bounded", () => {
  const label = connectionLabel({ text: "👩‍💻".repeat(100) }, [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ]);
  assert.ok(label.lines.slice(0, 2).every((row) => /^(👩‍💻)+$/u.test(row)));
  assert.match(label.lines[2], /^(👩‍💻)+…$/u);
  assert.ok(label.width <= 244);
  const long = connectionLabel({ text: "W".repeat(5000) }, [{ x: 0, y: 0 }]);
  assert.equal(long.lines.length, 3);
  assert.ok(long.truncated);
  assert.deepEqual(
    connectionLabel({ text: "a\u0001b\r\nc" }, [{ x: 0, y: 0 }]).lines,
    ["ab", "c"],
  );
  assert.ok(labelTextWidth("MW") > labelTextWidth("il"));
});

test("visual and export bounds include a label on a short horizontal line without changing endpoints", () => {
  const item = line("Freigabe erforderlich"),
    original = structuredClone(item);
  const label = connectionLabel(item, connectorPath(item, [item]));
  const box = renderBox(item, [item]);
  assert.ok(box.x <= label.x && box.y <= label.y);
  assert.ok(box.x + box.width >= label.x + label.width);
  assert.ok(box.y + box.height >= label.y + label.height);
  assert.ok(box.height > item.height);
  const exported = exportBounds([item], [item]);
  assert.ok(exported.x <= label.x - 24 && exported.y <= label.y - 24);
  assert.deepEqual(item, original);
  assert.deepEqual(endpoints(item, [item]), [
    { x: 100, y: 100 },
    { x: 120, y: 100 },
  ]);
  assert.equal(renderBox({ ...item, text: "" }, [item]).height, 1);
});

test("label position follows moving targets and the current orthogonal route", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 500, 300);
  const item = {
    ...line(),
    routing: "orthogonal",
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "top" },
  };
  const scene = [a, b, item];
  const before = connectionLabel(item, connectorPath(item, scene));
  const next = scene.map((i) => (i.id === b.id ? { ...i, x: 900, y: 600 } : i));
  const after = connectionLabel(item, connectorPath(item, next));
  assert.deepEqual(after.center, pathMidpoint(connectorPath(item, next)));
  assert.notDeepEqual(after.center, before.center);
  assert.equal(item.text, "prüft");
});

test("text commits preserve received geometry, routing, bindings and color", () => {
  const item = line(),
    latest = { ...item, x: 50, routing: "orthogonal", stroke: "#123456" };
  const [next] = itemTextChanges([latest], item, "genehmigt");
  assert.equal(next.text, "genehmigt");
  assert.equal(next.x, 50);
  assert.equal(next.routing, "orthogonal");
  assert.equal(next.stroke, "#123456");
  assert.deepEqual(next.points, item.points);
  assert.doesNotThrow(() => sceneSchema.parse({ elements: [next] }));
});

test("text edits conflict on changed text, reject both locks and invalid content, and permit no-op drafts", () => {
  const item = line();
  assert.throws(
    () => itemTextChanges([{ ...item, text: "fremd" }], item, "neu"),
    /inzwischen/,
  );
  assert.deepEqual(
    itemTextChanges([{ ...item, text: "fremd" }], item, item.text),
    [],
  );
  for (const lock of ["position", "all"]) {
    const current = { ...item, lock };
    assert.throws(() => itemTextChanges([current], item, "neu"), /entsperren/);
    assert.equal(allowedChange(current, { ...current, text: "neu" }), false);
  }
  assert.throws(
    () => itemTextChanges([{ ...item, isDeleted: true }], item, "neu"),
    /nicht mehr/,
  );
  assert.throws(
    () => itemTextChanges([{ ...item, type: "box" }], item, "neu"),
    /nicht mehr/,
  );
  assert.throws(() => itemTextChanges([item], item, "a".repeat(5001)), /5.000/);
  assert.equal(itemTextChanges([item], item, "")[0].text, "");
  const note = newItem("rectangle", 0, 0);
  assert.throws(
    () => itemTextChanges([{ ...note, text: "fremd" }], note, "neu"),
    /inzwischen/,
  );
});

test("one undo/redo restores label text without losing remote route edits", () => {
  const item = line(""),
    history = new EditorHistory(),
    changes = itemTextChanges([item], item, "Ja");
  history.record([item], changes);
  let current = apply([item], changes);
  current = apply(current, [update(current[0], { routing: "orthogonal" })]);
  const restored = apply(current, history.step(current).items);
  assert.equal(restored[0].text, "");
  assert.equal(restored[0].routing, "orthogonal");
  assert.equal(
    apply(restored, history.step(restored, true).items)[0].text,
    "Ja",
  );
});

test("copies, clipboard, templates and saved versions retain connector labels", () => {
  const item = line("Freigabe"),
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
  assert.equal(new Set([item, ...copies].map((i) => i.id)).size, 5);
  assert.ok(copies.every((copy) => copy.text === item.text));
});

test("SVG escapes label markup and PNG contains its background and glyphs within export bounds", async () => {
  const item = line("Ja & <script>"),
    result = render([item]);
  assert.match(result.svg, /Ja &amp; &lt;script&gt;/);
  assert.doesNotMatch(result.svg, /<script>|foreignObject/);
  assert.match(result.svg, /textLength=/);
  const { data, info } = await sharp(Buffer.from(result.svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const label = connectionLabel(item, connectorPath(item, [item]));
  const x = Math.round(label.x - result.box.x),
    y = Math.round(label.y - result.box.y);
  let glyphs = 0,
    white = 0;
  for (let row = y + 5; row < y + label.height - 5; row++)
    for (let col = x + 5; col < x + label.width - 5; col++) {
      const p = (row * info.width + col) * info.channels;
      if (
        data[p] < 80 &&
        data[p + 1] < 100 &&
        data[p + 2] < 90 &&
        data[p + 3] > 100
      )
        glyphs++;
      if (
        data[p] > 245 &&
        data[p + 1] > 245 &&
        data[p + 2] > 245 &&
        data[p + 3] > 245
      )
        white++;
    }
  assert.ok(glyphs > 20);
  assert.ok(white > 100);
});
