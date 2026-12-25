import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { normalizeItemLink, validItemLink } from "../shared/item-link.mjs";
import { newItem, update, merge } from "../src/model.ts";
import { makeStroke } from "../src/geometry.ts";
import { itemLinkChanges } from "../src/item-link.ts";
import {
  sceneSchema,
  allowedChange as serverAllows,
  mergeScene,
} from "../server/scene.mjs";
import { allowedChange, EditorHistory, duplicate } from "../src/editor.ts";
import { copyObjects, parseClipboard, pasteObjects } from "../src/clipboard.ts";
import { cloneTemplate } from "../shared/templates.mjs";
import { copyVersionScene } from "../shared/versions.mjs";
import { captureStyle, transferStyle } from "../src/style-transfer.ts";
import { renderSvg } from "../src/export.ts";
const link = "https://example.org/document?view=board#section";
const other = "https://example.org/other";
const shape = () => newItem("box", 10, 20);
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("web links normalize hosts ports Unicode and fragments without discarding URL content", () => {
  assert.equal(
    normalizeItemLink(" HTTPS://Example.ORG:443/doc?q=a%20b#section "),
    "https://example.org/doc?q=a%20b#section",
  );
  assert.equal(
    normalizeItemLink("https://example.org"),
    "https://example.org/",
  );
  assert.equal(
    normalizeItemLink("http://localhost:8097/?board=123"),
    "http://localhost:8097/?board=123",
  );
  assert.equal(
    normalizeItemLink("https://bücher.example/übersicht"),
    "https://xn--bcher-kva.example/%C3%BCbersicht",
  );
  assert.equal(normalizeItemLink("  "), undefined);
  assert.ok(validItemLink(link));
  assert.equal(validItemLink("https://EXAMPLE.org"), false);
});

test("active schemes credentials control characters malformed URLs and excessive lengths are rejected", () => {
  for (const value of [
    "javascript:alert(1)",
    "data:text/html,evil",
    "file:///tmp/example",
    "mailto:x@example.org",
    "//example.org",
    "/relative",
    "example.org",
    "https://",
    "https://user:secret@example.org/",
    "https://user@example.org/",
    "https://examp le.org/",
    "https://example.org/a b",
    "https:\\example.org",
    "https://example.org/\npath",
    "https://example.org/\tpath",
    "https://example.org/\u0000path",
    "https://example.org/" + "a".repeat(2048),
    "https://example.org/" + "ü".repeat(500),
  ]) {
    assert.throws(() => normalizeItemLink(value), value);
    assert.equal(validItemLink(value), false);
  }
  for (const value of [null, undefined, 123, {}, ""])
    assert.equal(validItemLink(value), false);
});

test("schema accepts optional links for every object type and rejects unsafe or noncanonical stored values", () => {
  for (const type of [
    "rectangle",
    "text",
    "box",
    "ellipse",
    "diamond",
    "frame",
    "image",
    "pen",
    "arrow",
    "line",
  ]) {
    const item = ["pen", "arrow", "line"].includes(type)
      ? makeStroke(
          type,
          [
            { x: 0, y: 0 },
            { x: 100, y: 50 },
          ],
          [],
        )
      : {
          ...newItem(type, 0, 0),
          ...(type === "image" ? { assetId: randomUUID() } : {}),
        };
    assert.ok(
      sceneSchema.safeParse({ elements: [{ ...item, link }] }).success,
      type,
    );
  }
  for (const value of [
    "",
    null,
    "javascript:alert(1)",
    "https://user@example.org/",
    " https://example.org/ ",
  ])
    assert.equal(
      sceneSchema.safeParse({ elements: [{ ...shape(), link: value }] })
        .success,
      false,
    );
});

test("link edits replace and remove only the URL while canonical equal values are no-ops", () => {
  const original = {
      ...shape(),
      text: "Keep me",
      groupPath: ["g"],
      strokeWidth: 8,
    },
    [added] = itemLinkChanges([original], original, link);
  assert.equal(added.link, link);
  assert.equal(added.version, original.version + 1);
  for (const key of [
    "text",
    "x",
    "y",
    "width",
    "height",
    "groupPath",
    "strokeWidth",
  ])
    assert.deepEqual(added[key], original[key]);
  assert.deepEqual(itemLinkChanges([added], added, ` ${link} `), []);
  const [replaced] = itemLinkChanges([added], added, other);
  assert.equal(replaced.link, other);
  const [removed] = itemLinkChanges([replaced], replaced, "");
  assert.equal(removed.link, undefined);
  assert.ok(!JSON.stringify(removed).includes('"link"'));
  assert.deepEqual(itemLinkChanges([removed], removed, ""), []);
});

