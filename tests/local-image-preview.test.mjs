import test from "node:test";
import assert from "node:assert/strict";
import {
  localPreviewSize,
  localImagePreview,
} from "../src/local-image-preview.ts";

test("local thumbnails accept large source edges but enforce pixel budget and avoid enlargement", () => {
  assert.deepEqual(localPreviewSize(6000, 3000), { width: 160, height: 80 });
  assert.deepEqual(localPreviewSize(3000, 6000), { width: 80, height: 160 });
  assert.deepEqual(localPreviewSize(80, 50), { width: 80, height: 50 });
  assert.deepEqual(localPreviewSize(1, 20_000_000), { width: 1, height: 160 });
  assert.deepEqual(localPreviewSize(20_000_000, 1), { width: 160, height: 1 });
  for (const [width, height] of [
    [5000, 4001],
    [0, 10],
    [-1, 10],
    [NaN, 10],
    [10, Infinity],
    [10, 2.3],
  ])
    assert.throws(() => localPreviewSize(width, height));
});

test("local preview encodes oriented decoder dimensions and leaves source bytes intact", async () => {
  const file = new Blob([new Uint8Array([1, 2, 3])]),
    preview = new Blob(["preview"]);
  let closed = 0;
  const bitmap = { width: 400, height: 800, close: () => closed++ };
  const result = await localImagePreview(file, new AbortController().signal, {
    decode: async (value) => {
      assert.equal(value, file);
      return bitmap;
    },
    encode: async (value, size) => {
      assert.equal(value, bitmap);
      assert.deepEqual(size, { width: 80, height: 160 });
      return preview;
    },
  });
  assert.equal(result, preview);
  assert.equal(closed, 1);
  assert.deepEqual(
    new Uint8Array(await file.arrayBuffer()),
    new Uint8Array([1, 2, 3]),
  );
});

test("empty oversized and already aborted inputs never reach the decoder", async () => {
  const controller = new AbortController(),
    forbidden = {
      decode: () => assert.fail("must not decode"),
      encode: () => assert.fail("must not encode"),
    };
  for (const file of [
    new Blob(),
    new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]),
  ])
    await assert.rejects(localImagePreview(file, controller.signal, forbidden));
  controller.abort();
  await assert.rejects(
    localImagePreview(new Blob(["x"]), controller.signal, forbidden),
  );
});

test("decoder and encoder failures reject and every acquired bitmap is closed", async () => {
  const file = new Blob(["x"]),
    signal = new AbortController().signal;
  await assert.rejects(
    localImagePreview(file, signal, {
      decode: async () => {
        throw Error("decoder failed");
      },
      encode: () => assert.fail("must not encode"),
    }),
    /decoder failed/,
  );
  let closed = 0;
  await assert.rejects(
    localImagePreview(file, signal, {
      decode: async () => ({ width: 100, height: 200, close: () => closed++ }),
      encode: async () => {
        throw Error("encoder failed");
      },
    }),
    /encoder failed/,
  );
  await assert.rejects(
    localImagePreview(file, signal, {
      decode: async () => ({
        width: 6000,
        height: 6000,
        close: () => closed++,
      }),
      encode: () => assert.fail("oversized bitmap must not encode"),
    }),
  );
  assert.equal(closed, 2);
});

test("closing during decoding releases the late bitmap without encoding it", async () => {
  const controller = new AbortController();
  let release,
    closed = 0;
  const result = localImagePreview(new Blob(["x"]), controller.signal, {
    decode: () => new Promise((resolve) => (release = resolve)),
    encode: () => assert.fail("must not encode"),
  });
  controller.abort();
  release({ width: 100, height: 100, close: () => closed++ });
  await assert.rejects(result, /Abgebrochen/);
  assert.equal(closed, 1);
});

test("closing during encoding suppresses the finished preview and releases its bitmap", async () => {
  const controller = new AbortController();
  let closed = 0;
  await assert.rejects(
    localImagePreview(new Blob(["x"]), controller.signal, {
      decode: async () => ({ width: 100, height: 100, close: () => closed++ }),
      encode: async () => {
        controller.abort();
        return new Blob(["late"]);
      },
    }),
    /Abgebrochen/,
  );
  assert.equal(closed, 1);
});
