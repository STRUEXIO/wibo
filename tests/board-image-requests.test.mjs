import test from "node:test";
import assert from "node:assert/strict";
import { BoardImageRequests } from "../src/board-image-requests.ts";
import { BoardImagePool } from "../src/board-image-pool.ts";

const tick = () => new Promise(setImmediate);
const image = new Blob(["image"], { type: "image/webp" });
function fixture() {
  const queue = new BoardImageRequests(),
    calls = [];
  const fetcher = (source, options) => {
    let finish, fail;
    const body = new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    calls.push({ source, options, finish: () => finish(image), fail });
    return Promise.resolve({ ok: true, blob: () => body });
  };
  return { queue, calls, fetcher };
}

test("board transfers hold four slots through body completion and advance in arrival order", async () => {
  const { queue, calls, fetcher } = fixture();
  const jobs = Array.from({ length: 11 }, (_, i) =>
    queue.load(
      `/image/${i}`,
      { signal: new AbortController().signal },
      fetcher,
    ),
  );
  await tick();
  assert.deepEqual(
    calls.map((call) => call.source),
    ["/image/0", "/image/1", "/image/2", "/image/3"],
  );
  for (let finished = 0; finished < jobs.length; finished++) {
    calls[finished].finish();
    await tick();
    assert.equal(calls.length, Math.min(jobs.length, finished + 5));
  }
  assert.ok((await Promise.all(jobs)).every((blob) => blob === image));
  assert.deepEqual(
    calls.map((call) => call.source),
    jobs.map((_, i) => `/image/${i}`),
  );
});

test("cancelling queued and pre-cancelled images never starts their requests", async () => {
  const { queue, calls, fetcher } = fixture();
  const active = Array.from({ length: 4 }, (_, i) =>
    queue.load(
      `/active/${i}`,
      { signal: new AbortController().signal },
      fetcher,
    ),
  );
  const controller = new AbortController();
  const waiting = queue.load(
    "/cancelled",
    { signal: controller.signal },
    fetcher,
  );
  const rejected = assert.rejects(waiting, { name: "AbortError" });
  controller.abort();
  await rejected;
  await assert.rejects(
    queue.load("/already-cancelled", { signal: controller.signal }, fetcher),
    { name: "AbortError" },
  );
  const next = queue.load(
    "/next",
    { signal: new AbortController().signal },
    fetcher,
  );
  await tick();
  calls[0].finish();
  await tick();
  assert.equal(calls[4].source, "/next");
  calls.forEach((call) => call.finish());
  await Promise.all([...active, next]);
  assert.equal(calls.length, 5);
});

test("active cancellation frees a slot and discards a late response body", async () => {
  const { queue, calls, fetcher } = fixture();
  const controllers = Array.from({ length: 5 }, () => new AbortController());
  const jobs = controllers.map((controller, i) =>
    queue.load(`/image/${i}`, { signal: controller.signal }, fetcher),
  );
  const rejected = assert.rejects(jobs[0], { name: "AbortError" });
  await tick();
  controllers[0].abort();
  await rejected;
  await tick();
  assert.equal(calls[0].options.signal.aborted, true);
  assert.equal(calls.length, 5);
  calls.forEach((call) => call.finish());
  await Promise.all(jobs.slice(1));
});

test("a failed body releases its slot without failing other images", async () => {
  const { queue, calls, fetcher } = fixture();
  const jobs = Array.from({ length: 5 }, (_, i) =>
    queue.load(
      `/image/${i}`,
      { signal: new AbortController().signal },
      fetcher,
    ),
  );
  const rejected = assert.rejects(jobs[0], /body interrupted/);
  await tick();
  calls[0].fail(Error("body interrupted"));
  await rejected;
  await tick();
  assert.equal(calls.length, 5);
  calls.slice(1).forEach((call) => call.finish());
  await Promise.all(jobs.slice(1));
});

