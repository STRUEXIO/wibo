import test from "node:test";
import assert from "node:assert/strict";
import {
  fileKind,
  fileUsage,
  fileObjects,
  findFiles,
  fileSize,
} from "../src/file-library.ts";
import { newItem } from "../src/model.ts";
const file = (id, name, size = 1, created = 1, media_type = null) => ({
  id,
  name,
  size,
  created,
  media_type,
  width: null,
  height: null,
});

test("file kinds distinguish trusted board images from unprocessed image attachments and PDF names", () => {
  assert.equal(fileKind(file("a", "Foto.png")), "other");
  assert.equal(fileKind(file("a", "Foto.webp", 1, 1, "image/webp")), "image");
  assert.equal(fileKind(file("a", "Ablauf.PDF")), "pdf");
  assert.equal(fileKind(file("a", "Ablauf.pdf.txt")), "other");
});
test("file search combines literal normalized words and kind without mutating the source", () => {
  const data = Object.freeze([
    Object.freeze(file("a", "Zürich Budget.PDF")),
    Object.freeze(file("b", "Budget [1].txt")),
  ]);
  assert.deepEqual(
    findFiles(data, " ZURICH pdf ", "pdf", "newest").map((f) => f.id),
    ["a"],
  );
  assert.equal(findFiles(data, "budget", "image", "name").length, 0);
  assert.equal(findFiles(data, "[1]", "all", "name")[0].id, "b");
  assert.equal(findFiles(data, ".*", "all", "name").length, 0);
  assert.deepEqual(
    data.map((f) => f.id),
    ["a", "b"],
  );
});
test("all sort modes are deterministic and names use natural numeric ordering", () => {
  const data = [
    file("c", "Seite 10", 3, 1),
    file("b", "Seite 2", 2, 3),
    file("a", "Seite 2", 2, 3),
  ];
  assert.deepEqual(
    findFiles(data, "", "all", "name").map((f) => f.id),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    findFiles(data, "", "all", "largest").map((f) => f.id),
    ["c", "a", "b"],
  );
  assert.deepEqual(
    findFiles(data, "", "all", "newest").map((f) => f.id),
    ["a", "b", "c"],
  );
});
test("file usage protects both visible image objects and tombstones but ignores other references", () => {
  const image = { ...newItem("image", 0, 0), assetId: "photo" };
  const items = [
    image,
    { ...image, id: "copy", lock: "all" },
    { ...image, id: "removed", isDeleted: true },
    { ...newItem("rectangle", 0, 0), assetId: "ignore" },
  ];
  const before = structuredClone(items);
  assert.deepEqual(
    [...fileUsage(items)],
    [["photo", { active: 2, retained: 1 }]],
  );
  assert.deepEqual(items, before);
  assert.deepEqual(
    [...fileUsage([{ ...image, isDeleted: true }])],
    [["photo", { active: 0, retained: 1 }]],
  );
});
test("search covers files beyond the first rendered page and metadata updates affect sorting", () => {
  const data = Array.from({ length: 75 }, (_, n) =>
    file(String(n), `Datei ${n}.txt`, n, n),
  );
  assert.equal(findFiles(data, "Datei 74", "other", "newest")[0].id, "74");
  assert.equal(findFiles(data, "", "all", "newest").length, 75);
  assert.equal(
    findFiles([...data, file("new", "Neu", 100, 100)], "", "all", "newest")[0]
      .id,
    "new",
  );
});
test("sizes preserve empty and sub-kilobyte files and use readable German units", () => {
  assert.equal(fileSize(0), "0 B");
  assert.equal(fileSize(700), "700 B");
  assert.equal(fileSize(1536), "1,5 KB");
  assert.equal(fileSize(5 * 1024 * 1024), "5 MB");
  assert.equal(fileSize(1.5 * 1024 * 1024 * 1024), "1,5 GB");
});

test("usage filters distinguish active, history-only and unplaced attachments without implying deletability", () => {
  const data = [
    file("a", "Plan.webp", 1, 1, "image/webp"),
    file("b", "Alt.webp", 1, 2, "image/webp"),
    file("c", "Plan.pdf"),
    file("d", "Neu.webp", 1, 4, "image/webp"),
  ];
  const usage = new Map([
    ["a", { active: 2, retained: 1 }],
    ["b", { active: 0, retained: 3 }],
  ]);
  const ids = (filter, kind = "all", query = "") =>
    findFiles(data, query, kind, "name", filter, usage).map((f) => f.id);
  assert.deepEqual(ids("active"), ["a"]);
  assert.deepEqual(ids("retained"), ["b"]);
  assert.deepEqual(ids("unplaced"), ["d", "c"]);
  assert.deepEqual(ids("unplaced", "pdf", "PLAN"), ["c"]);
  assert.deepEqual(ids("retained", "pdf"), []);
  assert.equal(ids("all").length, 4);
  assert.deepEqual(usage.get("a"), { active: 2, retained: 1 });
});

test("file navigation finds all live image instances including locks but excludes history and unrelated assets", () => {
  const image = { ...newItem("image", 0, 0), assetId: "a" };
  const locked = { ...image, id: "locked", x: 300, lock: "all" };
  const items = [
    image,
    locked,
    { ...image, id: "deleted", isDeleted: true },
    { ...image, id: "other", assetId: "b" },
    { ...image, id: "fake", type: "text" },
  ];
  const original = structuredClone(items);
  assert.deepEqual(fileObjects(items, "a"), [image, locked]);
  assert.deepEqual(fileObjects(items, "missing"), []);
  assert.deepEqual(items, original);
  const updated = items.map((i) =>
    i.assetId === "a" ? { ...i, isDeleted: true } : i,
  );
  assert.deepEqual(fileObjects(updated, "a"), []);
  assert.equal(
    findFiles(
      [file("a", "Bild.webp")],
      "",
      "all",
      "name",
      "active",
      fileUsage(updated),
    ).length,
    0,
  );
  assert.equal(
    findFiles(
      [file("a", "Bild.webp")],
      "",
      "all",
      "name",
      "retained",
      fileUsage(updated),
    ).length,
    1,
  );
});
