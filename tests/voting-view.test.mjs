import test from "node:test";
import assert from "node:assert/strict";
import {
  votingCandidates,
  ballotTargets,
  rankedResults,
  votingCsv,
} from "../src/voting-view.ts";
import { newItem } from "../src/model.ts";

const results = [
  { id: "c", label: "Dritte Idee", count: 1 },
  { id: "a", label: "Zürich Budget", count: 3 },
  { id: "b", label: "Réserve Budget", count: 3 },
  { id: "d", label: "Ohne Punkte [x]", count: 0 },
];
const round = {
  id: "round",
  title: "Priorität?",
  budget: 5,
  perObject: 3,
  startedAt: 1000,
  closedAt: 2000,
  startedBy: "Moderator",
  participants: 2,
  results,
};

test("voting setup searches all candidates with normalized literal words and preserves hidden selection", () => {
  const items = Array.from({ length: 230 }, (_, index) => ({
    ...newItem("box", index, 0),
    id: `n${index}`,
    text: `Idee ${index}`,
  }));
  items[229].text = "Zürich Réserve [x]";
  const selected = ["n3", "n229", "missing"];
  const before = structuredClone({ items, selected });
  assert.deepEqual(
    votingCandidates(items, "reserve ZURICH", selected, false).map((i) => i.id),
    ["n229"],
  );
  assert.deepEqual(
    votingCandidates(items, "[x]", selected, true).map((i) => i.id),
    ["n229"],
  );
  assert.equal(votingCandidates(items, "", selected, true).length, 2);
  assert.equal(votingCandidates(items, ".*", selected, false).length, 0);
  assert.deepEqual({ items, selected }, before);
});

test("voting setup excludes removed candidates while keeping fully locked objects available", () => {
  const a = {
    ...newItem("rectangle", 0, 0),
    id: "a",
    text: "Gesperrt",
    lock: "all",
  };
  const b = { ...a, id: "b", isDeleted: true };
  assert.deepEqual(
    votingCandidates([a, b], "", ["a", "b"], true).map((i) => i.id),
    ["a"],
  );
  assert.equal(
    votingCandidates([{ ...a, text: "" }], "rectangle", [], false).length,
    1,
  );
});

test("ballot filters use only own allocations without changing counts or budget and search every target", () => {
  const targets = Array.from({ length: 100 }, (_, index) => ({
    id: `n${index}`,
    label: `Vorschlag ${index}`,
  }));
  targets[99].label = "Béla Zürich";
  const allocations = [
    { objectId: "n3", count: 2 },
    { objectId: "n99", count: 1 },
  ];
  const before = structuredClone({ targets, allocations });
  assert.equal(ballotTargets(targets, allocations, "", "mine").length, 2);
  assert.equal(ballotTargets(targets, allocations, "", "unused").length, 98);
  assert.deepEqual(
    ballotTargets(targets, allocations, "zurich bela", "mine").map((t) => t.id),
    ["n99"],
  );
  assert.equal(
    ballotTargets(targets, allocations, "zurich", "unused").length,
    0,
  );
  assert.deepEqual({ targets, allocations }, before);
  assert.equal(ballotTargets(targets, [], "", "mine").length, 0);
});

test("ranked results keep competition ranks and global shares across search and score filters", () => {
  const before = structuredClone(results);
  assert.deepEqual(
    rankedResults(results).map((r) => [r.id, r.rank]),
    [
      ["a", 1],
      ["b", 1],
      ["c", 3],
      ["d", 4],
    ],
  );
  const match = rankedResults(results, "dritte", "points");
  assert.equal(match.length, 1);
  assert.equal(match[0].rank, 3);
  assert.ok(Math.abs(match[0].share - 100 / 7) < 1e-10);
  assert.equal(rankedResults(results, "[x]", "zero")[0].rank, 4);
  assert.equal(rankedResults(results, "budget reserve", "points")[0].rank, 1);
  assert.equal(rankedResults(results, "budget", "zero").length, 0);
  assert.deepEqual(results, before);
});

test("zero-vote results produce rank-one ties and finite zero shares", () => {
  const zero = results.map((r) => ({ ...r, count: 0 }));
  assert.ok(rankedResults(zero).every((r) => r.rank === 1 && r.share === 0));
  assert.equal(rankedResults(zero, "", "points").length, 0);
  assert.deepEqual(rankedResults([]), []);
  const csv = votingCsv({ ...round, participants: 0, results: zero }, "Board");
  assert.equal(csv.text.includes("NaN"), false);
  assert.equal((csv.text.match(/"0.00"/g) || []).length, 4);
});

test("closed-result CSV contains all targets, rules, fixed labels, UTC timestamps and global ranks", () => {
  const csv = votingCsv(round, "Workshop");
  assert.ok(csv.text.startsWith('\ufeff"Board";"Frage";'));
  assert.equal(csv.text.split("\r\n").length, 6);
  assert.match(
    csv.text,
    /"1970-01-01T00:00:01.000Z";"1970-01-01T00:00:02.000Z";"2";"5";"3";"7";"3";"c"/,
  );
  assert.match(csv.text, /"4";"d";"Ohne Punkte \[x\]";"0";"0.00"/);
  assert.match(csv.text, /"Zürich Budget";"3";"42.86"/);
});

test("result export rejects open rounds and explicitly excludes ballot identities and individual votes", () => {
  assert.throws(
    () => votingCsv({ ...round, closedAt: null }, "Board"),
    /zuerst beenden/,
  );
  const augmented = {
    ...round,
    ballots: [
      {
        actor: "SECRET_ACTOR",
        allocations: [{ objectId: "SECRET_ITEM", count: 5 }],
      },
    ],
    mine: { version: 1, allocations: [] },
    startedBy: "PRIVATE_NAME",
  };
  const csv = votingCsv(augmented, "Board");
  for (const privateValue of [
    "SECRET_ACTOR",
    "SECRET_ITEM",
    "PRIVATE_NAME",
    "allocations",
    "ballots",
  ])
    assert.equal(csv.text.includes(privateValue), false);
});

test("voting CSV applies shared formula protection and quotes Unicode multiline labels with safe filenames", () => {
  const csv = votingCsv(
    {
      ...round,
      title: '../=Frage:"' + "x".repeat(150),
      results: [{ id: "=id", label: ' =SUM(A1)\n"Zürich";dann', count: 1 }],
    },
    "=Board",
  );
  assert.match(csv.text, /"'=Board"/);
  assert.match(csv.text, /"'=id"/);
  assert.ok(csv.text.includes('"\' =SUM(A1)\n""Zürich"";dann"'));
  assert.ok(csv.name.length < 125);
  assert.equal(/[<>:"/\\|?*\u0000-\u001f]/.test(csv.name), false);
});
