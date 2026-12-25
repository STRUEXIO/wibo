// Run only in an isolated container with a fresh tmpfs at /data/wibo.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdir,
  writeFile,
  readFile,
  readdir,
  chown,
  chmod,
  stat,
  symlink,
  unlink,
} from "node:fs/promises";
import { createHash } from "node:crypto";
const exec = promisify(execFile);
assert.equal(process.env.WIBO_STORAGE_SMOKE, "1");
assert.equal(process.getuid(), 0);
const root = "/data/wibo",
  objects = `${root}/objects`;
assert.deepEqual(await readdir(root), []);
await chown(root, 0, 0);
await chmod(root, 0o700);
const attempt = () =>
  exec(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import {openAssetStore} from '/app/server/asset-store.mjs'; await openAssetStore('/data/wibo');",
    ],
    { uid: 1000, gid: 1000 },
  );
await assert.rejects(attempt(), /EACCES/);
const init = () => exec(process.execPath, ["/app/server/init-storage.mjs"]);
await init();
await attempt();
// Repair existing root-owned content as well as empty volumes, without changing bytes.
const bytes = Buffer.from("existing upload\0\xff"),
  key = createHash("sha256").update(bytes).digest("hex");
await writeFile(`${objects}/${key}`, bytes, { mode: 0o600 });
await chown(objects, 0, 0);
await chown(root, 0, 0);
await init();
await init();
for (const file of [root, objects, `${objects}/${key}`]) {
  const info = await stat(file);
  assert.equal(info.uid, 1000);
  assert.equal(info.gid, 1000);
}
assert.deepEqual(await readFile(`${objects}/${key}`), bytes);
await exec(
  process.execPath,
  [
    "--input-type=module",
    "-e",
    `import {openAssetStore} from '/app/server/asset-store.mjs'; const s=await openAssetStore('/data/wibo'); await s.verify('${key}'); await s.put(Buffer.from('new upload'));`,
  ],
  { uid: 1000, gid: 1000 },
);
// Links must not redirect root permission changes outside the dedicated store.
const outside = "/tmp/wibo-permissions-outside";
await writeFile(outside, "untouched", { mode: 0o600 });
const link = `${objects}/${"a".repeat(64)}`;
await symlink(outside, link);
await assert.rejects(init(), /links/);
assert.equal((await stat(outside)).uid, 0);
assert.equal((await stat(outside)).mode & 0o777, 0o600);
await unlink(link);
await mkdir(`${objects}/${"b".repeat(64)}`);
await assert.rejects(init(), /nested directories/);
console.log(
  "File-volume permissions: reproduced EACCES; empty/existing volume repair, restart, UID 1000 writes, content preservation and link rejection passed.",
);
