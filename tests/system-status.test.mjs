import test from "node:test";
import assert from "node:assert/strict";
import { systemStatus, appVersion } from "../server/system-status.mjs";
import { openAssetStore } from "../server/asset-store.mjs";
import { mkdtemp, rm, readdir, rename, readFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

test("concurrent health readers share one probe and a bounded cached snapshot", async () => {
  let database = 0,
    files = 0;
  const read = systemStatus(
    {
      async query() {
        database++;
      },
    },
    {
      async probe() {
        files++;
        return { ok: true, capacity: null };
      },
    },
  );
  const replies = await Promise.all(Array.from({ length: 30 }, () => read()));
  assert.equal(database, 1);
  assert.equal(files, 1);
  assert.ok(replies.every((r) => r === replies[0]));
  assert.equal(replies[0].ready, true);
  assert.equal(replies[0].version, appVersion);
  assert.equal(await read(), replies[0]);
});

test("stalled dependencies time out without spawning more probes and recover after completion", async () => {
  let finish,
    calls = 0;
  const read = systemStatus(
    {
      query() {
        calls++;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    },
    {
      async probe() {
        return { ok: true, capacity: null };
      },
    },
    { timeoutMs: 15, cacheMs: 0 },
  );
  assert.equal((await read()).ready, false);
  assert.equal((await read()).ready, false);
  assert.equal(calls, 1);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  const current = read();
  await new Promise((resolve) => setImmediate(resolve));
  finish();
  assert.equal((await current).ready, true);
  assert.equal(calls, 2);
});

test("dependency failures are private and never report a writable volume or readiness", async () => {
  const read = systemStatus(
    {
      async query() {
        throw Error("secret database details");
      },
    },
    {
      async probe() {
        throw Error("private path");
      },
    },
  );
  const value = await read();
  assert.equal(value.ready, false);
  assert.equal(value.database.ok, false);
  assert.equal(value.files.ok, false);
  assert.equal(value.files.configured, true);
  assert.doesNotMatch(JSON.stringify(value), /secret|private/);
});

test("storage readiness actually writes and reads while preserving assets and cleaning up probes", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-readiness-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = await openAssetStore(root);
  const bytes = Buffer.from("existing file"),
    key = await store.put(bytes);
  assert.equal((await store.probe()).ok, true);
  assert.deepEqual(await readdir(path.join(root, "objects")), [key]);
  assert.deepEqual(await readFile(store.file(key)), bytes);
  await rename(
    path.join(root, "objects"),
    path.join(root, "temporarily-unavailable"),
  );
  await assert.rejects(store.probe(), /ENOENT/);
  await rename(
    path.join(root, "temporarily-unavailable"),
    path.join(root, "objects"),
  );
  assert.equal((await store.probe()).ok, true);
});
