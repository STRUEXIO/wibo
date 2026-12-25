import test from "node:test";
import assert from "node:assert/strict";
import { parsePages, pdfPageItems, pdfScale } from "../src/pdf.ts";
import { EditorHistory } from "../src/editor.ts";
import { sceneSchema } from "../server/scene.mjs";
import { fixturePdf } from "./pdf-fixture.mjs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
test("PDF page selection handles ranges, duplicates and natural page order", () => {
  assert.deepEqual(parsePages("5, 1-3, 2", 8), [1, 2, 3, 5]);
  assert.deepEqual(parsePages("1-10", 200), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
test("PDF page selection rejects invalid, oversized and out-of-document ranges", () => {
  for (const input of [
    "",
    "0",
    "2-1",
    "1-11",
    "201",
    "1,",
    "1.5",
    "1-9000000000",
    "1-9,11,13",
    "1;2",
    "-1",
  ])
    assert.throws(() => parsePages(input, 200));
  assert.throws(() => parsePages("2", 1));
});
test("PDF page arrangement preserves sizes, order and independent assets without overlap", () => {
  const assets = Array.from({ length: 5 }, (_, n) => ({
    id: crypto.randomUUID(),
    name: `Seite ${n + 1}`,
    width: n % 2 ? 800 : 600,
    height: n % 2 ? 600 : 800,
  }));
  const items = pdfPageItems(assets, { x: 100, y: 200 }, 10);
  assert.deepEqual(
    items.map((i) => i.z),
    [11, 12, 13, 14, 15],
  );
  assert.deepEqual(
    items.map((i) => i.assetId),
    assets.map((i) => i.id),
  );
  for (let n = 0; n < items.length; n++) {
    assert.equal(
      items[n].width / items[n].height,
      assets[n].width / assets[n].height,
    );
    for (let m = n + 1; m < items.length; m++) {
      const a = items[n],
        b = items[m];
      assert.ok(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      );
    }
  }
  assert.equal(sceneSchema.safeParse({ elements: items }).success, true);
  const h = new EditorHistory();
  h.record([], items);
  const undone = h.step(items).items;
  assert.ok(undone.every((i) => i.isDeleted));
  assert.ok(h.step(undone, true).items.every((i) => !i.isDeleted));
  assert.deepEqual(pdfPageItems([], { x: 0, y: 0 }, 0), []);
});
test("PDF raster size stays bounded for portrait, landscape and huge page boxes", () => {
  for (const [w, h] of [
    [595, 842],
    [842, 595],
    [100000, 1000],
    [10, 10],
  ]) {
    const scale = pdfScale(w, h, 2048);
    assert.ok(w * scale <= 2048 && h * scale <= 2048);
    assert.ok(scale <= 2);
  }
  for (const [w, h] of [
    [0, 1],
    [-1, 2],
    [Infinity, 10],
    [5, NaN],
  ])
    assert.throws(() => pdfScale(w, h, 2048));
});
test("bundled PDF.js parses the import fixture and rejects malformed documents", async () => {
  const task = getDocument({
    data: new Uint8Array(fixturePdf()),
    useWasm: false,
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, 2);
    const first = await pdf.getPage(1),
      second = await pdf.getPage(2);
    const a = first.getViewport({ scale: 1 }),
      b = second.getViewport({ scale: 1 });
    assert.ok(a.height > a.width);
    assert.ok(b.width > b.height);
    assert.ok(
      (await first.getTextContent()).items.some((i) =>
        i.str?.includes("Seite 1"),
      ),
    );
  } finally {
    await task.destroy();
  }
  const invalid = getDocument({
    data: new TextEncoder().encode("This is not a PDF"),
    verbosity: 0,
  });
  try {
    await assert.rejects(invalid.promise);
  } finally {
    await invalid.destroy();
  }
});
