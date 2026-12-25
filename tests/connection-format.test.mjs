import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke, connectorPath } from "../src/geometry.ts";
import {
  connectionStyle,
  connectionPaint,
  connectionStyleDefaults,
} from "../shared/connection-style.mjs";
import { formatConnections } from "../src/connection-format.ts";
import { EditorHistory, allowedChange, duplicate } from "../src/editor.ts";
import {
  allowedChange as serverAllows,
  sceneSchema,
  mergeScene,
} from "../server/scene.mjs";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { copyVersionScene } from "../shared/versions.mjs";
import { cloneTemplate } from "../shared/templates.mjs";
import { renderSvg } from "../src/export.ts";
import { connectionChanges, connectionDraft } from "../src/connection-edit.ts";

const line = (
  type = "arrow",
  points = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
  ],
) => makeStroke(type, points, []);
const rich = {
  strokeWidth: 6,
  strokeStyle: "dashed",
  startMarker: "diamond",
  endMarker: "circle",
};
const render = (items) =>
  renderSvg(
    { elements: items, files: {} },
    items,
    new Map(),
    (s) => s.length * 8,
    false,
  );
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("legacy connection styles preserve automatic arrow and anchor symbols without storing defaults", () => {
  const arrow = line(),
    plain = line("line");
  assert.deepEqual(connectionStyle(arrow), connectionStyleDefaults);
  assert.equal(connectionPaint(arrow).start, "none");
  assert.equal(connectionPaint(arrow).end, "arrow");
  assert.equal(connectionPaint(plain).end, "none");
  const bound = { ...plain, startBinding: { id: "target", side: "left" } };
  assert.equal(connectionPaint(bound).start, "circle");
  assert.equal(
    connectionPaint({ ...bound, startMarker: "none" }).start,
    "none",
  );
  assert.equal(connectionPaint({ ...plain, endMarker: "arrow" }).end, "arrow");
  assert.equal(
    sceneSchema.parse({ elements: [arrow] }).elements[0].endMarker,
    undefined,
  );
  assert.deepEqual(
    formatConnections([arrow], [arrow], connectionStyleDefaults),
    [],
  );
});

test("connection schema validates optional fields and rejects unsafe values and other object types", () => {
  const item = line();
  assert.ok(
    sceneSchema.safeParse({ elements: [{ ...item, ...rich }] }).success,
  );
  for (const patch of [
    { strokeWidth: 0 },
    { strokeWidth: 12.5 },
    { strokeWidth: 2.2 },
    { strokeWidth: Infinity },
    { strokeStyle: "url(bad)" },
    { startMarker: "square" },
    { endMarker: "<script>" },
  ]) {
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...item, ...patch }] }).success,
      false,
    );
    assert.throws(() => formatConnections([item], [item], patch));
  }
  for (const type of [
    "rectangle",
    "text",
    "box",
    "ellipse",
    "diamond",
    "frame",
    "pen",
  ])
    assert.equal(
      sceneSchema.safeParse({
        elements: [
          { ...newItem(type, 0, 0), points: [{ x: 0, y: 0 }], ...rich },
        ],
      }).success,
      false,
    );
  assert.throws(() =>
    formatConnections([item], [item], { text: "not a style" }),
  );
  assert.throws(() =>
    formatConnections([item], [item], { strokeWidth: undefined }),
  );
});

test("each connection style is protected by both lock modes on client and server", () => {
  for (const lock of ["all", "position"]) {
    const item = { ...line(), lock };
    for (const [key, value] of Object.entries(rich)) {
      for (const extra of [{}, { lock: "none" }]) {
        const next = update(item, { [key]: value, ...extra });
        assert.equal(allowedChange(item, next), false, key);
        assert.equal(serverAllows(item, next), false, key);
        assert.throws(
          () => mergeScene({ elements: [item] }, { elements: [next] }),
          /gesperrt/,
        );
      }
    }
    assert.ok(serverAllows(item, update(item, connectionStyleDefaults)));
    assert.ok(allowedChange(item, update(item, connectionStyleDefaults)));
    assert.throws(() => formatConnections([item], [item], rich), /gesperrt/);
  }
});

test("mixed selections change only chosen styles and preserve live labels geometry anchors and colors", () => {
  const a = line(),
    b = { ...line("line"), ...rich };
  const current = update(a, {
    x: 80,
    text: "Freigabe",
    routing: "orthogonal",
    stroke: "#ff0000",
    endBinding: { id: "target", side: "top" },
  });
  const changes = formatConnections([current, b], [a, b], {
    strokeStyle: "dotted",
  });
  assert.deepEqual(
    changes.map((item) => item.strokeStyle),
    ["dotted", "dotted"],
  );
  assert.deepEqual(connectionStyle(changes[1]), {
    ...rich,
    strokeStyle: "dotted",
  });
  for (const key of ["x", "text", "routing", "stroke", "endBinding", "points"])
    assert.deepEqual(changes[0][key], current[key], key);
  assert.equal(changes[0].strokeWidth, undefined);
});

