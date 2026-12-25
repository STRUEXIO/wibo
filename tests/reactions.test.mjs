import test from "node:test";
import assert from "node:assert/strict";
import {
  reactionInput,
  reactionKinds,
  nextReaction,
  visibleReaction,
  activeReactions,
} from "../shared/reactions.mjs";

test("reactions accept only the five fixed kinds and reject identity, expiry or arbitrary text", () => {
  for (const kind of reactionKinds)
    assert.deepEqual(reactionInput.parse({ type: "reaction", kind }), {
      type: "reaction",
      kind,
    });
  for (const input of [
    { type: "reaction", kind: "script" },
    { type: "reaction", kind: "agree", name: "Owner" },
    { type: "reaction", kind: "agree", expires: Infinity },
    { type: "reaction", kind: "agree", id: "forged" },
    { type: "reaction", kind: "agree", text: "free text" },
  ])
    assert.equal(reactionInput.safeParse(input).success, false);
});
test("server cooldown ignores replacement attempts and permits the exact two-second boundary", () => {
  const first = nextReaction(null, "agree", 10000, "a");
  assert.deepEqual(first, { id: "a", kind: "agree", expires: 16000 });
  assert.equal(nextReaction(first, "break", 11999, "ignored"), first);
  assert.deepEqual(nextReaction(first, "question", 12000, "b"), {
    id: "b",
    kind: "question",
    expires: 18000,
  });
  assert.equal(first.kind, "agree");
});
test("expiry removes reactions exactly at six seconds and rejects malformed projections", () => {
  const reaction = nextReaction(null, "idea", 100, "a");
  assert.equal(visibleReaction(reaction, 6099), reaction);
  assert.equal(visibleReaction(reaction, 6100), null);
  assert.equal(visibleReaction(reaction, 99999), null);
  assert.equal(visibleReaction(null, 0), null);
  assert.equal(visibleReaction({ kind: "unknown", expires: 999 }, 0), null);
  assert.equal(visibleReaction({ kind: "agree", expires: Infinity }, 0), null);
});
test("active reaction ordering is deterministic and never mutates peers", () => {
  const peers = Object.freeze([
    Object.freeze({
      id: "b",
      reaction: { id: "r1", kind: "agree", expires: 8000 },
    }),
    Object.freeze({
      id: "a",
      reaction: { id: "r2", kind: "idea", expires: 8000 },
    }),
    Object.freeze({
      id: "c",
      reaction: { id: "r3", kind: "break", expires: 4000 },
    }),
    Object.freeze({ id: "d" }),
  ]);
  assert.deepEqual(
    activeReactions(peers, 5000).map((p) => p.id),
    ["a", "b"],
  );
  assert.deepEqual(
    peers.map((p) => p.id),
    ["b", "a", "c", "d"],
  );
});
