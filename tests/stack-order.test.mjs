import test from "node:test";
import assert from "node:assert/strict";
import { newItem, merge, update } from "../src/model.ts";
import { arrangeStack } from "../src/stack-order.ts";
import { EditorHistory, allowedChange } from "../src/editor.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
} from "../server/scene.mjs";
const fixture = (zs = [0, 1, 2, 3, 4]) =>
  zs.map((z, n) => ({
    ...newItem("rectangle", n * 30, 0),
    id: String(n),
    index: String(n),
    z,
    text: `Objekt ${n}`,
  }));
const apply = (scene, changes) =>
  merge({ elements: scene, files: {} }, { elements: changes, files: {} })
    .elements;
const order = (scene) =>
  apply(scene, [])
    .filter((i) => !i.isDeleted)
    .map((i) => i.id);
const moved = (scene, ids, action) =>
  apply(scene, arrangeStack(scene, ids, action));

test("single-step ordering crosses exactly one neighbor, in both directions", () => {
  const scene = fixture();
  assert.deepEqual(order(moved(scene, ["1"], "forward")), [
    "0",
    "2",
    "1",
    "3",
    "4",
  ]);
  assert.deepEqual(order(moved(scene, ["3"], "backward")), [
    "0",
    "1",
    "3",
    "2",
    "4",
  ]);
  assert.deepEqual(order(moved(scene, ["1"], "front")), [
    "0",
    "2",
    "3",
    "4",
    "1",
  ]);
  assert.deepEqual(order(moved(scene, ["3"], "back")), [
    "3",
    "0",
    "1",
    "2",
    "4",
  ]);
});

test("contiguous and separated selections preserve internal order at each step", () => {
  const scene = fixture();
  assert.deepEqual(order(moved(scene, ["1", "2"], "forward")), [
    "0",
    "3",
    "1",
    "2",
    "4",
  ]);
  assert.deepEqual(order(moved(scene, ["1", "2"], "backward")), [
    "1",
    "2",
    "0",
    "3",
    "4",
  ]);
  assert.deepEqual(order(moved(scene, ["0", "2", "4"], "forward")), [
    "1",
    "0",
    "3",
    "2",
    "4",
  ]);
  assert.deepEqual(order(moved(scene, ["0", "2", "4"], "backward")), [
    "0",
    "2",
    "1",
    "4",
    "3",
  ]);
  assert.deepEqual(order(moved(scene, ["3", "1"], "front")), [
    "0",
    "2",
    "4",
    "1",
    "3",
  ]);
});

test("edge and empty actions are true no-ops, deleted objects are excluded", () => {
  const scene = fixture();
  for (const [ids, action] of [
    [["4"], "forward"],
    [["0"], "backward"],
    [["3", "4"], "front"],
    [["0", "1"], "back"],
    [[], "front"],
    [["missing"], "back"],
    [scene.map((i) => i.id), "forward"],
  ])
    assert.deepEqual(arrangeStack(scene, ids, action), []);
  scene[2].isDeleted = true;
  const next = moved(scene, ["1", "2"], "forward");
  assert.deepEqual(order(next), ["0", "3", "1", "4"]);
  assert.deepEqual(
    next.find((i) => i.id === "2"),
    scene[2],
  );
});

test("legacy equal or missing z values and duplicate indices produce precise order", () => {
  const scene = fixture([0, 0, 0, 0, 0]);
  delete scene[2].z;
  assert.deepEqual(order(moved(scene, ["1"], "forward")), [
    "0",
    "2",
    "1",
    "3",
    "4",
  ]);
  scene.forEach((i) => (i.index = "same"));
  assert.deepEqual(order(moved(scene, ["3"], "backward")), [
    "0",
    "1",
    "3",
    "2",
    "4",
  ]);
});

test("reordering changes only z and version metadata, preserving groups, frames, anchors and styles", () => {
  const scene = fixture();
  scene[0].groupPath = ["outer", "inner"];
  scene[1].groupPath = ["outer"];
  scene[2] = { ...scene[2], type: "frame", frameOrder: 8 };
  scene[3] = {
    ...scene[3],
    type: "arrow",
    startBinding: { id: "0", side: "right" },
    endBinding: { id: "1", side: "left" },
  };
  const original = structuredClone(scene);
  for (const after of moved(scene, ["0", "2", "3"], "front")) {
    const before = scene.find((i) => i.id === after.id);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      if (!["z", "version", "versionNonce"].includes(key))
        assert.deepEqual(after[key], before[key]);
  }
  assert.deepEqual(scene, original);
  assert.deepEqual(order(moved(scene, ["0"], "forward")), [
    "1",
    "0",
    "2",
    "3",
    "4",
  ]);
});

test("either selected lock rejects the entire action on client and server", () => {
  for (const lock of ["all", "position"]) {
    const scene = fixture();
    scene[1].lock = lock;
    assert.throws(() => arrangeStack(scene, ["0", "1"], "front"), /gesperrte/);
    const changed = update(scene[1], { z: 30 });
    assert.equal(allowedChange(scene[1], changed), false);
    assert.equal(serverAllows(scene[1], changed), false);
  }
});

test("unselected locked objects remain byte-for-byte fixed when moving across them", () => {
  for (const lock of ["all", "position"]) {
    const scene = fixture([0, 10, 20, 30, 40]);
    scene[2].lock = lock;
    const next = moved(scene, ["1"], "forward");
    assert.deepEqual(order(next), ["0", "2", "1", "3", "4"]);
    assert.deepEqual(
      next.find((i) => i.id === "2"),
      scene[2],
    );
  }
});

