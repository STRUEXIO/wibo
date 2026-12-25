import { uiText, uiLocale } from "../shared/i18n.mjs";
import { lstat, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { assetTables } from "./asset-store.mjs";

const hour = 3600000,
  day = 24 * hour;

export const cleanupDefaults = {
  // An object must be unreferenced this long before it may be removed. This
  // keeps every file referenced by a running backup's database dump available
  // until its file archive is written (see backup-service.mjs).
  graceMs: 2 * day,
  // Recently written or re-uploaded objects are never touched.
  freshMs: 2 * hour,
  // Leftover temporary files from interrupted uploads.
  staleTempMs: day,
};

async function referenced(db, key) {
  for (const [table] of assetTables) {
    const { rows } = await db.query(
      `SELECT 1 FROM ${table} WHERE storage_key=$1 LIMIT 1`,
      [key],
    );
    if (rows.length) return true;
  }
  return false;
}

async function allReferences(db) {
  const keys = new Set();
  for (const [table] of assetTables) {
    const { rows } = await db.query(
      `SELECT DISTINCT storage_key FROM ${table} WHERE storage_key IS NOT NULL`,
    );
    for (const row of rows) keys.add(row.storage_key);
  }
  return keys;
}

const mtime = (file) =>
  lstat(file).then(
    (s) => (s.isFile() && !s.isSymbolicLink() ? s : null),
    () => null,
  );

/**
 * Removes file objects no board, template or saved version references.
 *
 * Safety rules:
 * - orphaned objects are first recorded and only removed after `graceMs`;
 * - objects written or re-uploaded within `freshMs` are skipped (uploads
 *   refresh the mtime of deduplicated content before referencing it);
 * - each candidate is moved to a quarantine name, rechecked (mtime and all
 *   references) and only then deleted, otherwise moved back.
 * Runs inside the app process; a single app instance per file volume is assumed.
 */
export async function cleanupStorage(
  db,
  store,
  { now = Date.now(), dryRun = false, ...options } = {},
) {
  const { graceMs, freshMs, staleTempMs } = { ...cleanupDefaults, ...options };
  const objects = store.objects;
  const names = await readdir(objects);
  const result = {
    checkedAt: now,
    dryRun,
    objects: 0,
    orphans: 0,
    orphanBytes: 0,
    removed: 0,
    removedBytes: 0,
    waiting: 0,
    waitingBytes: 0,
    temporaryRemoved: 0,
  };

  // Interrupted uploads and interrupted cleanups.
  for (const name of names.filter((n) => n.startsWith("."))) {
    const full = path.join(objects, name);
    const stat = await mtime(full);
    if (!stat) continue;
    const trash = /^\.trash-([a-f0-9]{64})$/.exec(name);
    if (trash) {
      const key = trash[1];
      const target = store.file(key);
      if (!(await mtime(target)) && (await referenced(db, key))) {
        if (!dryRun) await rename(full, target);
        continue;
      }
    }
    if (now - stat.mtimeMs > staleTempMs && /^\.(pending|trash)-/.test(name)) {
      if (!dryRun) await unlink(full).catch(() => {});
      result.temporaryRemoved++;
    }
  }

  const keys = names.filter((n) => /^[a-f0-9]{64}$/.test(n));
  result.objects = keys.length;
  const references = await allReferences(db);
  const orphans = keys.filter((key) => !references.has(key));
  // Record when each object was first seen unreferenced; forget re-used ones.
  const known = new Map(
    (await db.query("SELECT key,since FROM asset_orphans")).rows.map((r) => [
      r.key,
      Number(r.since),
    ]),
  );
  const orphanSet = new Set(orphans);
  for (const key of known.keys())
    if (!orphanSet.has(key) && !dryRun)
      await db.query("DELETE FROM asset_orphans WHERE key=$1", [key]);
  for (const key of orphans) {
    const stat = await mtime(store.file(key));
    if (!stat) continue;
    result.orphans++;
    result.orphanBytes += stat.size;
    if (!known.has(key)) {
      if (!dryRun)
        await db.query(
          "INSERT INTO asset_orphans (key,since) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING",
          [key, now],
        );
      known.set(key, now);
    }
    const due =
      now - known.get(key) >= graceMs && now - stat.mtimeMs >= freshMs;
    if (!due || dryRun) {
      result.waiting++;
      result.waitingBytes += stat.size;
      continue;
    }
    const original = store.file(key);
    const quarantine = path.join(objects, `.trash-${key}`);
    try {
      await rename(original, quarantine);
    } catch {
      continue;
    }
    const moved = await mtime(quarantine);
    const keep =
      !moved || now - moved.mtimeMs < freshMs || (await referenced(db, key));
    if (keep) {
      // A new upload may have recreated the object meanwhile; contents are identical.
      await rename(quarantine, original);
      result.waiting++;
      result.waitingBytes += stat.size;
      continue;
    }
    await unlink(quarantine);
    await db.query("DELETE FROM asset_orphans WHERE key=$1", [key]);
    result.removed++;
    result.removedBytes += stat.size;
  }
  return result;
}

/** Bytes of distinct stored contents a team uses (boards, templates, versions). */
export async function teamUsage(db, teamId) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(size),0) AS bytes FROM (
       SELECT ref, MAX(size) AS size FROM (
         SELECT COALESCE(a.storage_key, 'a:' || a.id) AS ref, a.size FROM attachments a JOIN boards b ON b.id=a.board_id WHERE b.team_id=$1
         UNION ALL SELECT COALESCE(t.storage_key, 't:' || t.template_id || '/' || t.id) AS ref, t.size FROM template_assets t JOIN templates p ON p.id=t.template_id WHERE p.team_id=$1
         UNION ALL SELECT COALESCE(v.storage_key, 'v:' || v.version_id || '/' || v.id) AS ref, v.size FROM version_assets v JOIN board_versions s ON s.id=v.version_id JOIN boards b ON b.id=s.board_id WHERE b.team_id=$1
       ) refs GROUP BY ref
     ) distinct_refs`,
    [teamId],
  );
  return Number(rows[0].bytes);
}

export function storageLimits(env = process.env) {
  const mb = (name, fallback) => {
    const raw = env[name];
    const value = raw === undefined || raw === "" ? fallback : Number(raw);
    if (!Number.isFinite(value) || value < 0)
      throw Error(uiText("{0} muss eine Zahl ab 0 sein (Megabyte).", name));
    return Math.round(value * 1024 * 1024);
  };
  return {
    // 0 = unbegrenzt
    teamBytes: mb("WIBO_TEAM_STORAGE_MB", 0),
    // Uploads stop before the volume runs completely full.
    reserveBytes: mb("WIBO_STORAGE_RESERVE_MB", 1024),
  };
}

const size = (bytes) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: unit ? 1 : 0 }).format(bytes)} ${units[unit]}`;
};

