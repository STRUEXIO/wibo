import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { pdfPlacement, createBoardPdf } from "../src/pdf-export.ts";

test("PDF placement keeps landscape portrait square and extreme boards inside printable margins", () => {
  for (const paper of ["a4", "a3"])
    for (const orientation of ["auto", "portrait", "landscape"])
      for (const [width, height] of [
        [1000, 600],
        [600, 1000],
        [800, 800],
        [4096, 1],
        [1, 4096],
      ]) {
        const p = pdfPlacement(width, height, paper, orientation);
        assert.ok(p.x >= 28.35 - 0.001 && p.y >= 28.35 - 0.001);
        assert.ok(p.x + p.width <= p.pageWidth - 28.35 + 0.001);
        assert.ok(p.y + p.height <= p.pageHeight - 28.35 + 0.001);
        assert.ok(Math.abs(p.width / p.height - width / height) < 0.001);
        assert.equal(
          p.landscape,
          orientation === "landscape" ||
            (orientation === "auto" && width > height),
        );
        assert.equal(p.pageWidth > p.pageHeight, p.landscape);
      }
  for (const args of [
    [0, 20, "a4", "auto"],
    [Infinity, 20, "a4", "auto"],
    [10, -1, "a4", "auto"],
    [10, 10, "letter", "auto"],
    [10, 10, "a4", "broken"],
  ])
    assert.throws(() => pdfPlacement(...args), /gültiges/);
});

test("PDF output is independently readable as one correctly sized image page with no scripts or links", async () => {
  const png = await sharp({
    create: { width: 900, height: 600, channels: 3, background: "#c8eadb" },
  })
    .png()
    .toBuffer();
  for (const [paper, orientation, w, h] of [
    ["a4", "auto", 841.89, 595.28],
    ["a3", "portrait", 841.89, 1190.55],
  ]) {
    const { bytes } = await createBoardPdf(
      png,
      "Übung · 東京\nBoard",
      paper,
      orientation,
    );
    const task = getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
    });
    const doc = await task.promise;
    try {
      assert.equal(doc.numPages, 1);
      const page = await doc.getPage(1),
        viewport = page.getViewport({ scale: 1 });
      assert.ok(
        Math.abs(viewport.width - w) < 0.01 &&
          Math.abs(viewport.height - h) < 0.01,
      );
      assert.deepEqual(await page.getAnnotations(), []);
      assert.equal((await page.getTextContent()).items.length, 0);
      assert.equal(await doc.getJSActions(), null);
      assert.equal(await doc.getAttachments(), null);
      const metadata = await doc.getMetadata();
      assert.equal(metadata.info.Title, "Übung · 東京Board");
      const operators = await page.getOperatorList();
      assert.ok(operators.fnArray.length > 0);
    } finally {
      await task.destroy();
    }
  }
});

