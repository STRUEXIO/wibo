import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update } from "../src/model.ts";
import { group } from "../src/editor.ts";
import {
  arrangeKanbans,
  editKanbanColumns,
  kanbanCards,
  newKanban,
  KANBAN_TITLE,
  KANBAN_HEADER,
  KANBAN_PAD,
  KANBAN_GAP,
} from "../src/kanban.ts";
import { carryFrameContents } from "../src/frames.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

const top = KANBAN_TITLE + KANBAN_HEADER + KANBAN_PAD;
const note = (x, y, text = "") => ({ ...newItem("rectangle", x, y), text });
const apply = (scene, changes) => {
  const map = new Map(scene.map((i) => [i.id, i]));
  for (const c of changes) map.set(c.id, c);
  return [...map.values()];
};
const board = () => {
  const k = { ...newKanban({ x: 420, y: 200 }, []), x: 0, y: 0 };
  return k;
};

test("a new kanban is a valid frame with three columns", () => {
  const k = newKanban({ x: 0, y: 0 }, []);
  assert.equal(k.type, "frame");
  assert.deepEqual(
    k.kanbanColumns.map((c) => c.title),
    ["Offen", "In Arbeit", "Erledigt"],
  );
  assert.equal(k.width, 840);
  assert.ok(sceneSchema.safeParse({ elements: [k], files: {} }).success);
  const bad = { ...newItem("rectangle", 0, 0), kanbanColumns: k.kanbanColumns };
  assert.equal(
    sceneSchema.safeParse({ elements: [bad], files: {} }).success,
    false,
  );
  const dup = { ...k, kanbanColumns: [k.kanbanColumns[0], k.kanbanColumns[0]] };
  assert.equal(
    sceneSchema.safeParse({ elements: [dup], files: {} }).success,
    false,
  );
});

test("a dropped card snaps into its column and stacks below the others", () => {
  const k = board();
  const a = note(300, 300, "A");
  let scene = [k, a];
  scene = apply(scene, arrangeKanbans([k], [a]));
  const placedA = scene.find((i) => i.id === a.id);
  assert.deepEqual(
    [placedA.x, placedA.y, placedA.width],
    [280 + KANBAN_PAD, top, 280 - 2 * KANBAN_PAD],
  );
  // B dropped above A in the same column goes first.
  const b = note(320, 50 + KANBAN_TITLE, "B");
  scene = apply(scene, arrangeKanbans(scene, [b]));
  const [col] = kanbanCards(
    scene.find((i) => i.id === k.id),
    scene,
  ).slice(1);
  assert.deepEqual(
    col.map((i) => i.text),
    ["B", "A"],
  );
  assert.equal(col[1].y, top + col[0].height + KANBAN_GAP);
});

test("moving a card to another column closes the gap", () => {
  const k = board();
  let scene = [k];
  for (const [i, text] of ["1", "2", "3"].entries())
    scene = apply(
      scene,
      arrangeKanbans(
        scene,
        [note(20, 1000 + i, text)].map((n) => ({ ...n, y: 300 + i })),
      ),
    );
  assert.deepEqual(
    kanbanCards(
      scene.find((i) => i.id === k.id),
      scene,
    )[0].map((i) => i.text),
    ["1", "2", "3"],
  );
  const first = scene.find((i) => i.text === "1");
  const moved = update(first, { x: 600, y: 100 });
  scene = apply(scene, arrangeKanbans(scene, [moved]));
  const columns = kanbanCards(
    scene.find((i) => i.id === k.id),
    scene,
  );
  assert.deepEqual(
    columns.map((c) => c.map((i) => i.text)),
    [["2", "3"], [], ["1"]],
  );
  assert.equal(columns[0][0].y, top);
});

test("the frame grows to fit a long column and keeps its size otherwise", () => {
  const k = board();
  let scene = [k];
  for (let i = 0; i < 4; i++)
    scene = apply(
      scene,
      arrangeKanbans(scene, [note(20, 80 + i * 10, "n" + i)]),
    );
  const grown = scene.find((i) => i.id === k.id);
  assert.equal(grown.height, top + 4 * 160 + 3 * KANBAN_GAP + KANBAN_PAD);
});

test("cards dropped outside or grouped/locked objects are left alone", () => {
  const k = board();
  const outside = note(2000, 2000);
  const locked = { ...note(20, 100), lock: "position" };
  const [g1, g2] = group([note(300, 100), note(320, 140)]);
  const scene = [k, locked, g1, g2];
  assert.deepEqual(arrangeKanbans(scene, [outside]), [outside]);
  const changes = arrangeKanbans(scene, [update(g1, { x: 310 })]);
  assert.equal(changes.length, 1);
});

test("moving the kanban carries cards without re-layout", () => {
  const k = board();
  let scene = apply([k], arrangeKanbans([k], [note(20, 100, "x")]));
  const kk = scene.find((i) => i.id === k.id);
  const carried = carryFrameContents(scene, [update(kk, { x: 500, y: 500 })]);
  const changes = arrangeKanbans(scene, carried);
  const card = changes.find((i) => i.text === "x");
  assert.deepEqual([card.x, card.y], [500 + KANBAN_PAD, 500 + top]);
});

