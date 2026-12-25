import test from "node:test";
import assert from "node:assert/strict";
import { transferClipboardImages } from "../src/clipboard-image-transfer.ts";
import { copyObjects, parseClipboard } from "../src/clipboard.ts";
import { newItem } from "../src/model.ts";

const source = crypto.randomUUID(),
  destination = crypto.randomUUID(),
  origin = "http://localhost:8097";
const first = crypto.randomUUID(),
  second = crypto.randomUUID(),
  third = crypto.randomUUID();
const image = (assetId, text = "Bild.webp") => ({
  ...newItem("image", 0, 0),
  assetId,
  text,
});
const payload = (
  items = [image(first, "Erstes Bild"), image(second), image(first, "Kopie")],
) =>
  parseClipboard(
    copyObjects(
      items,
      items.map((i) => i.id),
      source,
      origin,
    ).text,
  );
const blob = new Blob(["synthetic"], { type: "image/webp" });
const receipt = () => ({
  id: crypto.randomUUID(),
  name: "Bild.webp",
  media_type: "image/webp",
  width: 100,
  height: 50,
});
const options = (patch = {}) => ({
  origin,
  signal: new AbortController().signal,
  canTransfer: () => true,
  download: async () => blob,
  read: async () => "encoded",
  upload: async () => receipt(),
  progress: () => {},
  ...patch,
});

