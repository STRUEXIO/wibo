import test from "node:test";
import assert from "node:assert/strict";
import {
  previewKind,
  decodeTextPreview,
  pdfTextPreview,
  previewByteLimit,
  previewLineLimit,
} from "../src/file-preview.ts";
const bytes = (text) => new TextEncoder().encode(text);
test("file previews use trusted board image metadata and an explicit extension allowlist", () => {
  assert.equal(
    previewKind({ name: "Photo.svg", media_type: "image/webp" }),
    "image",
  );
  assert.equal(previewKind({ name: "Plan.PDF", media_type: null }), "pdf");
  for (const extension of [
    "txt",
    "md",
    "csv",
    "tsv",
    "json",
    "log",
    "yaml",
    "yml",
  ])
    assert.equal(
      previewKind({ name: `file.${extension}`, media_type: null }),
      "text",
    );
  for (const name of [
    "page.html",
    "image.svg",
    "raw.png",
    "file.pdf.exe",
    "archive.zip",
    "README",
  ])
    assert.equal(previewKind({ name, media_type: null }), null);
});
test("text previews preserve literal markup, accents and tabs while normalizing newlines", () => {
  const input =
    "<script>alert(1)</script>\r\nZürich\tBudget\r[Link](https://example.org)";
  assert.deepEqual(decodeTextPreview(bytes(input)), {
    text: input.replace(/\r\n?/g, "\n"),
    truncated: false,
  });
  assert.deepEqual(decodeTextPreview(new Uint8Array()), {
    text: "",
    truncated: false,
  });
  assert.equal(decodeTextPreview(bytes("\ufeffHallo")).text, "Hallo");
});
test("text previews reject binary controls and invalid UTF-8 instead of guessing an encoding", () => {
  for (const value of [
    new Uint8Array([0xff, 0xfe]),
    new Uint8Array([0xc3]),
    bytes("a\0b"),
    bytes("a\u001bb"),
  ])
    assert.throws(() => decodeTextPreview(value));
});
test("text previews bound bytes and lines and never split a UTF-8 code point at the cutoff", () => {
  assert.equal(
    decodeTextPreview(bytes("a".repeat(previewByteLimit))).truncated,
    false,
  );
  const clipped = decodeTextPreview(
    bytes("a".repeat(previewByteLimit - 1) + "ürest"),
  );
  assert.equal(clipped.text, "a".repeat(previewByteLimit - 1));
  assert.equal(clipped.truncated, true);
  const lines = decodeTextPreview(
    bytes(Array.from({ length: 1005 }, (_, i) => `Line ${i}`).join("\n")),
  );
  assert.equal(lines.text.split("\n").length, previewLineLimit);
  assert.equal(lines.truncated, true);
});
test("PDF text projection preserves line endings, ignores markers and caps huge text items", () => {
  assert.equal(
    pdfTextPreview([
      { str: "A", hasEOL: true },
      { type: "begin" },
      { str: "<b>B</b>" },
    ]),
    "A\n<b>B</b> ",
  );
  assert.equal(
    pdfTextPreview([{ str: "x".repeat(200000) }, { str: "ignored" }]).length,
    100000,
  );
  assert.equal(pdfTextPreview([]), "");
});
