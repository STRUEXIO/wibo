import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  builtinTemplates,
  templateScene,
  cloneTemplate,
  templateCategories,
} from "../shared/templates.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
const object = (id, extras = {}) => ({
  id,
  type: "rectangle",
  x: 10,
  y: 20,
  width: 200,
  height: 150,
  text: "Vorlage",
  color: "#ffffff",
  index: id,
  version: 7,
  versionNonce: 45,
  isDeleted: false,
  ...extras,
});
test("the template library covers every area with designed, valid templates", () => {
  assert.equal(builtinTemplates.length, 26);
  assert.equal(new Set(builtinTemplates.map((t) => t.id)).size, 26);
  const areas = Object.keys(templateCategories);
  assert.deepEqual(
    [...new Set(builtinTemplates.map((t) => t.category))],
    areas,
    "sorted by area, every area present",
  );
  for (const area of areas)
    assert.ok(
      builtinTemplates.filter((t) => t.category === area).length >= 3,
      area,
    );
  // The original ids stay so existing links and versions keep working.
  for (const id of ["retro", "brainstorm", "planning", "kanban", "mindmap"])
    assert.ok(
      builtinTemplates.some((t) => t.id === `builtin:${id}`),
      id,
    );
  for (const t of builtinTemplates) {
    assert.ok(sceneSchema.safeParse(t.scene).success, t.id);
    assert.ok(t.title && t.description.length > 20, t.id);
    const items = t.scene.elements;
    const ids = new Set(items.map((i) => i.id));
    assert.equal(ids.size, items.length, t.id);
    for (const i of items) {
      for (const b of [i.startBinding, i.endBinding])
        if (b) assert.ok(ids.has(b.id), `${t.id}: ${i.id} bound to ${b.id}`);
      if (i.mindmapParent) assert.ok(ids.has(i.mindmapParent));
    }
    // Something to fill in: editable notes or tables (slides for decks).
    assert.ok(
      items.some(
        (i) =>
          [
            "rectangle",
            "box",
            "table",
            ...(t.category === "present" ? ["frame"] : []),
          ].includes(i.type) && (i.lock ?? "none") === "none",
      ),
      t.id,
    );
    // Copies are independent and keep their groups together.
    const a = cloneTemplate(t.scene, new Map(), randomUUID),
      b = cloneTemplate(t.scene, new Map(), randomUUID);
    assert.ok(a.elements.every((i) => !b.elements.some((o) => o.id === i.id)));
    const groups = (scene) =>
      scene.elements
        .map((i) => i.groupPath.length)
        .reduce((n, len) => n + len, 0);
    assert.equal(groups(a), groups(t.scene), t.id);
    assert.equal(
      new Set(a.elements.flatMap((i) => i.groupPath)).size,
      new Set(t.scene.elements.flatMap((i) => i.groupPath)).size,
    );
  }
});
test("designed templates protect their layout and leave the content editable", () => {
  for (const t of builtinTemplates.filter(
    (t) => !["builtin:kanban", "builtin:mindmap"].includes(t.id),
  )) {
    const items = t.scene.elements;
    // Title band and subtitle are grouped and locked.
    const [band] = items;
    assert.equal(band.type, "box", t.id);
    assert.equal(band.lock, "all");
    assert.equal(band.groupPath.length, 1);
    assert.ok(items.filter((i) => i.groupPath.length).length >= 2, t.id);
    for (const i of items) {
      if (i.type === "rectangle") assert.equal(i.lock, "none", t.id);
      // Labels are locked; only slide placeholders inside decks stay editable.
      const slideText =
        t.category === "present" &&
        i.type === "text" &&
        items.some(
          (f) =>
            f.type === "frame" &&
            i.x >= f.x &&
            i.y >= f.y &&
            i.x + i.width <= f.x + f.width &&
            i.y + i.height <= f.y + f.height,
        );
      if ((i.type === "text" && !slideText) || i.type === "line")
        assert.equal(i.lock, "all", `${t.id}: ${i.id}`);
      if (slideText) assert.equal(i.lock, "none", `${t.id}: ${i.id}`);
      // Notes sit above the decoration they belong to.
      if (i.type === "rectangle")
        assert.ok(
          items
            .filter((o) => o.type === "box" && o.lock === "all")
            .every((o) => o.z < i.z),
          t.id,
        );
    }
  }
  // Workshop flows: the step frames carry order, time and a description.
  for (const id of ["workshop", "brainstorm", "design-thinking"]) {
    const frames = builtinTemplates
      .find((t) => t.id === `builtin:${id}`)
      .scene.elements.filter((i) => i.type === "frame");
    assert.deepEqual(
      frames.map((f) => f.frameOrder),
      frames.map((_, i) => i),
    );
    assert.ok(
      frames.every((f) => f.frameMinutes && f.frameDescription),
      id,
    );
  }
});
test("timeline templates start in the current month or week", async () => {
  const { startDates } = await import("../shared/template-library.mjs");
  assert.deepEqual(startDates(new Date("2026-11-11T10:00:00Z")), {
    month: "2026-11-01",
    week: "2026-11-09",
  });
  assert.deepEqual(startDates(new Date("2027-01-03T23:00:00Z")), {
    month: "2027-01-01",
    week: "2026-12-28",
  });
});
test("the kanban starter template is an editable kanban with cards in its columns", () => {
  const t = builtinTemplates.find((t) => t.id === "builtin:kanban");
  const scene = cloneTemplate(t.scene, new Map(), randomUUID);
  const [frame] = scene.elements.filter((i) => i.type === "frame");
  assert.equal(frame.kanbanColumns.length, 4);
  assert.equal(frame.lock ?? "none", "none");
  const cards = scene.elements.filter((i) => i.type === "rectangle");
  assert.equal(cards.length, 5);
  for (const card of cards) {
    const column = Math.floor((card.x - frame.x) / 280);
    assert.equal(card.x, frame.x + column * 280 + 12);
    assert.ok(card.y + card.height <= frame.y + frame.height);
  }
});
test("template copies remap nested groups, bindings and assets while retaining positions, stack and both locks", () => {
  const asset = randomUUID(),
    copyAsset = randomUUID();
  const source = {
    elements: [
      object("a", { groupPath: ["outer", "inner"], lock: "all", z: 5 }),
      object("b", { groupPath: ["outer"], lock: "position", z: 6 }),
      object("arrow", {
        type: "arrow",
        startBinding: { id: "a", side: "right" },
        endBinding: { id: "b", side: "left" },
        routing: "orthogonal",
      }),
      object("image", { type: "image", assetId: asset }),
    ],
    files: {},
  };
  const before = structuredClone(source),
    result = cloneTemplate(source, new Map([[asset, copyAsset]]), randomUUID);
  assert.deepEqual(source, before);
  const [a, b, line, image] = result.elements;
  assert.equal(line.startBinding.id, a.id);
  assert.equal(line.endBinding.id, b.id);
  assert.equal(a.groupPath[0], b.groupPath[0]);
  assert.notEqual(a.groupPath[1], "inner");
  assert.equal(a.lock, "all");
  assert.equal(b.lock, "position");
  assert.equal(a.z, 5);
  assert.equal(b.x, 10);
  assert.equal(image.assetId, copyAsset);
  assert.ok(result.elements.every((i) => i.version === 1));
  assert.throws(
    () => cloneTemplate(source, new Map(), randomUUID),
    (e) => e.status === 409,
  );
});
test("deleted objects and references are omitted without resurrecting the source", () => {
  const source = {
    elements: [
      object("gone", { isDeleted: true }),
      object("line", {
        type: "arrow",
        startBinding: { id: "gone", side: "top" },
      }),
    ],
    files: {},
  };
  const snapshot = templateScene(source);
  assert.equal(snapshot.elements.length, 1);
  assert.equal(snapshot.elements[0].startBinding, null);
  assert.equal(source.elements[1].startBinding.id, "gone");
});
test("template limits reject empty, duplicate, oversized and image-heavy scenes", () => {
  assert.throws(
    () => templateScene({ elements: [], files: {} }),
    (e) => e.status === 422,
  );
  assert.throws(
    () => templateScene({ elements: [object("a"), object("a")], files: {} }),
    (e) => e.status === 422,
  );
  assert.throws(
    () =>
      templateScene({
        elements: Array.from({ length: 1001 }, (_, i) => object(String(i))),
        files: {},
      }),
    (e) => e.status === 422,
  );
  assert.throws(
    () =>
      templateScene({
        elements: Array.from({ length: 21 }, (_, i) =>
          object(String(i), { type: "image", assetId: randomUUID() }),
        ),
        files: {},
      }),
    (e) => e.status === 422,
  );
  assert.throws(
    () =>
      templateScene({
        elements: Array.from({ length: 500 }, (_, i) =>
          object(String(i), { text: "x".repeat(5000) }),
        ),
        files: {},
      }),
    (e) => e.status === 422,
  );
});

