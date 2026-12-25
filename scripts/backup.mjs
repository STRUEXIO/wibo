import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { readAssets } from "../server/asset-archive.mjs";
import { decryptFile, offsiteKey } from "../server/offsite-crypto.mjs";
import {
  access,
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const help = `WiBo: vollständige Sicherung von PostgreSQL und Dateivolume

node scripts/backup.mjs create --project NAME --output backups/NAME [Optionen]
node scripts/backup.mjs verify --input backups/NAME
WIBO_SETUP_KEY=… node scripts/backup.mjs decrypt --input backups/NAME
node scripts/backup.mjs restore --project NEUE_INSTANZ --input backups/NAME --confirm-empty [Optionen]

Optionen: --compose DATEI (mehrfach möglich), --database NAME, --user NAME, --docker PFAD
Standard: docker-compose.yml, Datenbank/Benutzer wibo, Dienst postgres.
Create mit Dateivolume und Restore verlangen eine gestoppte App.
Restore verlangt eine neue, leere Datenbank und ein leeres Dateivolume (oder identische Dateien nach abgebrochenem Restore). Er löscht nichts.
Nur eigene, vertrauenswürdige Sicherungen verwenden. Prüfsummen sind keine Signatur.
Der Zielordner für create darf noch nicht existieren. Kein automatisches Löschen oder Aufbewahrungsplan.
decrypt entschlüsselt eine aus dem externen S3-Speicher geladene Sicherung (*.enc) mit dem
Einrichtungsschlüssel der Instanz und prüft sie anschließend wie verify.`;

export function options(argv) {
  if (argv.length === 1 && ["--help", "-h"].includes(argv[0]))
    return { help: true };
  const [command, ...args] = argv;
  if (!["create", "verify", "restore", "decrypt"].includes(command))
    throw Error(help);
  const result = { command, compose: [], database: "wibo", user: "wibo" };
  const seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === "--confirm-empty") {
      if (seen.has(flag)) throw Error(`Doppelte Option: ${flag}`);
      result.confirmEmpty = true;
    } else {
      if (
        ![
          "--compose",
          "--project",
          "--output",
          "--input",
          "--database",
          "--user",
          "--docker",
        ].includes(flag)
      )
        throw Error(`Unbekannte Option: ${flag}`);
      const value = args[++index];
      if (!value || value.startsWith("--")) throw Error(`Wert fehlt: ${flag}`);
      if (flag !== "--compose" && seen.has(flag))
        throw Error(`Doppelte Option: ${flag}`);
      if (flag === "--compose") result.compose.push(path.resolve(value));
      else result[flag.slice(2)] = value;
    }
    seen.add(flag);
  }
  if (
    ["verify", "decrypt"].includes(command) &&
    [...seen].some((flag) => flag !== "--input")
  )
    throw Error(`${command} akzeptiert nur --input.`);
  if (
    !["verify", "decrypt"].includes(command) &&
    !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(result.project || "")
  )
    throw Error(
      "--project muss den Docker-Compose-Projektnamen ausdrücklich angeben.",
    );
  for (const key of ["database", "user"])
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(result[key]))
      throw Error(`Ungültiger ${key}-Name.`);
  if (
    command === "create"
      ? !result.output || result.input || result.confirmEmpty
      : !result.input || result.output
  )
    throw Error(
      "create benötigt ausschließlich --output; verify/restore ausschließlich --input.",
    );
  if (command === "restore" && !result.confirmEmpty)
    throw Error(
      "Restore benötigt --confirm-empty und prüft zusätzlich, dass die Zieldatenbank leer ist.",
    );
  if (!result.compose.length)
    result.compose.push(path.resolve("docker-compose.yml"));
  return result;
}

export function validateManifest(value) {
  if (
    !value ||
    value.format !== "wibo-postgres-backup" ||
    ![1, 2].includes(value.version) ||
    (value.version === 2 &&
      (!value.files ||
        value.files.archive !== "files.wibo" ||
        !/^[a-f0-9]{64}$/.test(value.files.sha256 || "") ||
        !Number.isSafeInteger(value.files.bytes) ||
        value.files.bytes < 11)) ||
    value.archive !== "database.dump" ||
    !/^[a-f0-9]{64}$/.test(value.sha256 || "") ||
    !Number.isSafeInteger(value.bytes) ||
    value.bytes < 5 ||
    !Number.isInteger(value.postgresMajor) ||
    value.postgresMajor < 16 ||
    value.postgresMajor > 99 ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    throw Error("Ungültiges oder nicht unterstütztes Sicherungsmanifest.");
  return value;
}

async function fingerprint(file, database = true) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw Error("Die Sicherung muss eine reguläre Datei sein.");
  const handle = await open(file, "r");
  try {
    const header = Buffer.alloc(5);
    await handle.read(header, 0, 5, 0);
    if (database && header.toString("ascii") !== "PGDMP")
      throw Error("Kein PostgreSQL-Custom-Archiv.");
  } finally {
    await handle.close();
  }
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, sha256: hash.digest("hex") };
}

