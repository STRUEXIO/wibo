import test from "node:test";
import assert from "node:assert/strict";
import { newItem } from "../src/model.ts";
import {
  findBoardItems,
  nextResult,
  sceneMap,
  visibleWorld,
  centerCamera,
  mapPoint,
} from "../src/navigation.ts";
const item = (type, text, x = 0, y = 0) => ({ ...newItem(type, x, y), text });

test("board content search combines words, diacritics, descriptions and explicit types", () => {
  const note = item("rectangle", "Nächste Schritte\nÜberprüfung"),
    image = item("image", "Übersicht für Café"),
    frame = item("frame", "Café Planung");
  const items = [note, image, frame];
  assert.deepEqual(findBoardItems(items, "prufung schritte", "all"), [note]);
  assert.deepEqual(findBoardItems(items, "bild cafe", "all"), [image]);
  assert.deepEqual(findBoardItems(items, "CAFE", "frame"), [frame]);
  assert.deepEqual(findBoardItems(items, "cafe", "text"), []);
  assert.equal(findBoardItems(items, "   ", "all").length, 3);
});
test("search includes both lock modes without modifying content and excludes tombstones", () => {
  const items = [
    { ...item("box", "Plan"), lock: "all" },
    { ...item("text", "Plan"), lock: "position" },
    { ...item("rectangle", "Plan"), isDeleted: true },
  ];
  const snapshot = structuredClone(items);
  assert.equal(findBoardItems(items, "Plan", "all").length, 2);
  assert.deepEqual(items, snapshot);
  assert.deepEqual(findBoardItems([], "Plan", "all"), []);
});
test("search order follows spatial rows and stays stable across stack changes and deliveries", () => {
  const a = { ...item("rectangle", "A", 100, -20), id: "a" },
    b = { ...item("rectangle", "B", -50, -20), id: "b" },
    c = { ...item("rectangle", "C", -50, -20), id: "c" },
    d = item("rectangle", "D", -200, 30);
  assert.deepEqual(findBoardItems([d, c, b, a], "", "all"), [b, c, a, d]);
  assert.deepEqual(
    findBoardItems(
      [a, b, c, d].map((i, n) => ({ ...i, z: -n })),
      "",
      "all",
    ).map((i) => i.id),
    [b.id, c.id, a.id, d.id],
  );
});
test("result traversal wraps, handles removed or filtered active objects and never returns tombstones", () => {
  const items = [item("text", "Plan", 0), item("text", "Plan", 300)];
  assert.equal(nextResult(items, undefined, 1), items[0]);
  assert.equal(nextResult(items, undefined, -1), items[1]);
  assert.equal(nextResult(items, items[1].id, 1), items[0]);
  assert.equal(nextResult(items, items[0].id, -1), items[1]);
  assert.equal(nextResult([], items[0].id, 1), undefined);
  const changed = [
    { ...items[0], text: "Fertig" },
    { ...items[1], isDeleted: true },
  ];
  assert.equal(
    nextResult(findBoardItems(changed, "Plan", "all"), items[0].id, 1),
    undefined,
  );
  assert.equal(
    nextResult(findBoardItems(changed, "Fertig", "all"), items[1].id, 1).id,
    items[0].id,
  );
});
test("overview bounds include negative positions, remote geometry and live bound connectors", () => {
  const a = item("box", "A", -500, -600),
    b = item("box", "B", 1800, 1200);
  const line = {
    ...item("arrow", "", 0, 0),
    startBinding: { id: a.id, side: "right" },
    endBinding: { id: b.id, side: "left" },
  };
  const removed = {
    ...item("frame", "Deleted", 90000, 90000),
    isDeleted: true,
  };
  const map = sceneMap([a, b, line, removed]);
  assert.equal(map.boxes.length, 3);
  assert.equal(map.area.width / map.area.height, 1.75);
  for (const box of map.boxes) {
    assert.ok(box.x >= map.area.x && box.y >= map.area.y);
    assert.ok(box.x + box.width <= map.area.x + map.area.width);
    assert.ok(box.y + box.height <= map.area.y + map.area.height);
  }
  const bound = map.boxes.find((i) => i.id === line.id);
  assert.ok(bound.width > 1000);
  const moved = sceneMap([a, { ...b, x: 4000 }, line]);
  assert.ok(moved.area.width > map.area.width);
});
test("overview empty and zero-size bounds remain finite and coordinate conversion clamps edges", () => {
  for (const items of [[], [{ ...item("line", ""), width: 0, height: 0 }]]) {
    const { area } = sceneMap(items);
    assert.ok(Object.values(area).every(Number.isFinite));
    assert.ok(area.width >= 280 && area.height >= 160);
    assert.deepEqual(mapPoint(area, 0.5, 0.5), {
      x: area.x + area.width / 2,
      y: area.y + area.height / 2,
    });
    assert.deepEqual(mapPoint(area, -10, 2), {
      x: area.x,
      y: area.y + area.height,
    });
  }
});
test("map camera centers accurately at mobile and desktop sizes without changing zoom", () => {
  for (const size of [
    { width: 390, height: 772 },
    { width: 1440, height: 828 },
  ])
    for (const z of [0.15, 1, 3]) {
      const point = { x: -451.5, y: 2999.25 };
      const camera = centerCamera(point, { x: 80, y: -200, z }, size),
        world = visibleWorld(camera, size);
      assert.equal(camera.z, z);
      assert.ok(Math.abs(world.x + world.width / 2 - point.x) < 1e-9);
      assert.ok(Math.abs(world.y + world.height / 2 - point.y) < 1e-9);
    }
});
