import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { assetKey } from "./asset-store.mjs";

const magic = Buffer.from("WIBOFILES1\n");
export async function* exportAssets(store) {
  yield magic;
  for (const key of await store.entries()) {
    const size = await store.verify(key);
    const header = Buffer.alloc(73);
    header[0] = 1;
    header.write(key, 1, 64, "ascii");
    header.writeBigUInt64BE(BigInt(size), 65);
    yield header;
    yield* createReadStream(store.file(key));
  }
  yield Buffer.from([0]);
}

// Fixed keys, bounded reads and per-object checksums; no filesystem paths from archives.
export async function readAssets(
  source,
  consume = async (_key, _size, chunks) => {
    for await (const _chunk of chunks) {
      /* validate without extracting */
    }
  },
) {
  const iterator = source[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0),
    ended = false;
  async function take(size) {
    const parts = [];
    let remaining = size;
    while (remaining) {
      if (!buffer.length) {
        const next = await iterator.next();
        if (next.done) {
          ended = true;
          throw Error("Truncated file archive");
        }
        buffer = Buffer.from(next.value);
        if (!buffer.length) continue;
      }
      const count = Math.min(remaining, buffer.length);
      parts.push(buffer.subarray(0, count));
      buffer = buffer.subarray(count);
      remaining -= count;
    }
    return Buffer.concat(parts, size);
  }
  const keys = new Set();
  try {
    if (!(await take(magic.length)).equals(magic))
      throw Error("Invalid file archive");
    while (true) {
      const marker = (await take(1))[0];
      if (marker === 0) break;
      if (marker !== 1) throw Error("Invalid file record");
      const key = assetKey((await take(64)).toString("ascii"));
      if (keys.has(key)) throw Error("Duplicate file record");
      keys.add(key);
      const size = Number((await take(8)).readBigUInt64BE());
      if (!Number.isSafeInteger(size) || size < 0)
        throw Error("Invalid file size");
      let complete = false;
      async function* content() {
        const hash = createHash("sha256");
        let remaining = size;
        while (remaining) {
          const chunk = await take(Math.min(remaining, 65536));
          remaining -= chunk.length;
          hash.update(chunk);
          yield chunk;
        }
        if (hash.digest("hex") !== key)
          throw Error("File archive checksum mismatch");
        complete = true;
      }
      await consume(key, size, content());
      if (!complete) throw Error("File record not fully consumed");
    }
    if (buffer.length) throw Error("Trailing file archive data");
    for (
      let next = await iterator.next();
      !next.done;
      next = await iterator.next()
    ) {
      if (next.value.length) throw Error("Trailing file archive data");
    }
    ended = true;
    return keys;
  } finally {
    if (!ended) await iterator.return?.();
  }
}

export async function importAssets(store, source) {
  // Matching files are accepted for retry after an interrupted restore. Never overwrite.
  const previous = await store.entries();
  const keys = await readAssets(source, (key, size, chunks) =>
    store.putStream(key, size, chunks),
  );
  if (previous.some((key) => !keys.has(key)))
    throw Error("Target file volume contains unrelated files");
  return keys;
}
