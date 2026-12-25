import test from "node:test";
import assert from "node:assert/strict";
import { loadBoardImage } from "../src/board-image-load.ts";

test("board image loads keep guest authorization in headers and use read-only same-origin requests", async () => {
  const source = "/api/boards/test/images/image",
    image = new Blob(["synthetic"], { type: "image/webp" });
  for (const token of [undefined, "synthetic-guest-token"]) {
    const result = await loadBoardImage(
      source,
      { token, signal: new AbortController().signal },
      async (url, options) => {
        assert.equal(url, source);
        assert.equal(options.method, "GET");
        assert.equal(options.credentials, "same-origin");
        assert.equal(options.cache, "default");
        assert.equal(options.body, undefined);
        assert.deepEqual(
          options.headers,
          token ? { "X-Guest-Token": token } : {},
        );
        return { ok: true, blob: async () => image };
      },
    );
    assert.equal(result, image);
  }
});

test("explicit image retry bypasses cache without changing the image source", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, blob: async () => new Blob(["x"]) };
  };
  const source = "/api/boards/test/images/image";
  await loadBoardImage(
    source,
    { signal: new AbortController().signal },
    fetcher,
  );
  await loadBoardImage(
    source,
    { signal: new AbortController().signal, reload: true },
    fetcher,
  );
  assert.deepEqual(
    calls.map((call) => call.url),
    [source, source],
  );
  assert.deepEqual(
    calls.map((call) => call.options.cache),
    ["default", "reload"],
  );
  assert.ok(calls.every((call) => call.options.method === "GET"));
});

test("failed responses never decode a body and a failed body remains a load failure", async () => {
  for (const status of [401, 403, 404, 500])
    await assert.rejects(
      loadBoardImage(
        "/image",
        { signal: new AbortController().signal },
        async () => ({
          ok: false,
          status,
          blob: () => assert.fail("must not read error body"),
        }),
      ),
      /Bild nicht verfügbar/,
    );
  await assert.rejects(
    loadBoardImage(
      "/image",
      { signal: new AbortController().signal },
      async () => ({
        ok: true,
        blob: async () => {
          throw Error("body interrupted");
        },
      }),
    ),
    /body interrupted/,
  );
});

test("image request deadline covers stalled bodies and propagates cancellation to fetch", async () => {
  let signal, finish;
  const result = loadBoardImage(
    "/image",
    { signal: new AbortController().signal, timeoutMs: 5 },
    async (_, options) => {
      signal = options.signal;
      return {
        ok: true,
        blob: () => new Promise((resolve) => (finish = resolve)),
      };
    },
  );
  await assert.rejects(result, /zu lange/);
  assert.equal(signal.aborted, true);
  finish(new Blob(["late"]));
});

test("closing an image cancels pending loads and pre-cancelled views make no request", async () => {
  const controller = new AbortController();
  let signal, finish;
  const result = loadBoardImage(
    "/image",
    { signal: controller.signal },
    async (_, options) => {
      signal = options.signal;
      return {
        ok: true,
        blob: () => new Promise((resolve) => (finish = resolve)),
      };
    },
  );
  await new Promise(setImmediate);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(signal.aborted, true);
  finish(new Blob(["late"]));
  await assert.rejects(
    loadBoardImage("/image", { signal: controller.signal }, () =>
      assert.fail("must not fetch"),
    ),
    { name: "AbortError" },
  );
});