/** Throws a 413 with a readable message when an upload would exceed limits. */
export async function assertStorage(db, store, limits, { teamId, bytes }) {
  if (store && limits.reserveBytes) {
    const free = await store.free().catch(() => null);
    if (free !== null && free - bytes < limits.reserveBytes)
      throw Object.assign(
        Error(
          uiText("Der Speicherplatz dieser WiBo-Instanz ist fast voll. Bitte die Administration informieren."),
        ),
        { status: 507, storage: true },
      );
  }
  if (limits.teamBytes && teamId) {
    const used = await teamUsage(db, teamId);
    if (used + bytes > limits.teamBytes)
      throw Object.assign(
        Error(
          uiText("Das Speicherkontingent dieses Teams ist erreicht ({0} von {1} belegt). Nicht mehr benötigte Dateien, Vorlagen oder gespeicherte Stände löschen oder die Administration ansprechen.", size(used), size(limits.teamBytes)),
        ),
        { status: 413, storage: true },
      );
  }
}

/** Serializes imports into one team; take it before inserting any rows. */
export const lockTeam = (c, teamId) =>
  c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [teamId]);
/**
 * Final quota check inside the import transaction (after lockTeam): measures
 * the real usage including the rows just inserted.
 */
export async function assertTeamQuota(c, limits, teamId) {
  if (!limits?.teamBytes) return;
  const used = await teamUsage(c, teamId);
  if (used > limits.teamBytes)
    throw Object.assign(
      Error(
        uiText("Das Speicherkontingent dieses Teams reicht für diesen Import nicht ({0} von {1} nötig). Nicht mehr benötigte Dateien, Vorlagen oder gespeicherte Stände löschen oder die Administration ansprechen.", size(used), size(limits.teamBytes)),
      ),
      { status: 413, storage: true },
    );
}

/** Daily cleanup in the app process plus the last result for the admin view. */
export function createStorageCleanup(
  db,
  store,
  { time = "04:15", autoStart = true, now = Date.now } = {},
) {
  let running,
    timer,
    stopped = false;
  async function run(options = {}) {
    if (!store)
      throw Object.assign(Error(uiText("Kein Dateivolume.")), { status: 409 });
    if (running) return running;
    running = (async () => {
      try {
        const result = await cleanupStorage(db, store, {
          now: now(),
          ...options,
        });
        if (!options.dryRun)
          await db.query(
            "UPDATE storage_cleanup_state SET result=$1, error='' WHERE id=1",
            [JSON.stringify(result)],
          );
        return result;
      } catch (error) {
        await db
          .query("UPDATE storage_cleanup_state SET error=$1 WHERE id=1", [
            String(error.message).slice(0, 500),
          ])
          .catch(() => {});
        throw error;
      }
    })().finally(() => {
      running = undefined;
    });
    return running;
  }
  async function last() {
    const row = (
      await db.query(
        "SELECT result,error FROM storage_cleanup_state WHERE id=1",
      )
    ).rows[0];
    return { last: row?.result ?? null, error: row?.error || null };
  }
  function target() {
    const [h, m] = time.split(":").map(Number);
    const next = new Date(now());
    next.setHours(h, m, 0, 0);
    if (next.getTime() <= now()) next.setDate(next.getDate() + 1);
    return next.getTime();
  }
  function schedule(at = target()) {
    // Wake at least every six hours so clock changes are picked up.
    timer = setTimeout(
      async () => {
        if (stopped) return;
        if (now() < at) return schedule(at);
        await run().catch((error) =>
          console.error(uiText("Speicherbereinigung fehlgeschlagen: {0}", error.message)),
        );
        if (!stopped) schedule();
      },
      Math.max(1000, Math.min(at - now(), 6 * hour)),
    );
    timer.unref();
  }
  if (autoStart && store) schedule();
  return {
    run,
    last,
    async close() {
      stopped = true;
      clearTimeout(timer);
      await running?.catch(() => {});
    },
  };
}