test("presentation decks run row by row on unlocked 16:9 slides", async () => {
  const { framesByPosition } = await import("../src/slide-layout.ts");
  const { orderedFrames } = await import("../src/frame-order.ts");
  const decks = builtinTemplates.filter((t) => t.category === "present");
  assert.deepEqual(
    decks.map((t) => t.id),
    [
      "builtin:presentation-topics",
      "builtin:presentation-topics-empty",
      "builtin:presentation-short",
      "builtin:presentation-short-empty",
    ],
  );
  for (const t of decks) {
    const items = t.scene.elements,
      frames = items.filter((i) => i.type === "frame");
    assert.ok(frames.length >= 5, t.id);
    for (const f of frames) {
      assert.equal(f.lock ?? "none", "none", `${t.id}: ${f.text}`);
      assert.equal(f.width * 9, f.height * 16, `${t.id}: 16:9`);
    }
    // Stored order equals the reading order of the layout.
    assert.deepEqual(
      orderedFrames(items).map((f) => f.id),
      framesByPosition(items).map((f) => f.id),
      t.id,
    );
    assert.deepEqual(
      frames.map((f) => f.frameOrder).sort((a, b) => a - b),
      frames.map((_, i) => i),
    );
    const empty = t.id.endsWith("-empty");
    const inside = items.filter(
      (i) =>
        i.type !== "frame" &&
        frames.some(
          (f) =>
            i.x >= f.x &&
            i.y >= f.y &&
            i.x + i.width <= f.x + f.width &&
            i.y + i.height <= f.y + f.height,
        ),
    );
    if (empty) {
      assert.equal(inside.length, 0, `${t.id}: frames only`);
      assert.ok(
        frames.every((f) => !f.frameDescription),
        t.id,
      );
    } else {
      assert.ok(inside.length >= frames.length, `${t.id}: placeholders`);
      assert.ok(
        frames.every((f) => f.frameDescription),
        `${t.id}: notes`,
      );
    }
  }
  const topics = decks[0].scene.elements.filter((i) => i.type === "frame");
  assert.deepEqual(
    orderedFrames(decks[0].scene.elements)
      .slice(0, 7)
      .map((f) => f.text),
    [
      "Titelfolie",
      "Agenda",
      "Thema 1",
      "Thema 1 · Folie 1",
      "Thema 1 · Folie 2",
      "Thema 1 · Folie 3",
      "Thema 2",
    ],
  );
  assert.equal(topics.length, 16);
});
