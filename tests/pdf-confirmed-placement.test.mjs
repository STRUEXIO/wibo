import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmedPdfPages,
  placeConfirmedPdfPages,
  importPdfPages,
} from "../src/pdf-import-session.ts";
const asset = (n) => ({
  id: `20000000-0000-4000-8000-00000000000${n}`,
  name: `Seite ${n}.webp`,
  width: 200,
  height: 300,
  media_type: "image/webp",
});
const session = () => ({
  assets: new Map([
    [1, asset(1)],
    [3, asset(3)],
  ]),
  uncertain: "Unklare zweite Seite",
});
const options = (overrides = {}) => ({
  signal: new AbortController().signal,
  canPlace: () => true,
  load: async () => [asset(1), asset(3)],
  place: () => assert.fail("must not place"),
  ...overrides,
});

test("confirmed PDF recovery uses only current acknowledged selection in page order", () => {
  const state = session();
  assert.deepEqual(confirmedPdfPages([3, 2, 1], state), [1, 3]);
  assert.deepEqual(confirmedPdfPages([2, 3], state), [3]);
  assert.deepEqual(confirmedPdfPages([], state), []);
  for (const pages of [
    [1, 1],
    [0],
    [201],
    [1.5],
    Array.from({ length: 11 }, (_, i) => i + 1),
  ])
    assert.throws(() => confirmedPdfPages(pages, state));
});

test("explicit recovery rechecks selected file IDs and current names without unlocking uncertain uploads", async () => {
  const state = session(),
    selected = [3, 2, 1],
    placed = [];
  await placeConfirmedPdfPages(
    selected,
    state,
    options({
      load: async () => {
        selected.splice(0, 3, 2);
        return [{ ...asset(1), name: "Neuer Name.webp" }, asset(2), asset(3)];
      },
      place: (assets) => {
        placed.push(assets);
        return true;
      },
    }),
  );
  assert.equal(placed.length, 1);
  assert.deepEqual(
    placed[0].map((a) => a.id),
    [asset(1).id, asset(3).id],
  );
  assert.equal(placed[0][0].name, "Neuer Name.webp");
  assert.equal(state.assets.get(1).name, "Seite 1.webp");
  assert.equal(state.uncertain, "Unklare zweite Seite");
  assert.equal(state.running, false);
  await assert.rejects(importPdfPages([1], state, {}), /Unklare zweite Seite/);
});

test("no confirmed pages and invalid receipts reject before reading", async () => {
  const state = session();
  await assert.rejects(
    placeConfirmedPdfPages(
      [2],
      state,
      options({ load: () => assert.fail("must not read") }),
    ),
    /keine Seite/,
  );
  state.assets.set(2, {});
  await assert.rejects(
    placeConfirmedPdfPages(
      [2],
      state,
      options({ load: () => assert.fail("must not read") }),
    ),
    /unvollständig/,
  );
});

test("a missing confirmed file prevents the whole requested recovery", async () => {
  const state = session();
  await assert.rejects(
    placeConfirmedPdfPages(
      [1, 3],
      state,
      options({ load: async () => [asset(1)] }),
    ),
    /nicht mehr verfügbar/,
  );
  assert.equal(state.assets.size, 2);
  assert.equal(state.running, false);
  assert.ok(state.uncertain);
});

test("lost placement rights and blocked scene preserve prepared pages", async () => {
  for (const stage of ["before", "after", "scene"]) {
    const state = session();
    let allowed = stage !== "before",
      calls = 0;
    await assert.rejects(
      placeConfirmedPdfPages(
        [1],
        state,
        options({
          canPlace: () => allowed,
          load: async () => {
            calls++;
            if (stage === "after") allowed = false;
            return [asset(1)];
          },
          place: () => {
            assert.equal(stage, "scene");
            return false;
          },
        }),
      ),
    );
    assert.equal(calls, stage === "before" ? 0 : 1);
    assert.equal(state.running, false);
    assert.equal(state.assets.size, 2);
  }
});

test("recovery serializes starts and blocks simultaneous transfer while checking", async () => {
  const state = { assets: new Map([[1, asset(1)]]) };
  let resolve;
  const first = placeConfirmedPdfPages(
    [1],
    state,
    options({
      load: () =>
        new Promise((r) => {
          resolve = r;
        }),
      place: () => true,
    }),
  );
  await assert.rejects(
    placeConfirmedPdfPages([1], state, options()),
    /läuft bereits/,
  );
  await assert.rejects(importPdfPages([1], state, {}), /läuft bereits/);
  await new Promise((r) => setImmediate(r));
  resolve([asset(1)]);
  await first;
  assert.equal(state.running, false);
});

test("stopped or timed out checks ignore late files and retain uncertainty", async () => {
  for (const timeout of [false, true]) {
    const state = session(),
      controller = new AbortController();
    let resolve, started;
    const ready = new Promise((r) => {
      started = r;
    });
    const run = placeConfirmedPdfPages(
      [1],
      state,
      options({
        signal: controller.signal,
        timeoutMs: timeout ? 10 : 1000,
        load: () => {
          started();
          return new Promise((r) => {
            resolve = r;
          });
        },
      }),
    );
    await ready;
    if (!timeout) controller.abort();
    await assert.rejects(run);
    resolve([asset(1)]);
    await new Promise((r) => setImmediate(r));
    assert.equal(state.running, false);
    assert.equal(state.assets.size, 2);
    assert.equal(state.uncertain, "Unklare zweite Seite");
  }
});