test("resizing keeps every card in its column with the new width", () => {
  const k = board();
  let scene = k && [k];
  scene = apply(scene, arrangeKanbans(scene, [note(700, 100, "done")]));
  const kk = scene.find((i) => i.id === k.id);
  scene = apply(scene, arrangeKanbans(scene, [update(kk, { width: 600 })]));
  const card = scene.find((i) => i.text === "done");
  assert.deepEqual(
    [card.x, card.width],
    [400 + KANBAN_PAD, 200 - 2 * KANBAN_PAD],
  );
});

test("editing columns renames, adds and moves cards of removed columns left", () => {
  const k = board();
  let scene = [k];
  scene = apply(scene, arrangeKanbans(scene, [note(20, 100, "todo")]));
  scene = apply(scene, arrangeKanbans(scene, [note(700, 100, "done")]));
  const kk = scene.find((i) => i.id === k.id);
  const [open, doing, done] = kk.kanbanColumns;
  const changes = editKanbanColumns(
    kk,
    [
      { ...open, title: " Backlog " },
      { ...doing, title: "Doing" },
      { id: "review", title: "Review" },
    ],
    scene,
  );
  scene = apply(scene, changes);
  const next = scene.find((i) => i.id === k.id);
  assert.deepEqual(
    next.kanbanColumns.map((c) => c.title),
    ["Backlog", "Doing", "Review"],
  );
  assert.equal(next.width, 840);
  // "done" lost its column and moves to the nearest one on the left.
  assert.deepEqual(
    kanbanCards(next, scene).map((c) => c.map((i) => i.text)),
    [["todo"], ["done"], []],
  );
  assert.ok(sceneSchema.safeParse({ elements: scene, files: {} }).success);
  assert.throws(() => editKanbanColumns(next, [], scene), /1 bis 12/);
  const four = editKanbanColumns(
    next,
    [...next.kanbanColumns, { id: "x", title: "Vier" }],
    scene,
  );
  assert.equal(four[0].width, 1120);
});

test("turning a frame with notes into a kanban sorts them into columns", () => {
  const frame = {
    ...newItem("frame", 0, 0, "#ffffff"),
    width: 600,
    height: 400,
  };
  const a = note(400, 200, "rechts");
  const b = note(20, 60, "links");
  const scene = [frame, a, b];
  const [converted] = editKanbanColumns(
    frame,
    [
      { id: "l", title: "Links" },
      { id: "r", title: "Rechts" },
    ],
    scene,
  );
  const result = apply(scene, arrangeKanbans(scene, [converted]));
  assert.deepEqual(
    kanbanCards(converted, result).map((c) => c.map((i) => i.text)),
    [["links"], ["rechts"]],
  );
});

test("placing a new kanban leaves objects underneath untouched", () => {
  const existing = note(20, 100, "liegt schon da");
  const k = { ...newKanban({ x: 0, y: 0 }, [existing]), x: 0, y: 0 };
  assert.deepEqual(arrangeKanbans([existing], [k]), [k]);
  assert.ok(k.z < 0);
});

test("every kanban and timeline in the templates is already laid out", async () => {
  const { builtinTemplates } = await import("../shared/templates.mjs");
  const { layoutKanban } = await import("../src/kanban.ts");
  let frames = 0;
  for (const t of builtinTemplates)
    for (const frame of t.scene.elements.filter(
      (i) => i.kanbanColumns || i.timeline,
    )) {
      frames++;
      assert.deepEqual(layoutKanban(frame, t.scene.elements), [], t.id);
    }
  assert.ok(frames >= 5);
});

test("exported SVG shows the column headers", async () => {
  const { renderSvg } = await import("../src/export.ts");
  const k = newKanban({ x: 0, y: 0 }, []);
  const out = renderSvg(
    { elements: [k], files: {} },
    [k],
    new Map(),
    (s, size) => s.length * size * 0.5,
    true,
  );
  for (const title of ["Offen", "In Arbeit", "Erledigt"])
    assert.match(out.svg, new RegExp(`>${title}</text>`));
});

test("WIP limits are valid column data and the text export lists columns", async () => {
  const { contentExport, contentSnapshot } =
    await import("../src/content-export.ts");
  const k = { ...newKanban({ x: 420, y: 200 }, []), x: 0, y: 0 };
  let scene = [k];
  scene = apply(scene, arrangeKanbans(scene, [note(20, 100, "Raum buchen")]));
  scene = apply(scene, arrangeKanbans(scene, [note(300, 100, "Flyer")]));
  const current = scene.find((i) => i.id === k.id);
  const [open, doing, done] = current.kanbanColumns;
  scene = apply(
    scene,
    editKanbanColumns(current, [open, { ...doing, limit: 2 }, done], scene),
  );
  const limited = scene.find((i) => i.id === k.id);
  assert.equal(limited.kanbanColumns[1].limit, 2);
  assert.ok(sceneSchema.safeParse({ elements: scene, files: {} }).success);
  assert.equal(
    sceneSchema.safeParse({
      elements: [{ ...limited, kanbanColumns: [{ ...open, limit: 0 }] }],
      files: {},
    }).success,
    false,
  );
  const text = contentExport(
    contentSnapshot("B", { elements: scene, files: {} }, [], 0),
    {
      scope: "board",
      kind: "all",
      order: "position",
      format: "text",
      includeEmpty: false,
    },
  ).text;
  assert.match(
    text,
    /Spalten:\nOffen \(1\)\n {2}- Raum buchen\nIn Arbeit \(1\)\n {2}- Flyer\nErledigt \(0\)/,
  );
});