test("PDF generation rejects empty oversized invalid images and cancellation", async () => {
  await assert.rejects(
    () => createBoardPdf(new Uint8Array(), "", "a4", "auto"),
    /leer/,
  );
  await assert.rejects(
    () =>
      createBoardPdf(new Uint8Array(64 * 1024 * 1024 + 1), "", "a4", "auto"),
    /groß/,
  );
  await assert.rejects(() =>
    createBoardPdf(new Uint8Array([1, 2, 3]), "", "a4", "auto"),
  );
  const png = await sharp({
    create: { width: 4097, height: 1, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await assert.rejects(
    () => createBoardPdf(png, "", "a4", "auto"),
    /Auflösung/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => createBoardPdf(new Uint8Array(), "", "a4", "auto", controller.signal),
    { name: "AbortError" },
  );
});

test("multipage PDF preserves page order and chooses orientation per page", async () => {
  const { createPdfPages } = await import("../src/pdf-export.ts");
  async function* pages() {
    for (const [width, height, background] of [
      [600, 300, "red"],
      [300, 600, "green"],
      [400, 400, "blue"],
    ])
      yield await sharp({ create: { width, height, channels: 3, background } })
        .png()
        .toBuffer();
  }
  const result = await createPdfPages(pages(), "Workshop", "a4", "auto");
  assert.deepEqual(result.orientations, [true, false, false]);
  const task = getDocument({
    data: new Uint8Array(result.bytes),
    isEvalSupported: false,
  });
  try {
    const doc = await task.promise;
    assert.equal(doc.numPages, 3);
    for (let n = 1; n <= 3; n++) {
      const page = await doc.getPage(n),
        v = page.getViewport({ scale: 1 });
      assert.equal(v.width > v.height, n === 1);
      assert.deepEqual(await page.getAnnotations(), []);
      assert.ok((await page.getOperatorList()).fnArray.length > 0);
    }
  } finally {
    await task.destroy();
  }
});

test("multipage PDF fails atomically on empty input, page limit, source failure or mid-export cancellation", async () => {
  const { createPdfPages } = await import("../src/pdf-export.ts");
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  async function* empty() {}
  async function* tooMany() {
    for (let i = 0; i < 31; i++) yield png;
  }
  async function* failed() {
    yield png;
    throw new Error("Missing page");
  }
  const controller = new AbortController();
  let completed = false;
  async function* cancelled() {
    yield png;
    controller.abort();
    yield png;
    completed = true;
  }
  await assert.rejects(
    () => createPdfPages(empty(), "", "a4", "auto"),
    /Keine Seiten/,
  );
  await assert.rejects(() => createPdfPages(tooMany(), "", "a4", "auto"), /30/);
  await assert.rejects(
    () => createPdfPages(failed(), "", "a4", "auto"),
    /Missing page/,
  );
  await assert.rejects(
    () => createPdfPages(cancelled(), "", "a4", "auto", controller.signal),
    { name: "AbortError" },
  );
  assert.equal(completed, false);
});

test("PDF export carries an invisible, searchable text layer", async () => {
  const { exportTextRuns } = await import("../src/export.ts");
  const { newItem } = await import("../src/model.ts");
  const { newTable } = await import("../src/table.ts");
  const note = { ...newItem("rectangle", 0, 0), text: "Klimaschutz für alle" };
  const table = {
    ...newTable({ x: 600, y: 300 }, 2, 2, [
      ["Posten", "Betrag"],
      ["Budget", "5000 €"],
    ]),
  };
  const emoji = { ...newItem("text", 0, 400), text: "Ziel 🎯 erreicht" };
  const items = [note, table, emoji];
  const texts = exportTextRuns({ elements: items, files: {} }, items);
  assert.deepEqual(
    texts.map((t) => t.text),
    [
      "Klimaschutz für alle",
      "Posten",
      "Betrag",
      "Budget",
      "5000 €",
      "Ziel 🎯 erreicht",
    ],
  );
  const png = await sharp({
    create: { width: 1200, height: 800, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
  const { bytes } = await createBoardPdf(
    { png, box: { x: 0, y: 0, width: 1200, height: 800 }, texts },
    "Board",
    "a4",
    "auto",
  );
  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
  });
  const doc = await task.promise;
  try {
    const content = await (await doc.getPage(1)).getTextContent();
    const text = content.items.map((i) => i.str).join(" ");
    for (const word of [
      "Klimaschutz",
      "für",
      "Budget",
      "5000 €",
      "Ziel",
      "erreicht",
    ])
      assert.ok(text.includes(word), `${word} in ${text}`);
    // Note text sits in the top-left part of the page (before the table).
    const first = content.items.find((i) => i.str.includes("Klimaschutz"));
    const budget = content.items.find((i) => i.str.includes("Budget"));
    assert.ok(first.transform[4] < budget.transform[4]);
    assert.ok(first.transform[5] > budget.transform[5]);
  } finally {
    await task.destroy();
  }
});
