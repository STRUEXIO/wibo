import test from "node:test";
import assert from "node:assert/strict";
import {
  validateUploadBatch,
  uploadBatch,
  selectUploadRows,
  uploadNameWarnings,
} from "../src/file-upload.ts";
const pending = (n) => Array.from({ length: n }, () => ({ state: "pending" }));
const file = (name = "Test.txt", size = 100) => ({ name, size });

test("upload selection preserves definitive and uncertain writes and never changes a running batch", () => {
  const rows = [
    { state: "pending" },
    { state: "failed", message: "Denied" },
    { state: "saved" },
    { state: "unknown", message: "Network" },
  ];
  const excluded = selectUploadRows(rows, [0, 1, 2, 3], false);
  assert.deepEqual(
    excluded.map((row) => row.state),
    ["excluded", "excluded", "saved", "unknown"],
  );
  assert.deepEqual(
    rows.map((row) => row.state),
    ["pending", "failed", "saved", "unknown"],
  );
  const restored = selectUploadRows(excluded, [0, 1, 2, 3], true);
  assert.deepEqual(
    restored.map((row) => row.state),
    ["pending", "failed", "saved", "unknown"],
  );
  assert.equal(restored[1].message, "Denied");
  assert.deepEqual(selectUploadRows(rows, [-1, 100], false), rows);
  const running = [{ state: "uploading" }, ...rows];
  assert.equal(selectUploadRows(running, [1], false), running);
});

test("excluded upload entries are not read or sent and can be restored after successful siblings", async () => {
  const reads = [],
    sends = [],
    files = ["a", "b", "c"];
  const options = {
    shouldStop: () => false,
    onRow: () => {},
    read: async (f) => {
      reads.push(f);
      return f;
    },
    send: async (f) => {
      sends.push(f);
    },
  };
  const selected = selectUploadRows(pending(3), [1], false);
  const first = await uploadBatch(files, selected, options);
  assert.deepEqual(
    first.map((r) => r.state),
    ["saved", "excluded", "saved"],
  );
  assert.deepEqual(sends, ["a", "c"]);
  const second = await uploadBatch(
    files,
    selectUploadRows(first, [0, 1, 2], true),
    options,
  );
  assert.deepEqual(
    second.map((r) => r.state),
    ["saved", "saved", "saved"],
  );
  assert.deepEqual(reads, ["a", "c", "b"]);
  assert.deepEqual(sends, reads);
});

test("cleared upload selection performs no I/O and restored failures still require explicit retry", async () => {
  const rows = [
    ...pending(1),
    { state: "failed", message: "Read error" },
    { state: "unknown" },
  ];
  const none = selectUploadRows(rows, [0, 1, 2], false);
  const untouched = await uploadBatch(["a", "b", "c"], none, {
    shouldStop: () => false,
    onRow: () => assert.fail(),
    read: () => assert.fail(),
    send: () => assert.fail(),
  });
  assert.deepEqual(untouched, none);
  const restored = selectUploadRows(none, [1], true);
  assert.equal(restored[1].state, "failed");
  await uploadBatch(["a", "b", "c"], restored, {
    shouldStop: () => false,
    onRow: () => assert.fail(),
    read: () => assert.fail(),
    send: () => assert.fail(),
  });
});