test("cross-board image transfer copies each source once in order with validated destination IDs", async () => {
  const reads = [],
    writes = [],
    progress = [],
    stored = [receipt(), receipt()];
  const result = await transferClipboardImages(
    payload(),
    destination,
    options({
      download: async (board, id, signal) => {
        assert.equal(board, source);
        assert.equal(signal.aborted, false);
        reads.push(id);
        return blob;
      },
      read: async (data) => {
        assert.equal(data, blob);
        return "encoded";
      },
      upload: async (name, data) => {
        writes.push([name, data]);
        return stored[writes.length - 1];
      },
      progress: (done, total) => progress.push([done, total]),
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.copied, 2);
  assert.deepEqual(reads, [first, second]);
  assert.deepEqual(writes, [
    ["Erstes Bild", "encoded"],
    ["Bild.webp", "encoded"],
  ]);
  assert.deepEqual(
    [...result.assets],
    [
      [first, stored[0].id],
      [second, stored[1].id],
    ],
  );
  assert.deepEqual(progress, [
    [0, 2],
    [1, 2],
    [1, 2],
    [2, 2],
  ]);
});

test("same-board copies and text-only selections require no file permission or transfers", async () => {
  const noIO = options({
    canTransfer: () => false,
    download: () => assert.fail("must not download"),
    upload: () => assert.fail("must not upload"),
  });
  for (const [selection, target] of [
    [payload(), source],
    [payload([newItem("text", 0, 0)]), destination],
  ]) {
    const result = await transferClipboardImages(selection, target, noIO);
    assert.equal(result.ok, true);
    assert.equal(result.copied, 0);
    assert.equal(result.assets.size, 0);
  }
});

test("cross-origin images and missing target permissions are rejected before reading sources", async () => {
  const noRead = () => assert.fail("must not download");
  const foreign = { ...payload(), origin: "https://other.invalid" };
  assert.equal(
    (
      await transferClipboardImages(
        foreign,
        destination,
        options({ download: noRead }),
      )
    ).ok,
    false,
  );
  assert.equal(
    (
      await transferClipboardImages(
        foreign,
        source,
        options({ download: noRead }),
      )
    ).ok,
    false,
  );
  assert.equal(
    (
      await transferClipboardImages(
        payload(),
        destination,
        options({ canTransfer: () => false, download: noRead }),
      )
    ).ok,
    false,
  );
});

test("lost permission after source download prevents the destination write", async () => {
  let allowed = true;
  const result = await transferClipboardImages(
    payload(),
    destination,
    options({
      canTransfer: () => allowed,
      download: async () => {
        allowed = false;
        return blob;
      },
      upload: () => assert.fail("must not upload"),
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.state, "failed");
  assert.equal(result.copied, 0);
});

test("unconfirmed second upload stops the selection and reports already confirmed files", async () => {
  let downloads = 0,
    writes = 0;
  const result = await transferClipboardImages(
    payload([image(first), image(second), image(third)]),
    destination,
    options({
      download: async () => {
        downloads++;
        return blob;
      },
      upload: async () => (++writes === 1 ? receipt() : {}),
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.state, "unknown");
  assert.equal(result.copied, 1);
  assert.equal(result.assets, undefined);
  assert.equal(downloads, 2);
  assert.equal(writes, 2);
});

test("source or destination rejection after one upload preserves its count and never advances further", async () => {
  for (const failure of ["download", "upload", "rights"]) {
    let downloads = 0,
      writes = 0;
    const result = await transferClipboardImages(
      payload([image(first), image(second), image(third)]),
      destination,
      options({
        canTransfer: () => failure !== "rights" || writes === 0,
        download: async () => {
          if (++downloads === 2 && failure === "download")
            throw Error("source denied");
          return blob;
        },
        upload: async () => {
          if (++writes === 2)
            throw Object.assign(Error("destination denied"), { status: 403 });
          return receipt();
        },
      }),
    );
    assert.equal(result.ok, false);
    assert.equal(result.state, "failed");
    assert.equal(result.copied, 1);
    assert.ok(downloads <= 2);
    assert.ok(writes <= 2);
  }
});

test("empty and oversized source bodies are rejected before encoding or uploading", async () => {
  for (const data of [
    new Blob([]),
    new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]),
  ]) {
    const result = await transferClipboardImages(
      payload(),
      destination,
      options({
        download: async () => data,
        read: () => assert.fail("must not encode"),
        upload: () => assert.fail("must not upload"),
      }),
    );
    assert.equal(result.ok, false);
    assert.equal(result.state, "failed");
    assert.equal(result.copied, 0);
  }
});

test("download deadline cancels the source and a late body cannot start an upload", async () => {
  let signal, finish;
  const result = await transferClipboardImages(
    payload(),
    destination,
    options({
      downloadTimeoutMs: 5,
      download: (_, __, sourceSignal) => {
        signal = sourceSignal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      upload: () => assert.fail("must not upload"),
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.state, "failed");
  assert.equal(signal.aborted, true);
  finish(blob);
  await new Promise(setImmediate);
});

test("upload deadline reports uncertainty and never retries or starts the next source", async () => {
  let writes = 0,
    downloads = 0,
    signal;
  const result = await transferClipboardImages(
    payload(),
    destination,
    options({
      uploadTimeoutMs: 5,
      download: async () => {
        downloads++;
        return blob;
      },
      upload: (_, __, uploadSignal) => {
        writes++;
        signal = uploadSignal;
        return new Promise(() => {});
      },
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.state, "unknown");
  assert.equal(result.copied, 0);
  assert.equal(writes, 1);
  assert.equal(downloads, 1);
  assert.equal(signal.aborted, true);
});

test("closing before starting does no work and closing during a write returns uncertainty", async () => {
  const before = new AbortController();
  before.abort();
  assert.equal(
    (
      await transferClipboardImages(
        payload(),
        destination,
        options({
          signal: before.signal,
          download: () => assert.fail("must not read"),
        }),
      )
    ).ok,
    false,
  );
  const controller = new AbortController();
  let signal;
  const run = transferClipboardImages(
    payload(),
    destination,
    options({
      signal: controller.signal,
      upload: (_, __, uploadSignal) => {
        signal = uploadSignal;
        return new Promise(() => {});
      },
    }),
  );
  await new Promise(setImmediate);
  controller.abort();
  const result = await run;
  assert.equal(result.ok, false);
  assert.equal(result.state, "unknown");
  assert.equal(signal.aborted, true);
});
