import test from "node:test";
import assert from "node:assert/strict";
import {
  validateImageBatch,
  importedImageName,
  confirmedImage,
  confirmedImages,
} from "../src/image-import.ts";
import { uploadBatch } from "../src/file-upload.ts";
const file = (name = "Bild.png", size = 10, type = "image/png") => ({
  name,
  size,
  type,
});
const asset = () => ({
  id: crypto.randomUUID(),
  name: "Bild.webp",
  width: 120,
  height: 60,
  media_type: "image/webp",
});
test("image batches accept raster hints and enforce empty format count and byte limits", () => {
  validateImageBatch([
    file(),
    file("Foto.JPEG", 1, ""),
    file("Ohne-Endung", 10, "image/webp"),
  ]);
  for (const files of [
    [],
    [file("a.png", 0)],
    [file("a.gif", 10, "image/gif")],
    [file("a.pdf", 10, "application/pdf")],
    [file("a.png", 5 * 1024 * 1024 + 1)],
    Array.from({ length: 21 }, () => file()),
    Array.from({ length: 11 }, () => file("a.png", 5 * 1024 * 1024)),
  ])
    assert.throws(() => validateImageBatch(files));
});
test("image filename hints reflect normalization of different input extensions", () => {
  assert.equal(importedImageName("Bild.png"), importedImageName("Bild.JPEG"));
  assert.equal(
    importedImageName("Workshop.Skizze.png"),
    "Workshop.Skizze.webp",
  );
  assert.equal(importedImageName("a".repeat(180) + ".jpg").length, 180);
});
test("image receipts require valid identity format and bounded integer dimensions", () => {
  const a = asset();
  assert.deepEqual(confirmedImage(a), a);
  for (const value of [
    null,
    {},
    { ...a, id: "bad" },
    { ...a, name: "" },
    { ...a, width: 0 },
    { ...a, height: 1.5 },
    { ...a, width: 4097 },
    { ...a, media_type: "image/svg+xml" },
  ])
    assert.throws(() => confirmedImage(value));
  assert.equal(confirmedImage({ ...a, width: 4096, height: 1 }).width, 4096);
});
test("only confirmed saved images reach placement in original selection order", () => {
  const files = ["a", "b", "c", "d", "e"],
    a = asset(),
    c = asset();
  const map = new Map([
    ["c", c],
    ["a", a],
    ["b", asset()],
  ]);
  assert.deepEqual(
    confirmedImages(
      files,
      [
        { state: "saved" },
        { state: "unknown" },
        { state: "saved" },
        { state: "excluded" },
        { state: "failed" },
      ],
      map,
    ),
    [a, c],
  );
  assert.throws(() =>
    confirmedImages(["missing"], [{ state: "saved" }], new Map()),
  );
  assert.throws(() => confirmedImages(files, [], map));
});
test("partial image upload keeps receipts and never retries an uncertain response", async () => {
  const files = ["a", "b", "c"],
    receipts = new Map(),
    sent = [];
  const options = {
    shouldStop: () => false,
    onRow: () => {},
    read: async (f) => f,
    send: async (f) => {
      sent.push(f);
      const receipt = confirmedImage(
        f === "b" ? { id: "incomplete" } : asset(),
      );
      receipts.set(f, receipt);
    },
  };
  const first = await uploadBatch(
    files,
    files.map(() => ({ state: "pending" })),
    options,
  );
  assert.deepEqual(
    first.map((r) => r.state),
    ["saved", "unknown", "pending"],
  );
  assert.equal(confirmedImages(files, first, receipts).length, 1);
  const second = await uploadBatch(files, first, options);
  assert.deepEqual(sent, ["a", "b", "c"]);
  assert.deepEqual(
    second.map((r) => r.state),
    ["saved", "unknown", "saved"],
  );
  assert.equal(confirmedImages(files, second, receipts).length, 2);
});
