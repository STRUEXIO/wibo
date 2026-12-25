import test from "node:test";
import assert from "node:assert/strict";
import {
  imagePreviewQueue,
  imagePreviewSize,
} from "../src/image-preview-queue.ts";

test("thumbnail dimensions remain bounded for tall wide tiny and invalid images", () => {
  assert.deepEqual(imagePreviewSize(800, 400), { width: 160, height: 80 });
  assert.deepEqual(imagePreviewSize(200, 600), { width: 53, height: 160 });
  assert.deepEqual(imagePreviewSize(80, 50), { width: 80, height: 50 });
  assert.deepEqual(imagePreviewSize(1, 4096), { width: 1, height: 160 });
  assert.deepEqual(imagePreviewSize(4096, 1), { width: 160, height: 1 });
  for (const [width, height] of [
    [0, 20],
    [null, 20],
    [1.2, 20],
    [NaN, 20],
    [20, Infinity],
    [20, 4097],
  ])
    assert.throws(() => imagePreviewSize(width, height));
});

test("preview queue caps concurrent loads at three and reports failures independently", async () => {
  const pending = [],
    started = [],
    results = [],
    controller = new AbortController();
  let active = 0,
    peak = 0;
  const run = imagePreviewQueue([0, 1, 2, 3, 4, 5, 6], {
    signal: controller.signal,
    load: async (id, signal) => {
      assert.equal(signal, controller.signal);
      started.push(id);
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => pending.push(resolve));
      active--;
      if (id === 1) throw Error("Missing file");
      return `image-${id}`;
    },
    result: (id, value) => results.push([id, value]),
  });
  assert.deepEqual(started, [0, 1, 2]);
  while (results.length < 7) {
    pending.splice(0).forEach((resolve) => resolve());
    await new Promise(setImmediate);
  }
  await run;
  assert.equal(peak, 3);
  assert.equal(active, 0);
  assert.deepEqual(
    results.sort((a, b) => a[0] - b[0]),
    Array.from({ length: 7 }, (_, id) => [
      id,
      id === 1 ? undefined : `image-${id}`,
    ]),
  );
});

test("preview queue stops pending loads and suppresses late results after closing", async () => {
  const controller = new AbortController(),
    pending = [],
    started = [],
    results = [];
  const run = imagePreviewQueue([0, 1, 2, 3, 4], {
    signal: controller.signal,
    load: (id) => {
      started.push(id);
      return new Promise((resolve) => pending.push(resolve));
    },
    result: (id, value) => results.push([id, value]),
  });
  controller.abort();
  pending.forEach((resolve) => resolve("late"));
  await run;
  assert.deepEqual(started, [0, 1, 2]);
  assert.deepEqual(results, []);
});

test("empty and already aborted preview queues perform no work", async () => {
  const controller = new AbortController();
  const options = {
    signal: controller.signal,
    load: () => assert.fail("must not load"),
    result: () => assert.fail("must not publish"),
  };
  await imagePreviewQueue([], options);
  controller.abort();
  await imagePreviewQueue([1, 2], options);
});

test("local preview queue decodes one original at a time and distinguishes equal filenames", async () => {
  const files = [
      { name: "Bild.png", content: 1 },
      { name: "Bild.png", content: 2 },
      { name: "Bild.png", content: 3 },
    ],
    results = new Map();
  let active = 0,
    peak = 0;
  await imagePreviewQueue(files, {
    signal: new AbortController().signal,
    concurrency: 1,
    load: async (file) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise(setImmediate);
      active--;
      return file.content;
    },
    result: (file, value) => results.set(file, value),
  });
  assert.equal(peak, 1);
  assert.equal(results.size, 3);
  assert.deepEqual(
    files.map((file) => results.get(file)),
    [1, 2, 3],
  );
});
