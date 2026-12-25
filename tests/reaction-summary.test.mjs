import test from "node:test";
import assert from "node:assert/strict";
import { reactionSummary } from "../src/reaction-summary.ts";
const peer = (id, kind, expires = 100) => ({
  id,
  reaction: { id: `r-${id}`, kind, expires },
});

test("summary includes every active connection beyond the six-name limit", () => {
  const peers = Object.freeze(
    Array.from({ length: 24 }, (_, i) =>
      peer(String(i), i % 2 ? "applause" : "agree"),
    ),
  );
  assert.deepEqual(reactionSummary(peers, 90, "0"), [
    { kind: "agree", count: 12, own: true },
    { kind: "applause", count: 12, own: false },
  ]);
  assert.equal(peers[0].id, "0");
});
test("expired, absent and invalid reactions disappear including at the exact deadline", () => {
  const peers = [
    peer("a", "agree", 100),
    peer("b", "question", 101),
    peer("c", "unknown", 200),
    peer("d", "idea", NaN),
    { id: "e", reaction: null },
  ];
  assert.deepEqual(reactionSummary(peers, 100, "a"), [
    { kind: "question", count: 1, own: false },
  ]);
  assert.deepEqual(reactionSummary(peers, 101, "b"), []);
});
test("replacing a reaction changes its group without accumulating history or changing order", () => {
  const peers = [peer("a", "break"), peer("b", "agree"), peer("c", "idea")];
  assert.deepEqual(
    reactionSummary(peers, 50, "c").map((g) => g.kind),
    ["agree", "idea", "break"],
  );
  peers[2].reaction = { id: "new-c", kind: "agree", expires: 200 };
  assert.deepEqual(reactionSummary(peers, 60, "c"), [
    { kind: "agree", count: 2, own: true },
    { kind: "break", count: 1, own: false },
  ]);
});