test("waiting time does not consume the transfer deadline", async () => {
  const { queue, calls, fetcher } = fixture();
  const active = Array.from({ length: 4 }, (_, i) =>
    queue.load(
      `/active/${i}`,
      { signal: new AbortController().signal },
      fetcher,
    ),
  );
  let started = false;
  const waiting = queue.load(
    "/waiting",
    { signal: new AbortController().signal, timeoutMs: 5 },
    async () => {
      started = true;
      return { ok: true, blob: async () => image };
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(started, false);
  calls.forEach((call) => call.finish());
  assert.equal(await waiting, image);
  await Promise.all(active);
});

test("timed out transfers abort and allow waiting images to start", async () => {
  const queue = new BoardImageRequests(),
    signals = [];
  const fetcher = async (_, options) => {
    signals.push(options.signal);
    return { ok: true, blob: () => new Promise(() => {}) };
  };
  const jobs = Array.from({ length: 4 }, () =>
    assert.rejects(
      queue.load(
        "/stalled",
        { signal: new AbortController().signal, timeoutMs: 5 },
        fetcher,
      ),
      /zu lange/,
    ),
  );
  const next = queue.load(
    "/next",
    { signal: new AbortController().signal },
    async () => ({ ok: true, blob: async () => image }),
  );
  await Promise.all(jobs);
  assert.equal(await next, image);
  assert.ok(signals.every((signal) => signal.aborted));
});

test("synchronous fetch errors and HTTP failures do not strand transfer slots", async () => {
  const queue = new BoardImageRequests();
  const jobs = Array.from({ length: 8 }, (_, i) =>
    assert.rejects(
      queue.load(
        `/image/${i}`,
        { signal: new AbortController().signal },
        () => {
          if (i % 2) throw Error("offline");
          return Promise.resolve({
            ok: false,
            blob: () => assert.fail("error body must not be decoded"),
          });
        },
      ),
      /offline|Bild nicht verfügbar/,
    ),
  );
  await Promise.all(jobs);
  assert.equal(
    await queue.load(
      "/next",
      { signal: new AbortController().signal },
      async () => ({ ok: true, blob: async () => image }),
    ),
    image,
  );
});

test("pooled copies share a queue slot and closing all views removes waiting work", async () => {
  const { queue, calls, fetcher } = fixture();
  const pool = new BoardImagePool({
    load: (source, options) => queue.load(source, options, fetcher),
    createUrl: () => "blob:synthetic",
    revokeUrl: () => {},
  });
  const leases = Array.from({ length: 8 }, (_, i) =>
    pool.acquire(`/image/${i}`),
  );
  const copy = pool.acquire("/image/0");
  const results = [...leases, copy].map((lease) =>
    assert.rejects(lease.result, { name: "AbortError" }),
  );
  await tick();
  assert.equal(calls.length, 4);
  leases[0].release();
  assert.equal(calls[0].options.signal.aborted, false);
  leases.slice(1).forEach((lease) => lease.release());
  copy.release();
  await Promise.all(results);
  await tick();
  assert.equal(calls.length, 4);
  calls.forEach((call) => call.finish());
});

test("queued requests retain independent authorization and explicit reload options", async () => {
  const { queue, calls, fetcher } = fixture();
  const active = Array.from({ length: 4 }, (_, i) =>
    queue.load(
      `/active/${i}`,
      { signal: new AbortController().signal },
      fetcher,
    ),
  );
  const next = queue.load(
    "/guest/image",
    {
      signal: new AbortController().signal,
      token: "synthetic-guest",
      reload: true,
    },
    fetcher,
  );
  await tick();
  calls[0].finish();
  await tick();
  assert.equal(calls[4].source, "/guest/image");
  assert.deepEqual(calls[4].options.headers, {
    "X-Guest-Token": "synthetic-guest",
  });
  assert.equal(calls[4].options.cache, "reload");
  calls.forEach((call) => call.finish());
  await Promise.all([...active, next]);
});
