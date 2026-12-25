import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createDatabase } from "./database.mjs";
import { openAssetStore, verifyAssetReferences } from "./asset-store.mjs";
import { exportAssets, importAssets } from "./asset-archive.mjs";

try {
  const store = await openAssetStore(
    process.env.WIBO_FILES_DIR || "./data/files",
  );
  if (process.argv[2] === "export") {
    const db = createDatabase();
    try {
      await verifyAssetReferences(db, store);
    } finally {
      await db.end();
    }
    await pipeline(Readable.from(exportAssets(store)), process.stdout);
  } else if (process.argv[2] === "import") {
    await importAssets(store, process.stdin);
  } else throw Error("Expected export or import");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
