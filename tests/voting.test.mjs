import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  changeVoting,
  emptyVoting,
  votingSnapshot,
  votingCommand,
} from "../shared/voting.mjs";
const items = [
  { id: "a", text: "Idee A", type: "box", isDeleted: false, lock: "all" },
  { id: "b", text: "Idee B", type: "box", isDeleted: false },
];
const start = (revision = 0) => ({
  action: "start",
  id: randomUUID(),
  revision,
  title: "Prioritäten",
  budget: 3,
  perObject: 2,
  targets: ["a", "b"],
});
const change = (state, command, actor = "one", objects = items) =>
  changeVoting(state, command, objects, 1000, actor, "Host");
const ballot = (state, allocations, version = 0) => ({
  action: "ballot",
  roundId: state.round.id,
  version,
  allocations,
});
const close = (state) =>
  change(state, { action: "close", roundId: state.round.id });
test("voting freezes labels without changing locked objects and rejects missing or duplicate targets", () => {
  const before = structuredClone(items),
    command = start(),
    state = change(emptyVoting(), command);
  assert.deepEqual(items, before);
  assert.equal(state.round.targets[0].label, "Idee A");
  assert.throws(
    () => change(emptyVoting(), { ...command, targets: ["a", "a"] }),
    (e) => e.status === 422,
  );
  assert.throws(
    () => change(emptyVoting(), { ...command, targets: ["a", "missing"] }),
    (e) => e.status === 409,
  );
  assert.throws(
    () => change(emptyVoting(), { ...command, perObject: 4 }),
    (e) => e.status === 422,
  );
  assert.throws(
    () => change(state, start(state.revision)),
    (e) => e.status === 409,
  );
});
test("budgets, per-object limits, duplicate targets and foreign targets cannot inflate ballots", () => {
  const state = change(emptyVoting(), start());
  for (const allocations of [
    [
      { objectId: "a", count: 2 },
      { objectId: "b", count: 2 },
    ],
    [{ objectId: "a", count: 3 }],
    [
      { objectId: "a", count: 1 },
      { objectId: "a", count: 1 },
    ],
    [{ objectId: "foreign", count: 1 }],
  ])
    assert.throws(
      () => change(state, ballot(state, allocations)),
      (e) => e.status === 422,
    );
  assert.equal(state.round.ballots.length, 0);
  for (const input of [
    { ...start(), actor: "victim" },
    { ...start(), budget: 0 },
    { ...start(), targets: ["a"] },
    ballot(state, [{ objectId: "a", count: -1 }]),
  ])
    assert.equal(votingCommand.safeParse(input).success, false);
});
test("private projection exposes only my points until closure and no identities even in results", () => {
  let state = change(emptyVoting(), start());
  state = change(
    state,
    ballot(state, [{ objectId: "a", count: 2 }]),
    "secret-one",
  );
  state = change(
    state,
    ballot(state, [{ objectId: "b", count: 1 }]),
    "secret-two",
  );
  const mine = votingSnapshot(state, "secret-one"),
    other = votingSnapshot(state, "new-person");
  assert.equal(mine.round.results, null);
  assert.deepEqual(mine.round.mine.allocations, [{ objectId: "a", count: 2 }]);
  assert.deepEqual(other.round.mine.allocations, []);
  assert.equal(other.round.participants, 2);
  assert.ok(!JSON.stringify(mine).includes("secret-"));
  assert.ok(!JSON.stringify(other).includes("ballots"));
  const result = votingSnapshot(close(state), "new-person");
  assert.deepEqual(
    result.round.results.map((r) => r.count),
    [2, 1],
  );
  assert.ok(!JSON.stringify(result).includes("secret-"));
});
test("same voter conflicts across tabs, retries are idempotent and points can be returned", () => {
  const initial = change(emptyVoting(), start()),
    command = ballot(initial, [{ objectId: "a", count: 2 }]);
  let state = change(initial, command);
  assert.deepEqual(change(state, command), state);
  assert.throws(
    () => change(state, ballot(state, [{ objectId: "b", count: 1 }])),
    (e) => e.status === 409,
  );
  state = change(state, ballot(state, [], 1));
  assert.equal(votingSnapshot(state, "one").round.participants, 0);
  assert.equal(state.round.ballots[0].version, 2);
  assert.equal(state.round.ballots[0].allocations.length, 0);
});
test("closing includes committed points, prevents changes and stale rounds, preserves ten aggregate results", () => {
  let state = change(emptyVoting(), start());
  const oldId = state.round.id;
  state = change(
    state,
    ballot(state, [{ objectId: "a", count: 1 }]),
    "one",
    [],
  ); // deleted targets keep their frozen choice
  state = close(state);
  assert.deepEqual(close(state), state);
  assert.throws(
    () => change(state, ballot(state, [], 1)),
    (e) => e.status === 409,
  );
  assert.throws(
    () => change(state, start(0)),
    (e) => e.status === 409,
  );
  state = change(state, start(state.revision));
  assert.equal(state.history[0].results[0].count, 1);
  assert.ok(!JSON.stringify(state.history).includes("ballots"));
  assert.throws(
    () => change(state, { action: "close", roundId: oldId }),
    (e) => e.status === 409,
  );
  for (let i = 0; i < 12; i++) {
    state = close(state);
    state = change(state, start(state.revision));
  }
  assert.equal(state.history.length, 10);
});
test("participant cap rejects new identities but retains existing voters' ability to correct", () => {
  let state = change(emptyVoting(), start());
  state = {
    ...state,
    round: {
      ...state.round,
      ballots: Array.from({ length: 500 }, (_, i) => ({
        actor: String(i),
        version: 1,
        allocations: [{ objectId: "a", count: 1 }],
      })),
    },
  };
  assert.throws(
    () => change(state, ballot(state, [{ objectId: "a", count: 1 }]), "extra"),
    (e) => e.status === 422,
  );
  const next = change(state, ballot(state, [], 1), "0");
  assert.equal(next.round.ballots.length, 500);
});