test("both locks protect adding replacing removing links and combined unlocks on client and server", () => {
  for (const lock of ["all", "position"])
    for (const existing of [undefined, link]) {
      const item = { ...shape(), link: existing, lock };
      for (const value of [other, undefined]) {
        if (value === existing) continue;
        for (const extra of [{}, { lock: "none" }]) {
          const changed = update(item, { link: value, ...extra });
          assert.equal(allowedChange(item, changed), false);
          assert.equal(serverAllows(item, changed), false);
          assert.throws(
            () => mergeScene({ elements: [item] }, { elements: [changed] }),
            /gesperrt/,
          );
        }
        assert.throws(
          () => itemLinkChanges([item], item, value ?? ""),
          /gesperrt/,
        );
      }
    }
});

test("stale link drafts reject target removal type and link conflicts while preserving unrelated live edits", () => {
  const original = { ...shape(), link };
  for (const patch of [
    { link: other },
    { type: "ellipse" },
    { lock: "position" },
    { isDeleted: true },
  ])
    assert.throws(() =>
      itemLinkChanges([update(original, patch)], original, ""),
    );
  assert.throws(() => itemLinkChanges([], original, other), /entfernt/);
  const current = update(original, {
      text: "Remote",
      x: 100,
      color: "#123456",
    }),
    [changed] = itemLinkChanges([current], original, other);
  for (const key of ["text", "x", "color"])
    assert.equal(changed[key], current[key]);
  assert.equal(changed.link, other);
});

test("adding and removing links are undoable without reverting remote content or overwriting a newer URL", () => {
  const item = shape(),
    history = new EditorHistory(),
    changes = itemLinkChanges([item], item, link);
  history.record([item], changes);
  const current = [update(changes[0], { text: "Remote", x: 90 })],
    undo = apply(current, history.step(current).items);
  assert.equal(undo[0].link, undefined);
  assert.equal(undo[0].text, "Remote");
  assert.equal(undo[0].x, 90);
  const redo = apply(undo, history.step(undo, true).items);
  assert.equal(redo[0].link, link);
  const conflict = history.step([update(redo[0], { link: other })]);
  assert.equal(conflict.conflicts, 1);
  assert.equal(conflict.items.length, 0);
  const removal = new EditorHistory(),
    removed = itemLinkChanges(redo, redo[0], "");
  removal.record(redo, removed);
  assert.equal(apply(removed, removal.step(removed).items)[0].link, link);
});

test("duplicate clipboard templates and saved board versions retain absolute links without rebasing", () => {
  const item = { ...shape(), link },
    scene = { elements: [item], files: {} };
  const payload = parseClipboard(
    copyObjects([item], [item.id], randomUUID(), "http://localhost:8097").text,
  );
  const copies = [
    duplicate([item])[0],
    pasteObjects(payload, { x: 500, y: 500 }, { elements: [], files: {} })[0],
    cloneTemplate(scene, new Map(), randomUUID).elements[0],
    copyVersionScene(scene, new Map(), randomUUID).elements[0],
  ];
  assert.ok(copies.every((copy) => copy.id !== item.id && copy.link === link));
});

test("style transfer never captures the source link or replaces the target link", () => {
  const source = { ...shape(), link, strokeWidth: 8 },
    target = { ...shape(), link: other };
  const sample = captureStyle(source);
  assert.ok(!JSON.stringify(sample).includes(link));
  const [changed] = transferStyle([target], [target], sample, ["contour"]);
  assert.equal(changed.link, other);
});

test("static SVG export contains the original object without navigation links or their URLs", () => {
  const item = { ...shape(), link, text: "Workshop" };
  const result = renderSvg(
    { elements: [item], files: {} },
    [item],
    new Map(),
    (s) => s.length * 8,
    false,
  );
  assert.match(result.svg, />Workshop</);
  assert.doesNotMatch(result.svg, /href=|example.org|<a\s/);
});
