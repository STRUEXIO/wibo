import { readFile } from "node:fs/promises";
import { appVersion } from "./system-status.mjs";

/**
 * Schema version of this release. Raise it whenever a release changes the
 * database in a way older app versions must not run against (new permission
 * columns, changed meaning of data), and add the step to `migrations`.
 *
 * 1 = baseline of v0.10.0: everything in schema.sql (idempotent statements).
 * 2 = v0.24.0: structured inline text and rotation in scene JSON; old apps strip these fields.
 * 3 = v0.25.0: comment mentions, subscriptions and personal notification delivery.
 * 4 = v0.26.0: private workshop notes and server-side frame visibility.
 */
export const SCHEMA_VERSION = 4;

/**
 * Ordered steps beyond the idempotent baseline. Each runs exactly once inside
 * the migration transaction: { version: 2, name: "…", up: async (client) => {} }.
 */
export const migrations = [
  {
    version: 2,
    name: "Rich text and object rotation in scene JSON",
    up: async () => {},
  },
  {
    version: 3,
    name: "Comment mentions, subscriptions and personal notifications",
    up: async () => {},
  },
  {
    version: 4,
    name: "Private workshop notes and protected frame visibility",
    up: async () => {},
  },
];

const LOCK = 81726420;

export class SchemaTooNew extends Error {
  constructor(found, expected, foundApp) {
    super(
      `Die Datenbank wurde bereits von einer neueren WiBo-Version eingerichtet ` +
        `(Schema ${found}${foundApp ? `, WiBo ${foundApp}` : ""}). Diese Version ` +
        `(WiBo ${appVersion}, Schema ${expected}) startet nicht, damit neuere Daten und ` +
        `Rechte nicht falsch gelesen werden. Rückweg: das neuere Image weiter verwenden ` +
        `oder die Sicherung von vor dem Update in eine leere Datenbank zurückspielen ` +
        `(docs/OPERATIONS.md, „Update und Rückweg“).`,
    );
    this.found = found;
    this.expected = expected;
  }
}

/**
 * Brings the database to SCHEMA_VERSION under an advisory lock and records it.
 * Refuses to touch a database that a newer release already migrated.
 */
export async function migrateSchema(
  db,
  {
    schemaSql,
    version = SCHEMA_VERSION,
    steps = migrations,
    app = appVersion,
    now = Date.now,
  } = {},
) {
  const sql =
    schemaSql ??
    (await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
  const c = await db.connect();
  try {
    await c.query("SELECT pg_advisory_lock($1)", [LOCK]);
    const exists = (
      await c.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='schema_meta'",
      )
    ).rows.length;
    const current = exists
      ? (
          await c.query(
            "SELECT version,app_version FROM schema_meta WHERE id=1",
          )
        ).rows[0]
      : undefined;
    const found = current ? Number(current.version) : 0;
    if (found > version)
      throw new SchemaTooNew(found, version, current.app_version);
    await c.query("BEGIN");
    try {
      await c.query(sql);
      for (const step of steps)
        if (step.version > found && step.version <= version) await step.up(c);
      await c.query(
        "INSERT INTO schema_meta (id,version,app_version,updated) VALUES (1,$1,$2,$3) ON CONFLICT (id) DO UPDATE SET version=$1,app_version=$2,updated=$3",
        [version, app, now()],
      );
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    }
    return { from: found, to: version };
  } finally {
    await c.query("SELECT pg_advisory_unlock($1)", [LOCK]).catch(() => {});
    c.release();
  }
}

export async function readSchemaVersion(db) {
  try {
    const row = (
      await db.query(
        "SELECT version,app_version,updated FROM schema_meta WHERE id=1",
      )
    ).rows[0];
    return row
      ? {
          version: Number(row.version),
          appVersion: row.app_version,
          updated: Number(row.updated),
          expected: SCHEMA_VERSION,
        }
      : null;
  } catch {
    return null;
  }
}
