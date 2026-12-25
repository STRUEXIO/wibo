import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import pg from "pg";
import {
  openAssetStore,
  migrateAssets,
  assetTables,
} from "../server/asset-store.mjs";
import {
  exportAssets,
  readAssets,
  importAssets,
} from "../server/asset-archive.mjs";

async function storage(t) {
  const root = await mkdtemp(path.join(tmpdir(), "wibo-assets-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return openAssetStore(root);
}
async function archive(store) {
  const chunks = [];
  for await (const chunk of exportAssets(store)) chunks.push(chunk);
  return Buffer.concat(chunks);
}
test("immutable files deduplicate concurrent writes and reject corruption and unsafe keys", async (t) => {
  const store = await storage(t),
    bytes = Buffer.from([0, 255, 13, 10, 128]);
  const keys = await Promise.all(
    Array.from({ length: 8 }, () => store.put(bytes)),
  );
  assert.equal(new Set(keys).size, 1);
  assert.deepEqual(await store.entries(), [keys[0]]);
  assert.deepEqual(await readFile(store.file(keys[0])), bytes);
  assert.throws(() => store.file("../outside"));
  await writeFile(store.file(keys[0]), Buffer.alloc(bytes.length));
  await assert.rejects(store.put(bytes), /checksum/);
  assert.deepEqual(
    await readFile(store.file(keys[0])),
    Buffer.alloc(bytes.length),
  );
});
test("file archives round-trip bounded streams, accept exact retries and reject unrelated target files", async (t) => {
  const source = await storage(t),
    target = await storage(t);
  const key = await source.put(Buffer.alloc(150000, 173));
  await source.put(Buffer.alloc(0));
  const bytes = await archive(source);
  async function* fragmented() {
    for (let i = 0; i < bytes.length; i += 17) yield bytes.subarray(i, i + 17);
  }
  await importAssets(target, fragmented());
  await importAssets(target, Readable.from([bytes]));
  assert.deepEqual(await target.entries(), await source.entries());
  assert.equal(await target.verify(key), 150000);
  await target.put(Buffer.from("unrelated"));
  await assert.rejects(
    importAssets(target, Readable.from([bytes])),
    /unrelated/,
  );
});
test("archives reject truncated, altered, duplicate, oversized and trailing records", async (t) => {
  const source = await storage(t);
  await source.put(Buffer.from("test"));
  const bytes = await archive(source);
  const corrupt = Buffer.from(bytes);
  corrupt[83] ^= 1;
  const unsafe = Buffer.from(bytes);
  unsafe.fill(47, 11, 75);
  const huge = Buffer.from(bytes);
  huge.writeBigUInt64BE(2n ** 63n, 75);
  const duplicate = Buffer.concat([bytes.subarray(0, -1), bytes.subarray(10)]);
  for (const invalid of [
    bytes.subarray(0, -1),
    bytes.subarray(0, 40),
    corrupt,
    unsafe,
    huge,
    duplicate,
    Buffer.concat([bytes, Buffer.from([1])]),
  ])
    await assert.rejects(readAssets(Readable.from([invalid])));
  const target = await storage(t);
  await assert.rejects(importAssets(target, Readable.from([corrupt])));
  assert.deepEqual(await target.entries(), []);
});
test(
  "PostgreSQL migration preserves legacy bytes on write failure, resumes and checks all three asset tables",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async (t) => {
    const admin = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    const schema = "wibo_assets_" + randomUUID().replaceAll("-", "");
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
    t.after(async () => {
      await db.end();
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.end();
    });
    const store = await storage(t),
      bytes = Buffer.from([0, 255, 13, 10, 128]);
    for (const [table, parent] of assetTables) {
      await db.query(
        `CREATE TABLE ${table} (id text,${parent} text,data bytea,size int,storage_key text)`,
      );
      await db.query(
        `INSERT INTO ${table} VALUES ('asset','parent',$1,$2,NULL)`,
        [bytes, bytes.length],
      );
    }
    await assert.rejects(
      migrateAssets(db, {
        put() {
          throw Error("disk full");
        },
      }),
      /disk full/,
    );
    assert.deepEqual(
      (await db.query("SELECT data FROM attachments")).rows[0].data,
      bytes,
    );
    await migrateAssets(db, store);
    await migrateAssets(db, store);
    assert.equal((await store.entries()).length, 1);
    for (const [table] of assetTables) {
      const row = (await db.query(`SELECT * FROM ${table}`)).rows[0];
      assert.equal(row.data, null);
      assert.deepEqual(await readFile(store.file(row.storage_key)), bytes);
    }
    await assert.rejects(migrateAssets(db, await storage(t)), /ENOENT/);
    await writeFile(
      store.file((await store.entries())[0]),
      Buffer.alloc(bytes.length),
    );
    await assert.rejects(migrateAssets(db, store), /checksum/);
  },
);
