import test from "node:test";
import assert from "node:assert/strict";
import { handEntries, ownHandPage } from "../src/hand-navigation.ts";
const peer = (id, name, time) => ({
  id,
  name,
  hand: { id: `hand-${id}`, raisedAt: time },
});

test("hand search keeps global order and positions with literal normalized words", () => {
  const peers = Object.freeze([
    peer("b", "Zoë [2]", 20),
    peer("a", "Änne Müller", 10),
    peer("c", "Zoë Extra", 30),
    { id: "d", name: "Zoë", hand: null },
  ]);
  assert.deepEqual(
    handEntries(peers, "zoe [2]").map(({ peer, position }) => [
      peer.id,
      position,
    ]),
    [["b", 2]],
  );
  assert.deepEqual(
    handEntries(peers, "  muller anne ").map(({ peer, position }) => [
      peer.id,
      position,
    ]),
    [["a", 1]],
  );
  assert.deepEqual(
    handEntries(peers, "3 extra").map(({ peer, position }) => [
      peer.id,
      position,
    ]),
    [["c", 3]],
  );
  assert.deepEqual(handEntries(peers, ".*"), []);
  assert.deepEqual(
    peers.map((p) => p.id),
    ["b", "a", "c", "d"],
  );
});

test("own hand reveal uses full queue pages and ignores absent or lowered hands", () => {
  const peers = Array.from({ length: 45 }, (_, i) =>
    peer(String(i), `Person ${i + 1}`, i),
  );
  for (const [index, limit] of [
    [0, 20],
    [19, 20],
    [20, 40],
    [39, 40],
    [40, 60],
  ])
    assert.deepEqual(ownHandPage(peers, String(index)), {
      handId: `hand-${index}`,
      limit,
    });
  assert.equal(ownHandPage(peers, "missing"), undefined);
  assert.equal(
    ownHandPage([{ id: "self", name: "Self", hand: null }], "self"),
    undefined,
  );
});

test("live removals and renewed hands recompute positions without stale search entries", () => {
  const peers = [
    peer("a", "Same Name", 1),
    peer("b", "Same Name", 2),
    peer("c", "Same Name", 3),
  ];
  assert.deepEqual(
    handEntries(peers, "Same").map((e) => e.position),
    [1, 2, 3],
  );
  peers[0].hand = null;
  peers[1].hand = { id: "new-b", raisedAt: 4 };
  assert.deepEqual(
    handEntries(peers).map(({ peer, position }) => [peer.id, position]),
    [
      ["c", 1],
      ["b", 2],
    ],
  );
  assert.deepEqual(ownHandPage(peers, "b"), { handId: "new-b", limit: 20 });
});
