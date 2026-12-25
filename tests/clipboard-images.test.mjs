import test from "node:test";
import assert from "node:assert/strict";
import { clipboardImages } from "../src/clipboard-images.ts";

const file = (name = "Bild.png", type = "image/png", size = 12) => ({
  name,
  type,
  size,
});
const entry = (file) => ({ kind: "file", getAsFile: () => file });

test("clipboard image batches preserve file identity, ordering and equal filenames without duplicates", () => {
  const files = [file(), file(), file("Foto.jpg", "image/jpeg")];
  const result = clipboardImages({
    files,
    items: [
      ...files.map((f) => ({
        ...entry(f),
        getAsFile: () => assert.fail("file list is authoritative"),
      })),
      { kind: "string", getAsFile: () => assert.fail("must not read text") },
    ],
  });
  assert.equal(result.length, 3);
  result.forEach((f, index) => assert.equal(f, files[index]));
  assert.notEqual(result, files);
});

test("clipboard file items are a fallback when the file list is empty", () => {
  const files = [file(), file("Bild.webp", "image/webp")];
  assert.deepEqual(
    clipboardImages({ files: [], items: files.map(entry) }),
    files,
  );
  assert.deepEqual(clipboardImages({ files, items: [] }), files);
});

test("text-only, HTML-only and empty clipboard data stay on their existing paste path", () => {
  assert.deepEqual(clipboardImages(null), []);
  assert.deepEqual(clipboardImages({ files: [] }), []);
  assert.deepEqual(
    clipboardImages({
      files: [],
      items: [
        {
          kind: "string",
          getAsFile: () =>
            assert.fail("must not parse HTML or fetch its images"),
        },
      ],
    }),
    [],
  );
});

test("missing file items and incomplete file lists reject the entire selection", () => {
  const first = file(),
    second = file("second.png");
  for (const transfer of [
    { files: [], items: [entry(first), entry(null)] },
    { files: [first], items: [entry(first), entry(second)] },
    { files: [first, second], items: [entry(first)] },
  ])
    assert.throws(() => clipboardImages(transfer), /Nicht alle Bilder/);
});

test("clipboard folders and unreadable native entries cannot become partial imports", () => {
  assert.throws(
    () =>
      clipboardImages({
        files: [file()],
        items: [
          { ...entry(file()), webkitGetAsEntry: () => ({ isDirectory: true }) },
        ],
      }),
    /keine Ordner/,
  );
  assert.throws(
    () =>
      clipboardImages({
        files: [],
        items: [
          {
            kind: "file",
            getAsFile: () => {
              throw "unreadable";
            },
          },
        ],
      }),
    /konnten nicht gelesen/,
  );
  assert.throws(
    () =>
      clipboardImages({
        files: [file()],
        items: [
          {
            ...entry(file()),
            webkitGetAsEntry: () => {
              throw Error("unreadable entry");
            },
          },
        ],
      }),
    /unreadable entry/,
  );
});

test("unsupported and mixed clipboard files fail before an import can start", () => {
  for (const files of [
    [file("document.pdf", "application/pdf")],
    [file(), file("animation.gif", "image/gif")],
    [file("image.svg", "image/svg+xml")],
    [file("empty.png", "image/png", 0)],
  ])
    assert.throws(() => clipboardImages({ files }), /PNG|Leere/);
  assert.deepEqual(clipboardImages({ files: [file("PHOTO.JPG", "")] }), [
    file("PHOTO.JPG", ""),
  ]);
});

test("clipboard batches enforce count, individual size and total size limits", () => {
  assert.equal(
    clipboardImages({ files: Array.from({ length: 20 }, () => file()) }).length,
    20,
  );
  for (const files of [
    Array.from({ length: 21 }, () => file()),
    [file("large.png", "image/png", 5 * 1024 * 1024 + 1)],
    Array.from({ length: 11 }, () =>
      file("large.png", "image/png", 5 * 1024 * 1024),
    ),
  ])
    assert.throws(() => clipboardImages({ files }));
});