export async function verifyBackup(directory) {
  const root = path.resolve(directory);
  const manifestFile = path.join(root, "manifest.json");
  const stat = await lstat(manifestFile);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16384)
    throw Error("Ungültige Manifestdatei.");
  const manifest = validateManifest(
    JSON.parse(await readFile(manifestFile, "utf8")),
  );
  const archive = path.join(root, "database.dump");
  const actual = await fingerprint(archive);
  if (actual.bytes !== manifest.bytes || actual.sha256 !== manifest.sha256)
    throw Error(
      "Prüfsumme oder Größe stimmt nicht. Die Sicherung wird nicht wiederhergestellt.",
    );
  const files = path.join(root, "files.wibo");
  if (manifest.version === 2) {
    const actualFiles = await fingerprint(files, false);
    if (
      actualFiles.bytes !== manifest.files.bytes ||
      actualFiles.sha256 !== manifest.files.sha256
    )
      throw Error("Prüfsumme oder Größe des Dateiarchivs stimmt nicht.");
    await readAssets(createReadStream(files));
  }
  return { manifest, archive, files };
}

async function dockerPath(explicit) {
  if (explicit) return explicit;
  const windows = "C:/Program Files/Docker/Docker/resources/bin/docker.exe";
  if (process.platform === "win32") {
    try {
      await access(windows);
      return windows;
    } catch {}
  }
  return "docker";
}

export function composeArgs(config) {
  return [
    "compose",
    "-p",
    config.project,
    ...config.compose.flatMap((file) => ["-f", file]),
  ];
}

export function assertStoppedApp(output) {
  const text = output.trim();
  if (!text) return;
  let containers;
  try {
    containers = text.startsWith("[")
      ? JSON.parse(text)
      : text.split(/\r?\n/).map((line) => JSON.parse(line));
  } catch {
    throw Error(
      "Der Zustand der Ziel-App konnte nicht sicher bestimmt werden.",
    );
  }
  if (
    !Array.isArray(containers) ||
    containers.some((row) => !row || !["exited", "created"].includes(row.State))
  )
    throw Error(
      "Sicherung/Wiederherstellung abgebrochen: Die App der Instanz muss gestoppt sein.",
    );
}

async function execute(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 2000000) child.kill();
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-16384);
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(stdout.trim())
        : reject(
            Error(
              `Docker-Aufruf fehlgeschlagen (${code ?? "Signal"}). ${stderr.trim()}`,
            ),
          ),
    );
  });
}

// Reject pre-existing application objects, including empty tables or custom schemas.
export const emptyDatabaseSql = `SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_') +
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_') +
  (SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_') +
  (SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('public','pg_catalog','information_schema') AND nspname !~ '^pg_') +
  (SELECT count(*) FROM pg_extension WHERE extname <> 'plpgsql') AS objects`;

async function transfer(executable, args, file, direction) {
  const child = spawn(executable, args, {
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-16384);
  });
  const finished = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            Error(`Dateitransfer fehlgeschlagen (${code}): ${stderr.trim()}`),
          ),
    );
  });
  let copying;
  if (direction === "export") {
    child.stdin.end();
    copying = pipeline(
      child.stdout,
      createWriteStream(file, { flags: "wx", mode: 0o600 }),
    );
  } else {
    child.stdout.resume();
    copying = pipeline(createReadStream(file), child.stdin);
  }
  try {
    await Promise.all([copying, finished]);
  } catch (error) {
    child.kill();
    await Promise.allSettled([copying, finished]);
    throw error;
  }
}

export async function decryptBackup(directory, setupKey) {
  const key = offsiteKey(setupKey);
  const root = path.resolve(directory);
  let count = 0;
  for (const name of ["database.dump", "files.wibo"]) {
    const encrypted = path.join(root, `${name}.enc`);
    if (!(await lstat(encrypted).catch(() => null))) continue;
    await decryptFile(encrypted, path.join(root, name), key);
    count++;
  }
  if (!count) throw Error("Keine verschlüsselten Dateien (*.enc) gefunden.");
  await verifyBackup(root);
  return `Sicherung entschlüsselt und geprüft: ${root}. Weiter mit restore.`;
}

