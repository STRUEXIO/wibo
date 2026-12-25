import test from "node:test";
import assert from "node:assert/strict";
import { boardFileDrop } from "../src/board-file-drop.ts";

const file = (name = "Bild.png", size = 10, type = "image/png") => ({
  name,
  size,
  type,
});
const entry = (isDirectory = false) => ({
  kind: "file",
  webkitGetAsEntry: () => ({ isDirectory }),
});
const arrayLike = (items) => Object.assign({ length: items.length }, items);

test("file drops preserve every image identity and the transfer order", () => {
  const files = [
    file(),
    file("Foto.JPG", 20, ""),
    file("Skizze.webp", 30, "image/webp"),
  ];
  const result = boardFileDrop({
    files: arrayLike(files),
    items: arrayLike([{ kind: "string" }, ...files.map(() => entry())]),
  });
  assert.equal(result.kind, "images");
  assert.deepEqual(result.files, files);
  result.files.forEach((value, index) => assert.equal(value, files[index]));
  assert.notEqual(result.files, files);
  assert.equal(boardFileDrop({ files: [files[0]] }).files[0], files[0]);
});

test("file drops accept absent or nullable browser entry APIs without losing files", () => {
  const image = file();
  for (const items of [
    undefined,
    [],
    [{ kind: "file" }],
    [{ kind: "file", webkitGetAsEntry: () => null }],
  ]) {
    assert.equal(boardFileDrop({ files: [image], items }).files[0], image);
  }
});

test("a single PDF routes to PDF import by MIME or case-insensitive extension", () => {
  for (const pdf of [
    file("Dokument", 100, "application/pdf"),
    file("Dokument.PDF", 100, ""),
  ]) {
    const result = boardFileDrop({ files: [pdf], items: [entry()] });
    assert.equal(result.kind, "pdf");
    assert.equal(result.file, pdf);
  }
  assert.throws(
    () => boardFileDrop({ files: [file("leer.pdf", 0, "application/pdf")] }),
    /leer/,
  );
});

test("mixed PDFs and images or several PDFs reject the whole drop in either order", () => {
  const pdf = file("Seiten.pdf", 100, "application/pdf"),
    image = file();
  for (const files of [
    [pdf, image],
    [image, pdf],
    [pdf, file("zwei.pdf")],
  ]) {
    assert.throws(() => boardFileDrop({ files }), /PDF bitte einzeln/);
    assert.equal(files.length, 2);
  }
});

test("directories and incomplete transfer reads reject rather than silently importing a subset", () => {
  for (const transfer of [
    { files: [], items: [entry(true)] },
    { files: [file()], items: [entry(), entry(true)] },
    { files: [file(), file("Ordner", 0, "")], items: [entry(), entry(true)] },
  ])
    assert.throws(() => boardFileDrop(transfer), /keine Ordner/);
  assert.throws(
    () => boardFileDrop({ files: [file()], items: [entry(), entry()] }),
    /Nicht alle Dateien/,
  );
  assert.throws(
    () => boardFileDrop({ files: [file(), file()], items: [entry()] }),
    /Nicht alle Dateien/,
  );
  assert.throws(
    () =>
      boardFileDrop({
        files: [file()],
        items: [
          {
            kind: "file",
            webkitGetAsEntry() {
              throw Error("unreadable");
            },
          },
        ],
      }),
    /Dateiauswahl konnte nicht gelesen/,
  );
});

test("unsupported or empty images reject the entire drop regardless of position", () => {
  for (const invalid of [
    file("animation.gif", 10, "image/gif"),
    file("Notizen.txt", 10, "text/plain"),
    file("leer.png", 0),
  ]) {
    for (const files of [[invalid], [file(), invalid], [invalid, file()]]) {
      assert.throws(() => boardFileDrop({ files }));
    }
  }
});

test("file drop limits cover count per-file bytes and combined bytes before import", () => {
  const mb = 1024 * 1024;
  for (const files of [
    [],
    Array.from({ length: 21 }, () => file()),
    [file("groß.png", 5 * mb + 1)],
    [file("groß.pdf", 5 * mb + 1, "application/pdf")],
    Array.from({ length: 11 }, () => file("Bild.png", 5 * mb)),
  ]) {
    assert.throws(() => boardFileDrop({ files }));
  }
  assert.equal(
    boardFileDrop({
      files: Array.from({ length: 20 }, () => file("Bild.png", 2.5 * mb)),
    }).files.length,
    20,
  );
});
