import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { visiblePolling } from "../src/visible-polling.ts";
import { rejectedSceneWrite } from "../scripts/recovery-proxy.mjs";

function harness(initial = true) {
  let visible = initial,
    clock = 0,
    sequence = 0;
  const timers = new Map(),
    listeners = new Set();
  const env = {
    visible: () => visible,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    schedule: (fn, ms) => {
      const id = ++sequence;
      timers.set(id, { fn, at: clock + ms });
      return id;
    },
    cancel: (id) => timers.delete(id),
  };
  return {
    env,
    timers,
    listeners,
    async visibility(next) {
      visible = next;
      for (const listener of listeners) listener();
      await setImmediate();
    },
    async tick(ms) {
      const end = clock + ms;
      for (;;) {
        const entry = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!entry || entry[1].at > end) break;
        clock = entry[1].at;
        timers.delete(entry[0]);
        entry[1].fn();
        await setImmediate();
      }
      clock = end;
      await setImmediate();
    },
  };
}
function deferred() {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
}

test("initial load runs even hidden, then hidden tabs issue no periodic requests", async () => {
  const h = harness(false);
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
    },
    30000,
    h.env,
  );
  await h.tick(300000);
  assert.equal(calls, 1);
  assert.equal(h.timers.size, 0);
  await h.visibility(true);
  assert.equal(calls, 2);
  await h.tick(30000);
  assert.equal(calls, 3);
  stop();
});
test("hiding cancels a queued poll and returning refreshes immediately without duplicate visible events", async () => {
  const h = harness();
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
    },
    30000,
    h.env,
  );
  await h.tick(12000);
  await h.visibility(false);
  await h.tick(90000);
  assert.equal(calls, 1);
  await h.visibility(true);
  assert.equal(calls, 2);
  await h.visibility(true);
  assert.equal(calls, 2);
  await h.tick(29999);
  assert.equal(calls, 2);
  await h.tick(1);
  assert.equal(calls, 3);
  stop();
});
test("slow reads never overlap and the interval starts after completion", async () => {
  const h = harness(),
    gate = deferred();
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
      if (calls === 1) await gate.promise;
    },
    30000,
    h.env,
  );
  await h.tick(120000);
  assert.equal(calls, 1);
  assert.equal(h.timers.size, 0);
  gate.resolve();
  await setImmediate();
  await h.tick(29999);
  assert.equal(calls, 1);
  await h.tick(1);
  assert.equal(calls, 2);
  stop();
});
test("multiple hide/show transitions during a request coalesce into one fresh read", async () => {
  const h = harness(),
    gate = deferred();
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
      if (calls === 1) await gate.promise;
    },
    30000,
    h.env,
  );
  for (let n = 0; n < 3; n++) {
    await h.visibility(false);
    await h.visibility(true);
  }
  assert.equal(calls, 1);
  gate.resolve();
  await setImmediate();
  assert.equal(calls, 2);
  assert.equal(h.timers.size, 1);
  stop();
});
test("ending hidden suppresses a queued return refresh", async () => {
  const h = harness(),
    gate = deferred();
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
      await gate.promise;
    },
    30000,
    h.env,
  );
  await h.visibility(false);
  await h.visibility(true);
  await h.visibility(false);
  gate.resolve();
  await h.tick(120000);
  assert.equal(calls, 1);
  assert.equal(h.timers.size, 0);
  stop();
});
test("failed synchronous and asynchronous reads do not end polling or create tight retry loops", async () => {
  const h = harness();
  let calls = 0;
  const stop = visiblePolling(
    () => {
      calls++;
      if (calls === 1) throw Error("sync");
      return Promise.reject(Error("async"));
    },
    15000,
    h.env,
  );
  await h.tick(14999);
  assert.equal(calls, 1);
  await h.tick(1);
  assert.equal(calls, 2);
  await h.tick(30000);
  assert.equal(calls, 4);
  stop();
});
test("cleanup removes listeners and timers and late completion cannot restart polling", async () => {
  const h = harness(),
    gate = deferred();
  let calls = 0;
  const stop = visiblePolling(
    async () => {
      calls++;
      await gate.promise;
    },
    30000,
    h.env,
  );
  await h.visibility(false);
  await h.visibility(true);
  stop();
  stop();
  gate.resolve();
  await h.tick(90000);
  await h.visibility(false);
  await h.visibility(true);
  assert.equal(calls, 1);
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
});
test("twenty hidden board readers stay idle until the selected board becomes visible", async () => {
  let calls = 0;
  const readers = Array.from({ length: 20 }, () => {
    const h = harness(false);
    return {
      h,
      stop: visiblePolling(
        async () => {
          calls++;
        },
        30000,
        h.env,
      ),
    };
  });
  for (const { h } of readers) await h.tick(300000);
  assert.equal(calls, 20);
  await readers[0].h.visibility(true);
  await readers[0].h.tick(60000);
  assert.equal(calls, 23);
  for (const { stop } of readers) stop();
});
test("local fault harness only rejects scene PUTs in explicit failure mode", () => {
  assert.equal(
    rejectedSceneWrite("PUT", "/api/boards/example/scene", "fail\n"),
    true,
  );
  for (const [method, path, mode] of [
    ["GET", "/api/boards/example/scene", "fail"],
    ["PUT", "/api/boards/example/scene", "pass"],
    ["POST", "/api/login", "fail"],
    ["GET", "/", "fail"],
    ["PUT", "/api/boards/example/timer", "fail"],
  ])
    assert.equal(rejectedSceneWrite(method, path, mode), false);
});
