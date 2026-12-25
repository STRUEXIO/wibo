import test from "node:test";
import assert from "node:assert/strict";
import {
  cameraPath,
  easeInOutCubic,
  effectiveTransition,
  fitView,
  flightDuration,
  isTransitionMode,
  pathBounds,
  viewBox,
} from "../src/presentation-camera.ts";
import { regionObjects } from "../src/presentation.ts";
import { newItem } from "../src/model.ts";

const close = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);

test("fitted view shows the whole frame like SVG meet", () => {
  const wide = fitView({ x: 0, y: 0, width: 1600, height: 400 }, 16 / 9);
  assert.deepEqual(wide, { cx: 800, cy: 200, w: 1600 });
  const tall = fitView({ x: 100, y: 0, width: 400, height: 900 }, 16 / 9);
  close(tall.w, 1600);
  const box = viewBox(tall, 16 / 9);
  assert.ok(box.x <= 100 && box.x + box.width >= 500);
  close(box.height, 900);
  assert.equal(fitView({ x: 0, y: 0, width: 10, height: 10 }, NaN).w, 160 / 9);
});

test("camera path starts and ends exactly on the slides", () => {
  const a = fitView({ x: 0, y: 0, width: 1600, height: 900 }, 16 / 9),
    b = fitView({ x: 5000, y: 2000, width: 800, height: 450 }, 16 / 9),
    path = cameraPath(a, b);
  for (const [t, v] of [
    [0, a],
    [1, b],
  ]) {
    const p = path.at(t);
    close(p.cx, v.cx);
    close(p.cy, v.cy);
    close(p.w, v.w);
  }
  assert.ok(path.length > 0);
  // Out-of-range time stays on the end points.
  close(path.at(-1).cx, a.cx);
  close(path.at(2).cx, b.cx);
});

test("distant slides zoom out on the way, neighbours barely", () => {
  const view = (x) => fitView({ x, y: 0, width: 1600, height: 900 }, 16 / 9);
  const far = cameraPath(view(0), view(20000)),
    near = cameraPath(view(0), view(1700));
  const widest = (p) =>
    Math.max(...Array.from({ length: 21 }, (_, n) => p.at(n / 20).w));
  assert.ok(widest(far) > 1600 * 3, "far flight overviews the board");
  assert.ok(widest(near) < 1600 * 1.6, "neighbour flight stays close");
  assert.ok(far.length > near.length);
  assert.ok(flightDuration(far.length) > flightDuration(near.length));
});

test("zoom between nested frames and identical views", () => {
  const big = fitView({ x: 0, y: 0, width: 3200, height: 1800 }, 16 / 9),
    small = fitView({ x: 1200, y: 675, width: 800, height: 450 }, 16 / 9),
    path = cameraPath(big, small);
  close(path.at(1).w, small.w);
  close(path.at(0.5).cx, 1600);
  const still = cameraPath(big, big);
  assert.equal(still.length, 0);
  assert.equal(flightDuration(still.length), 0);
  close(still.at(0.5).w, big.w);
});

test("duration stays brisk and bounded", () => {
  assert.equal(flightDuration(0), 0);
  assert.equal(flightDuration(NaN), 0);
  assert.equal(flightDuration(0.01), 450);
  assert.equal(flightDuration(100), 1300);
});

test("easing and transition preferences", () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(-1), 0);
  assert.equal(effectiveTransition("glide", true), "fade");
  assert.equal(effectiveTransition("glide", false), "glide");
  assert.equal(effectiveTransition("jump", true), "jump");
  assert.equal(isTransitionMode("fade"), true);
  assert.equal(isTransitionMode("zoom"), false);
  assert.equal(isTransitionMode(null), false);
});

test("flight renders objects along the path but not elsewhere", () => {
  const a = fitView({ x: 0, y: 0, width: 1600, height: 900 }, 16 / 9),
    b = fitView({ x: 4000, y: 0, width: 1600, height: 900 }, 16 / 9),
    bounds = pathBounds(cameraPath(a, b), 16 / 9);
  const between = newItem("box", 2500, 400),
    beyond = newItem("box", 0, 60000),
    removed = { ...newItem("box", 2600, 400), isDeleted: true };
  const ids = regionObjects(bounds, [between, beyond, removed]).map(
    (i) => i.id,
  );
  assert.deepEqual(ids, [between.id]);
  assert.ok(bounds.x <= 0 && bounds.x + bounds.width >= 5600);
});
