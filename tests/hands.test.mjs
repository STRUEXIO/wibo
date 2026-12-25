import test from "node:test";
import assert from "node:assert/strict";
import { handInput, nextHand, handQueue } from "../shared/hands.mjs";

test("hand commands accept only a boolean and reject forged identity or order", () => {
  for (const raised of [true, false])
    assert.equal(handInput.safeParse({ type: "hand", raised }).success, true);
  for (const extra of [
    { raised: "false" },
    { id: "other" },
    { raisedAt: 0 },
    { name: "Moderator" },
    { target: "other" },
  ])
    assert.equal(
      handInput.safeParse({ type: "hand", raised: true, ...extra }).success,
      false,
    );
});
test("repeated raising retains identity and original queue position", () => {
  const first = nextHand(null, true, 100, "first");
  assert.deepEqual(first, { id: "first", raisedAt: 100 });
  assert.equal(nextHand(first, true, 200, "ignored"), first);
});
test("lowering removes the hand and raising again puts it behind older hands", () => {
  const first = nextHand(null, true, 100, "a");
  const lowered = nextHand(first, false, 300, "ignored");
  assert.equal(lowered, null);
  const again = nextHand(lowered, true, 400, "b");
  assert.deepEqual(
    handQueue([
      { id: "first", hand: again },
      { id: "second", hand: nextHand(null, true, 200, "c") },
    ]).map((p) => p.id),
    ["second", "first"],
  );
  assert.equal(nextHand(null, false, 500, "d"), null);
});
test("hand queue sorts ties deterministically without mutating inputs and ignores invalid times", () => {
  const peers = Object.freeze([
    { id: "b", hand: { id: "b", raisedAt: 1 } },
    { id: "a", hand: { id: "a", raisedAt: 1 } },
    { id: "c", hand: null },
    { id: "d", hand: { id: "d", raisedAt: NaN } },
  ]);
  assert.deepEqual(
    handQueue(peers).map((p) => p.id),
    ["a", "b"],
  );
  assert.deepEqual(
    peers.map((p) => p.id),
    ["b", "a", "c", "d"],
  );
});
