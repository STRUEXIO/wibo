import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";
import {
  captureStyle,
  stylePatchFor,
  transferStyle,
  rememberStyle,
  rememberedStyle,
} from "../src/style-transfer.ts";
import { EditorHistory, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
import { renderSvg } from "../src/export.ts";
const shape = (type = "box") => newItem(type, 0, 0);
const stroke = (type = "pen") =>
  makeStroke(
    type,
    [
      { x: 0, y: 0 },
      { x: 120, y: 40 },
    ],
    [],
  );
const rich = () => ({
  ...shape(),
  color: "#abcdef",
  fillStyle: "none",
  fontSize: 30,
  fontWeight: 700,
  fontStyle: "italic",
  textColor: "#223344",
  textAlign: "center",
  verticalAlign: "middle",
  stroke: "#ee3300",
  strokeWidth: 8,
  strokeStyle: "dashed",
});
const all = ["fill", "text", "contour"];
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("style sampling copies only design values and remains independent of source and local readers", () => {
  const source = {
    ...rich(),
    text: "Private planning",
    groupPath: ["private-group"],
    lock: "all",
  };
  const sample = captureStyle(source);
  const encoded = JSON.stringify(sample);
  for (const privateValue of [
    source.id,
    source.text,
    source.groupPath[0],
    "versionNonce",
    "points",
    "lock",
    "assetId",
  ])
    assert.ok(!encoded.includes(privateValue));
  rememberStyle(sample);
  sample.fill.color = "#000000";
  source.fontSize = 60;
  const read = rememberedStyle();
  assert.equal(read.fill.color, "#abcdef");
  assert.equal(read.text.fontSize, 30);
  read.contour.strokeWidth = 1;
  assert.equal(rememberedStyle().contour.strokeWidth, 8);
});

test("legacy sources capture effective values and unsupported or deleted sources cannot be sampled", () => {
  assert.equal(captureStyle(shape()).contour.strokeWidth, 2);
  assert.equal(captureStyle(stroke()).contour.strokeWidth, 3);
  assert.equal(captureStyle(stroke("line")).contour.strokeWidth, 2.5);
  assert.equal(captureStyle(shape("text")).text.fontSize, 18);
  assert.equal(captureStyle(shape("rectangle")).fill.fillStyle, undefined);
  assert.throws(() => captureStyle(shape("frame")), /keine übertragbare/);
  assert.throws(
    () => captureStyle({ ...shape("image"), assetId: crypto.randomUUID() }),
    /keine übertragbare/,
  );
  assert.throws(
    () => captureStyle({ ...shape(), isDeleted: true }),
    /vorhandenes/,
  );
});

test("mixed selections receive only compatible categories without touching content geometry or groups", () => {
  const sample = captureStyle(rich());
  const items = [
    shape("ellipse"),
    shape("rectangle"),
    shape("text"),
    stroke(),
    stroke("line"),
    shape("frame"),
    { ...shape("image"), assetId: crypto.randomUUID() },
  ].map((i) => ({ ...i, text: "Existing", x: 45, groupPath: ["g"] }));
  const changes = transferStyle(items, items, sample, all);
  assert.equal(changes.length, 5);
  for (const item of changes) {
    const original = items.find((i) => i.id === item.id);
    for (const key of [
      "id",
      "type",
      "text",
      "x",
      "y",
      "width",
      "height",
      "groupPath",
      "points",
      "startBinding",
      "endBinding",
      "routing",
      "index",
      "z",
    ])
      assert.deepEqual(item[key], original[key], key);
    assert.ok(sceneSchema.safeParse({ elements: [item] }).success);
  }
  const ellipse = changes.find((i) => i.type === "ellipse"),
    note = changes.find((i) => i.type === "rectangle"),
    text = changes.find((i) => i.type === "text"),
    pen = changes.find((i) => i.type === "pen");
  assert.equal(ellipse.fillStyle, "none");
  assert.equal(ellipse.fontSize, 30);
  assert.equal(ellipse.strokeWidth, 8);
  assert.equal(note.color, "#abcdef");
  assert.equal(note.fillStyle, undefined);
  assert.equal(note.strokeWidth, undefined);
  assert.equal(text.color, items[2].color);
  assert.equal(text.fontSize, 30);
  assert.equal(pen.fontSize, undefined);
  assert.equal(pen.strokeWidth, 8);
});

test("category selection preserves omitted styles and sticky fills preserve existing shape transparency", () => {
  const item = { ...shape(), fillStyle: "none" };
  const note = { ...shape("rectangle"), color: "#ff3300" };
  const [changed] = transferStyle([item], [item], captureStyle(note), ["fill"]);
  assert.equal(changed.fillStyle, "none");
  assert.equal(changed.color, note.color);
  assert.equal(changed.fontSize, undefined);
  assert.deepEqual(
    stylePatchFor(captureStyle(rich()), stroke(), ["fill", "text"]),
    {},
  );
  const [textOnly] = transferStyle([item], [item], captureStyle(rich()), [
    "text",
  ]);
  assert.equal(textOnly.strokeWidth, undefined);
  assert.equal(textOnly.color, item.color);
  assert.equal(textOnly.fontSize, 30);
});

test("connection symbols transfer by role without copying routing bindings or type", () => {
  const source = {
    ...stroke("arrow"),
    startMarker: "diamond",
    endMarker: "circle",
    routing: "orthogonal",
    startBinding: { id: "source-target", side: "left" },
  };
  const target = {
    ...stroke("line"),
    endBinding: { id: "target", side: "right" },
  };
  const [changed] = transferStyle([target], [target], captureStyle(source), [
    "markers",
  ]);
  assert.equal(changed.startMarker, "diamond");
  assert.equal(changed.endMarker, "circle");
  assert.equal(changed.type, "line");
  assert.equal(changed.routing, target.routing);
  assert.deepEqual(changed.endBinding, target.endBinding);
  assert.equal(changed.startBinding, target.startBinding);
  assert.deepEqual(
    stylePatchFor(captureStyle(source), shape(), ["markers"]),
    {},
  );
  const [auto] = transferStyle(
    [changed],
    [changed],
    captureStyle(stroke("arrow")),
    ["markers"],
  );
  assert.equal(auto.endMarker, "auto");
});

test("copying default styling resets rich targets but equal defaults do not generate history entries", () => {
  const target = rich(),
    sample = captureStyle(shape());
  const [reset] = transferStyle([target], [target], sample, all);
  assert.equal(reset.strokeWidth, 2);
  assert.equal(reset.fillStyle, "solid");
  assert.equal(reset.fontSize, 18);
  assert.deepEqual(transferStyle([reset], [reset], sample, all), []);
  const legacy = shape();
  assert.deepEqual(
    transferStyle(
      [{ ...legacy, fontSize: 18, strokeWidth: 2, fillStyle: "solid" }],
      [legacy],
      sample,
      all,
    ),
    [],
  );
  const colorOnly = captureStyle({ ...legacy, color: "#123456" });
  const [changed] = transferStyle([legacy], [legacy], colorOnly, all);
  assert.equal(changed.color, "#123456");
  assert.equal(changed.strokeWidth, undefined);
  assert.equal(changed.fontSize, undefined);
});

test("both locks reject the complete transfer while unsupported locked objects can be ignored", () => {
  const sample = captureStyle(rich()),
    a = shape();
  for (const lock of ["all", "position"]) {
    const b = { ...shape(), lock },
      scene = [a, b];
    assert.throws(() => transferStyle(scene, scene, sample, all), /gesperrt/);
    const patch = stylePatchFor(sample, b, all);
    assert.equal(allowedChange(b, update(b, patch)), false);
    assert.equal(serverAllows(b, update(b, patch)), false);
  }
  const ignored = { ...shape("frame"), lock: "all" };
  assert.equal(
    transferStyle([a, ignored], [a, ignored], sample, all).length,
    1,
  );
});

test("received changes in selected style categories reject all targets without mutating inputs", () => {
  const a = shape(),
    b = shape(),
    sample = captureStyle(rich());
  for (const patch of [
    { strokeWidth: 4 },
    { color: "#000000" },
    { fontSize: 22 },
    { type: "ellipse" },
    { lock: "all" },
    { isDeleted: true },
  ]) {
    const scene = [a, update(b, patch)],
      before = structuredClone(scene);
    assert.throws(() => transferStyle(scene, [a, b], sample, all));
    assert.deepEqual(scene, before);
  }
  assert.throws(() => transferStyle([a], [a, b], sample, all), /entfernt/);
});

test("unselected live styles and unrelated content survive including a changed source after sampling", () => {
  const source = rich(),
    sample = captureStyle(source),
    target = shape();
  source.strokeWidth = 1;
  const current = update(target, {
    x: 140,
    text: "Remote",
    fontSize: 44,
    color: "#000000",
    groupPath: ["new-group"],
  });
  const [changed] = transferStyle([current], [target], sample, ["contour"]);
  assert.equal(changed.strokeWidth, 8);
  for (const key of ["x", "text", "fontSize", "color", "groupPath"])
    assert.deepEqual(changed[key], current[key]);
});

test("transfer is one undo redo action and preserves unrelated remote edits", () => {
  const items = [shape(), shape("ellipse")],
    sample = captureStyle(rich()),
    history = new EditorHistory();
  const changes = transferStyle(items, items, sample, all);
  history.record(items, changes);
  const remote = apply(items, changes).map((i) =>
    update(i, { text: "Remote", x: 90 }),
  );
  const undone = apply(remote, history.step(remote).items);
  for (const item of undone) {
    assert.equal(item.text, "Remote");
    assert.equal(item.x, 90);
    assert.deepEqual(
      captureStyle(item),
      captureStyle(items.find((i) => i.id === item.id)),
    );
  }
  const redone = apply(undone, history.step(undone, true).items);
  assert.ok(
    redone.every(
      (i) => i.strokeWidth === 8 && i.fontSize === 30 && i.fillStyle === "none",
    ),
  );
});

test("limits invalid choices repeated targets and foreign properties are handled before committing", () => {
  const item = shape(),
    sample = captureStyle(rich());
  assert.throws(
    () => transferStyle([item], Array(201).fill(item), sample, all),
    /200/,
  );
  assert.throws(() => transferStyle([item], [item], sample, []));
  assert.throws(() => transferStyle([item], [item], sample, ["markers"]));
  assert.throws(() => transferStyle([item], [item], sample, ["geometry"]));
  assert.equal(transferStyle([item], [item, item], sample, all).length, 1);
  assert.throws(
    () =>
      transferStyle(
        [item],
        [item],
        { ...sample, contour: { ...sample.contour, strokeWidth: 30 } },
        ["contour"],
      ),
    /ungültig/,
  );
  const extra = {
    ...sample,
    text: { ...sample.text, x: 600, text: "Injected", lock: "all" },
  };
  const [changed] = transferStyle([item], [item], extra, ["text"]);
  assert.equal(changed.x, item.x);
  assert.equal(changed.text, item.text);
  assert.equal(changed.lock, item.lock);
});

test("transferred appearance is rendered by existing SVG export including text fill and outline", () => {
  const item = { ...shape("ellipse"), text: "Workshop" };
  const [changed] = transferStyle([item], [item], captureStyle(rich()), all);
  const result = renderSvg(
    { elements: [changed], files: {} },
    [changed],
    new Map(),
    (s) => s.length * 8,
    false,
  );
  assert.match(result.svg, /fill="none" stroke="#ee3300" stroke-width="8"/);
  assert.match(result.svg, /stroke-dasharray="32 24"/);
  assert.match(result.svg, /font-size="30"/);
  assert.match(result.svg, /font-weight="700"/);
  assert.match(result.svg, />Workshop</);
});
