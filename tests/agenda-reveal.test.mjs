import test from "node:test";
import assert from "node:assert/strict";
import { agendaReveal } from "../src/agenda-navigation.ts";
import { newItem } from "../src/model.ts";
const frames = () =>
  Array.from({ length: 45 }, (_, i) => ({
    ...newItem("frame", i * 500, 0),
    frameOrder: i,
  }));

test("active sections are revealed in full 20-row pages across both boundaries", () => {
  const items = frames();
  for (const [index, limit] of [
    [0, 20],
    [19, 20],
    [20, 40],
    [34, 40],
    [39, 40],
    [40, 60],
    [44, 60],
  ])
    assert.deepEqual(agendaReveal(items, items[index].id), {
      id: items[index].id,
      limit,
    });
});

test("reveal follows live presentation order rather than scene array or geometry", () => {
  const items = frames();
  const target = items[34];
  const before = JSON.stringify(items);
  assert.equal(agendaReveal([...items].reverse(), target.id).limit, 40);
  assert.equal(
    agendaReveal(
      items.map((item) =>
        item.id === target.id ? { ...item, frameOrder: -1, x: 9000 } : item,
      ),
      target.id,
    ).limit,
    20,
  );
  assert.equal(JSON.stringify(items), before);
});

test("deleted and nonframe items do not inflate reveal limits, locked sections remain reachable", () => {
  const items = frames();
  const target = { ...items[20], lock: "all" };
  const scene = [
    newItem("box", 0, 0),
    ...items.map((item, index) =>
      index === 0 ? { ...item, isDeleted: true } : index === 20 ? target : item,
    ),
  ];
  assert.deepEqual(agendaReveal(scene, target.id), {
    id: target.id,
    limit: 20,
  });
  assert.equal(agendaReveal(scene, items[0].id), undefined);
});

test("missing active section never chooses a different frame", () => {
  const items = frames();
  assert.equal(agendaReveal(items), undefined);
  assert.equal(agendaReveal(items, "missing"), undefined);
  assert.equal(agendaReveal([], items[0].id), undefined);
  const note = newItem("box", 0, 0);
  assert.equal(agendaReveal([note], note.id), undefined);
});
