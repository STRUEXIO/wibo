import test from "node:test";
import assert from "node:assert/strict";
import { importPdfPages } from "../src/pdf-import-session.ts";
const originalId = "10000000-0000-4000-8000-000000000000";
const asset = (n) => ({
  id: `20000000-0000-4000-8000-00000000000${n}`,
  name: `Seite ${n}.webp`,
  width: 200,
  height: 300,
  media_type: "image/webp",
});
const session = () => ({ assets: new Map() });
const options = (overrides = {}) => ({
  signal: new AbortController().signal,
  canImport: () => true,
  readOriginal: async () => "original",
  sendOriginal: async () => ({ id: originalId }),
  renderPage: async (n) => String(n),
  sendPage: async (n) => asset(n),
  place: () => true,
  progress: () => {},
  ...overrides,
});

test("PDF import confirms original and all pages before placing the fixed selection once", async () => {
  const state = session(),
    selected = [1, 2],
    calls = [];
  await importPdfPages(
    selected,
    state,
    options({
      readOriginal: async () => {
        selected.push(3);
        calls.push("read");
        return "original";
      },
      sendOriginal: async () => {
        calls.push("original");
        return { id: originalId };
      },
      sendPage: async (n) => {
        calls.push(n);
        return asset(n);
      },
      place: (assets) => {
        calls.push(assets.map((a) => a.id));
        return true;
      },
    }),
  );
  assert.deepEqual(calls, [
    "read",
    "original",
    1,
    2,
    [asset(1).id, asset(2).id],
  ]);
  assert.equal(state.originalId, originalId);
  assert.equal(state.assets.size, 2);
});

test("definitive rejection retries only missing pages and reuses confirmed original", async () => {
  const state = session(),
    calls = [];
  let reject = true,
    placed = 0;
  const config = options({
    sendOriginal: async () => {
      calls.push("original");
      return { id: originalId };
    },
    sendPage: async (n) => {
      calls.push(n);
      if (n === 2 && reject)
        throw Object.assign(new Error("Verweigert"), { status: 403 });
      return asset(n);
    },
    place: () => {
      placed++;
      return true;
    },
  });
  await assert.rejects(importPdfPages([1, 2], state, config), /Verweigert/);
  assert.equal(state.uncertain, undefined);
  assert.equal(state.assets.size, 1);
  assert.equal(placed, 0);
  reject = false;
  await importPdfPages([1, 2], state, config);
  assert.deepEqual(calls, ["original", 1, 2, 2]);
  assert.equal(placed, 1);
});

test("unconfirmed original blocks all further sends and placement", async () => {
  for (const response of [{}, null, { id: "not-an-id" }]) {
    const state = session();
    let writes = 0;
    const config = options({
      sendOriginal: async () => {
        writes++;
        return response;
      },
      renderPage: () => assert.fail("must not render"),
      place: () => assert.fail("must not place"),
    });
    await assert.rejects(importPdfPages([1], state, config));
    assert.ok(state.uncertain);
    assert.equal(state.originalId, undefined);
    await assert.rejects(importPdfPages([1], state, config));
    assert.equal(writes, 1);
  }
});

test("unconfirmed page preserves earlier receipts but blocks even a changed selection", async () => {
  const state = { ...session(), originalId };
  let writes = 0;
  const config = options({
    sendPage: async (n) => {
      writes++;
      return n === 1 ? asset(n) : {};
    },
    place: () => assert.fail("no partial placement"),
  });
  await assert.rejects(importPdfPages([1, 2], state, config));
  assert.equal(state.assets.size, 1);
  assert.ok(state.uncertain);
  await assert.rejects(importPdfPages([1], state, config));
  assert.equal(writes, 2);
});

test("render failure and denied placement preserve receipts for explicit continuation", async () => {
  const state = { ...session(), originalId };
  let sent = 0;
  await assert.rejects(
    importPdfPages(
      [1],
      state,
      options({
        renderPage: async () => {
          throw new Error("Rasterfehler");
        },
      }),
    ),
    /Rasterfehler/,
  );
  assert.equal(state.uncertain, undefined);
  await assert.rejects(
    importPdfPages(
      [1],
      state,
      options({
        sendPage: async (n) => {
          sent++;
          return asset(n);
        },
        place: () => false,
      }),
    ),
    /Platzieren/,
  );
  await importPdfPages(
    [1],
    state,
    options({ renderPage: () => assert.fail("must reuse"), place: () => true }),
  );
  assert.equal(sent, 1);
});

test("PDF import checks current rights before writes and placement", async () => {
  let allowed = true;
  const state = session();
  await assert.rejects(
    importPdfPages(
      [1],
      state,
      options({
        canImport: () => allowed,
        readOriginal: async () => {
          allowed = false;
          return "data";
        },
        sendOriginal: () => assert.fail("must not send"),
      }),
    ),
    /Rechte/,
  );
  assert.equal(state.uncertain, undefined);
  allowed = true;
  await assert.rejects(
    importPdfPages(
      [1],
      state,
      options({
        canImport: () => allowed,
        sendPage: async (n) => {
          allowed = false;
          return asset(n);
        },
        place: () => assert.fail("must not place"),
      }),
    ),
    /Rechte/,
  );
  assert.equal(state.assets.size, 1);
});

test("abort before sending is retryable; abort during sending is uncertain and never places late", async () => {
  for (const stage of ["renderPage", "sendPage"]) {
    const state = { ...session(), originalId },
      controller = new AbortController();
    let resolve, started;
    const ready = new Promise((r) => {
      started = r;
    });
    const attempt = importPdfPages(
      [1],
      state,
      options({
        signal: controller.signal,
        [stage]: () => {
          started();
          return new Promise((r) => {
            resolve = r;
          });
        },
        place: () => assert.fail("late placement"),
      }),
    );
    await ready;
    controller.abort();
    await assert.rejects(attempt, { name: "AbortError" });
    assert.equal(!!state.uncertain, stage === "sendPage");
    resolve(stage === "sendPage" ? asset(1) : "data");
    await new Promise((r) => setImmediate(r));
    assert.equal(state.assets.size, 0);
    assert.equal(state.running, false);
  }
});

test("PDF upload deadline ignores a late receipt and cannot clear uncertainty", async () => {
  const state = session();
  let resolve;
  await assert.rejects(
    importPdfPages(
      [1],
      state,
      options({
        timeoutMs: 10,
        sendOriginal: () =>
          new Promise((r) => {
            resolve = r;
          }),
        place: () => assert.fail("must not place"),
      }),
    ),
    /zu lange/,
  );
  assert.ok(state.uncertain);
  resolve({ id: originalId });
  await new Promise((r) => setImmediate(r));
  assert.equal(state.originalId, undefined);
});

test("parallel starts and invalid selections never start another write", async () => {
  for (const pages of [
    [],
    [1, 1],
    [0],
    [201],
    [1.5],
    Array.from({ length: 11 }, (_, n) => n + 1),
  ])
    await assert.rejects(
      importPdfPages(
        pages,
        session(),
        options({ readOriginal: () => assert.fail("invalid selection") }),
      ),
    );
  const state = session();
  let resolve;
  const first = importPdfPages(
    [1],
    state,
    options({
      readOriginal: () =>
        new Promise((r) => {
          resolve = r;
        }),
    }),
  );
  await assert.rejects(importPdfPages([1], state, options()), /bereits/);
  await new Promise((r) => setImmediate(r));
  resolve("data");
  await first;
});
