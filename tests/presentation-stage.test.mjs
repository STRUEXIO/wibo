import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_FREE_WIDTH,
  MIN_FREE_WIDTH,
  panBox,
  pointerAt,
  pointerIn,
  slideJump,
  toggleBlank,
  viewerLink,
  wantsAutoFollow,
  wheelFactor,
  withoutFollowParam,
  zoomBox,
} from "../src/presentation-stage.ts";
import { sharedViewSchema } from "../shared/workshop.mjs";

const box = { x: 0, y: 0, width: 1600, height: 900 };

test("zoom keeps the point under the cursor in place", () => {
  const at = { x: 0.25, y: 0.75 },
    before = pointerAt(box, at),
    zoomed = zoomBox(box, 2, at);
  assert.equal(zoomed.width, 800);
  assert.equal(zoomed.height, 450);
  assert.deepEqual(pointerAt(zoomed, at), before);
  assert.equal(zoomBox(box, 0).width, 1600);
  assert.equal(zoomBox(box, NaN), box);
});

test("zoom stays within sensible limits and keeps the aspect ratio", () => {
  const tiny = zoomBox(box, 1e9);
  assert.equal(tiny.width, MIN_FREE_WIDTH);
  assert.equal(tiny.height, (MIN_FREE_WIDTH * 900) / 1600);
  assert.equal(zoomBox(box, 1e-9).width, MAX_FREE_WIDTH);
});

test("panning moves the board opposite to the drag", () => {
  assert.deepEqual(panBox(box, 0.5, -0.1), { ...box, x: -800, y: 90 });
  assert.equal(panBox(box, NaN, 0), box);
});

test("wheel deltas map to gentle zoom steps in both directions", () => {
  assert.equal(wheelFactor(0), 1);
  assert.ok(wheelFactor(-100) > 1);
  assert.ok(wheelFactor(100) < 1);
  assert.ok(Math.abs(wheelFactor(-100) * wheelFactor(100) - 1) < 1e-9);
  assert.equal(wheelFactor(3, 1), wheelFactor(48));
  assert.equal(wheelFactor(1e9), wheelFactor(200));
});

test("laser pointer is shared as fraction and ignored outside", () => {
  const frame = { x: 100, y: 200, width: 400, height: 200 };
  assert.deepEqual(pointerIn(frame, { x: 300, y: 250 }), { x: 0.5, y: 0.25 });
  assert.equal(pointerIn(frame, { x: 50, y: 250 }), null);
  assert.equal(pointerIn(frame, null), null);
  assert.equal(pointerIn({ ...frame, width: 0 }, { x: 100, y: 200 }), null);
  assert.deepEqual(pointerAt(frame, { x: 0.5, y: 0.25 }), { x: 300, y: 250 });
});

test("typing a number and Enter jumps to that slide", () => {
  let state = slideJump("", "1", 12);
  assert.deepEqual(state, { buffer: "1", handled: true });
  state = slideJump(state.buffer, "2", 12);
  assert.equal(state.buffer, "12");
  assert.deepEqual(slideJump("12", "Enter", 12), {
    buffer: "",
    index: 11,
    handled: true,
  });
  assert.deepEqual(slideJump("13", "Enter", 12), { buffer: "", handled: true });
  assert.deepEqual(slideJump("12", "Backspace", 12), {
    buffer: "1",
    handled: true,
  });
  assert.deepEqual(slideJump("4", "Escape", 12), { buffer: "", handled: true });
  // A leading zero stays free for "back to the slide" in free view.
  assert.equal(slideJump("", "0", 12).handled, false);
  assert.equal(slideJump("", "Enter", 12).handled, false);
  assert.equal(slideJump("", "ArrowRight", 12).handled, false);
  assert.equal(slideJump("123456", "7", 12).buffer.length, 4);
});

test("B and W blank the screen and the same key shows it again", () => {
  assert.equal(toggleBlank(null, "b"), "black");
  assert.equal(toggleBlank("black", "B"), null);
  assert.equal(toggleBlank(null, "w"), "white");
  assert.equal(toggleBlank("white", "b"), "black");
  assert.equal(toggleBlank(null, "."), "black");
  assert.equal(toggleBlank(null, "x"), undefined);
});

test("viewer links follow automatically and keep guest tokens in the hash", () => {
  assert.equal(
    viewerLink("https://wibo.example", "a b"),
    "https://wibo.example/?board=a%20b&follow=1",
  );
  const guest = viewerLink("https://wibo.example", "b1", "t/k");
  assert.equal(guest, "https://wibo.example/?board=b1&follow=1#guest=t%2Fk");
  assert.equal(wantsAutoFollow("?board=b1&follow=1"), true);
  assert.equal(wantsAutoFollow("?board=b1"), false);
  assert.equal(withoutFollowParam(guest), "/?board=b1#guest=t%2Fk");
});

test("shared views carry laser and blanking but reject bad values", () => {
  const frame = { kind: "frame", frameId: "f1" };
  assert.ok(sharedViewSchema.safeParse(frame).success);
  assert.ok(
    sharedViewSchema.safeParse({
      ...frame,
      pointer: { x: 0.2, y: 1 },
      blank: "black",
    }).success,
  );
  assert.ok(
    sharedViewSchema.safeParse({
      kind: "canvas",
      x: 1,
      y: 2,
      width: 30,
      height: 40,
      blank: "white",
    }).success,
  );
  for (const bad of [
    { ...frame, pointer: { x: 2, y: 0 } },
    { ...frame, pointer: { x: 0.1, y: 0.1, extra: 1 } },
    { ...frame, blank: "red" },
    { ...frame, laser: true },
  ])
    assert.equal(sharedViewSchema.safeParse(bad).success, false);
});
