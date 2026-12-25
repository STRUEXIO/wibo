import { lstat, readdir, mkdir, open } from "node:fs/promises";
import { constants } from "node:fs";

// Only the dedicated file-volume layout is eligible. Never follow links or recurse.
const root = "/data/wibo";
async function directory(file) {
  const stat = await lstat(file);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw Error(`Invalid storage directory: ${file}`);
}
async function permissions(file, mode) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (stat.uid !== 1000 || stat.gid !== 1000) await handle.chown(1000, 1000);
    if ((stat.mode & 0o7777) !== mode) await handle.chmod(mode);
  } finally {
    await handle.close();
  }
}
try {
  if (process.getuid?.() !== 0)
    throw Error(
      "File volume initialization requires the dedicated root init service",
    );
  await directory(root);
  const names = await readdir(root);
  if (names.some((name) => name !== "objects"))
    throw Error(
      "Unexpected contents in file volume; refusing permission changes",
    );
  const objects = `${root}/objects`;
  if (names.includes("objects")) await directory(objects);
  else await mkdir(objects, { mode: 0o700 });
  const files = await readdir(objects);
  for (const name of files) {
    if (
      !/^(?:[a-f0-9]{64}|\.pending-[a-f0-9-]{36}|\.trash-[a-f0-9]{64})$/.test(
        name,
      )
    )
      throw Error("Unexpected file volume entry");
    const stat = await lstat(`${objects}/${name}`);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw Error("File volume links and nested directories are not supported");
  }
  for (const name of files) await permissions(`${objects}/${name}`, 0o600);
  await permissions(objects, 0o700);
  await permissions(root, 0o700);
  console.log("WiBo file volume ready for UID/GID 1000.");
} catch (error) {
  console.error(`WiBo file volume initialization failed: ${error.message}`);
  process.exitCode = 1;
}
