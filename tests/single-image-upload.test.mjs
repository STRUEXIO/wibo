import test from "node:test";
import assert from "node:assert/strict";
import {
  singleImageUpload,
  readImageData,
} from "../src/single-image-upload.ts";

const file = { name: "Screenshot.png", type: "image/png", size: 100 };
const asset = {
  id: crypto.randomUUID(),
  name: "Screenshot.webp",
  media_type: "image/webp",
  width: 800,
  height: 400,
};
const options = (patch = {}) => ({
  signal: new AbortController().signal,
  canUpload: () => true,
  read: async () => "encoded",
  send: async () => asset,
  ...patch,
});

test("single image import validates and sends once, returning only a complete receipt", async () => {
  const calls = [];
  const result = await singleImageUpload(
    file,
    options({
      read: async (input, signal) => {
        assert.equal(input, file);
        assert.equal(signal.aborted, false);
        return "encoded";
      },
      send: async (input, data, signal) => {
        calls.push([input, data]);
        assert.equal(signal.aborted, false);
        return asset;
      },
    }),
  );
  assert.deepEqual(result, { state: "saved", asset });
  assert.deepEqual(calls, [[file, "encoded"]]);
});

test("invalid single image selections and missing permissions never read or send", async () => {
  const noWork = options({
    read: () => assert.fail("must not read"),
    send: () => assert.fail("must not send"),
  });
  for (const input of [
    { ...file, size: 0 },
    { ...file, size: 5 * 1024 * 1024 + 1 },
    { ...file, name: "document.pdf", type: "application/pdf" },
  ])
    assert.equal((await singleImageUpload(input, noWork)).state, "failed");
  assert.equal(
    (await singleImageUpload(file, { ...noWork, canUpload: () => false }))
      .state,
    "failed",
  );
});

test("rights are rechecked after reading before any server write", async () => {
  let allowed = true;
  const result = await singleImageUpload(
    file,
    options({
      canUpload: () => allowed,
      read: async () => {
        allowed = false;
        return "data";
      },
      send: () => assert.fail("must not send"),
    }),
  );
  assert.equal(result.state, "failed");
  assert.match(result.message, /Rechte/);
});

test("definitive server rejection differs from missing, malformed or uncertain confirmation", async () => {
  for (const status of [
    400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 502,
  ]) {
    let sends = 0;
    const result = await singleImageUpload(
      file,
      options({
        send: async () => {
          sends++;
          throw Object.assign(Error("rejected"), { status });
        },
      }),
    );
    assert.equal(result.state, status >= 500 ? "unknown" : "failed");
    assert.equal(sends, 1);
  }
  for (const receipt of [
    undefined,
    {},
    { ...asset, width: 0 },
    { ...asset, media_type: "image/png" },
  ])
    assert.equal(
      (await singleImageUpload(file, options({ send: async () => receipt })))
        .state,
      "unknown",
    );
  assert.equal(
    (
      await singleImageUpload(
        file,
        options({
          send: async () => {
            throw new TypeError("offline");
          },
        }),
      )
    ).state,
    "unknown",
  );
});

test("read failure and timeout before sending never imply a stored image", async () => {
  assert.equal(
    (
      await singleImageUpload(
        file,
        options({
          read: async () => {
            throw Error("unreadable");
          },
          send: () => assert.fail("must not send"),
        }),
      )
    ).state,
    "failed",
  );
  let finish, readSignal;
  const result = await singleImageUpload(
    file,
    options({
      timeoutMs: 5,
      read: (_, signal) => {
        readSignal = signal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      send: () => assert.fail("late read must not send"),
    }),
  );
  assert.equal(result.state, "failed");
  assert.equal(readSignal.aborted, true);
  finish("late");
  await new Promise(setImmediate);
});

test("deadline during sending returns uncertainty once and suppresses a late successful receipt", async () => {
  let finish,
    transferSignal,
    sends = 0;
  const result = await singleImageUpload(
    file,
    options({
      timeoutMs: 5,
      send: (_, __, signal) => {
        sends++;
        transferSignal = signal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    }),
  );
  assert.equal(result.state, "unknown");
  assert.equal(transferSignal.aborted, true);
  finish(asset);
  await new Promise(setImmediate);
  assert.equal(sends, 1);
  assert.equal(result.state, "unknown");
});

test("closing before reading prevents writes and closing during sending remains uncertain", async () => {
  const before = new AbortController();
  before.abort();
  assert.equal(
    (
      await singleImageUpload(
        file,
        options({
          signal: before.signal,
          read: () => assert.fail("must not read"),
        }),
      )
    ).state,
    "failed",
  );
  const during = new AbortController();
  let transferSignal;
  const pending = singleImageUpload(
    file,
    options({
      signal: during.signal,
      send: (_, __, signal) => {
        transferSignal = signal;
        return new Promise(() => {});
      },
    }),
  );
  await new Promise(setImmediate);
  during.abort();
  assert.equal((await pending).state, "unknown");
  assert.equal(transferSignal.aborted, true);
});

function fakeReader() {
  return {
    readyState: 0,
    result: null,
    onload: null,
    onerror: null,
    onabort: null,
    aborts: 0,
    readAsDataURL() {
      this.readyState = 1;
    },
    abort() {
      this.aborts++;
      this.readyState = 2;
      this.onabort?.();
    },
  };
}
test("file reading stops on cancellation and detaches event handlers", async () => {
  const controller = new AbortController(),
    reader = fakeReader();
  const result = readImageData(file, controller.signal, () => reader);
  const rejected = assert.rejects(result, { name: "AbortError" });
  controller.abort();
  await rejected;
  assert.equal(reader.aborts, 1);
  assert.equal(reader.onload, null);
  assert.equal(reader.onerror, null);
  assert.equal(reader.onabort, null);
  await assert.rejects(
    readImageData(file, controller.signal, () =>
      assert.fail("must not allocate reader"),
    ),
    { name: "AbortError" },
  );
});

test("file read completion extracts base64 and reports broken reads without lingering listeners", async () => {
  for (const value of [
    "data:image/png;base64,encoded",
    null,
    "not-a-data-url",
  ]) {
    const controller = new AbortController(),
      reader = fakeReader();
    const result = readImageData(file, controller.signal, () => reader);
    const checked =
      typeof value === "string" && value.startsWith("data:")
        ? result
        : assert.rejects(result, /nicht gelesen/);
    reader.result = value;
    reader.readyState = 2;
    reader.onload();
    if (checked === result) assert.equal(await checked, "encoded");
    else await checked;
    controller.abort();
    assert.equal(reader.aborts, 0);
    assert.equal(reader.onload, null);
  }
  const reader = fakeReader();
  const result = readImageData(
    file,
    new AbortController().signal,
    () => reader,
  );
  const rejected = assert.rejects(result, /nicht gelesen/);
  reader.onerror();
  await rejected;
  assert.equal(reader.onerror, null);
});
