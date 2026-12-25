import { uiText } from "../shared/i18n.mjs";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { exportAssets, readAssets } from "./asset-archive.mjs";
import { openAssetStore } from "./asset-store.mjs";

const hour = 3600000,
  day = 24 * hour;
const namePattern = /^wibo-(\d{8})-(\d{6})$/;
// A backup older than this is reported as overdue even if the last run succeeded.
export const staleAfter = 26 * hour;

export function backupConfig(env = process.env) {
  const time = env.BACKUP_TIME || "02:30";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw Error(uiText("BACKUP_TIME muss im Format HH:MM angegeben werden."));
  const keepDays = Number(env.BACKUP_KEEP_DAYS ?? 14);
  if (!Number.isInteger(keepDays) || keepDays < 1 || keepDays > 3650)
    throw Error(uiText("BACKUP_KEEP_DAYS muss eine ganze Zahl von 1 bis 3650 sein."));
  return {
    dir: path.resolve(env.WIBO_BACKUP_DIR || "/backups"),
    files: env.WIBO_FILES_DIR || "/data/wibo",
    time,
    keepDays,
  };
}

// Next local wall-clock occurrence of HH:MM (container TZ), strictly after `from`.
export function nextRun(time, from = new Date()) {
  const [h, m] = time.split(":").map(Number);
  const next = new Date(from);
  next.setHours(h, m, 0, 0);
  if (next <= from) next.setDate(next.getDate() + 1);
  return next;
}

