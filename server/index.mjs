import { uiText } from "../shared/i18n.mjs";
import { createDatabase } from "./database.mjs";
import { openAssetStore, migrateAssets } from "./asset-store.mjs";
import { migrateSchema } from "./schema-version.mjs";
import { createApp } from "./app.mjs";
import { storageLimits } from "./storage-cleanup.mjs";
const db = createDatabase();
try {
  const { from, to } = await migrateSchema(db);
  if (from !== to) console.log(uiText("Datenbankschema {0} → {1}", from, to));
} catch (error) {
  console.error(error.message);
  await db.end().catch(() => {});
  process.exit(1);
}
const assetStore = await openAssetStore(
  process.env.WIBO_FILES_DIR || "./data/files",
);
await migrateAssets(db, assetStore);
const runtime = createApp(db, {
  assetStore,
  origin: process.env.WIBO_URL || "http://localhost:5173",
  setupKey: process.env.WIBO_SETUP_KEY,
  production: process.env.NODE_ENV === "production",
  trustProxy: process.env.WIBO_TRUST_PROXY,
  backupDir: process.env.WIBO_BACKUP_DIR,
  storage: storageLimits(),
  storageCleanup: process.env.WIBO_STORAGE_CLEANUP !== "false",
  webhookOptions: {
    allowPrivate: process.env.WIBO_WEBHOOK_ALLOW_PRIVATE === "true",
  },
});
runtime.server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log(uiText("WiBo API läuft auf Port ") + (process.env.PORT || 3000)),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await runtime.close();
    await db.end();
    process.exit(0);
  });
