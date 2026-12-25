import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import pg from "pg";
import { newDb } from "pg-mem";
import { createApp } from "../server/app.mjs";
import { createMailQueue } from "../server/mail-queue.mjs";
let db,
  adminDb,
  schema,
  runtime,
  base,
  ownerId,
  boardId,
  tokenHash,
  token,
  queue;
const owner = {},
  member = {},
  sent = [],
  origin = "http://localhost:5173",
  secret = "queue-local-test-key";
let clock = Date.now(),
  enabled = true,
  sender;
const mail = {
  read: async () => ({ smtp: { enabled } }),
  send: (...args) => sender(...args),
};
const makeQueue = (options = {}) =>
  createMailQueue(db, {
    mail,
    secret,
    origin,
    now: () => clock,
    autoStart: false,
    ...options,
  });
const hash = (value) => createHash("sha256").update(value).digest("hex");
async function request(client, path, method = "GET", body) {
  const response = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      cookie: client.cookie || "",
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.headers.get("set-cookie"))
    client.cookie = response.headers.get("set-cookie").split(";")[0];
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = raw;
  }
  return { status: response.status, data };
}
async function row(id) {
  return (await db.query("SELECT * FROM mail_queue WHERE id=$1", [id])).rows[0];
}
async function job(kind = "board", overrides = {}) {
  const expires = clock + 3600000;
  let metadata = { actorId: ownerId, boardId, tokenHash };
  if (kind === "reset") {
    const reset = hash(randomBytes(32).toString("hex"));
    const user = (
      await db.query("SELECT revision FROM users WHERE id=$1", [ownerId])
    ).rows[0];
    await db.query(
      "INSERT INTO password_resets (token,user_id,user_revision,expires) VALUES ($1,$2,$3,$4)",
      [reset, ownerId, user.revision, expires],
    );
    metadata = { userId: ownerId, revision: user.revision, tokenHash: reset };
  }
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await queue.enqueue(c, {
      kind,
      recipient: kind === "reset" ? "owner@queue.local" : "guest@queue.local",
      actor: "Owner",
      subject: "Private board subject",
      text: "Private link #guest=" + token,
      expires,
      metadata,
      ...overrides,
    });
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function clear() {
  await db.query("DELETE FROM mail_queue");
  enabled = true;
  clock = Date.now();
  sender = async (...args) => {
    sent.push(args);
  };
  sent.length = 0;
}
before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_mailqueue_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${schema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
  } else {
    const memory = newDb();
    memory.public.interceptQueries((sql) =>
      sql.startsWith("LOCK TABLE") ? [] : null,
    );
    db = new (memory.adapters.createPg().Pool)();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: secret });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  base = "http://127.0.0.1:" + runtime.server.address().port;
  const setup = await request(owner, "/setup", "POST", {
    name: "Owner",
    email: "owner@queue.local",
    password: "queue-local-password",
    key: secret,
  });
  assert.equal(setup.status, 200);
  ownerId = setup.data.id;
  await request(owner, "/users", "POST", {
    name: "Member",
    email: "member@queue.local",
    password: "queue-local-password",
  });
  await request(member, "/login", "POST", {
    email: "member@queue.local",
    password: "queue-local-password",
  });
  const team = (await request(owner, "/teams")).data[0].id;
  boardId = (
    await request(owner, `/teams/${team}/boards`, "POST", {
      title: "Private board",
    })
  ).data.id;
  token = (
    await request(owner, `/boards/${boardId}/invites`, "POST", {
      role: "viewer",
    })
  ).data.token;
  tokenHash = hash(token);
  queue = makeQueue();
});
after(async () => {
  await queue?.close();
  await runtime?.close();
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

test("queued bodies are encrypted and admin output omits links, metadata and message bodies", async () => {
  await clear();
  const queued = await job();
  const stored = await row(queued.id);
  assert.ok(stored.payload && !stored.payload.includes(token));
  assert.ok(!stored.payload.includes("Private"));
  assert.equal((await request({}, "/admin/mail-queue")).status, 401);
  assert.equal((await request(member, "/admin/mail-queue")).status, 403);
  const output = await request(owner, "/admin/mail-queue");
  assert.equal(output.status, 200);
  assert.equal(output.data.entries[0].recipient, "guest@queue.local");
  for (const value of [
    token,
    tokenHash,
    stored.payload,
    "Private board subject",
  ])
    assert.ok(!JSON.stringify(output).includes(value));
  assert.equal(output.data.entries[0].metadata, undefined);
  assert.equal(
    (await request(owner, "/admin/mail-queue?before=bad")).status,
    400,
  );
});
test("a new worker delivers a persisted job and erases its encrypted body", async () => {
  await clear();
  const queued = await job();
  const replacement = makeQueue();
  try {
    await replacement.tick();
  } finally {
    await replacement.close();
  }
  const stored = await row(queued.id);
  assert.equal(stored.status, "sent");
  assert.equal(stored.payload, "");
  assert.equal(stored.attempts, 1);
  assert.equal(sent.length, 1);
  assert.ok(sent[0][2].includes(token));
  assert.match(sent[0][3], /^<.+@localhost>$/);
});
test("temporary SMTP failure waits before retry and keeps the same message identifier", async () => {
  await clear();
  const queued = await job();
  sender = async (...args) => {
    sent.push(args);
    if (sent.length === 1) throw new Error("private network details");
  };
  await queue.tick();
  const waiting = await row(queued.id);
  assert.equal(waiting.status, "queued");
  assert.equal(waiting.error, "temporary");
  assert.equal(waiting.attempts, 1);
  assert.equal(Number(waiting.next_attempt), clock + 30000);
  await queue.tick();
  assert.equal(sent.length, 1);
  clock += 30000;
  await queue.tick();
  assert.equal((await row(queued.id)).status, "sent");
  assert.equal(sent[0][3], sent[1][3]);
});
test("permanent failures require explicit admin retry with revision protection and audit", async () => {
  await clear();
  const queued = await job();
  sender = async () => {
    throw Object.assign(new Error("private auth details"), {
      retryable: false,
    });
  };
  await queue.tick();
  const failed = await row(queued.id);
  assert.equal(failed.status, "failed");
  assert.equal(
    (
      await request(member, `/admin/mail-queue/${queued.id}/retry`, "POST", {
        revision: failed.revision,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(owner, `/admin/mail-queue/${queued.id}/retry`, "POST", {
        revision: 0,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(owner, `/admin/mail-queue/${queued.id}/retry`, "POST", {
        revision: failed.revision,
      })
    ).status,
    200,
  );
  sender = async (...args) => {
    sent.push(args);
  };
  clock = Number((await row(queued.id)).next_attempt);
  await queue.tick();
  assert.equal((await row(queued.id)).status, "sent");
  const audit = (await request(owner, "/admin/audit?action=mail.retry")).data
    .entries;
  assert.equal(audit.length, 1);
  assert.ok(!JSON.stringify(audit).includes("guest@queue.local"));
});
test("admin cancellation clears pending bodies and never recalls an already sent message", async () => {
  await clear();
  const queued = await job();
  assert.equal(
    (
      await request(owner, `/admin/mail-queue/${queued.id}/cancel`, "POST", {
        revision: queued.revision,
      })
    ).status,
    200,
  );
  await queue.tick();
  const cancelled = await row(queued.id);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.payload, "");
  assert.equal(sent.length, 0);
  assert.equal(
    (
      await request(owner, `/admin/mail-queue/${queued.id}/retry`, "POST", {
        revision: cancelled.revision,
      })
    ).status,
    422,
  );
  const next = await job();
  await queue.tick();
  const delivered = await row(next.id);
  assert.equal(
    (
      await request(owner, `/admin/mail-queue/${next.id}/cancel`, "POST", {
        revision: delivered.revision,
      })
    ).status,
    422,
  );
});
test("disabled SMTP pauses jobs and expiry erases pending or abandoned sending bodies", async () => {
  await clear();
  const queued = await job();
  enabled = false;
  await queue.tick();
  assert.equal((await row(queued.id)).status, "queued");
  assert.equal(sent.length, 0);
  await db.query(
    "UPDATE mail_queue SET status='sending',lease_until=$1 WHERE id=$2",
    [clock - 1, queued.id],
  );
  clock += 3600001;
  await queue.tick();
  assert.equal((await row(queued.id)).status, "expired");
  assert.equal((await row(queued.id)).payload, "");
});
test("revoked guest links and lost owner rights cancel queued invitations", async () => {
  await clear();
  const invalid = await job("board", {
    metadata: { actorId: ownerId, boardId, tokenHash: "0".repeat(64) },
  });
  await queue.tick();
  assert.equal((await row(invalid.id)).status, "cancelled");
  const inactive = await job();
  await db.query("UPDATE users SET disabled=true WHERE id=$1", [ownerId]);
  try {
    await queue.tick();
    assert.equal((await row(inactive.id)).status, "cancelled");
  } finally {
    await db.query("UPDATE users SET disabled=false WHERE id=$1", [ownerId]);
  }
  assert.equal(sent.length, 0);
});
test("consumed or account-revised reset links are cancelled before SMTP", async () => {
  await clear();
  const consumed = await job("reset");
  const data = await row(consumed.id);
  await db.query("DELETE FROM password_resets WHERE token=$1", [
    data.metadata.tokenHash,
  ]);
  await queue.tick();
  assert.equal((await row(consumed.id)).status, "cancelled");
  const revised = await job("reset");
  await db.query("UPDATE users SET revision=revision+1 WHERE id=$1", [ownerId]);
  await queue.tick();
  assert.equal((await row(revised.id)).status, "cancelled");
  assert.equal(sent.length, 0);
});
test("concurrent workers claim a pending job only once", async () => {
  await clear();
  const queued = await job();
  const other = makeQueue();
  try {
    await Promise.all([queue.tick(), other.tick()]);
  } finally {
    await other.close();
  }
  assert.equal(sent.length, 1);
  assert.equal((await row(queued.id)).status, "sent");
});
test("an expired processing lease is recovered after a crash", async () => {
  await clear();
  const queued = await job();
  await db.query(
    "UPDATE mail_queue SET status='sending',attempts=1,lease_token='dead-worker',lease_until=$1 WHERE id=$2",
    [clock - 1, queued.id],
  );
  await queue.tick();
  const stored = await row(queued.id);
  assert.equal(stored.status, "sent");
  assert.equal(stored.attempts, 2);
  assert.equal(stored.lease_token, "");
});
test("wrong encryption key fails closed without exposing or sending a link", async () => {
  await clear();
  const queued = await job();
  const wrong = makeQueue({ secret: "wrong-instance-key" });
  try {
    await wrong.tick();
  } finally {
    await wrong.close();
  }
  assert.equal((await row(queued.id)).status, "failed");
  assert.equal((await row(queued.id)).error, "configuration");
  assert.equal(sent.length, 0);
});
test("a late result cannot overwrite the lease or result of a replacement worker", async () => {
  await clear();
  const queued = await job();
  const other = makeQueue();
  let startFirst, startSecond, finishFirst, finishSecond;
  const firstStarted = new Promise((r) => {
      startFirst = r;
    }),
    secondStarted = new Promise((r) => {
      startSecond = r;
    });
  const firstGate = new Promise((r) => {
      finishFirst = r;
    }),
    secondGate = new Promise((r) => {
      finishSecond = r;
    });
  sender = async (...args) => {
    sent.push(args);
    if (sent.length === 1) {
      startFirst();
      await firstGate;
    } else {
      startSecond();
      await secondGate;
    }
  };
  let first, second;
  try {
    first = queue.tick();
    await firstStarted;
    clock += 120001;
    second = other.tick();
    await secondStarted;
    const replacement = await row(queued.id);
    finishFirst();
    await first;
    assert.equal((await row(queued.id)).status, "sending");
    assert.equal((await row(queued.id)).lease_token, replacement.lease_token);
    finishSecond();
    await second;
    assert.equal((await row(queued.id)).status, "sent");
    assert.equal(sent[0][3], sent[1][3]);
  } finally {
    finishFirst();
    finishSecond();
    await first;
    await second;
    await other.close();
  }
});
test("outbox pagination and status filters exclude other states without duplicate rows", async () => {
  await clear();
  for (let n = 0; n < 52; n++) await job();
  const first = (await request(owner, "/admin/mail-queue?status=queued")).data;
  assert.equal(first.entries.length, 50);
  assert.ok(first.next);
  const second = (
    await request(owner, "/admin/mail-queue?status=queued&before=" + first.next)
  ).data;
  assert.equal(second.entries.length, 2);
  assert.equal(second.next, null);
  assert.equal(
    new Set([...first.entries, ...second.entries].map((e) => e.id)).size,
    52,
  );
  assert.equal(
    (await request(owner, "/admin/mail-queue?status=sent")).data.entries.length,
    0,
  );
});
test("five failed attempts stop automatic delivery and old history is removed", async () => {
  await clear();
  const queued = await job();
  sender = async () => {
    throw new Error("offline");
  };
  for (let n = 0; n < 5; n++) {
    await queue.tick();
    const stored = await row(queued.id);
    if (stored.status === "queued") clock = Number(stored.next_attempt);
  }
  assert.equal((await row(queued.id)).status, "failed");
  assert.equal((await row(queued.id)).attempts, 5);
  clock += 8 * 86400000;
  await queue.tick();
  assert.equal(await row(queued.id), undefined);
});
test(
  "queue capacity rejects the whole reset transaction instead of leaving an unusable token",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    await clear();
    await db.query(
      "INSERT INTO mail_queue (kind,recipient,actor_name,payload,metadata,message_id,status,created,updated,expires,next_attempt) SELECT 'board','capacity@queue.local','Test','encrypted','{}'::jsonb,'test','failed',$1,$1,$2,$1 FROM generate_series(1,1000)",
      [clock, clock + 3600000],
    );
    const c = await db.connect(),
      digest = hash("capacity-reset-test");
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO password_resets (token,user_id,user_revision,expires) VALUES ($1,$2,0,$3)",
        [digest, ownerId, clock + 100000],
      );
      await assert.rejects(
        queue.enqueue(c, {
          kind: "reset",
          recipient: "owner@queue.local",
          actor: "Test",
          subject: "Test",
          text: "Test",
          metadata: { userId: ownerId, revision: 0, tokenHash: digest },
          expires: clock + 100000,
        }),
        /Mailausgang ist voll/,
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
    assert.equal(
      (
        await db.query("SELECT token FROM password_resets WHERE token=$1", [
          digest,
        ])
      ).rows.length,
      0,
    );
  },
);
