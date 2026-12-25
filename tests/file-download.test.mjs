import test from "node:test";
import assert from "node:assert/strict";
import {
  archiveNames,
  downloadArchive,
  validateFileDownload,
} from "../src/file-download.ts";
const file = (id, name, size) => ({
  id,
  name,
  size,
  created: Date.UTC(2026, 10, 10, 12, 30),
  revision: 0,
  media_type: null,
  width: null,
  height: null,
});
test("ZIP selection bounds and duplicate identities reject before reading", async () => {
  for (const files of [
    [],
    Array.from({ length: 21 }, (_, n) => file(String(n), "a", 0)),
    [file("a", "a", 50 * 1024 * 1024 + 1)],
    [file("a", "a", -1)],
    [file("a", "a", NaN)],
    [file("a", "a", 1), file("a", "b", 1)],
  ]) {
    assert.throws(() => validateFileDownload(files));
    await assert.rejects(
      downloadArchive(
        files,
        () => assert.fail("must not read"),
        new AbortController().signal,
        () => {},
      ),
    );
  }
  validateFileDownload([file("a", "a", 50 * 1024 * 1024)]);
});
test("archive filenames are flat portable and distinct after normalization and case folding", () => {
  assert.deepEqual(
    archiveNames([
      "../a.txt",
      "CON.txt",
      "a.txt",
      "A.txt",
      "a (2).txt",
      "a.txt",
      "...",
      "x\\y?.txt",
      "ü.txt",
      "u\u0308.txt",
    ]),
    [
      "_a.txt",
      "_CON.txt",
      "a.txt",
      "A (2).txt",
      "a (2) (2).txt",
      "a (3).txt",
      "Datei",
      "x_y_.txt",
      "ü.txt",
      "ü (2).txt",
    ],
  );
});
test("ZIP contains correct local headers central directory offsets CRC UTF8 and empty binary entries", async () => {
  const contents = [
    new TextEncoder().encode("123456789"),
    new Uint8Array(),
    Uint8Array.of(0, 255, 42),
  ];
  const files = [
    file("a", "Grüße.txt", 9),
    file("b", "Grüße.txt", 0),
    file("c", "raw.bin", 3),
  ];
  const progress = [],
    reads = [];
  const zip = await downloadArchive(
    files,
    async (f) => {
      reads.push(f.id);
      return new Blob([contents[files.indexOf(f)]]);
    },
    new AbortController().signal,
    (n) => progress.push(n),
  );
  const data = Buffer.from(await zip.arrayBuffer()),
    end = data.length - 22,
    cd = data.readUInt32LE(end + 16);
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  assert.equal(data.readUInt16LE(end + 10), 3);
  assert.equal(cd + data.readUInt32LE(end + 12), end);
  let pos = cd;
  for (let i = 0; i < 3; i++) {
    assert.equal(data.readUInt32LE(pos), 0x02014b50);
    const start = data.readUInt32LE(pos + 42),
      length = data.readUInt16LE(pos + 28),
      name = data.subarray(pos + 46, pos + 46 + length).toString("utf8");
    assert.equal(name, ["Grüße.txt", "Grüße (2).txt", "raw.bin"][i]);
    assert.equal(data.readUInt32LE(start), 0x04034b50);
    assert.equal(data.readUInt16LE(start + 6), 0x800);
    assert.equal(data.readUInt16LE(start + 8), 0);
    assert.equal(data.readUInt32LE(start + 22), contents[i].length);
    assert.equal(data.readUInt32LE(start + 14), data.readUInt32LE(pos + 16));
    if (i === 0) assert.equal(data.readUInt32LE(start + 14), 0xcbf43926);
    assert.deepEqual(
      data.subarray(
        start + 30 + length,
        start + 30 + length + contents[i].length,
      ),
      Buffer.from(contents[i]),
    );
    pos += 46 + length;
  }
  assert.equal(pos, end);
  assert.deepEqual(reads, ["a", "b", "c"]);
  assert.deepEqual(progress, [1, 2, 3]);
});
test("missing file or changed length fails whole archive and never reads subsequent entries", async () => {
  const files = [file("a", "a", 1), file("b", "b", 1), file("c", "c", 1)];
  for (const failure of ["missing", "length"]) {
    const reads = [];
    await assert.rejects(
      downloadArchive(
        files,
        async (f) => {
          reads.push(f.id);
          if (f.id === "b") {
            if (failure === "missing") throw Error("forbidden");
            return new Blob(["changed"]);
          }
          return new Blob(["a"]);
        },
        new AbortController().signal,
        () => {},
      ),
    );
    assert.deepEqual(reads, ["a", "b"]);
  }
});
test("archive cancellation before reading during reading and after progress prevents output", async () => {
  for (const stage of ["before", "load", "progress"]) {
    const controller = new AbortController(),
      reads = [];
    if (stage === "before") controller.abort();
    await assert.rejects(
      downloadArchive(
        [file("a", "a", 1), file("b", "b", 1)],
        async (f) => {
          reads.push(f.id);
          if (stage === "load") controller.abort();
          return new Blob(["x"]);
        },
        controller.signal,
        () => controller.abort(),
      ),
      { name: "AbortError" },
    );
    assert.deepEqual(reads, stage === "before" ? [] : ["a"]);
  }
});
