import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  options,
  validateManifest,
  verifyBackup,
  runBackup,
  composeArgs,
  emptyDatabaseSql,
  assertStoppedApp,
} from "../scripts/backup.mjs";

const dump = Buffer.concat([
  Buffer.from("PGDMP"),
  Buffer.from([0, 255, 128, 13, 10, 42]),
]);
async function workspace(t) {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-backup-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
async function fixture(root) {
  const folder = path.join(root, "trusted");
  await mkdir(folder);
  await writeFile(path.join(folder, "database.dump"), dump);
  const manifest = {
    format: "wibo-postgres-backup",
    version: 1,
    archive: "database.dump",
    createdAt: "2026-11-09T12:00:00.000Z",
    postgresMajor: 16,
    bytes: dump.length,
    sha256: createHash("sha256").update(dump).digest("hex"),
  };
  await writeFile(path.join(folder, "manifest.json"), JSON.stringify(manifest));
  return { folder, manifest };
}
function fakeDocker({
  objects = "0",
  running = "",
  major = "160004",
  failRestore = false,
  externalFiles = false,
} = {}) {
  const calls = [];
  const run = async (args) => {
    calls.push(args);
    if (args.includes("SHOW server_version_num")) return major;
    if (args.some((arg) => arg.includes("column_name='storage_key'")))
      return externalFiles ? "1" : "0";
    if (args.includes(emptyDatabaseSql)) return objects;
    if (args.includes("ps"))
      return running ? JSON.stringify({ State: running }) : "";
    if (args.includes("sha256sum"))
      return createHash("sha256").update(dump).digest("hex") + "  /tmp/archive";
    const cp = args.indexOf("cp");
    if (cp >= 0 && args[cp + 1].startsWith("postgres:"))
      await writeFile(args[cp + 2], dump);
    if (args.includes("--single-transaction") && failRestore)
      throw Error("simulated restore failure");
    return "";
  };
  return { calls, run };
}
const restoreOptions = (input) =>
  options([
    "restore",
    "--project",
    "wibo-isolated",
    "--input",
    input,
    "--confirm-empty",
  ]);

test("backup CLI requires explicit project and empty-target acknowledgement and rejects ambiguous flags", () => {
  assert.equal(options(["--help"]).help, true);
  for (const args of [
    [],
    ["create", "--output", "x"],
    ["restore", "--project", "x", "--input", "x"],
    ["verify", "--input", "x", "--project", "x"],
    ["create", "--project", "x", "--output", "x", "--output", "y"],
    ["create", "--project", "x;oops", "--output", "x"],
    ["create", "--project", "x", "--output", "x", "--user", "--bad"],
    ["create", "--project", "x", "--output", "x", "--database", "a' b"],
    ["create", "--project", "x", "--output", "x", "--clean"],
  ])
    assert.throws(() => options(args));
});

test("Docker arguments preserve paths with spaces and use explicit compose project", () => {
  const config = options([
    "create",
    "--project",
    "safe-project",
    "--compose",
    "folder with spaces/one.yml",
    "--compose",
    "two.yml",
    "--output",
    "my backup",
  ]);
  assert.deepEqual(composeArgs(config), [
    "compose",
    "-p",
    "safe-project",
    "-f",
    path.resolve("folder with spaces/one.yml"),
    "-f",
    path.resolve("two.yml"),
  ]);
});

test("offline verification checks binary bytes and detects truncation and altered content", async (t) => {
  const root = await workspace(t),
    { folder, manifest } = await fixture(root);
  assert.deepEqual((await verifyBackup(folder)).manifest, manifest);
  const changed = Buffer.from(dump);
  changed[8] ^= 1;
  await writeFile(path.join(folder, "database.dump"), changed);
  await assert.rejects(verifyBackup(folder), /Prüfsumme/);
  await writeFile(path.join(folder, "database.dump"), dump.subarray(0, 7));
  await assert.rejects(verifyBackup(folder), /Prüfsumme/);
  await writeFile(path.join(folder, "database.dump"), "plain SQL");
  await assert.rejects(verifyBackup(folder), /Custom-Archiv/);
});

test("manifest rejects path traversal, unknown versions, bad hashes and unbounded input", async (t) => {
  const root = await workspace(t),
    { folder, manifest } = await fixture(root);
  for (const patch of [
    { archive: "../other.dump" },
    { format: "other" },
    { version: 2 },
    { sha256: "no" },
    { bytes: -1 },
    { postgresMajor: 15 },
    { createdAt: "never" },
  ])
    assert.throws(() => validateManifest({ ...manifest, ...patch }));
  await writeFile(path.join(folder, "manifest.json"), " ".repeat(17000));
  await assert.rejects(verifyBackup(folder), /Manifestdatei/);
});

test("creation preserves binary dump and publishes manifest last, never overwrites existing folder", async (t) => {
  const root = await workspace(t),
    output = path.join(root, "new backup");
  const fake = fakeDocker();
  const config = options(["create", "--project", "test", "--output", output]);
  await runBackup(config, fake.run);
  assert.deepEqual(await readFile(path.join(output, "database.dump")), dump);
  await verifyBackup(output);
  assert.ok(
    fake.calls.some(
      (c) => c.includes("pg_dump") && c.includes("--format=custom"),
    ),
  );
  assert.ok(fake.calls.at(-1).includes("rm"));
  const before = fake.calls.filter((c) => c.includes("pg_dump")).length;
  await assert.rejects(runBackup(config, fake.run), { code: "EEXIST" });
  assert.equal(fake.calls.filter((c) => c.includes("pg_dump")).length, before);
  assert.deepEqual(await readFile(path.join(output, "database.dump")), dump);
});

test("failed creation stays incomplete and removes only its unique container temporary file", async (t) => {
  const root = await workspace(t),
    output = path.join(root, "failed");
  const fake = fakeDocker();
  await assert.rejects(
    runBackup(
      options(["create", "--project", "test", "--output", output]),
      async (args) => {
        if (args.includes("pg_dump")) throw Error("dump failed");
        return fake.run(args);
      },
    ),
    /dump failed/,
  );
  await assert.rejects(stat(path.join(output, "manifest.json")), {
    code: "ENOENT",
  });
  assert.ok(
    fake.calls
      .at(-1)
      .at(-1)
      .match(/^\/tmp\/wibo-backup-[a-f0-9-]+\.dump$/),
  );
  assert.ok(!fake.calls.some((c) => c.includes("-r") || c.includes("--clean")));
});

test("creation does not publish a completed backup after copy corruption", async (t) => {
  const root = await workspace(t),
    output = path.join(root, "bad-copy");
  const fake = fakeDocker();
  await assert.rejects(
    runBackup(
      options(["create", "--project", "test", "--output", output]),
      async (args) => {
        const result = await fake.run(args);
        if (args.includes("cp"))
          await writeFile(
            args.at(-1),
            Buffer.concat([dump, Buffer.from("corrupt")]),
          );
        return result;
      },
    ),
    /Prüfsumme nach dem Kopieren/,
  );
  await assert.rejects(stat(path.join(output, "manifest.json")), {
    code: "ENOENT",
  });
  assert.ok(fake.calls.at(-1).includes("rm"));
});

test("restore refuses a running app, existing objects or a different major version before copy", async (t) => {
  const root = await workspace(t),
    { folder } = await fixture(root);
  for (const settings of [
    { running: "running" },
    { objects: "1" },
    { major: "170000" },
  ]) {
    const fake = fakeDocker(settings);
    await assert.rejects(
      runBackup(restoreOptions(folder), fake.run),
      /gestoppt|nicht leer|Hauptversion/,
    );
    assert.ok(
      !fake.calls.some(
        (c) => c.includes("cp") || c.includes("--single-transaction"),
      ),
    );
  }
});

test("restore requires truly stopped app containers, including paused and restarting states", () => {
  for (const value of [
    "",
    "[]",
    '{"State":"exited"}',
    '[{"State":"created"}]',
    '{"State":"exited"}\n{"State":"created"}',
  ])
    assert.doesNotThrow(() => assertStoppedApp(value));
  for (const value of [
    '{"State":"running"}',
    '{"State":"paused"}',
    '{"State":"restarting"}',
    '{"State":"dead"}',
    "{}",
    "null",
    "not-json",
    '[{"State":"exited"},{"State":"running"}]',
  ])
    assert.throws(() => assertStoppedApp(value));
});

test("restore validates copied hash then uses one transaction with fail-fast and no clean/start commands", async (t) => {
  const root = await workspace(t),
    { folder } = await fixture(root);
  const fake = fakeDocker();
  await runBackup(restoreOptions(folder), fake.run);
  const restore = fake.calls.find((c) => c.includes("--single-transaction"));
  assert.ok(
    restore.includes("--exit-on-error") &&
      restore.includes("--no-owner") &&
      restore.includes("--no-privileges"),
  );
  assert.ok(
    fake.calls.findIndex((c) => c.includes("sha256sum")) <
      fake.calls.indexOf(restore),
  );
  assert.ok(
    !fake.calls.some(
      (c) =>
        c.includes("up") || c.includes("--clean") || c.includes("--create"),
    ),
  );
  assert.ok(fake.calls.at(-1).includes("rm"));
  const failed = fakeDocker({ failRestore: true });
  await assert.rejects(
    runBackup(restoreOptions(folder), failed.run),
    /simulated restore failure/,
  );
  assert.ok(failed.calls.at(-1).includes("rm"));
});

test("corrupted host or copied archives never reach pg_restore execution", async (t) => {
  const root = await workspace(t),
    { folder } = await fixture(root);
  const fake = fakeDocker();
  await assert.rejects(
    runBackup(restoreOptions(folder), (args) =>
      args.includes("sha256sum")
        ? Promise.resolve("0".repeat(64))
        : fake.run(args),
    ),
    /Prüfsumme/,
  );
  assert.ok(!fake.calls.some((c) => c.includes("--single-transaction")));
  await writeFile(path.join(folder, "database.dump"), "PGDMPbad");
  const other = fakeDocker();
  await assert.rejects(
    runBackup(restoreOptions(folder), other.run),
    /Prüfsumme/,
  );
  assert.ok(!other.calls.some((c) => c.includes("cp")));
});

test("volume backups require a stopped app, include checked files, and import files before database restore", async (t) => {
  const root = await workspace(t),
    output = path.join(root, "volume-backup");
  const config = options(["create", "--project", "test", "--output", output]);
  const running = fakeDocker({ externalFiles: true, running: "running" });
  await assert.rejects(runBackup(config, running.run), /gestoppt/);
  assert.ok(!running.calls.some((c) => c.includes("pg_dump")));
  const fake = fakeDocker({ externalFiles: true });
  const bytes = Buffer.from("WIBOFILES1\n\0");
  const transfer = async (_exe, args, file, direction) => {
    assert.ok(args.includes("--no-deps") && args.includes("-T"));
    if (direction === "export") await writeFile(file, bytes);
    else {
      assert.deepEqual(await readFile(file), bytes);
      assert.ok(!fake.calls.some((c) => c.includes("--single-transaction")));
    }
  };
  await runBackup(config, fake.run, transfer);
  const verified = await verifyBackup(output);
  assert.equal(verified.manifest.version, 2);
  assert.equal(verified.manifest.files.bytes, bytes.length);
  await runBackup(restoreOptions(output), fake.run, transfer);
  assert.ok(fake.calls.some((c) => c.includes("--single-transaction")));
  await writeFile(
    path.join(output, "files.wibo"),
    Buffer.from("WIBOFILES1\n\x01"),
  );
  await assert.rejects(verifyBackup(output), /Prüfsumme/);
});

test("failed file export publishes no manifest and failed import never starts database restore", async (t) => {
  const root = await workspace(t),
    output = path.join(root, "failed-files");
  const config = options(["create", "--project", "test", "--output", output]);
  const fake = fakeDocker({ externalFiles: true });
  await assert.rejects(
    runBackup(config, fake.run, async () => {
      throw Error("disk failure");
    }),
    /disk failure/,
  );
  await assert.rejects(stat(path.join(output, "manifest.json")), {
    code: "ENOENT",
  });
  const good = path.join(root, "good-files");
  await runBackup(
    { ...config, output: good },
    fake.run,
    async (_exe, _args, file) => writeFile(file, Buffer.from("WIBOFILES1\n\0")),
  );
  await assert.rejects(
    runBackup(restoreOptions(good), fake.run, async () => {
      throw Error("wrong volume");
    }),
    /wrong volume/,
  );
  assert.ok(!fake.calls.some((c) => c.includes("--single-transaction")));
});
