import test from "node:test";
import assert from "node:assert/strict";
import { downloadSingleFile } from "../src/single-file-download.ts";
const file = () => ({ id: "file-a", name: "Notizen.txt", size: 3 });

test("single download captures metadata and saves exact binary content once", async () => {
  const selected = file(),
    blob = new Blob([Uint8Array.of(0, 255, 42)]),
    saves = [];
  await downloadSingleFile(selected, {
    signal: new AbortController().signal,
    load: async (id) => {
      assert.equal(id, "file-a");
      selected.name = "Geändert.txt";
      selected.size = 20;
      return blob;
    },
    save: (...args) => saves.push(args),
  });
  assert.deepEqual(saves, [[blob, "Notizen.txt"]]);
});

test("invalid single download metadata rejects without any read or save", async () => {
  for (const override of [
    { id: "" },
    { name: "" },
    { size: -1 },
    { size: NaN },
    { size: 1.5 },
    { size: 5 * 1024 * 1024 + 1 },
  ]) {
    await assert.rejects(
      downloadSingleFile(
        { ...file(), ...override },
        {
          signal: new AbortController().signal,
          load: () => assert.fail("must not load"),
          save: () => assert.fail("must not save"),
        },
      ),
      /Dateiangaben/,
    );
  }
});

test("empty files download but incomplete or oversized responses never save", async () => {
  let saved = 0;
  await downloadSingleFile(
    { ...file(), size: 0 },
    {
      signal: new AbortController().signal,
      load: async () => new Blob([]),
      save: () => saved++,
    },
  );
  assert.equal(saved, 1);
  for (const size of [2, 4]) {
    await assert.rejects(
      downloadSingleFile(file(), {
        signal: new AbortController().signal,
        load: async () => new Blob([new Uint8Array(size)]),
        save: () => assert.fail("must not save incomplete data"),
      }),
      /nicht vollständig/,
    );
  }
});

test("cancelled single downloads never load or save a late response", async () => {
  const before = new AbortController();
  before.abort();
  await assert.rejects(
    downloadSingleFile(file(), {
      signal: before.signal,
      load: () => assert.fail("must not load"),
      save: () => assert.fail("must not save"),
    }),
    { name: "AbortError" },
  );
  const controller = new AbortController();
  let resolve, started;
  const ready = new Promise((r) => {
    started = r;
  });
  const attempt = downloadSingleFile(file(), {
    signal: controller.signal,
    load: () => {
      started();
      return new Promise((r) => {
        resolve = r;
      });
    },
    save: () => assert.fail("late response must not save"),
  });
  await ready;
  controller.abort();
  await assert.rejects(attempt, { name: "AbortError" });
  resolve(new Blob(["abc"]));
  await new Promise((r) => setImmediate(r));
});

test("single download timeout aborts read and ignores its eventual result", async () => {
  let resolve, signal;
  const attempt = downloadSingleFile(file(), {
    signal: new AbortController().signal,
    timeoutMs: 10,
    load: (_, current) => {
      signal = current;
      return new Promise((r) => {
        resolve = r;
      });
    },
    save: () => assert.fail("timed out response must not save"),
  });
  await assert.rejects(attempt, /zu lange/);
  assert.equal(signal.aborted, true);
  resolve(new Blob(["abc"]));
  await new Promise((r) => setImmediate(r));
});

test("failed reads and save errors propagate without implicit retries", async () => {
  let reads = 0;
  await assert.rejects(
    downloadSingleFile(file(), {
      signal: new AbortController().signal,
      load: async () => {
        reads++;
        throw new Error("Zugriff entzogen");
      },
      save: () => assert.fail("must not save"),
    }),
    /Zugriff entzogen/,
  );
  assert.equal(reads, 1);
  await assert.rejects(
    downloadSingleFile(file(), {
      signal: new AbortController().signal,
      load: async () => new Blob(["abc"]),
      save: () => {
        throw new Error("Speichern blockiert");
      },
    }),
    /Speichern blockiert/,
  );
});