export async function runBackup(config, injectedRun, injectedTransfer) {
  if (config.command === "decrypt")
    return decryptBackup(config.input, process.env.WIBO_SETUP_KEY);
  if (config.command === "restore" && !config.confirmEmpty)
    throw Error("Restore benötigt --confirm-empty.");
  if (config.command === "verify") {
    const { manifest } = await verifyBackup(config.input);
    return `Sicherung geprüft: ${manifest.bytes + (manifest.files?.bytes || 0)} Bytes, SHA-256 stimmt. Dies ersetzt keine Wiederherstellungsprobe.`;
  }
  const executable = await dockerPath(config.docker);
  const run = injectedRun || ((args) => execute(executable, args));
  const compose = composeArgs(config);
  const call = (...args) => run([...compose, ...args]);
  const filesTransfer = (file, direction) =>
    (injectedTransfer || transfer)(
      executable,
      [
        ...compose,
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "--entrypoint",
        "node",
        "app",
        "server/storage-cli.mjs",
        direction,
      ],
      file,
      direction,
    );
  const exec = (...args) => call("exec", "-T", "postgres", ...args);
  const sql = (query) =>
    exec(
      "psql",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      config.user,
      "-d",
      config.database,
      "-At",
      "-c",
      query,
    );
  const major = Math.floor(
    Number(await sql("SHOW server_version_num")) / 10000,
  );
  if (!Number.isInteger(major) || major < 16)
    throw Error("PostgreSQL 16 oder neuer wird benötigt.");
  const remote = `/tmp/wibo-backup-${randomUUID()}.dump`;
  let temporary = false;
  try {
    if (config.command === "create") {
      const externalFiles =
        (await sql(
          "SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='attachments' AND column_name='storage_key'",
        )) === "1";
      if (externalFiles)
        assertStoppedApp(await call("ps", "--all", "--format", "json", "app"));
      const destination = path.resolve(config.output);
      // Non-recursive, exclusive creation: never overwrite an existing backup directory.
      await mkdir(destination, { mode: 0o700 });
      temporary = true;
      await exec(
        "pg_dump",
        "-U",
        config.user,
        "-d",
        config.database,
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--file",
        remote,
      );
      await exec("pg_restore", "--list", remote);
      const sourceHash = (await exec("sha256sum", remote)).split(/\s+/)[0];
      const archive = path.join(destination, "database.dump");
      await call("cp", `postgres:${remote}`, archive);
      await chmod(archive, 0o600);
      const actual = await fingerprint(archive);
      if (sourceHash !== actual.sha256)
        throw Error(
          "Prüfsumme nach dem Kopieren stimmt nicht. Sicherung bleibt unvollständig.",
        );
      const manifest = {
        format: "wibo-postgres-backup",
        version: externalFiles ? 2 : 1,
        archive: "database.dump",
        createdAt: new Date().toISOString(),
        postgresMajor: major,
        ...actual,
      };
      if (externalFiles) {
        const files = path.join(destination, "files.wibo");
        await call("run", "--rm", "--no-deps", "-T", "files-init");
        await filesTransfer(files, "export");
        await readAssets(createReadStream(files));
        manifest.files = {
          archive: "files.wibo",
          ...(await fingerprint(files, false)),
        };
      }
      // A manifest is the completion marker. Failed runs remain visibly incomplete.
      await writeFile(
        path.join(destination, "manifest.json"),
        JSON.stringify(manifest, null, 2) + "\n",
        { flag: "wx", mode: 0o600 },
      );
      await verifyBackup(destination);
      return `Sicherung erstellt und geprüft: ${destination} (${actual.bytes + (manifest.files?.bytes || 0)} Bytes).`;
    }
    const verified = await verifyBackup(config.input);
    if (verified.manifest.postgresMajor !== major)
      throw Error(
        "Restore verlangt dieselbe PostgreSQL-Hauptversion wie die Sicherung. Versionswechsel separat prüfen.",
      );
    assertStoppedApp(await call("ps", "--all", "--format", "json", "app"));
    if ((await sql(emptyDatabaseSql)) !== "0")
      throw Error(
        "Restore abgebrochen: Die Zieldatenbank ist nicht leer. Es wird nichts gelöscht.",
      );
    temporary = true;
    await call("cp", verified.archive, `postgres:${remote}`);
    const copiedHash = (await exec("sha256sum", remote)).split(/\s+/)[0];
    if (copiedHash !== verified.manifest.sha256)
      throw Error("Prüfsumme der kopierten Sicherung stimmt nicht.");
    await exec("pg_restore", "--list", remote);
    if (verified.manifest.version === 2) {
      await call("run", "--rm", "--no-deps", "-T", "files-init");
      await filesTransfer(verified.files, "import");
    }
    await exec(
      "pg_restore",
      "-U",
      config.user,
      "-d",
      config.database,
      "--single-transaction",
      "--exit-on-error",
      "--no-owner",
      "--no-privileges",
      remote,
    );
    return "Sicherung in die leere Zieldatenbank zurückgespielt. App bleibt gestoppt; Inhalt und Anmeldung jetzt separat prüfen.";
  } finally {
    if (temporary) {
      try {
        await exec("rm", "-f", "--", remote);
      } catch {
        console.error(
          "Temporäres Dump-Archiv im PostgreSQL-Container konnte nicht entfernt werden.",
        );
      }
    }
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const config = options(process.argv.slice(2));
    console.log(config.help ? help : await runBackup(config));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
