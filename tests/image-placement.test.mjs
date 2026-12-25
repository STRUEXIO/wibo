import test from "node:test";
import assert from "node:assert/strict";
import {
  planImagePlacement,
  imagePlacementItems,
  placementAssets,
  placementDraft,
  movePlacementImage,
} from "../src/image-placement.ts";
import { EditorHistory } from "../src/editor.ts";
import { newItem } from "../src/model.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
const asset = (width = 1200, height = 600) => ({
  id: crypto.randomUUID(),
  name: "Bild",
  width,
  height,
  media_type: "image/webp",
});
test("placement drafts retain ordering deselection and columns across additional uploads", () => {
  assert.deepEqual(placementDraft(["a", "b", "c"], false), {
    order: ["a", "b", "c"],
    selected: [],
    columns: 3,
  });
  const previous = { order: ["c", "a", "b"], selected: ["c", "a"], columns: 2 };
  assert.deepEqual(placementDraft(["a", "b", "c", "d"], true, previous), {
    order: ["c", "a", "b", "d"],
    selected: ["c", "a", "d"],
    columns: 2,
  });
  assert.deepEqual(placementDraft(["b", "c", "d"], true, previous), {
    order: ["c", "b", "d"],
    selected: ["c", "d"],
    columns: 2,
  });
  assert.equal(
    placementDraft(
      Array.from({ length: 25 }, (_, n) => String(n)),
      true,
    ).selected.length,
    20,
  );
  assert.deepEqual(previous, {
    order: ["c", "a", "b"],
    selected: ["c", "a"],
    columns: 2,
  });
});
test("moving selected images skips unselected files and preserves input arrays", () => {
  const order = ["a", "b", "c", "d"],
    selected = ["a", "c", "d"];
  assert.deepEqual(movePlacementImage(order, selected, "c", -1), [
    "c",
    "b",
    "a",
    "d",
  ]);
  assert.deepEqual(movePlacementImage(order, selected, "a", 1), [
    "c",
    "b",
    "a",
    "d",
  ]);
  for (const [id, direction] of [
    ["a", -1],
    ["d", 1],
    ["b", -1],
    ["missing", 1],
    ["a", 0],
  ])
    assert.equal(movePlacementImage(order, selected, id, direction), order);
  assert.deepEqual(order, ["a", "b", "c", "d"]);
  assert.deepEqual(selected, ["a", "c", "d"]);
});
test("reordered image identities drive the actual grid positions and z order", () => {
  const files = [asset(400, 200), asset(200, 400), asset(80, 80)],
    original = files.map((file) => file.id);
  const reordered = movePlacementImage(original, original, original[2], -1);
  const items = imagePlacementItems(
    placementAssets(reordered, files),
    2,
    { x: 800, y: -300 },
    [],
  );
  assert.deepEqual(
    items.map((item) => item.assetId),
    [original[0], original[2], original[1]],
  );
  assert.ok(items[1].x > items[0].x);
  assert.ok(items[2].y > items[0].y);
  assert.deepEqual(
    items.map((item) => item.z),
    [1, 2, 3],
  );
});
test("batch image layouts preserve proportions no enlargement spacing and selection order in all column counts", () => {
  const assets = [
    asset(),
    asset(200, 800),
    asset(80, 50),
    asset(4096, 4096),
    asset(350, 100),
  ];
  for (let columns = 1; columns <= 5; columns++) {
    const plan = planImagePlacement(assets, columns);
    assert.equal(plan.positions.length, assets.length);
    for (let n = 0; n < assets.length; n++) {
      const p = plan.positions[n];
      assert.ok(
        Math.abs(p.width / p.height - assets[n].width / assets[n].height) <
          1e-9,
      );
      assert.ok(
        p.width <= 480 &&
          p.height <= 480 &&
          p.width <= assets[n].width &&
          p.height <= assets[n].height,
      );
      for (let j = n + 1; j < assets.length; j++) {
        const q = plan.positions[j];
        assert.ok(
          p.x + p.width + 32 <= q.x + 1e-9 ||
            q.x + q.width + 32 <= p.x + 1e-9 ||
            p.y + p.height + 32 <= q.y + 1e-9 ||
            q.y + q.height + 32 <= p.y + 1e-9,
        );
      }
    }
  }
});
test("invalid image selections columns and dimensions fail without partial placement", () => {
  const thin = planImagePlacement([asset(1, 4096), asset(4096, 1)], 2);
  assert.equal(thin.positions[0].width / thin.positions[0].height, 1 / 4096);
  assert.equal(thin.positions[1].width / thin.positions[1].height, 4096);
  const a = asset();
  for (const assets of [
    [],
    [a, a],
    Array.from({ length: 21 }, () => asset()),
    [asset(0, 1)],
    [asset(NaN, 2)],
    [asset(4097, 2)],
  ])
    assert.throws(() => planImagePlacement(assets, 3));
  for (const columns of [0, 6, 1.2, NaN])
    assert.throws(() => planImagePlacement([a], columns));
  assert.equal(
    planImagePlacement(
      Array.from({ length: 20 }, () => asset()),
      5,
    ).positions.length,
    20,
  );
});
test("placement resolves current assets by identity preserving order and rejects missing or generic attachments", () => {
  const a = asset(),
    b = asset();
  assert.deepEqual(
    placementAssets([b.id, a.id], [{ ...a, name: "Neu" }, b]).map(
      (a) => a.name,
    ),
    ["Bild", "Neu"],
  );
  for (const ids of [[], [a.id, a.id], ["missing"]])
    assert.throws(() => placementAssets(ids, [a]));
  assert.throws(() => placementAssets([a.id], [{ ...a, media_type: null }]));
});
test("new images center together above existing objects and undo redo in one history entry", () => {
  const assets = [asset(), asset(300, 900), asset(80, 80)],
    old = { ...newItem("rectangle", 0, 0), z: 12, lock: "all" };
  const items = imagePlacementItems(assets, 2, { x: 500, y: 700 }, [old]);
  assert.deepEqual(
    items.map((i) => i.assetId),
    assets.map((a) => a.id),
  );
  assert.deepEqual(
    items.map((i) => i.z),
    [13, 14, 15],
  );
  assert.equal(new Set(items.map((i) => i.id)).size, 3);
  assert.ok(items.every((i) => !i.crop));
  assert.equal(
    (Math.min(...items.map((i) => i.x)) +
      Math.max(...items.map((i) => i.x + i.width))) /
      2,
    500,
  );
  assert.equal(
    (Math.min(...items.map((i) => i.y)) +
      Math.max(...items.map((i) => i.y + i.height))) /
      2,
    700,
  );
  const history = new EditorHistory();
  history.record([old], items);
  const normalized = sceneSchema.parse({ elements: [old, ...items] }).elements;
  const undo = history.step(normalized);
  assert.equal(undo.items.length, 3);
  assert.ok(undo.items.every((i) => i.isDeleted));
  const redo = history.step([old, ...undo.items], true);
  assert.equal(redo.items.length, 3);
  assert.ok(redo.items.every((i) => !i.isDeleted));
  assert.equal(old.lock, "all");
});
test("image placement refuses exhausted scene capacity and off-board coordinates", () => {
  const a = asset();
  assert.throws(() =>
    imagePlacementItems(
      [a],
      1,
      { x: 0, y: 0 },
      Array.from({ length: 10000 }, () => ({ z: 0, isDeleted: true })),
    ),
  );
  for (const x of [NaN, Infinity, 2000000])
    assert.throws(() => imagePlacementItems([a], 1, { x, y: 0 }, []));
});
