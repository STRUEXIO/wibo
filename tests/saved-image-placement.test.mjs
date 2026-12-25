import test from "node:test";
import assert from "node:assert/strict";
import { placeSavedImages } from "../src/saved-image-placement.ts";

const file = (name = "Bild.webp") => ({
  id: crypto.randomUUID(),
  name,
  size: 100,
  created: 1,
  revision: 1,
  media_type: "image/webp",
  width: 320,
  height: 180,
});
const setup = (files) => {
  const controller = new AbortController();
  const calls = { loads: 0, placed: [] };
  const options = {
    signal: controller.signal,
    canPlace: () => true,
    load: async () => {
      calls.loads++;
      return files;
    },
    place: (assets) => {
      calls.placed.push(assets);
      return true;
    },
  };
  return { controller, calls, options };
};

test("saved images use current metadata in requested order with one atomic placement", async () => {
  const a = file("Umbenannt.webp"),
    b = file();
  const { options, calls } = setup([a, b]);
  const ids = [b.id, a.id];
  const pending = placeSavedImages(ids, options);
  ids.reverse();
  await pending;
  assert.equal(calls.loads, 1);
  assert.deepEqual(
    calls.placed[0].map((f) => [f.id, f.name]),
    [
      [b.id, b.name],
      [a.id, "Umbenannt.webp"],
    ],
  );
  assert.equal(calls.placed.length, 1);
});

test("invalid selections and missing initial rights cause no file request", async () => {
  const a = file();
  for (const ids of [
    [],
    [a.id, a.id],
    Array.from({ length: 21 }, () => crypto.randomUUID()),
  ]) {
    const { options, calls } = setup([a]);
    await assert.rejects(placeSavedImages(ids, options), /1 bis 20/);
    assert.equal(calls.loads, 0);
    assert.deepEqual(calls.placed, []);
  }
  const { options, calls } = setup([a]);
  options.canPlace = () => false;
  await assert.rejects(placeSavedImages([a.id], options), /keine Rechte/);
  assert.equal(calls.loads, 0);
});

test("a removed or invalid image prevents the entire selection from being placed", async () => {
  const a = file(),
    b = file();
  for (const bad of [
    null,
    { ...b, media_type: "image/png" },
    { ...b, width: NaN },
    { ...b, height: Infinity },
    { ...b, width: -1 },
    { ...b, height: 4097 },
    { ...b, width: null },
  ]) {
    const { options, calls } = setup(bad ? [a, bad] : [a]);
    await assert.rejects(
      placeSavedImages([a.id, b.id], options),
      /nicht mehr verfügbar/,
    );
    assert.deepEqual(calls.placed, []);
  }
});

test("rights lost during the file request prevent scene changes", async () => {
  const a = file(),
    { options, calls } = setup([a]);
  let allowed = true;
  options.canPlace = () => allowed;
  options.load = async () => {
    allowed = false;
    return [a];
  };
  await assert.rejects(placeSavedImages([a.id], options), /keine Rechte/);
  assert.deepEqual(calls.placed, []);
});

test("a blocked scene commit reports a retryable placement error without retrying itself", async () => {
  const a = file(),
    { options, calls } = setup([a]);
  let commits = 0;
  options.place = () => {
    commits++;
    return false;
  };
  await assert.rejects(
    placeSavedImages([a.id], options),
    /laufende Bearbeitung/,
  );
  assert.equal(commits, 1);
  assert.equal(calls.loads, 1);
});

test("file request failures propagate without a placement or automatic retry", async () => {
  const a = file(),
    { options, calls } = setup([a]);
  const denied = Object.assign(new Error("Zugriff verweigert."), {
    status: 403,
  });
  let loads = 0;
  options.load = async () => {
    loads++;
    throw denied;
  };
  await assert.rejects(placeSavedImages([a.id], options), (e) => e === denied);
  assert.equal(loads, 1);
  assert.deepEqual(calls.placed, []);
});

test("deadline aborts a pending read and ignores its late response", async () => {
  const a = file(),
    { options, calls } = setup([a]);
  let finish, requestSignal;
  options.timeoutMs = 5;
  options.load = (signal) => {
    requestSignal = signal;
    return new Promise((resolve) => (finish = resolve));
  };
  await assert.rejects(placeSavedImages([a.id], options), /zu lange/);
  assert.equal(requestSignal.aborted, true);
  finish([a]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.placed, []);
});

test("closing before or during validation prevents placement even with a late read", async () => {
  const a = file();
  const before = setup([a]);
  before.controller.abort();
  await assert.rejects(placeSavedImages([a.id], before.options), {
    name: "AbortError",
  });
  assert.equal(before.calls.loads, 0);
  const active = setup([a]);
  let started, finish, requestSignal;
  const ready = new Promise((resolve) => (started = resolve));
  active.options.load = (signal) => {
    requestSignal = signal;
    started();
    return new Promise((resolve) => (finish = resolve));
  };
  const pending = placeSavedImages([a.id], active.options);
  await ready;
  active.controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(requestSignal.aborted, true);
  finish([a]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(active.calls.placed, []);
});