test("filename hints use canonical names and selected entries without treating hints as duplicates to skip", async () => {
  const files = [
    file("Grüße.txt"),
    file("Gru\u0308ße.txt"),
    file("Other.txt"),
    file("grüße.txt"),
  ];
  assert.deepEqual(uploadNameWarnings(files, pending(4), ["Grüße.txt"]), [
    { onBoard: true, inBatch: true },
    { onBoard: true, inBatch: true },
    { onBoard: false, inBatch: false },
    { onBoard: false, inBatch: false },
  ]);
  const rows = selectUploadRows(pending(4), [1], false);
  assert.deepEqual(
    uploadNameWarnings(files, rows, []).map((w) => w.inBatch),
    [false, false, false, false],
  );
  const sent = [];
  await uploadBatch(files, pending(4), {
    shouldStop: () => false,
    onRow: () => {},
    read: async () => "",
    send: async (f) => {
      sent.push(f.name);
    },
  });
  assert.equal(sent.length, 4);
  const finished = [
    { state: "saved" },
    { state: "pending" },
    { state: "unknown" },
    { state: "failed" },
  ];
  const warnings = uploadNameWarnings(files, finished, [
    "Grüße.txt",
    "Other.txt",
  ]);
  assert.deepEqual(warnings[0], { onBoard: false, inBatch: false });
  assert.deepEqual(warnings[1], { onBoard: true, inBatch: true });
  assert.deepEqual(warnings[2], { onBoard: false, inBatch: false });
});
test("upload batches validate count total size individual size and filenames before writes", () => {
  validateUploadBatch([file(), file("empty.txt", 0)]);
  validateUploadBatch(
    Array.from({ length: 10 }, () => file("same.txt", 5 * 1024 * 1024)),
  );
  for (const files of [
    [],
    Array.from({ length: 21 }, () => file()),
    Array.from({ length: 11 }, () => file("large", 5 * 1024 * 1024)),
    [file("", 2)],
    [file("x".repeat(181), 1)],
    [file("bad", -1)],
    [file("big", 5 * 1024 * 1024 + 1)],
    [file("bad", NaN)],
  ])
    assert.throws(() => validateUploadBatch(files));
});
test("batch uploads are sequential and preserve duplicate names as separate files", async () => {
  const files = [
      file("same.txt", 1),
      file("same.txt", 2),
      file("third.txt", 3),
    ],
    events = [];
  const initial = pending(3);
  const rows = await uploadBatch(files, initial, {
    shouldStop: () => false,
    onRow: (n, row) => events.push([n, row.state]),
    read: async (f) => {
      events.push(["read", f.size]);
      return String(f.size);
    },
    send: async (f, data) => {
      assert.equal(data, String(f.size));
      events.push(["send", f.size]);
    },
  });
  assert.ok(rows.every((row) => row.state === "saved"));
  assert.ok(initial.every((row) => row.state === "pending"));
  assert.deepEqual(events, [
    [0, "uploading"],
    ["read", 1],
    ["send", 1],
    [0, "saved"],
    [1, "uploading"],
    ["read", 2],
    ["send", 2],
    [1, "saved"],
    [2, "uploading"],
    ["read", 3],
    ["send", 3],
    [2, "saved"],
  ]);
});
test("stop after a successful current file leaves pending entries resumable without duplicate writes", async () => {
  let stop = false;
  const sent = [],
    files = ["a", "b", "c"];
  const options = {
    shouldStop: () => stop,
    onRow: () => {},
    read: async (f) => f,
    send: async (f) => {
      sent.push(f);
      stop = true;
    },
  };
  const rows = await uploadBatch(files, pending(3), options);
  assert.deepEqual(
    rows.map((r) => r.state),
    ["saved", "pending", "pending"],
  );
  assert.deepEqual(sent, ["a"]);
  stop = false;
  const resumed = await uploadBatch(files, rows, {
    ...options,
    send: async (f) => {
      sent.push(f);
    },
  });
  assert.ok(resumed.every((r) => r.state === "saved"));
  assert.deepEqual(sent, ["a", "b", "c"]);
});
test("stop or lost permission before send leaves even the current read pending", async () => {
  let stop = true,
    sent = 0,
    reads = 0;
  const options = {
    shouldStop: () => stop,
    onRow: () => {},
    read: async () => {
      reads++;
      stop = true;
      return "data";
    },
    send: async () => {
      sent++;
    },
  };
  assert.deepEqual(
    (await uploadBatch(["a"], pending(1), options)).map((r) => r.state),
    ["pending"],
  );
  assert.equal(reads, 0);
  stop = false;
  assert.deepEqual(
    (await uploadBatch(["a"], pending(1), options)).map((r) => r.state),
    ["pending"],
  );
  assert.equal(reads, 1);
  assert.equal(sent, 0);
});
test("read errors and explicit rejection stop the batch with a known failed entry", async () => {
  for (const phase of ["read", "send"]) {
    const options = {
      shouldStop: () => false,
      onRow: () => {},
      read: async () => {
        if (phase === "read") throw new Error("Local read failed");
        return "data";
      },
      send: async () => {
        throw Object.assign(new Error("Denied"), { status: 403 });
      },
    };
    const rows = await uploadBatch(["a", "b"], pending(2), options);
    assert.deepEqual(
      rows.map((r) => r.state),
      ["failed", "pending"],
    );
    assert.ok(rows[0].message);
  }
});
test("uncertain acknowledgements never retry the affected file on resume", async () => {
  for (const error of [
    new Error("Network lost"),
    Object.assign(new Error("Server error"), { status: 500 }),
    new DOMException("Deadline", "TimeoutError"),
  ]) {
    const sent = [];
    const options = {
      shouldStop: () => false,
      onRow: () => {},
      read: async (f) => f,
      send: async (f) => {
        sent.push(f);
        throw error;
      },
    };
    const rows = await uploadBatch(["a", "b"], pending(2), options);
    assert.deepEqual(
      rows.map((r) => r.state),
      ["unknown", "pending"],
    );
    const next = await uploadBatch(["a", "b"], rows, {
      ...options,
      send: async (f) => {
        sent.push(f);
      },
    });
    assert.deepEqual(
      next.map((r) => r.state),
      ["unknown", "saved"],
    );
    assert.deepEqual(sent, ["a", "b"]);
  }
});