const pad = (n) => String(n).padStart(2, "0");
export function backupName(date) {
  return `wibo-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

async function fingerprint(file) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, sha256: hash.digest("hex") };
}

function pgEnv(env = process.env) {
  if (env.DATABASE_URL) return env;
  return {
    ...env,
    PGHOST: env.DB_HOST || "localhost",
    PGPORT: env.DB_PORT || "5432",
    PGDATABASE: env.DB_DATABASE || "wibo",
    PGUSER: env.DB_USERNAME || "wibo",
    PGPASSWORD: env.DB_PASSWORD || "",
  };
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "",
      err = "";
    child.stdout.on("data", (c) => (out = (out + c).slice(-4000)));
    child.stderr.on("data", (c) => (err = (err + c).slice(-4000)));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(Error(err.trim() || uiText("{0}: Exitcode {1}", command, code))),
    );
  });
}

// pg_dump runs against the live database; its snapshot is consistent on its own.
export async function pgDump(file, env = process.env) {
  const db = env.DATABASE_URL ? ["--dbname", env.DATABASE_URL] : [];
  await run("pg_dump", ["--format=custom", "--file", file, ...db], pgEnv(env));
  const major = Number(
    (
      await run(
        "psql",
        ["-XAtq", ...db, "-c", "SHOW server_version_num"],
        pgEnv(env),
      )
    ).trim(),
  );
  return Math.floor(major / 10000);
}

/**
 * Creates a backup in the same format as `scripts/backup.mjs create`, so the
 * existing verify/restore tools accept it. The database is dumped first; the
 * file volume afterwards. Stored objects are content-addressed and never
 * removed while referenced, so every file referenced by the dump is still
 * present when the archive is written. Any future file cleanup must keep this
 * invariant (or pause during backups).
 */
export async function createBackup({
  dir,
  store,
  dump = pgDump,
  now = new Date(),
}) {
  const name = backupName(now);
  const target = path.join(dir, name);
  const partial = path.join(dir, `.partial-${name}`);
  await mkdir(partial, { mode: 0o700 });
  try {
    const database = path.join(partial, "database.dump");
    const postgresMajor = await dump(database);
    await chmod(database, 0o600);
    const header = Buffer.alloc(5);
    const handle = await open(database, "r");
    try {
      await handle.read(header, 0, 5, 0);
    } finally {
      await handle.close();
    }
    if (header.toString("ascii") !== "PGDMP")
      throw Error(uiText("pg_dump hat kein PostgreSQL-Custom-Archiv erzeugt."));
    const files = path.join(partial, "files.wibo");
    await pipeline(
      Readable.from(exportAssets(store)),
      createWriteStream(files, { flags: "wx", mode: 0o600 }),
    );
    await readAssets(createReadStream(files));
    const manifest = {
      format: "wibo-postgres-backup",
      version: 2,
      archive: "database.dump",
      createdAt: now.toISOString(),
      postgresMajor,
      ...(await fingerprint(database)),
      files: { archive: "files.wibo", ...(await fingerprint(files)) },
      automatic: true,
    };
    // The manifest marks completion; the rename makes the backup visible atomically.
    await writeFile(
      path.join(partial, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      { flag: "wx", mode: 0o600 },
    );
    await rename(partial, target);
    return {
      name,
      bytes: manifest.bytes + manifest.files.bytes,
      createdAt: manifest.createdAt,
    };
  } catch (error) {
    await rm(partial, { recursive: true, force: true });
    throw error;
  }
}

function nameTime(name) {
  const match = namePattern.exec(name);
  if (!match) return null;
  const [d, t] = [match[1], match[2]];
  return new Date(
    Number(d.slice(0, 4)),
    Number(d.slice(4, 6)) - 1,
    Number(d.slice(6, 8)),
    Number(t.slice(0, 2)),
    Number(t.slice(2, 4)),
    Number(t.slice(4, 6)),
  ).getTime();
}

export async function listBackups(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const time = nameTime(entry.name);
    if (time === null) continue;
    const complete = await lstat(path.join(dir, entry.name, "manifest.json"))
      .then((s) => s.isFile())
      .catch(() => false);
    result.push({ name: entry.name, time, complete });
  }
  return result.sort((a, b) => a.time - b.time);
}

// Deletes only WiBo backup folders past retention; the newest complete one always stays.
export async function pruneBackups(dir, keepDays, now = Date.now()) {
  const backups = await listBackups(dir);
  const newest = backups.filter((b) => b.complete).at(-1)?.name;
  const removed = [];
  for (const backup of backups) {
    if (backup.name === newest) continue;
    if (now - backup.time > keepDays * day) {
      await rm(path.join(dir, backup.name), { recursive: true, force: true });
      removed.push(backup.name);
    }
  }
  for (const entry of await readdir(dir))
    if (entry.startsWith(".partial-"))
      await rm(path.join(dir, entry), { recursive: true, force: true });
  return removed;
}

async function writeStatus(dir, status) {
  const file = path.join(dir, "status.json");
  await writeFile(file + ".tmp", JSON.stringify(status) + "\n", {
    mode: 0o644,
  });
  await rename(file + ".tmp", file);
}

export async function readStatusFile(dir) {
  try {
    const raw = await readFile(path.join(dir, "status.json"), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function runOnce(config, { store, dump, now = new Date() } = {}) {
  const previous = await readStatusFile(config.dir);
  const base = { keepDays: config.keepDays, schedule: config.time };
  try {
    store ??= await openAssetStore(config.files);
    const result = await createBackup({ dir: config.dir, store, dump, now });
    await pruneBackups(config.dir, config.keepDays, now.getTime());
    const count = (await listBackups(config.dir)).filter(
      (b) => b.complete,
    ).length;
    const status = {
      ok: true,
      time: now.toISOString(),
      lastSuccess: result,
      count,
      ...base,
    };
    await writeStatus(config.dir, status);
    console.log(uiText("Sicherung ok: {0} ({1} Bytes)", result.name, result.bytes));
    return status;
  } catch (error) {
    const status = {
      ok: false,
      time: now.toISOString(),
      error: String(error?.message || error).slice(0, 500),
      lastSuccess: previous?.lastSuccess ?? null,
      count: previous?.count ?? 0,
      ...base,
    };
    await writeStatus(config.dir, status).catch(() => {});
    console.error(uiText("Sicherung FEHLGESCHLAGEN: {0}", status.error));
    return status;
  }
}

/** Summary for the admin system status. Never throws. */
export async function backupStatus(dir, now = Date.now()) {
  if (!dir) return { configured: false };
  const exists = await stat(dir)
    .then((s) => s.isDirectory())
    .catch(() => false);
  if (!exists) return { configured: false };
  const status = await readStatusFile(dir);
  if (!status)
    return {
      configured: true,
      ok: false,
      pending: true,
      error: uiText("Noch keine automatische Sicherung abgeschlossen."),
    };
  const lastTime = Date.parse(status.lastSuccess?.createdAt || "");
  const stale = !Number.isFinite(lastTime) || now - lastTime > staleAfter;
  return {
    configured: true,
    ok: !!status.ok && !stale,
    stale,
    checkedAt: status.time,
    lastSuccess: status.lastSuccess
      ? {
          time: status.lastSuccess.createdAt,
          name: status.lastSuccess.name,
          bytes: status.lastSuccess.bytes,
        }
      : null,
    count: status.count ?? 0,
    keepDays: status.keepDays,
    schedule: status.schedule,
    error: status.ok ? undefined : status.error,
  };
}

async function main(command = "run") {
  const config = backupConfig();
  if (command === "health") {
    const status = await backupStatus(config.dir);
    // Healthy while the first run is still pending; afterwards failures and overdue runs count.
    process.exit(status.ok || status.pending ? 0 : 1);
  }
  if (command === "once") {
    const status = await runOnce(config);
    process.exit(status.ok ? 0 : 1);
  }
  if (command !== "run") throw Error(uiText("Erwartet: run, once oder health"));
  await mkdir(config.dir, { recursive: true });
  const status = await backupStatus(config.dir);
  console.log(
    uiText("WiBo-Sicherung: täglich {0} Uhr, Aufbewahrung {1} Tage, Ziel {2}", config.time, config.keepDays, config.dir),
  );
  // First start or an overdue backup: run immediately instead of waiting for the slot.
  if (!status.lastSuccess || status.stale) await runOnce(config);
  let stopped = false,
    timer;
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      stopped = true;
      clearTimeout(timer);
    });
  while (!stopped) {
    const next = nextRun(config.time);
    console.log(uiText("Nächste Sicherung: {0}", next.toString()));
    // Sleep in bounded steps so clock changes and DST shifts are picked up.
    while (!stopped && Date.now() < next.getTime())
      await new Promise((resolve) => {
        timer = setTimeout(
          resolve,
          Math.min(next.getTime() - Date.now(), 5 * 60000),
        );
      });
    if (!stopped) await runOnce(config);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
