import { readFileSync } from "node:fs";

export const appVersion = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;

// A stalled dependency keeps one in-flight probe, never a new probe per request.
function probe(run, fallback, timeoutMs) {
  let pending;
  return async () => {
    if (!pending) {
      pending = Promise.resolve()
        .then(run)
        .catch(() => fallback);
      pending.finally(() => {
        pending = undefined;
      });
    }
    let timer;
    try {
      return await Promise.race([
        pending,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(fallback), timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}

export function systemStatus(
  db,
  assetStore,
  { timeoutMs = 3000, cacheMs = 10000 } = {},
) {
  const database = probe(
    async () => {
      await db.query("SELECT 1");
      return { ok: true };
    },
    { ok: false },
    timeoutMs,
  );
  const files = probe(
    async () =>
      assetStore
        ? { ...(await assetStore.probe()), configured: true }
        : { ok: true, configured: false, capacity: null },
    { ok: false, configured: !!assetStore, capacity: null },
    timeoutMs,
  );
  let cached, pending;
  return async () => {
    if (cached && Date.now() - cached.checkedAt < cacheMs) return cached;
    if (!pending) {
      pending = Promise.all([database(), files()])
        .then(([database, files]) => {
          cached = {
            version: appVersion,
            checkedAt: Date.now(),
            ready: database.ok && files.ok,
            database,
            files,
          };
          return cached;
        })
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  };
}

export async function assetUsage(db) {
  const { rows } = await db.query(`
    SELECT 'attachments' AS kind,COUNT(*) AS count,COALESCE(SUM(size),0) AS bytes FROM attachments
    UNION ALL SELECT 'templates' AS kind,COUNT(*) AS count,COALESCE(SUM(size),0) AS bytes FROM template_assets
    UNION ALL SELECT 'versions' AS kind,COUNT(*) AS count,COALESCE(SUM(size),0) AS bytes FROM version_assets`);
  return rows.map(({ kind, count, bytes }) => ({
    kind,
    count: Number(count),
    bytes: Number(bytes),
  }));
}
