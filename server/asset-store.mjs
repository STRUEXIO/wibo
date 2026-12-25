import { uiText } from "../shared/i18n.mjs";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  link,
  unlink,
  readdir,
  lstat,
  statfs,
  utimes,
} from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

export const assetTables = [
  ["attachments", "board_id"],
  ["template_assets", "template_id"],
  ["version_assets", "version_id"],
];
export function assetKey(value) {
  if (!/^[a-f0-9]{64}$/.test(value || "")) throw Error("Invalid asset key");
  return value;
}
export async function openAssetStore(directory) {
  const root = path.resolve(directory),
    objects = path.join(root, "objects");
  await mkdir(objects, { recursive: true, mode: 0o700 });
  for (const dir of [root, objects]) {
    const stat = await lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw Error(uiText("Invalid asset directory"));
  }
  const file = (key) => path.join(objects, assetKey(key));
  // Content already present (deduplicated upload): refresh its mtime so the
  // cleanup never removes an object that is about to be referenced again.
  async function place(temp, key) {
    try {
      await link(temp, file(key));
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const now = new Date();
      await utimes(file(key), now, now);
    }
  }
  async function verify(key, size) {
    const target = file(key),
      stat = await lstat(target);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      (size !== undefined && stat.size !== size)
    )
      throw Error(`Asset missing or size mismatch: ${key}`);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(target)) hash.update(chunk);
    if (hash.digest("hex") !== key)
      throw Error(`Asset checksum mismatch: ${key}`);
    return stat.size;
  }
  async function putStream(key, size, chunks) {
    const temp = path.join(objects, `.pending-${randomUUID()}`);
    const handle = await open(temp, "wx", 0o600);
    try {
      const hash = createHash("sha256");
      let bytes = 0;
      for await (const chunk of chunks) {
        bytes += chunk.length;
        if (bytes > size) throw Error("Asset size mismatch");
        hash.update(chunk);
        await handle.writeFile(chunk);
      }
      if (bytes !== size || hash.digest("hex") !== assetKey(key))
        throw Error("Asset checksum mismatch");
      await handle.sync();
      await handle.close();
      await place(temp, key);
      await verify(key, size);
      // Persist the directory entry before the database may reference the object.
      if (process.platform !== "win32") {
        const dir = await open(objects, "r");
        try {
          await dir.sync();
        } finally {
          await dir.close();
        }
      }
    } finally {
      await handle.close().catch(() => {});
      await unlink(temp).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
    }
    return key;
  }
  return {
    root,
    objects,
    file,
    async free() {
      const disk = await statfs(objects);
      return disk.bsize * disk.bavail;
    },
    verify,
    putStream,
    // Untrusted uploads are hashed and bounded while streaming to the file volume.
    async ingest(chunks, { limit, validate }) {
      const temp = path.join(objects, `.pending-${randomUUID()}`);
      const handle = await open(temp, "wx", 0o600);
      let size = 0,
        prefix = Buffer.alloc(0);
      const hash = createHash("sha256");
      try {
        for await (const chunk of chunks) {
          size += chunk.length;
          if (size > limit)
            throw Object.assign(
              Error(uiText("Die Mediendatei ist zu groß (maximal 250 MB).")),
              { status: 413 },
            );
          if (prefix.length < 4096)
            prefix = Buffer.concat([
              prefix,
              chunk.subarray(0, 4096 - prefix.length),
            ]);
          hash.update(chunk);
          await handle.writeFile(chunk);
        }
        validate(prefix, size);
        const key = hash.digest("hex");
        await handle.sync();
        await handle.close();
        await place(temp, key);
        await verify(key, size);
        if (process.platform !== "win32") {
          const dir = await open(objects, "r");
          try {
            await dir.sync();
          } finally {
            await dir.close();
          }
        }
        return { storage_key: key, size, data: null };
      } finally {
        await handle.close().catch(() => {});
        await unlink(temp).catch((error) => {
          if (error.code !== "ENOENT") throw error;
        });
      }
    },
    async probe() {
      const target = path.join(objects, `.pending-${randomUUID()}`);
      const handle = await open(target, "wx+", 0o600);
      try {
        const bytes = Buffer.from("WiBo storage check");
        await handle.writeFile(bytes);
        await handle.sync();
        const read = Buffer.alloc(bytes.length);
        const result = await handle.read(read, 0, read.length, 0);
        if (result.bytesRead !== bytes.length || !read.equals(bytes))
          throw Error("Storage probe mismatch");
      } finally {
        await handle.close();
        await unlink(target);
      }
      const disk = await statfs(objects).catch(() => null);
      return {
        ok: true,
        capacity: disk
          ? {
              totalBytes: disk.bsize * disk.blocks,
              freeBytes: disk.bsize * disk.bavail,
            }
          : null,
      };
    },
    async put(data) {
      const key = createHash("sha256").update(data).digest("hex");
      return putStream(key, data.length, [data]);
    },
    async entries() {
      // Hidden names are temporary uploads (.pending-) or cleanup quarantine (.trash-).
      const keys = (await readdir(objects)).filter(
        (name) => !name.startsWith("."),
      );
      return keys.map(assetKey).sort();
    },
    async send(record, response) {
      const handle = await open(file(record.storage_key), "r");
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size !== record.size)
          throw Error("Asset size mismatch");
        response.setHeader("Content-Length", stat.size);
        await pipeline(handle.createReadStream(), response);
      } finally {
        await handle.close().catch(() => {});
      }
    },
  };
}
export async function storeAsset(store, data) {
  return store
    ? { data: null, storage_key: await store.put(data) }
    : { data, storage_key: null };
}
export async function sendAsset(store, asset, response) {
  if (asset.storage_key) {
    if (!store) throw Error("File volume is required");
    await store.send(asset, response);
  } else if (asset.data !== null && asset.data !== undefined)
    response.send(asset.data);
  else throw Error("Asset content is missing");
}
export async function verifyAssetReferences(db, store) {
  const checked = new Map();
  for (const [table] of assetTables) {
    const { rows } = await db.query(
      `SELECT storage_key,size FROM ${table} WHERE storage_key IS NOT NULL`,
    );
    for (const row of rows) {
      if (!checked.has(row.storage_key))
        checked.set(
          row.storage_key,
          await store.verify(row.storage_key, row.size),
        );
      if (checked.get(row.storage_key) !== row.size)
        throw Error("Inconsistent asset size");
    }
  }
}
export async function migrateAssets(db, store) {
  const connection = await db.connect();
  try {
    await connection.query("SELECT pg_advisory_lock(81726419)");
    for (const [table, parent] of assetTables) {
      while (true) {
        const {
          rows: [row],
        } = await connection.query(
          `SELECT id,${parent},data,size FROM ${table} WHERE data IS NOT NULL LIMIT 1`,
        );
        if (!row) break;
        if (row.data.length !== row.size)
          throw Error(`Legacy asset size mismatch: ${table}/${row.id}`);
        const key = await store.put(row.data);
        await connection.query(
          `UPDATE ${table} SET storage_key=$1,data=NULL WHERE id=$2 AND ${parent}=$3 AND data IS NOT NULL`,
          [key, row.id, row[parent]],
        );
      }
    }
    await verifyAssetReferences(connection, store);
  } finally {
    await connection
      .query("SELECT pg_advisory_unlock(81726419)")
      .catch(() => {});
    connection.release();
  }
}
