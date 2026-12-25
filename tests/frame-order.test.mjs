import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge, emptyScene } from "../src/model.ts";
import {
  moveSlide,
  presentationFrames,
  slideIndex,
} from "../src/presentation.ts";
import { appendFrameOrders } from "../src/frame-order.ts";
import { duplicate, EditorHistory, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
const fixtures = () =>
  ["001", "002", "003"].map((index, n) => ({
    ...newItem("frame", n * 800, 0),
    index,
    z: -n,
  }));
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;
const order = (scene) => presentationFrames(scene).map((i) => i.id);

test("reordering normalizes legacy frames without changing geometry or visual layers", () => {
  const source = fixtures(),
    before = JSON.stringify(source);
  const changes = moveSlide(source, source[2].id, -1),
    next = apply(source, changes);
  assert.deepEqual(order(next), [source[0].id, source[2].id, source[1].id]);
  assert.equal(JSON.stringify(source), before);
  for (const item of next) {
    const old = source.find((i) => i.id === item.id);
    assert.deepEqual([item.x, item.y, item.z], [old.x, old.y, old.z]);
  }
  assert.deepEqual(moveSlide(source, source[0].id, -1), []);
  assert.deepEqual(moveSlide(source, source[2].id, 1), []);
});

test("agenda changes undo and redo including initially missing metadata", () => {
  const source = fixtures(),
    changes = moveSlide(source, source[2].id, -1),
    history = new EditorHistory();
  history.record(source, changes);
  const next = apply(source, changes),
    undo = history.step(next);
  const restored = apply(next, undo.items);
  assert.deepEqual(
    order(restored),
    source.map((i) => i.id),
  );
  assert.ok(restored.every((i) => i.frameOrder === undefined));
  const normalized = sceneSchema.parse({ elements: restored }).elements;
  assert.deepEqual(
    order(apply(normalized, history.step(normalized, true).items)),
    order(next),
  );
});

test("both lock modes reject order changes on client and server", () => {
  for (const lock of ["all", "position"]) {
    const source = fixtures();
    source[1].lock = lock;
    assert.throws(() => moveSlide(source, source[1].id, -1), /gesperrte/);
    const after = update(source[1], { frameOrder: 0 });
    assert.equal(allowedChange(source[1], after), false);
    assert.equal(serverAllows(source[1], after), false);
  }
});

test("new and copied frames append while preserving the copied agenda order", () => {
  const source = fixtures();
  source[0].frameOrder = 2;
  source[1].frameOrder = 0;
  source[2].frameOrder = 1;
  const copies = duplicate(source, source);
  assert.deepEqual(order([...source, ...copies]), [
    source[1].id,
    source[2].id,
    source[0].id,
    copies[1].id,
    copies[2].id,
    copies[0].id,
  ]);
  const gap = [{ ...source[0], frameOrder: 9 }];
  const added = newItem("frame", 0, 0);
  const appended = appendFrameOrders([added], [added], gap);
  assert.deepEqual(order([...gap, ...appended]), [gap[0].id, added.id]);
  assert.equal(appended[0].frameOrder, 10);
});

test("clipboard frames retain relative order and append to a destination agenda", () => {
  const source = fixtures();
  source[0].frameOrder = 2;
  source[1].frameOrder = 0;
  source[2].frameOrder = 1;
  const payload = parseClipboard(
    copyObjects(
      source,
      source.map((i) => i.id),
      crypto.randomUUID(),
      "http://localhost",
    ).text,
  );
  const target = { ...newItem("frame", 10000, 0), frameOrder: 5 };
  const pasted = pasteObjects(
    payload,
    { x: 0, y: 0 },
    { ...emptyScene, elements: [target] },
  );
  assert.deepEqual(order([target, ...pasted]), [
    target.id,
    pasted[1].id,
    pasted[2].id,
    pasted[0].id,
  ]);
});

test("invalid metadata is rejected and active presentation follows its frame after reordering", () => {
  const source = fixtures();
  for (const frameOrder of [-1, 0.5, 1000000001])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...source[0], frameOrder }] })
        .success,
      false,
    );
  assert.equal(
    sceneSchema.safeParse({
      elements: [{ ...newItem("box", 0, 0), frameOrder: 1 }],
    }).success,
    false,
  );
  const next = apply(source, moveSlide(source, source[1].id, -1));
  assert.equal(slideIndex(presentationFrames(next), source[1].id, 1), 0);
});
