import test from "node:test";
import assert from "node:assert/strict";
import {
  presentationFrames,
  slideIndex,
  slideObjects,
  swipeSlide,
} from "../src/presentation.ts";
import { newItem } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";

test("presentation order is stable across layer changes and excludes deleted frames", () => {
  const a = { ...newItem("frame", 0, 0), index: "001", z: 20 };
  const b = { ...newItem("frame", 800, 0), index: "002", z: -20 };
  const c = { ...newItem("frame", 1600, 0), index: "003", isDeleted: true };
  const all = [b, c, newItem("box", 0, 0), a];
  const before = JSON.stringify(all);
  assert.deepEqual(
    presentationFrames(all).map((i) => i.id),
    [a.id, b.id],
  );
  assert.equal(JSON.stringify(all), before);
  a.z = -100;
  assert.deepEqual(
    presentationFrames(all).map((i) => i.id),
    [a.id, b.id],
  );
});

test("active slide survives insertions and recovers at the nearest index after deletion", () => {
  const frames = Array.from({ length: 3 }, () => newItem("frame", 0, 0));
  assert.equal(slideIndex(frames, frames[1].id, 0), 1);
  const inserted = [newItem("frame", 0, 0), ...frames];
  assert.equal(slideIndex(inserted, frames[1].id, 1), 2);
  assert.equal(slideIndex([frames[0], frames[2]], frames[1].id, 1), 1);
  assert.equal(slideIndex([frames[0]], frames[2].id, 2), 0);
  assert.equal(slideIndex([], frames[0].id, 0), -1);
});

test("slides include intersecting and locked objects but exclude distant and deleted items", () => {
  const frame = { ...newItem("frame", 0, 0), width: 400, height: 300, z: -1 };
  const inside = { ...newItem("box", 50, 50), lock: "all", z: 2 };
  const overlap = { ...newItem("box", 380, 280), z: 1 };
  const outside = newItem("box", 800, 800),
    deleted = { ...newItem("box", 60, 60), isDeleted: true };
  assert.deepEqual(
    slideObjects(frame, [inside, frame, overlap, outside, deleted]).map(
      (i) => i.id,
    ),
    [frame.id, overlap.id, inside.id],
  );
});

test("slide visibility follows live connector geometry and does not mutate board state", () => {
  const frame = { ...newItem("frame", 0, 0), width: 400, height: 300 };
  const a = newItem("box", 600, 40),
    b = newItem("box", 1000, 40);
  const line = makeStroke(
    "arrow",
    [
      { x: 800, y: 120 },
      { x: 1000, y: 120 },
    ],
    [a, b],
  );
  const scene = [frame, a, b, line];
  assert.ok(!slideObjects(frame, scene).some((i) => i.id === line.id));
  a.x = 0;
  const before = JSON.stringify(scene);
  assert.ok(slideObjects(frame, scene).some((i) => i.id === line.id));
  assert.equal(JSON.stringify(scene), before);
});

test("neighboring and surrounding frame outlines do not bleed into a slide", () => {
  const frame = { ...newItem("frame", 0, 0), width: 400, height: 300, z: -1 };
  const neighbor = { ...newItem("frame", 350, 0), width: 400, height: 300 };
  const outer = { ...newItem("frame", -100, -100), width: 1000, height: 800 };
  const nested = { ...newItem("frame", 40, 50), width: 200, height: 160 };
  assert.deepEqual(
    slideObjects(frame, [frame, neighbor, outer, nested]).map((i) => i.id),
    [frame.id, nested.id],
  );
});

test("swipes require clear horizontal intent and reject taps, vertical gestures and stale input", () => {
  assert.equal(swipeSlide(-80, 10, 300), 1);
  assert.equal(swipeSlide(80, -10, 300), -1);
  for (const args of [
    [20, 0, 100],
    [60, 80, 300],
    [80, 0, 1300],
    [80, 0, -1],
    [NaN, 0, 200],
    [80, Infinity, 200],
  ])
    assert.equal(swipeSlide(...args), 0);
});
