import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { completeHand } from "../server/hand-moderation.mjs";
import { completeHandInput } from "../shared/hands.mjs";

function fixture() {
  const actor = { boardId: "a", readyState: 1 };
  const target = {
    boardId: "a",
    readyState: 1,
    presence: { id: randomUUID() },
    hand: { id: randomUUID(), raisedAt: 1 },
  };
  const input = {
    type: "complete-hand",
    requestId: randomUUID(),
    peerId: target.presence.id,
    handId: target.hand.id,
  };
  return { actor, target, input, clients: new Set([actor, target]) };
}
const allowed = async () => ({
  role: "editor",
  capabilities: { workshop: true },
});

test("hand moderation accepts only bounded correlation and exact hand identities", () => {
  const { input } = fixture();
  assert.equal(completeHandInput.safeParse(input).success, true);
  for (const patch of [
    { peerId: "" },
    { handId: "all" },
    { requestId: 1 },
    { by: "Admin" },
    { raised: false },
  ])
    assert.equal(
      completeHandInput.safeParse({ ...input, ...patch }).success,
      false,
    );
});

test("workshop capability is authoritative and denied requests preserve hands", async () => {
  for (const access of [
    null,
    { role: "viewer" },
    { role: "owner", capabilities: { workshop: false } },
  ]) {
    const f = fixture();
    const before = structuredClone(f.target.hand);
    assert.equal(
      (
        await completeHand(
          f.clients,
          f.actor,
          f.input,
          async () => access,
          () => false,
        )
      ).status,
      "forbidden",
    );
    assert.deepEqual(f.target.hand, before);
  }
  const f = fixture();
  const result = await completeHand(
    f.clients,
    f.actor,
    f.input,
    async () => ({ role: "viewer", capabilities: { workshop: true } }),
    () => false,
  );
  assert.equal(result.status, "completed");
  assert.equal(result.target, f.target);
  assert.equal(f.target.hand, null);
});

test("moderation cannot affect another board, a disconnected peer or a renewed hand", async () => {
  for (const patch of [
    { boardId: "other" },
    { readyState: 3 },
    { hand: { id: randomUUID(), raisedAt: 2 } },
  ]) {
    const f = fixture();
    Object.assign(f.target, patch);
    const before = structuredClone(f.target.hand);
    assert.equal(
      (await completeHand(f.clients, f.actor, f.input, allowed, () => false))
        .status,
      "stale",
    );
    assert.deepEqual(f.target.hand, before);
  }
});

test("target is rechecked after asynchronous authorization and duplicate completion is harmless", async () => {
  const f = fixture();
  const result = await completeHand(
    f.clients,
    f.actor,
    f.input,
    async () => {
      f.target.hand = { id: randomUUID(), raisedAt: 5 };
      return allowed();
    },
    () => false,
  );
  assert.equal(result.status, "stale");
  assert.equal(f.target.hand.raisedAt, 5);
  f.input.handId = f.target.hand.id;
  assert.equal(
    (await completeHand(f.clients, f.actor, f.input, allowed, () => false))
      .status,
    "completed",
  );
  assert.equal(
    (await completeHand(f.clients, f.actor, f.input, allowed, () => false))
      .status,
    "stale",
  );
});

test("authorization failure and shutdown leave hands unchanged", async () => {
  const f = fixture();
  const before = structuredClone(f.target.hand);
  await assert.rejects(
    completeHand(
      f.clients,
      f.actor,
      f.input,
      async () => {
        throw Error("Database unavailable");
      },
      () => false,
    ),
  );
  assert.equal(
    (await completeHand(f.clients, f.actor, f.input, allowed, () => true))
      .status,
    "unavailable",
  );
  f.actor.readyState = 3;
  assert.equal(
    (await completeHand(f.clients, f.actor, f.input, allowed, () => false))
      .status,
    "unavailable",
  );
  assert.deepEqual(f.target.hand, before);
});
