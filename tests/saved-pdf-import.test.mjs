import test from "node:test";
import assert from "node:assert/strict";
import { openSavedPdf } from "../src/saved-pdf-import.ts";
const metadata = () => ({
  id: "pdf",
  name: "Aktueller Name.PDF",
  size: 3,
  revision: 2,
  media_type: null,
});
function options(overrides = {}) {
  return {
    signal: new AbortController().signal,
    canOpen: () => true,
    list: async () => [metadata()],
    load: async () => new Blob(["pdf"]),
    open: () => assert.fail("must not open"),
    ...overrides,
  };
}

test("stored PDF uses fresh metadata and preserves its original identity and binary content", async () => {
  const original = metadata(),
    order = [];
  let received;
  await openSavedPdf(
    "pdf",
    options({
      list: async () => {
        order.push("list");
        return [original];
      },
      load: async (id) => {
        order.push(id);
        original.name = "Later.pdf";
        return new Blob(["pdf"]);
      },
      open: (file, id) => {
        received = file;
        order.push(id);
        return true;
      },
    }),
  );
  assert.deepEqual(order, ["list", "pdf", "pdf"]);
  assert.equal(received.name, "Aktueller Name.PDF");
  assert.equal(received.type, "application/pdf");
  assert.equal(await received.text(), "pdf");
});

test("missing duplicate wrong type and malformed PDF metadata reject before binary loading", async () => {
  for (const files of [
    [],
    null,
    {},
    [metadata(), metadata()],
    ...[
      { name: "Text.txt" },
      { name: null },
      { media_type: "image/webp" },
      { size: 0 },
      { size: -1 },
      { size: NaN },
      { size: 1.5 },
      { size: 5 * 1024 * 1024 + 1 },
    ].map((value) => [{ ...metadata(), ...value }]),
  ]) {
    await assert.rejects(
      openSavedPdf(
        "pdf",
        options({
          list: async () => files,
          load: () => assert.fail("must not load"),
        }),
      ),
    );
  }
  await assert.rejects(
    openSavedPdf("", options({ list: () => assert.fail("must not list") })),
  );
});

test("permissions are checked before reading after metadata and before opening", async () => {
  for (const deniedAt of [1, 2, 3]) {
    let checks = 0,
      lists = 0,
      loads = 0;
    await assert.rejects(
      openSavedPdf(
        "pdf",
        options({
          canOpen: () => ++checks !== deniedAt,
          list: async () => {
            lists++;
            return [metadata()];
          },
          load: async () => {
            loads++;
            return new Blob(["pdf"]);
          },
        }),
      ),
      /Berechtigungen/,
    );
    assert.equal(lists, deniedAt > 1 ? 1 : 0);
    assert.equal(loads, deniedAt > 2 ? 1 : 0);
  }
});

test("incomplete PDF and rejected chooser never report success", async () => {
  await assert.rejects(
    openSavedPdf("pdf", options({ load: async () => new Blob(["partial"]) })),
    /nicht vollständig/,
  );
  let opened = 0;
  await assert.rejects(
    openSavedPdf(
      "pdf",
      options({
        open: () => {
          opened++;
          return false;
        },
      }),
    ),
    /noch nicht geöffnet/,
  );
  assert.equal(opened, 1);
});

test("cancellation before and during either read prevents any late chooser", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    openSavedPdf(
      "pdf",
      options({
        signal: controller.signal,
        list: () => assert.fail("must not list"),
      }),
    ),
    { name: "AbortError" },
  );
  for (const stage of ["list", "load"]) {
    const controller = new AbortController();
    let resolve, started;
    const ready = new Promise((r) => {
      started = r;
    });
    const attempt = openSavedPdf(
      "pdf",
      options({
        signal: controller.signal,
        [stage]: () => {
          started();
          return new Promise((r) => {
            resolve = r;
          });
        },
      }),
    );
    await ready;
    controller.abort();
    await assert.rejects(attempt, { name: "AbortError" });
    resolve(stage === "list" ? [metadata()] : new Blob(["pdf"]));
    await new Promise((r) => setImmediate(r));
  }
});

test("both PDF read deadlines ignore loaders which complete after timing out", async () => {
  for (const stage of ["list", "load"]) {
    let resolve, signal;
    const attempt = openSavedPdf(
      "pdf",
      options({
        listTimeoutMs: 10,
        fileTimeoutMs: 10,
        [stage]: (...args) => {
          signal = args.at(-1);
          return new Promise((r) => {
            resolve = r;
          });
        },
      }),
    );
    await assert.rejects(attempt, /zu lange/);
    assert.equal(signal.aborted, true);
    resolve(stage === "list" ? [metadata()] : new Blob(["pdf"]));
    await new Promise((r) => setImmediate(r));
  }
});

test("failed metadata or binary reads propagate without retry", async () => {
  for (const stage of ["list", "load"]) {
    let reads = 0;
    await assert.rejects(
      openSavedPdf(
        "pdf",
        options({
          [stage]: async () => {
            reads++;
            throw new Error("Kein Zugriff");
          },
        }),
      ),
      /Kein Zugriff/,
    );
    assert.equal(reads, 1);
  }
});