test("locked equal-rank anchors reject impossible ordering without mutation", () => {
  const scene = fixture([0, 0, 0]);
  scene[1].lock = "all";
  scene[2].lock = "position";
  const original = structuredClone(scene);
  assert.throws(
    () => arrangeStack(scene, ["0"], "forward"),
    /kein freier Ebenenwert/,
  );
  assert.deepEqual(scene, original);
  scene[2].lock = "none";
  assert.deepEqual(order(moved(scene, ["0"], "forward")), ["1", "0", "2"]);
});

test("unrelated locked objects with identical z and index do not block valid ordering", () => {
  const scene = fixture([0, 0, 10, 20]);
  scene[0].lock = "all";
  scene[1].lock = "position";
  scene[0].index = scene[1].index = "same";
  const next = moved(scene, ["2"], "front");
  assert.deepEqual(order(next), ["0", "1", "3", "2"]);
  assert.deepEqual(
    next.find((i) => i.id === "0"),
    scene[0],
  );
  assert.deepEqual(
    next.find((i) => i.id === "1"),
    scene[1],
  );
});

test("schema boundaries are maintained without unbounded z increments", () => {
  for (const zs of [
    [1e9 - 2, 1e9 - 1, 1e9],
    [-1e9, -1e9 + 1, -1e9 + 2],
  ]) {
    const scene = fixture(zs);
    for (const action of ["forward", "backward", "front", "back"]) {
      const next = moved(scene, ["1"], action);
      assert.doesNotThrow(() => sceneSchema.parse({ elements: next }));
      assert.ok(
        next.every((i) => Number.isInteger(i.z) && Math.abs(i.z) <= 1e9),
      );
    }
  }
  assert.throws(() => arrangeStack(fixture(), ["1"], "invalid"), /Unbekannte/);
});

test("one history action restores all assigned ranks and preserves remote text", () => {
  const scene = fixture([0, 0, 0, 0, 0]);
  const changes = arrangeStack(scene, ["1", "2"], "front");
  const history = new EditorHistory();
  history.record(scene, changes);
  let next = apply(scene, changes);
  next = apply(next, [
    update(
      next.find((i) => i.id === "2"),
      { text: "Live-Änderung" },
    ),
  ]);
  const restored = apply(next, history.step(next).items);
  assert.deepEqual(order(restored), order(scene));
  assert.equal(restored.find((i) => i.id === "2").text, "Live-Änderung");
  assert.deepEqual(
    order(apply(restored, history.step(restored, true).items)),
    order(next),
  );
});

test("current received order is the basis for the next action", () => {
  const scene = fixture();
  const received = moved(scene, ["4"], "back");
  assert.deepEqual(order(moved(received, ["0"], "forward")), [
    "4",
    "1",
    "0",
    "2",
    "3",
  ]);
});

test("deterministic varied scenes preserve intended order and fixed anchors", () => {
  let seed = 1717;
  const random = (max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };
  for (let run = 0; run < 400; run++) {
    const scene = fixture(Array.from({ length: 8 }, () => random(7) - 3));
    scene.forEach((i) => {
      i.index = String(random(4));
      if (random(4) === 0) i.lock = "all";
    });
    const sorted = apply(scene, []);
    const selected = new Set(
      sorted.filter((i) => !i.lock && random(2)).map((i) => i.id),
    );
    for (const action of ["forward", "backward", "front", "back"]) {
      let expected = [...sorted];
      if (action === "front" || action === "back") {
        const chosen = sorted.filter((i) => selected.has(i.id)),
          rest = sorted.filter((i) => !selected.has(i.id));
        expected =
          action === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
      } else {
        const runs = [];
        for (const i of sorted) {
          const last = runs.at(-1);
          if (last && last.selected === selected.has(i.id)) last.items.push(i);
          else runs.push({ selected: selected.has(i.id), items: [i] });
        }
        if (action === "forward") {
          for (let n = 0; n < runs.length - 1; n++)
            if (runs[n].selected)
              runs[n].items.unshift(runs[n + 1].items.shift());
        } else {
          for (let n = 1; n < runs.length; n++)
            if (runs[n].selected) runs[n].items.push(runs[n - 1].items.pop());
        }
        expected = runs.flatMap((r) => r.items);
      }
      // Independent feasibility bound: increase z only when index ordering requires it.
      let minimum = -1e9,
        feasible = true;
      for (let n = 0; n < expected.length; n++) {
        if (
          n &&
          (expected[n - 1].index.localeCompare(expected[n].index) > 0 ||
            (expected[n - 1].index === expected[n].index &&
              scene.indexOf(expected[n - 1]) > scene.indexOf(expected[n])))
        )
          minimum++;
        if (expected[n].lock) {
          if (minimum > expected[n].z) feasible = false;
          minimum = expected[n].z;
        }
      }
      if (!feasible && expected.some((i, n) => i.id !== sorted[n].id)) {
        assert.throws(
          () => arrangeStack(scene, [...selected], action),
          /kein freier/,
        );
        continue;
      }
      const changes = arrangeStack(scene, [...selected], action);
      const next = apply(scene, changes);
      assert.deepEqual(
        order(next),
        expected.map((i) => i.id),
      );
      for (const item of sorted.filter((i) => i.lock))
        assert.deepEqual(
          next.find((i) => i.id === item.id),
          item,
        );
      assert.ok(
        changes.every(
          (i) =>
            allowedChange(
              scene.find((old) => old.id === i.id),
              i,
            ) &&
            serverAllows(
              scene.find((old) => old.id === i.id),
              i,
            ),
        ),
      );
    }
  }
});
