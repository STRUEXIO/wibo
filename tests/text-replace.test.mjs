import test from "node:test";
import assert from "node:assert/strict";
import { newItem, update, merge } from "../src/model.ts";
import {
  replaceSources,
  replacePreview,
  replaceTexts,
} from "../src/text-replace.ts";
import { EditorHistory, allowedChange } from "../src/editor.ts";
import { allowedChange as serverAllows } from "../server/scene.mjs";
const note = (text) => ({ ...newItem("rectangle", 10, 20), text });
const options = (
  search = "Alt",
  replacement = "Neu",
  caseSensitive = false,
) => ({ search, replacement, caseSensitive });
const apply = (items, changes) =>
  merge({ elements: items, files: {} }, { elements: changes, files: {} })
    .elements;

test("replacement snapshots deduplicate, exclude deleted/freehand, and respect exact selection", () => {
  const a = note("Alt"),
    b = { ...note("Alt"), type: "frame" },
    pen = { ...note("Alt"), type: "pen" },
    gone = { ...note("Alt"), isDeleted: true };
  const sources = replaceSources([a, a, b, pen, gone]);
  assert.equal(sources.length, 2);
  assert.deepEqual(replaceSources([a, b], [b.id]), [sources[1]]);
  assert.deepEqual(replaceSources([a, b], []), []);
  a.text = "später";
  assert.equal(sources[0].text, "Alt");
});
test("literal matching handles regex symbols, dollar replacement tokens, multiline and whitespace", () => {
  const item = note("[a].* [a].*\nZwei Zeilen");
  const changed = replaceTexts(
    [item],
    replaceSources([item]),
    options("[a].*", "$&$1"),
  );
  assert.equal(changed[0].text, "$&$1 $&$1\nZwei Zeilen");
  assert.equal(
    replaceTexts(
      [item],
      replaceSources([item]),
      options("*\nZwei", "\nDrei"),
    )[0].text,
    "[a].* [a].\nDrei Zeilen",
  );
  assert.equal(
    replaceTexts([item], replaceSources([item]), options(" ", ""))[0].text,
    "[a].*[a].*\nZweiZeilen",
  );
});
test("case option, Unicode and nonoverlapping matches preserve unmatched text exactly", () => {
  const item = note("Alt alt ALT ä Ä 😀 aaaa");
  assert.equal(
    replacePreview(replaceSources([item]), options()).occurrences,
    3,
  );
  assert.equal(
    replacePreview(replaceSources([item]), options("Alt", "Neu", true))
      .occurrences,
    1,
  );
  assert.equal(
    replaceTexts([item], replaceSources([item]), options("ä", "Ö"))[0].text,
    "Alt alt ALT Ö Ö 😀 aaaa",
  );
  assert.equal(
    replacePreview(replaceSources([item]), options("aa", "x")).occurrences,
    2,
  );
  assert.equal(
    replaceTexts([item], replaceSources([item]), options("😀", "🙂"))[0].text,
    "Alt alt ALT ä Ä 🙂 aaaa",
  );
});
test("empty replacement clears text; no matches and identical output produce no history patches", () => {
  const item = note("Alt");
  assert.equal(
    replaceTexts([item], replaceSources([item]), options("Alt", ""))[0].text,
    "",
  );
  assert.deepEqual(
    replaceTexts([item], replaceSources([item]), options("Fehlt")),
    [],
  );
  assert.deepEqual(
    replaceTexts([item], replaceSources([item]), options("Alt", "Alt")),
    [],
  );
  for (const bad of [
    options(""),
    options("x".repeat(5001)),
    options("Alt", "x".repeat(5001)),
    { ...options(), caseSensitive: 1 },
  ])
    assert.throws(() => replacePreview(replaceSources([item]), bad));
});
test("both locks block the whole replacement action but unaffected locked items do not", () => {
  for (const lock of ["position", "all"]) {
    const free = note("Alt"),
      locked = { ...note("Alt"), lock };
    const src = replaceSources([free, locked]);
    assert.equal(replacePreview(src, options()).blocked, 1);
    assert.throws(() => replaceTexts([free, locked], src, options()));
    assert.equal(free.text, "Alt");
    assert.equal(allowedChange(locked, update(locked, { text: "Neu" })), false);
    assert.equal(serverAllows(locked, update(locked, { text: "Neu" })), false);
    assert.equal(
      replaceTexts(
        [free, { ...locked, text: "Anders" }],
        replaceSources([free, { ...locked, text: "Anders" }]),
        options(),
      ).length,
      1,
    );
    assert.deepEqual(
      replaceTexts([locked], replaceSources([locked]), options("Alt", "Alt")),
      [],
    );
  }
});
test("200 changed element limit is atomic; unchanged matches do not consume it or hide later changes", () => {
  const items = Array.from({ length: 201 }, () => note("Alt"));
  assert.throws(
    () => replaceTexts(items, replaceSources(items), options()),
    /200/,
  );
  assert.equal(
    replaceTexts(items, replaceSources(items.slice(0, 200)), options()).length,
    200,
  );
  const unchanged = Array.from({ length: 205 }, () => note("alt")),
    changed = note("Alt"),
    scene = [...unchanged, changed];
  assert.equal(
    replaceTexts(scene, replaceSources(scene), options("alt", "alt")).length,
    1,
  );
});
test("text length is checked before expansion; exact boundary and shrinking are supported", () => {
  const item = note("a".repeat(5000));
  const src = replaceSources([item]);
  assert.throws(() =>
    replaceTexts([item], src, options("a", "b".repeat(5000))),
  );
  assert.equal(replacePreview(src, options("a", "bb")).rows[0].after, "");
  assert.equal(
    replaceTexts([item], src, options("a", "b"))[0].text.length,
    5000,
  );
  assert.equal(
    replaceTexts([item], src, options("aa", "b"))[0].text.length,
    2500,
  );
});
test("stale text, deletion, type change and new locks reject every patch without mutation", () => {
  const a = note("Alt"),
    b = note("Alt"),
    sources = replaceSources([a, b]);
  for (const patch of [
    { text: "Alt remote" },
    { isDeleted: true },
    { type: "frame" },
    { lock: "all" },
    { lock: "position" },
  ]) {
    const current = [a, update(b, patch)];
    const before = JSON.stringify(current);
    assert.throws(() => replaceTexts(current, sources, options()));
    assert.equal(JSON.stringify(current), before);
  }
  assert.throws(() => replaceTexts([a], sources, options()));
});
test("replacement preserves remote geometry, styling, grouping, links and all unrequested fields", () => {
  const old = note("Alt"),
    remote = update(old, {
      x: 900,
      y: 800,
      width: 300,
      fontSize: 32,
      color: "#abcdef",
      groupPath: ["group"],
      link: "https://example.org/",
    });
  const [changed] = replaceTexts([remote], replaceSources([old]), options());
  const { text, version, versionNonce, ...rest } = changed;
  const { text: unused, version: v, versionNonce: n, ...expected } = remote;
  assert.deepEqual(rest, expected);
  assert.equal(text, "Neu");
  assert.equal(version, remote.version + 1);
});
test("all text-bearing item types are supported; URL values and implicit frame contents are not replaced", () => {
  for (const type of [
    "rectangle",
    "text",
    "box",
    "ellipse",
    "diamond",
    "line",
    "arrow",
    "frame",
    "image",
  ]) {
    const item = {
      ...note("Alt"),
      type,
      link: "https://example.org/Alt",
      ...(type === "image" ? { assetId: crypto.randomUUID() } : {}),
      ...(["line", "arrow"].includes(type)
        ? {
            points: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          }
        : {}),
    };
    const result = replaceTexts([item], replaceSources([item]), options());
    assert.equal(result[0].text, "Neu");
    assert.equal(result[0].link, item.link);
  }
  const frame = { ...note("Alt"), type: "frame", width: 500, height: 500 },
    child = note("Alt");
  assert.equal(
    replaceTexts(
      [frame, child],
      replaceSources([frame, child], [frame.id]),
      options(),
    ).length,
    1,
  );
});
test("new items and previously unmatched texts stay outside the opened draft", () => {
  const a = note("Alt"),
    b = note("Anders"),
    sources = replaceSources([a, b]),
    added = note("Alt");
  const changes = replaceTexts(
    [a, update(b, { text: "Alt remote" }), added],
    sources,
    options(),
  );
  assert.deepEqual(
    changes.map((x) => x.id),
    [a.id],
  );
});
test("batch undo/redo restores texts together while preserving remote style and geometry", () => {
  const items = [note("Alt eins"), note("Alt zwei")],
    history = new EditorHistory();
  const changes = replaceTexts(items, replaceSources(items), options());
  history.record(items, changes);
  const current = changes.map((i) => update(i, { x: 123, color: "#abcdef" }));
  const undone = apply(current, history.step(current).items);
  assert.deepEqual(undone.map((i) => i.text).sort(), ["Alt eins", "Alt zwei"]);
  assert.ok(undone.every((i) => i.x === 123 && i.color === "#abcdef"));
  const redone = apply(undone, history.step(undone, true).items);
  assert.deepEqual(redone.map((i) => i.text).sort(), ["Neu eins", "Neu zwei"]);
  const conflict = history.step(
    redone.map((i) => update(i, { text: "Fremder Text" })),
  );
  assert.equal(conflict.items.length, 0);
  assert.equal(conflict.conflicts, 2);
});
