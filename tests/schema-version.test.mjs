import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
  migrateSchema,
  readSchemaVersion,
  SchemaTooNew,
  SCHEMA_VERSION,
} from "../server/schema-version.mjs";

const url = process.env.WIBO_TEST_DATABASE_URL;
let admin, db, schema;
before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_schema_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
});
after(async () => {
  if (!url) return;
  await db.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
});

test(
  "baseline schema is installed once and recorded",
  { skip: !url },
  async () => {
    assert.deepEqual(await migrateSchema(db, { app: "test" }), {
      from: 0,
      to: SCHEMA_VERSION,
    });
    assert.deepEqual(await migrateSchema(db, { app: "test" }), {
      from: SCHEMA_VERSION,
      to: SCHEMA_VERSION,
    });
    const status = await readSchemaVersion(db);
    assert.equal(status.version, SCHEMA_VERSION);
    assert.equal(status.appVersion, "test");
    assert.ok((await db.query("SELECT 1 FROM users LIMIT 1")).rows);
  },
);

test(
  "versioned steps run exactly once, also under concurrent starts",
  { skip: !url },
  async () => {
    let runs = 0;
    const steps = [
      {
        version: SCHEMA_VERSION + 1,
        name: "probe",
        up: async (c) => {
          runs++;
          await c.query("CREATE TABLE probe_step (id integer)");
        },
      },
    ];
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        migrateSchema(db, { version: SCHEMA_VERSION + 1, steps, app: "next" }),
      ),
    );
    assert.equal(runs, 1);
    assert.equal(results.filter((r) => r.from === SCHEMA_VERSION).length, 1);
    assert.equal((await readSchemaVersion(db)).version, SCHEMA_VERSION + 1);
  },
);

test(
  "an older release refuses a database migrated by a newer one",
  { skip: !url },
  async () => {
    await assert.rejects(
      migrateSchema(db, {
        version: SCHEMA_VERSION,
        schemaSql: "CREATE TABLE must_not_exist (id integer)",
        app: "0.0.1",
      }),
      (error) =>
        error instanceof SchemaTooNew &&
        error.message.includes(
          `neueren WiBo-Version eingerichtet (Schema ${SCHEMA_VERSION + 1}, WiBo next)`,
        ) &&
        /Rückweg/.test(error.message),
    );
    const created = await db.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='must_not_exist'",
    );
    assert.equal(created.rows.length, 0);
    assert.equal((await readSchemaVersion(db)).appVersion, "next");
  },
);

test(
  "a failing step leaves the database and version unchanged",
  { skip: !url },
  async () => {
    await assert.rejects(
      migrateSchema(db, {
        version: SCHEMA_VERSION + 2,
        steps: [
          {
            version: SCHEMA_VERSION + 2,
            up: async (c) => {
              await c.query("CREATE TABLE half_done (id integer)");
              throw Error("Schritt fehlgeschlagen");
            },
          },
        ],
      }),
      /Schritt fehlgeschlagen/,
    );
    assert.equal((await readSchemaVersion(db)).version, SCHEMA_VERSION + 1);
    const half = await db.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='half_done'",
    );
    assert.equal(half.rows.length, 0);
  },
);
