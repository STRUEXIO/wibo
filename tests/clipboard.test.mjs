import test from "node:test";
import assert from "node:assert/strict";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { newItem, emptyScene, update, merge } from "../src/model.ts";
import { group, EditorHistory, bounds } from "../src/editor.ts";
import { makeStroke, endpoints, renderBox } from "../src/geometry.ts";
import { sceneSchema } from "../server/scene.mjs";
const board = "11111111-1111-4111-8111-111111111111";
const origin = "http://localhost:8097";
const ids = (items) => items.map((i) => i.id);
const copied = (items, selected = ids(items)) =>
  parseClipboard(copyObjects(items, selected, board, origin).text);

test("copy expands nested groups and frames and snapshots their original geometry", () => {
  const frame = newItem("frame", 0, 0);
  const children = group(
    group([newItem("box", 50, 70), newItem("text", 300, 80)]),
  );
  const all = [frame, ...children];
  const result = copyObjects(all, [frame.id], board, origin);
  assert.equal(result.items.length, 3);
  const payload = parseClipboard(result.text);
  assert.deepEqual(
    payload.scene.elements.map((i) => [i.x, i.y]),
    all.map((i) => [i.x, i.y]),
  );
  assert.equal(copied(all, [children[0].id]).scene.elements.length, 2);
  children[0].text = "later edit";
  assert.notEqual(payload.scene.elements[1].text, "later edit");
});

test("every paste has independent object/group IDs, centered geometry and top stacking", () => {
  const source = group([newItem("box", 0, 0), newItem("box", 300, 0)]);
  const payload = copied(source);
  const destination = {
    elements: [{ ...newItem("text", 0, 0), z: 20 }],
    files: {},
  };
  const a = pasteObjects(payload, { x: 1000, y: 600 }, destination);
  const b = pasteObjects(payload, { x: 1000, y: 600 }, destination);
  assert.ok(
    a.every((i) => !ids(source).includes(i.id) && !ids(b).includes(i.id)),
  );
  assert.equal(a[0].groupPath[0], a[1].groupPath[0]);
  assert.notEqual(a[0].groupPath[0], b[0].groupPath[0]);
  assert.equal(a[1].x - a[0].x, 300);
  const box = bounds(a);
  assert.equal(box.x + box.width / 2, 1000);
  assert.equal(box.y + box.height / 2, 600);
  assert.deepEqual(
    a.map((i) => i.z),
    [21, 22],
  );
  assert.ok(sceneSchema.safeParse({ elements: a, files: {} }).success);
});

test("internal connections follow new targets while copied external bindings detach", () => {
  const a = newItem("box", 0, 0),
    b = newItem("box", 400, 0);
  const line = makeStroke(
    "arrow",
    [
      { x: 200, y: 80 },
      { x: 400, y: 80 },
    ],
    [a, b],
  );
  const all = [a, b, line];
  const result = pasteObjects(copied(all), { x: 500, y: 500 }, emptyScene);
  assert.equal(result[2].startBinding.id, result[0].id);
  assert.equal(result[2].endBinding.id, result[1].id);
  const isolated = copied(all, [line.id]).scene.elements[0];
  assert.equal(isolated.startBinding, null);
  assert.equal(isolated.endBinding, null);
  assert.deepEqual(endpoints(isolated, [isolated]), endpoints(line, all));
});

test("image copies remap asset references without changing their aspect ratio", () => {
  const asset = crypto.randomUUID(),
    replacement = crypto.randomUUID();
  const images = [0, 300].map((x) => ({
    ...newItem("image", x, 0),
    assetId: asset,
    width: 200,
    height: 100,
  }));
  const payload = copied(images);
  const same = pasteObjects(payload, { x: 0, y: 0 }, emptyScene);
  assert.ok(same.every((i) => i.assetId === asset));
  const other = pasteObjects(
    payload,
    { x: 0, y: 0 },
    emptyScene,
    new Map([[asset, replacement]]),
  );
  assert.ok(
    other.every((i) => i.assetId === replacement && i.width / i.height === 2),
  );
});

test("both locks block copying including hidden frame contents", () => {
  for (const lock of ["all", "position"]) {
    const frame = newItem("frame", 0, 0);
    const item = { ...newItem("box", 50, 80), lock };
    assert.throws(
      () => copyObjects([frame, item], [frame.id], board, origin),
      /Gesperrte/,
    );
    assert.throws(
      () => copyObjects([item], [item.id], board, origin),
      /Gesperrte/,
    );
  }
});

test("cut and paste are independent undoable transactions", () => {
  const source = [newItem("box", 0, 0), newItem("box", 300, 0)];
  const copy = copyObjects(source, ids(source), board, origin);
  const deleted = copy.items.map((i) => update(i, { isDeleted: true }));
  const h = new EditorHistory();
  h.record(source, deleted);
  const restored = h.step(deleted).items;
  assert.ok(restored.every((i) => !i.isDeleted));
  const pasted = pasteObjects(
    parseClipboard(copy.text),
    { x: 900, y: 0 },
    { elements: deleted, files: {} },
  );
  h.record(deleted, pasted);
  const all = [...deleted, ...pasted];
  const undone = h.step(all).items;
  assert.ok(undone.every((i) => i.isDeleted));
  assert.equal(undone.length, 2);
  assert.ok(
    h
      .step(
        merge({ elements: all, files: {} }, { elements: undone, files: {} })
          .elements,
        true,
      )
      .items.every((i) => !i.isDeleted),
  );
});

test("clipboard validation rejects malformed, oversized, duplicate and unsafe geometry", () => {
  const payload = copied([newItem("box", 0, 0)]);
  for (const text of ["hello", "{", "x".repeat(2 * 1024 * 1024 + 1)])
    assert.throws(() => parseClipboard(text));
  for (const patch of [
    { width: -1 },
    { type: "script" },
    { color: "url(https://example.com)" },
    { isDeleted: true },
    { x: Infinity },
  ])
    assert.throws(() =>
      parseClipboard(
        JSON.stringify({
          ...payload,
          scene: { elements: [{ ...payload.scene.elements[0], ...patch }] },
        }),
      ),
    );
  assert.throws(() =>
    parseClipboard(JSON.stringify({ ...payload, sourceBoard: "../../secret" })),
  );
  assert.throws(() =>
    parseClipboard(
      JSON.stringify({
        ...payload,
        scene: {
          elements: [payload.scene.elements[0], payload.scene.elements[0]],
        },
      }),
    ),
  );
  assert.throws(() => pasteObjects(payload, { x: 1e9, y: 0 }, emptyScene));
  const cleaned = parseClipboard(
    JSON.stringify({
      ...payload,
      token: "secret",
      scene: {
        elements: [{ ...payload.scene.elements[0], onClick: "alert(1)" }],
      },
    }),
  );
  assert.equal(cleaned.token, undefined);
  assert.equal(cleaned.scene.elements[0].onClick, undefined);
});

test("clipboard enforces object, image and destination capacity limits", () => {
  assert.throws(
    () => copied(Array.from({ length: 501 }, (_, n) => newItem("box", n, 0))),
    /500/,
  );
  assert.throws(
    () =>
      copied(
        Array.from({ length: 21 }, (_, n) => ({
          ...newItem("image", n, 0),
          assetId: crypto.randomUUID(),
        })),
      ),
    /20/,
  );
  const payload = copied([newItem("box", 0, 0)]);
  assert.throws(
    () =>
      pasteObjects(
        payload,
        { x: 0, y: 0 },
        {
          elements: Array.from({ length: 10000 }, () => newItem("box", 0, 0)),
          files: {},
        },
      ),
    /10.000/,
  );
});
