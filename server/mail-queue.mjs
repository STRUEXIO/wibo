import { uiText } from "../shared/i18n.mjs";
import { notificationMailAllowed } from "./notifications.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { secretBox } from "./settings.mjs";
import { recordAudit } from "./audit.mjs";

const day = 86400000,
  delays = [30000, 120000, 600000, 1800000];
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
const cursor = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine(
    (v) => /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n,
  );
const bodySchema = z
  .object({ subject: z.string().max(500), text: z.string().max(12000) })
  .strict();
const inputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("comment"),
      userId: z.string(),
      notificationId: z.uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("reset"),
      userId: z.string(),
      revision: z.number().int(),
      tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("backup"),
      userId: z.string(),
      incident: z.string().max(100),
      state: z.enum(["alert", "resolved"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("ops"),
      userId: z.string(),
      topic: z.enum(["disk"]),
      state: z.enum(["alert", "resolved"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("board"),
      actorId: z.string(),
      boardId: z.string(),
      tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
]);
const safe = (row) => ({
  id: String(row.id),
  kind: row.kind,
  recipient: row.recipient,
  actor: row.actor_name,
  status: row.status,
  created: Number(row.created),
  updated: Number(row.updated),
  expires: Number(row.expires),
  nextAttempt: Number(row.next_attempt),
  attempts: row.attempts,
  revision: row.revision,
  error: row.error,
});

export function createMailQueue(
  db,
  { mail, secret, origin, now = Date.now, autoStart = true },
) {
  const box = secretBox(secret, "mail"),
    domain = new URL(origin).hostname;
  let running,
    wakeRequested = false,
    stopped = false,
    interval;
  async function enqueue(
    connection,
    { kind, recipient, actor, subject, text, metadata, expires },
  ) {
    const data = bodySchema.parse({ subject, text });
    inputSchema.parse({ kind, ...metadata });
    z.email().max(254).parse(recipient);
    z.string().max(120).parse(actor);
    if (!Number.isSafeInteger(expires) || expires <= now())
      fail(uiText("Der Link ist bereits abgelaufen."));
    await connection.query(
      "SELECT id FROM mail_queue_guard WHERE id=1 FOR UPDATE",
    );
    const count = (
      await connection.query(
        "SELECT COUNT(*) AS count FROM mail_queue WHERE status IN ('queued','sending','failed') AND expires>$1",
        [now()],
      )
    ).rows[0].count;
    if (Number(count) >= 1000)
      fail(uiText("Der Mailausgang ist voll. Bitte später erneut versuchen."));
    const row = (
      await connection.query(
        "INSERT INTO mail_queue (kind,recipient,actor_name,payload,metadata,message_id,created,updated,expires,next_attempt) VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$7) RETURNING *",
        [
          kind,
          recipient,
          actor,
          box.seal(JSON.stringify(data)),
          JSON.stringify(metadata),
          `<${randomUUID()}@${domain}>`,
          now(),
          Math.min(expires, now() + day),
        ],
      )
    ).rows[0];
    return safe(row);
  }
  async function valid(row) {
    const meta = inputSchema.parse({ kind: row.kind, ...row.metadata });
    if (row.kind === "comment")
      return notificationMailAllowed(db, meta, row.recipient);
    if (row.kind === "reset") {
      const result = (
        await db.query(
          "SELECT r.token FROM password_resets r JOIN users u ON u.id=r.user_id WHERE r.token=$1 AND r.user_id=$2 AND r.user_revision=$3 AND r.expires>$4 AND u.revision=$3 AND u.disabled=false AND u.email=$5",
          [meta.tokenHash, meta.userId, meta.revision, now(), row.recipient],
        )
      ).rows;
      return !!result.length;
    }
    if (row.kind === "backup" || row.kind === "ops")
      // Only still-active administrators with the same address receive operations mail.
      return !!(
        await db.query(
          "SELECT id FROM users WHERE id=$1 AND email=$2 AND admin=true AND disabled=false",
          [meta.userId, row.recipient],
        )
      ).rows.length;
    return !!(
      await db.query(
        "SELECT i.id FROM invites i JOIN boards b ON b.id=i.board_id JOIN members m ON m.team_id=b.team_id JOIN users u ON u.id=m.user_id WHERE i.token=$1 AND i.board_id=$2 AND i.expires>$3 AND m.user_id=$4 AND m.role='owner' AND u.disabled=false",
        [meta.tokenHash, meta.boardId, now(), meta.actorId],
      )
    ).rows.length;
  }
  async function finish(row, status, error = "", next = 0) {
    const erase = ["sent", "expired", "cancelled"].includes(status);
    await db.query(
      "UPDATE mail_queue SET status=$1,error=$2,next_attempt=$3,updated=$4,revision=revision+1,lease_token='',lease_until=0,payload=$5 WHERE id=$6 AND status='sending' AND lease_token=$7",
      [
        status,
        error,
        next,
        now(),
        erase ? "" : row.payload,
        row.id,
        row.lease_token,
      ],
    );
  }
  async function pump() {
    const time = now();
    // Terminal entries contain no message body. Retention also covers stale failures.
    await db.query(
      "UPDATE mail_queue SET status='expired',payload='',error='expired',updated=$1,revision=revision+1 WHERE expires<=$1 AND (status IN ('queued','failed') OR (status='sending' AND lease_until<=$1))",
      [time],
    );
    await db.query(
      "DELETE FROM mail_queue WHERE created<$1 AND status<>'sending'",
      [time - 7 * day],
    );
    if (stopped || !(await mail.read()).smtp.enabled) return;
    const candidate = (
      await db.query(
        "SELECT id FROM mail_queue WHERE (status='queued' AND next_attempt<=$1) OR (status='sending' AND lease_until<=$1) ORDER BY id LIMIT 1",
        [time],
      )
    ).rows[0];
    if (!candidate || stopped) return;
    const lease = randomUUID();
    const row = (
      await db.query(
        "UPDATE mail_queue SET status='sending',lease_token=$1,lease_until=$2,attempts=attempts+1,revision=revision+1,updated=$3 WHERE id=$4 AND ((status='queued' AND next_attempt<=$3) OR (status='sending' AND lease_until<=$3)) RETURNING *",
        [lease, time + 120000, time, candidate.id],
      )
    ).rows[0];
    if (!row) return; // Another process claimed it first.
    if (row.attempts > 5) {
      await finish(row, "failed", "smtp");
      return;
    }
    if (Number(row.expires) <= now()) {
      await finish(row, "expired", "expired");
      return;
    }
    try {
      if (!(await valid(row))) {
        await finish(row, "cancelled", "invalid");
        return;
      }
      let data;
      try {
        data = bodySchema.parse(JSON.parse(box.open(row.payload)));
      } catch {
        await finish(row, "failed", "configuration");
        return;
      }
      await mail.send(row.recipient, data.subject, data.text, row.message_id);
      await finish(row, "sent");
    } catch (e) {
      const next = now() + (delays[row.attempts - 1] || 0);
      if (
        e.retryable !== false &&
        row.attempts < 5 &&
        next < Number(row.expires)
      )
        await finish(row, "queued", "temporary", next);
      else await finish(row, "failed", "smtp");
    }
  }
  function tick() {
    if (stopped) return Promise.resolve();
    if (running) return running;
    running = pump()
      .catch(() => {
        console.error("Mail queue processing failed");
      })
      .finally(() => {
        running = undefined;
        if (wakeRequested && !stopped) {
          wakeRequested = false;
          void tick();
        }
      });
    return running;
  }
  if (autoStart) {
    interval = setInterval(() => void tick(), 2000);
    interval.unref();
    void tick();
  }
  return {
    enqueue,
    tick,
    wake() {
      if (autoStart) {
        if (running) wakeRequested = true;
        else void tick();
      }
    },
    async close() {
      stopped = true;
      clearInterval(interval);
      await running;
    },
  };
}

export function registerMailQueue(
  app,
  { db, needUser, identity, mail, queue, mailLimit },
) {
  const filters = z
    .object({
      status: z
        .enum(["queued", "sending", "sent", "failed", "expired", "cancelled"])
        .optional(),
      before: cursor.optional(),
    })
    .strict();
  app.get("/api/admin/mail-queue", needUser, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await identity(req))?.admin)
      return res
        .status(403)
        .json({ error: uiText("Nur die Administration darf den Mailausgang lesen.") });
    const parsed = filters.safeParse(req.query);
    if (!parsed.success)
      return res.status(400).json({ error: uiText("Mailfilter prüfen.") });
    const input = parsed.data,
      params = [Date.now() - 7 * day],
      where = ["created >= $1"];
    if (input.status) {
      params.push(input.status);
      where.push(`status=$${params.length}`);
    }
    if (input.before) {
      params.push(input.before);
      where.push(`id<$${params.length}`);
    }
    const rows = (
      await db.query(
        `SELECT id,kind,recipient,actor_name,status,created,updated,expires,next_attempt,attempts,revision,error FROM mail_queue WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT 51`,
        params,
      )
    ).rows;
    const entries = rows.slice(0, 50).map(safe);
    res.json({
      entries,
      next: rows.length > 50 ? entries.at(-1).id : null,
      enabled: (await mail.read()).smtp.enabled,
    });
  });
  app.post(
    "/api/admin/mail-queue/:id/:action",
    needUser,
    mailLimit,
    async (req, res) => {
      const id = cursor.parse(req.params.id),
        action = z.enum(["retry", "cancel"]).parse(req.params.action),
        { revision } = z
          .object({ revision: z.number().int().nonnegative() })
          .strict()
          .parse(req.body);
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
        const actor = await identity(req, c);
        if (!actor?.admin)
          fail(uiText("Administrationszugriff nicht mehr verfügbar."), 403);
        const row = (
          await c.query("SELECT * FROM mail_queue WHERE id=$1 FOR UPDATE", [id])
        ).rows[0];
        if (!row) fail(uiText("Nachricht nicht gefunden."), 404);
        if (row.revision !== revision)
          fail(
            uiText("Der Versandstatus wurde inzwischen geändert. Bitte aktualisieren."),
            409,
          );
        if (
          action === "retry" &&
          (row.status !== "failed" ||
            Number(row.expires) <= Date.now() ||
            !row.payload)
        )
          fail(uiText("Diese Nachricht kann nicht erneut versucht werden."));
        if (action === "cancel" && !["queued", "failed"].includes(row.status))
          fail(uiText("Diese Nachricht kann nicht mehr abgebrochen werden."));
        await c.query(
          "UPDATE mail_queue SET status=$1,payload=$2,next_attempt=$3,attempts=$4,error='',updated=$3,revision=revision+1 WHERE id=$5",
          [
            action === "retry" ? "queued" : "cancelled",
            action === "retry" ? row.payload : "",
            Date.now(),
            action === "retry" ? 0 : row.attempts,
            id,
          ],
        );
        await recordAudit(c, {
          action: `mail.${action}`,
          actor,
          target: { id, name: uiText("Mailausgang") },
          fields: [],
        });
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      queue.wake();
      res.json({ ok: true });
    },
  );
}
