import { test } from "node:test";
import assert from "node:assert/strict";
import { presenceInput } from "../server/presence.mjs";

test("presence accepts bounded board coordinates and at most twenty selected objects", () => {
  const input = {
    type: "presence",
    cursor: { x: -1000000, y: 1000000 },
    selection: Array.from({ length: 20 }, (_, n) => `object-${n}`),
  };
  assert.deepEqual(presenceInput.parse(input), input);
  assert.ok(
    presenceInput.safeParse({ ...input, cursor: null, selection: [] }).success,
  );
});
test("presence rejects identity spoofing, invalid coordinates and oversized selections", () => {
  const input = { type: "presence", cursor: null, selection: [] };
  for (const change of [
    { id: "someone" },
    { name: "Administrator" },
    { role: "owner" },
    { color: "url(remote)" },
    { cursor: { x: Infinity, y: 0 } },
    { cursor: { x: 1000001, y: 0 } },
    { cursor: { x: 0, y: NaN } },
    { selection: Array(21).fill("a") },
    { selection: ["a".repeat(121)] },
    { type: "scene" },
  ]) {
    assert.equal(
      presenceInput.safeParse({ ...input, ...change }).success,
      false,
    );
  }
});
