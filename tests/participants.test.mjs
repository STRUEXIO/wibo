import test from "node:test";
import assert from "node:assert/strict";
import { participantList, participantPoint } from "../src/participants.ts";
import { centerCamera } from "../src/navigation.ts";
const peer = (id, name, extra = {}) => ({
  id,
  name,
  role: "editor",
  cursor: null,
  selection: [],
  view: null,
  invitation: null,
  color: "#123456",
  ...extra,
});

test("participant search combines normalized words, roles and own identity literally", () => {
  const peers = [
    peer("a", "Zürich [2]", { role: "owner" }),
    peer("b", "Zürich Budget"),
    peer("c", "Guest", { role: "viewer" }),
  ];
  assert.deepEqual(
    participantList(peers, "a", "zurich besitzer du", "all", "all").map(
      (p) => p.id,
    ),
    ["a"],
  );
  assert.deepEqual(
    participantList(peers, "a", "[2]", "all", "all").map((p) => p.id),
    ["a"],
  );
  assert.equal(participantList(peers, "a", ".*", "all", "all").length, 0);
  assert.deepEqual(
    participantList(peers, "a", "betrachter", "all", "all").map((p) => p.id),
    ["c"],
  );
});
test("participant role and activity filters compose without excluding self or guest readers", () => {
  const peers = [
    peer("a", "Owner", { role: "owner", view: { kind: "canvas" } }),
    peer("b", "Guest", { role: "viewer", hand: { id: "h", raisedAt: 1 } }),
    peer("c", "Editor"),
  ];
  assert.deepEqual(
    participantList(peers, "b", "", "viewer", "hands").map((p) => p.id),
    ["b"],
  );
  assert.deepEqual(
    participantList(peers, "a", "", "owner", "sharing").map((p) => p.id),
    ["a"],
  );
  assert.equal(participantList(peers, "a", "", "viewer", "sharing").length, 0);
  assert.equal(participantList(peers, "a", "", "editor", "hands").length, 0);
});
test("raised-hand filter retains chronological order including deterministic ties", () => {
  const peers = [
    peer("self", "A", { hand: { id: "s", raisedAt: 30 } }),
    peer("b", "Birgit", { hand: { id: "b", raisedAt: 10 } }),
    peer("a", "Z", { hand: { id: "a", raisedAt: 10 } }),
    peer("bad", "Invalid", { hand: { id: "bad", raisedAt: NaN } }),
  ];
  assert.deepEqual(
    participantList(peers, "self", "", "all", "hands").map((p) => p.id),
    ["a", "b", "self"],
  );
  assert.deepEqual(
    participantList(peers, "self", "Birgit", "all", "hands").map((p) => p.id),
    ["b"],
  );
});
test("ordinary participant order puts self first and uses natural names with stable duplicate ties without mutation", () => {
  const peers = Object.freeze(
    [
      peer("b", "Gast 2"),
      peer("a", "Gast 2"),
      peer("c", "Gast 10"),
      peer("self", "Zoe"),
    ].map(Object.freeze),
  );
  assert.deepEqual(
    participantList(peers, "self", "", "all", "all").map((p) => p.id),
    ["self", "a", "b", "c"],
  );
  assert.deepEqual(
    peers.map((p) => p.id),
    ["b", "a", "c", "self"],
  );
});
test("participant search includes results beyond the initial display page and updates when people leave", () => {
  const peers = Array.from({ length: 75 }, (_, i) =>
    peer(String(i), `Person ${i}`),
  );
  assert.equal(
    participantList(peers, "0", "Person 74", "all", "all")[0].id,
    "74",
  );
  assert.equal(
    participantList(peers.slice(0, 74), "0", "Person 74", "all", "all").length,
    0,
  );
});
test("cursor jumps reject unavailable or invalid coordinates and center a copied point without changing zoom", () => {
  for (const cursor of [
    null,
    { x: NaN, y: 0 },
    { x: 0, y: Infinity },
    { x: 1000001, y: 0 },
    { x: 0, y: -1000001 },
  ])
    assert.equal(participantPoint(peer("a", "A", { cursor })), null);
  assert.equal(participantPoint(undefined), null);
  const original = peer("a", "A", { cursor: { x: -200, y: 400 } }),
    point = participantPoint(original);
  assert.notEqual(point, original.cursor);
  const view = centerCamera(
    point,
    { x: 10, y: 20, z: 2 },
    { width: 800, height: 600 },
  );
  assert.deepEqual(view, { x: 800, y: -500, z: 2 });
  assert.deepEqual(original.cursor, { x: -200, y: 400 });
});
