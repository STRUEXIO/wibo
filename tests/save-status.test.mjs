import test from "node:test";
import assert from "node:assert/strict";
import {
  saveLabel,
  saveFailure,
  requestWithDeadline,
} from "../src/save-status.ts";

test("pending, failed and saving states take precedence over every live-connection state", () => {
  for (const connection of ["connecting", "online", "offline"]) {
    assert.equal(
      saveLabel({ phase: "pending" }, connection),
      "Änderungen noch nicht gespeichert",
    );
    assert.equal(saveLabel({ phase: "saving" }, connection), "Speichert …");
    assert.equal(
      saveLabel({ phase: "failed", lastSavedAt: 123 }, connection),
      "Nicht gespeichert",
    );
  }
  assert.equal(saveLabel({ phase: "idle" }, "online"), "Verbunden");
  assert.equal(
    saveLabel({ phase: "idle", lastSavedAt: 123 }, "online"),
    "Gespeichert",
  );
  assert.equal(
    saveLabel({ phase: "idle", lastSavedAt: 123 }, "offline"),
    "Gespeichert · Live-Verbindung unterbrochen",
  );
  assert.equal(
    saveLabel({ phase: "idle" }, "offline"),
    "Live-Verbindung unterbrochen",
  );
});

test("automatic retries stop on access, validation and unresolved conflict errors", () => {
  for (const status of [400, 401, 403, 404, 409, 413, 422]) {
    const failure = saveFailure(
      Object.assign(new Error("Abgewiesen"), { status }),
      20,
    );
    assert.equal(failure.blocked, true);
    assert.equal(failure.retryDelay, undefined);
    assert.equal(failure.issue, "Abgewiesen");
  }
});

test("network, timeout, rate-limit and server failures use bounded exponential retry intervals", () => {
  for (const status of [undefined, 408, 429, 500, 502, 503, 504]) {
    const error = Object.assign(new Error("Vorübergehend"), { status });
    assert.equal(saveFailure(error, 1).blocked, false);
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 1000].map(
        (attempt) => saveFailure(error, attempt).retryDelay,
      ),
      [2000, 4000, 8000, 16000, 30000, 30000, 30000],
    );
  }
  assert.equal(
    saveFailure(new TypeError("Failed to fetch"), 1).issue,
    "Der Server ist momentan nicht erreichbar.",
  );
  assert.equal(
    saveFailure(null, 1).issue,
    "Die Speicherung ist fehlgeschlagen.",
  );
});

test("a deadline aborts a request that has not finished decoding its response", async () => {
  let received;
  await assert.rejects(
    requestWithDeadline(
      (signal) => {
        received = signal;
        return new Promise(() => {});
      },
      undefined,
      5,
    ),
    /zu lange gedauert/,
  );
  assert.equal(received.aborted, true);
});

test("a late success from a transport ignoring abort cannot falsely confirm the save", async () => {
  let finish,
    confirmations = 0;
  const waiting = requestWithDeadline(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    undefined,
    5,
  ).then(() => {
    confirmations++;
  });
  await assert.rejects(waiting, /zu lange gedauert/);
  finish({ saved: true });
  await Promise.resolve();
  assert.equal(confirmations, 0);
});

test("already cancelled lifecycle prevents a request from starting", async () => {
  const lifecycle = new AbortController();
  lifecycle.abort(new Error("Board verlassen"));
  let calls = 0;
  await assert.rejects(
    requestWithDeadline(
      async () => {
        calls++;
      },
      lifecycle.signal,
      1000,
    ),
    /Board verlassen/,
  );
  assert.equal(calls, 0);
});

test("unmount cancellation propagates to an in-flight operation", async () => {
  const lifecycle = new AbortController();
  let received;
  const waiting = requestWithDeadline(
    (signal) => {
      received = signal;
      return new Promise(() => {});
    },
    lifecycle.signal,
    1000,
  );
  await Promise.resolve();
  lifecycle.abort(new Error("Schließen"));
  await assert.rejects(waiting, /Schließen/);
  assert.equal(received.aborted, true);
});

test("successful operations retain their values and remove lifecycle cancellation listeners", async () => {
  const lifecycle = new AbortController();
  const result = { elements: [{ id: "unchanged" }] };
  let received;
  const actual = await requestWithDeadline(
    async (signal) => {
      received = signal;
      return result;
    },
    lifecycle.signal,
    1000,
  );
  assert.equal(actual, result);
  lifecycle.abort();
  assert.equal(received.aborted, false);
});

test("request errors retain status and conflict identity for existing reconciliation", async () => {
  const failure = Object.assign(new Error("Gesperrt"), {
    status: 409,
    conflictId: "object",
  });
  await assert.rejects(
    requestWithDeadline(async () => {
      throw failure;
    }),
    (error) => error === failure && error.conflictId === "object",
  );
});
