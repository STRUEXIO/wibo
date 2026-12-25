import test from "node:test";
import assert from "node:assert/strict";
import { followedScene } from "../src/follow-view.ts";
import { newItem } from "../src/model.ts";

test("a paused frame location keeps current content and geometry live", () => {
  const frame = { ...newItem("frame", 0, 0), width: 600, height: 400 };
  const note = { ...newItem("rectangle", 30, 40), text: "Vorher" };
  const location = { kind: "frame", frameId: frame.id };
  assert.equal(
    followedScene([frame, note], location).items.find((i) => i.id === note.id)
      .text,
    "Vorher",
  );
  const updatedFrame = {
    ...frame,
    width: 800,
    frameDescription: "Neue Anleitung",
  };
  const updatedNote = { ...note, text: "Live geändert" };
  const current = followedScene([updatedFrame, updatedNote], location);
  assert.equal(current.box.width, 800);
  assert.equal(current.frame.frameDescription, "Neue Anleitung");
  assert.equal(
    current.items.find((i) => i.id === note.id).text,
    "Live geändert",
  );
});

test("missing or deleted paused frames show no substitute or stale contents", () => {
  const frame = newItem("frame", 0, 0);
  const other = newItem("frame", 500, 0);
  const note = newItem("rectangle", 20, 20);
  for (const scene of [
    [other, note],
    [{ ...frame, isDeleted: true }, other, note],
    [{ ...frame, type: "rectangle" }, note],
  ]) {
    const result = followedScene(scene, { kind: "frame", frameId: frame.id });
    assert.equal(result.box, undefined);
    assert.equal(result.frame, undefined);
    assert.deepEqual(result.items, []);
  }
});

test("a fixed canvas rectangle continues to reflect live additions and removals", () => {
  const view = { kind: "canvas", x: 0, y: 0, width: 400, height: 300 };
  const a = { ...newItem("rectangle", 20, 20), text: "A" };
  const b = { ...newItem("rectangle", 100, 100), text: "B" };
  const outside = newItem("rectangle", 1000, 1000);
  const first = followedScene([a, outside], view);
  assert.deepEqual(
    first.items.map((i) => i.id),
    [a.id],
  );
  const next = followedScene([{ ...a, isDeleted: true }, b, outside], view);
  assert.deepEqual(
    next.items.map((i) => i.id),
    [b.id],
  );
  assert.deepEqual(next.box, view);
  assert.equal(next.frame, undefined);
});

test("live resume can switch frame or view kind without changing the scene", () => {
  const first = { ...newItem("frame", 0, 0), width: 400, height: 300 };
  const second = { ...newItem("frame", 700, 0), width: 400, height: 300 };
  const scene = [first, second];
  const before = JSON.stringify(scene);
  assert.equal(
    followedScene(scene, { kind: "frame", frameId: first.id }).frame.id,
    first.id,
  );
  assert.equal(
    followedScene(scene, { kind: "frame", frameId: second.id }).frame.id,
    second.id,
  );
  assert.equal(
    followedScene(scene, {
      kind: "canvas",
      x: 10,
      y: 20,
      width: 300,
      height: 200,
    }).box.x,
    10,
  );
  assert.deepEqual(followedScene(scene, null).items, []);
  assert.equal(JSON.stringify(scene), before);
});
