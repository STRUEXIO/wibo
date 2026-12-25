import test from "node:test";
import assert from "node:assert/strict";
import { BoardImagePool } from "../src/board-image-pool.ts";

const image = new Blob(["synthetic image"], { type: "image/webp" });
function fixture(load = async () => image) {
  const requests = [],
    allocated = [],
    revoked = [];
  const pool = new BoardImagePool({
    load: (source, options) => {
      requests.push({ source, ...options });
      return load(source, options);
    },
    createUrl: (blob) => {
      assert.equal(blob, image);
      const url = `blob:test-${allocated.length + 1}`;
      allocated.push(url);
      return url;
    },
    revokeUrl: (url) => revoked.push(url),
  });
  return { pool, requests, allocated, revoked };
}

test("concurrent and later visible copies share one request and URL until the last closes", async () => {
  const { pool, requests, revoked } = fixture();
  const first = pool.acquire("/image"),
    second = pool.acquire("/image");
  const url = await first.result;
  assert.equal(await second.result, url);
  const third = pool.acquire("/image");
  assert.equal(await third.result, url);
  assert.equal(requests.length, 1);
  first.release();
  first.release();
  second.release();
  assert.equal(requests[0].signal.aborted, false);
  assert.deepEqual(revoked, []);
  third.release();
  assert.equal(requests[0].signal.aborted, true);
  assert.deepEqual(revoked, [url]);
  const reopened = pool.acquire("/image");
  assert.notEqual(await reopened.result, url);
  assert.equal(requests.length, 2);
  reopened.release();
  assert.equal(revoked.length, 2);
});

test("different board/template paths and guest credentials never share image bytes", async () => {
  const { pool, requests } = fixture();
  const leases = [
    pool.acquire("/board/image"),
    pool.acquire("/board/image", { token: "" }),
    pool.acquire("/board/image", { token: "guest-a" }),
    pool.acquire("/board/image", { token: "guest-b" }),
    pool.acquire("/template/image", { token: "guest-a" }),
  ];
  const urls = await Promise.all(leases.map((lease) => lease.result));
  assert.equal(urls[0], urls[1]);
  assert.equal(new Set(urls).size, 4);
  assert.equal(requests.length, 4);
  assert.deepEqual(
    requests.map(({ token }) => token),
    [undefined, "guest-a", "guest-b", "guest-a"],
  );
  leases.forEach((lease) => lease.release());
});

test("closing one consumer keeps a pending request alive; closing all cancels even a late response", async () => {
  let finish;
  const { pool, requests, allocated, revoked } = fixture(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = pool.acquire("/image"),
    second = pool.acquire("/image");
  const rejected = assert.rejects(first.result, { name: "AbortError" });
  await Promise.resolve();
  first.release();
  assert.equal(requests[0].signal.aborted, false);
  second.release();
  assert.equal(requests[0].signal.aborted, true);
  finish(image);
  await rejected;
  assert.deepEqual(allocated, []);
  assert.deepEqual(revoked, []);
});

test("a view closed before loading makes no request and does not poison the next view", async () => {
  const { pool, requests } = fixture();
  const closed = pool.acquire("/image");
  const rejected = assert.rejects(closed.result, { name: "AbortError" });
  closed.release();
  const current = pool.acquire("/image");
  await rejected;
  await current.result;
  assert.equal(requests.length, 1);
  current.release();
});

test("explicit retries from old copies join the newer request and reuse its successful URL", async () => {
  let finish;
  const { pool, requests, revoked } = fixture((_, options) =>
    options.reload
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(image),
  );
  const old = pool.acquire("/image");
  const oldUrl = await old.result;
  const retry = pool.acquire("/image", { refreshFrom: old.generation });
  const concurrent = pool.acquire("/image", { refreshFrom: old.generation });
  await Promise.resolve();
  assert.equal(requests.length, 2);
  assert.deepEqual(
    requests.map(({ reload }) => reload),
    [false, true],
  );
  finish(image);
  const newUrl = await retry.result;
  assert.notEqual(newUrl, oldUrl);
  assert.equal(await concurrent.result, newUrl);
  old.release();
  assert.deepEqual(revoked, [oldUrl]);
  const later = pool.acquire("/image", { refreshFrom: old.generation });
  assert.equal(await later.result, newUrl);
  assert.equal(requests.length, 2);
  retry.release();
  concurrent.release();
  later.release();
  assert.deepEqual(revoked, [oldUrl, newUrl]);
});

test("network errors stay shared without automatic retries; an explicit retry can recover", async () => {
  let fail = true;
  const { pool, requests, revoked } = fixture(async () => {
    if (fail) throw Error("offline");
    return image;
  });
  const first = pool.acquire("/image"),
    second = pool.acquire("/image");
  await Promise.all(
    [first, second].map((lease) => assert.rejects(lease.result, /offline/)),
  );
  const later = pool.acquire("/image");
  await assert.rejects(later.result, /offline/);
  assert.equal(requests.length, 1);
  fail = false;
  const retry = pool.acquire("/image", { refreshFrom: first.generation });
  await retry.result;
  assert.equal(requests.length, 2);
  first.release();
  second.release();
  later.release();
  retry.release();
  assert.equal(revoked.length, 1);
});

test("failed decoding of a newer response forces a fresh retry even from an older copy", async () => {
  const { pool, requests } = fixture();
  const old = pool.acquire("/image");
  await old.result;
  const newer = pool.acquire("/image", { refreshFrom: old.generation });
  await newer.result;
  newer.invalidate();
  const retry = pool.acquire("/image", { refreshFrom: old.generation });
  const url = await retry.result;
  assert.notEqual(url, await newer.result);
  assert.equal(requests.length, 3);
  old.release();
  newer.release();
  retry.release();
});

test("released consumers cannot invalidate a still visible shared image", async () => {
  const { pool, requests } = fixture();
  const old = pool.acquire("/image");
  await old.result;
  const newer = pool.acquire("/image", { refreshFrom: old.generation });
  const sibling = pool.acquire("/image");
  const url = await newer.result;
  newer.release();
  newer.invalidate();
  const retry = pool.acquire("/image", { refreshFrom: old.generation });
  assert.equal(await retry.result, url);
  assert.equal(requests.length, 2);
  old.release();
  sibling.release();
  retry.release();
});

test("URL allocation failure is recoverable without retaining resources", async () => {
  let fail = true;
  const revoked = [];
  const pool = new BoardImagePool({
    load: async () => image,
    createUrl: () => {
      if (fail) throw Error("allocation failed");
      return "blob:recovered";
    },
    revokeUrl: (url) => revoked.push(url),
  });
  const first = pool.acquire("/image");
  await assert.rejects(first.result, /allocation failed/);
  first.release();
  assert.deepEqual(revoked, []);
  fail = false;
  const retry = pool.acquire("/image");
  assert.equal(await retry.result, "blob:recovered");
  retry.release();
  assert.deepEqual(revoked, ["blob:recovered"]);
});