test("style drafts reject touched-field conflicts and stale objects atomically", () => {
  const a = line(),
    b = line();
  for (const patch of [
    { strokeWidth: 4 },
    { type: "line" },
    { isDeleted: true },
    { lock: "position" },
  ]) {
    const scene = [a, update(b, patch)],
      before = structuredClone(scene);
    assert.throws(() => formatConnections(scene, [a, b], { strokeWidth: 8 }));
    assert.deepEqual(scene, before);
  }
  assert.throws(() => formatConnections([a], [a, b], rich));
  assert.deepEqual(formatConnections([a], [a], {}), []);
  // An explicit stored default does not create a false conflict.
  assert.equal(
    formatConnections([{ ...a, ...connectionStyleDefaults }], [a], {
      strokeWidth: 4,
    })[0].strokeWidth,
    4,
  );
});

test("connection style undo and redo form one action preserving remote fields and conflicting styles", () => {
  const scene = [line(), line("line")],
    changes = formatConnections(scene, scene, rich),
    history = new EditorHistory();
  history.record(scene, changes);
  const remote = apply(scene, changes).map((item) =>
    update(item, { text: "remote", routing: "orthogonal" }),
  );
  const undo = apply(remote, history.step(remote).items);
  assert.ok(
    undo.every(
      (item) => item.text === "remote" && item.routing === "orthogonal",
    ),
  );
  assert.deepEqual(undo.map(connectionStyle), [
    connectionStyleDefaults,
    connectionStyleDefaults,
  ]);
  const redo = apply(undo, history.step(undo, true).items);
  assert.ok(redo.every((item) => connectionStyle(item).strokeWidth === 6));
  const conflict = history.step(
    redo.map((item) => update(item, { strokeWidth: 10 })),
  );
  assert.equal(conflict.conflicts, 2);
  assert.ok(
    conflict.items.every(
      (item) =>
        item.strokeWidth === 10 &&
        connectionStyle(item).strokeStyle === "solid",
    ),
  );
});

test("connection styles survive duplicate clipboard templates and saved versions", () => {
  const item = { ...line(), ...rich },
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
  assert.ok(copies.every((copy) => copy.id !== item.id));
  assert.deepEqual(
    copies.map(connectionStyle),
    copies.map(() => rich),
  );
});

test("direction reversal preserves start and end symbol roles and untouched live styles", () => {
  const item = { ...line(), ...rich },
    draft = connectionDraft([item], item);
  const current = update(item, { strokeWidth: 9 });
  const [changed] = connectionChanges([current], draft, {
    points: draft.points,
    detach: [false, false],
    reverse: true,
    routing: "straight",
  });
  assert.deepEqual(connectionStyle(changed), { ...rich, strokeWidth: 9 });
  assert.deepEqual(connectorPath(changed, [changed]), [
    { x: 200, y: 0 },
    { x: 0, y: 0 },
  ]);
});

test("SVG carries distinct colored end symbols and width-scaled dash patterns without external resources", () => {
  const item = { ...line(), ...rich, stroke: "#ff0000" },
    result = render([item]);
  assert.match(result.svg, /stroke-width="6"/);
  assert.match(result.svg, /stroke-dasharray="24 18"/);
  assert.match(result.svg, /marker-start="url\(#start0\)"/);
  assert.match(result.svg, /marker-end="url\(#arrow0\)"/);
  assert.match(result.svg, /orient="auto-start-reverse"/);
  assert.match(result.svg, /markerUnits="userSpaceOnUse"/);
  assert.match(result.svg, /fill="white" stroke="#ff0000"/);
  assert.doesNotMatch(result.svg, /foreignObject|context-stroke|href=/);
  assert.equal(
    connectionPaint({ ...item, strokeStyle: "dotted" }).dash,
    "0 18",
  );
  assert.equal(
    connectionPaint({ ...item, strokeStyle: "solid" }).dash,
    undefined,
  );
});

test("raster export renders dots gaps and both reversed arrowheads inside export padding", async () => {
  const item = {
    ...line(),
    stroke: "#000000",
    strokeWidth: 12,
    strokeStyle: "dotted",
    startMarker: "arrow",
    endMarker: "arrow",
  };
  const result = render([item]);
  const { data, info } = await sharp(Buffer.from(result.svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alpha = (x, y) =>
    data[
      (Math.round(y - result.box.y) * info.width +
        Math.round(x - result.box.x)) *
        4 +
        3
    ];
  assert.ok(alpha(36, 0) > 200, "dot on the line");
  assert.equal(alpha(54, 0), 0, "gap between dots");
  assert.ok(alpha(17, 4) > 100, "start arrow points left");
  assert.ok(alpha(183, 4) > 100, "end arrow points right");
  for (let x = 0; x < info.width; x++) {
    assert.equal(data[x * 4 + 3], 0);
    assert.equal(data[((info.height - 1) * info.width + x) * 4 + 3], 0);
  }
  for (let y = 0; y < info.height; y++) {
    assert.equal(data[y * info.width * 4 + 3], 0);
    assert.equal(data[(y * info.width + info.width - 1) * 4 + 3], 0);
  }
});
