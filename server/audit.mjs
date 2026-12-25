import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import {
  auditActions,
  auditFields,
  auditRetentionDays,
} from "../shared/audit.mjs";

// Only allow field names and explicitly scoped guest metadata, never raw request bodies or credentials.
const guestState = z
  .object({
    label: z.string().max(100),
    role: z.enum(["viewer", "commenter", "editor"]),
    expires: z.number().int().min(0).max(8640000000000000),
  })
  .strict();
const guestDetails = z
  .object({
    teamId: z.string().min(1).max(100),
    teamName: z.string().max(120),
    boardId: z.string().min(1).max(100),
    boardTitle: z.string().max(120),
    before: guestState.optional(),
    after: guestState.optional(),
  })
  .strict();
const eventInput = z
  .object({
    action: z.enum(Object.keys(auditActions)),
    actor: z.object({ id: z.string().max(100), name: z.string().max(120) }),
    target: z.object({ id: z.string().max(100), name: z.string().max(120) }),
    fields: z.array(z.enum(Object.keys(auditFields))).max(16),
    guest: guestDetails.optional(),
  })
  .strict()
  .refine((event) => !event.guest || event.action.startsWith("guest."));
export async function recordAudit(connection, event) {
  const { action, actor, target, fields, guest } = eventInput.parse(event);
  await connection.query(
    "INSERT INTO audit_events (created,action,actor_id,actor_name,target_id,target_name,fields,guest_details) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      Date.now(),
      action,
      actor.id,
      actor.name,
      target.id,
      target.name,
      JSON.stringify([...new Set(fields)]),
      guest ? JSON.stringify(guest) : null,
    ],
  );
}
export function pruneAudit(db, now = Date.now()) {
  return db.query("DELETE FROM audit_events WHERE created<$1", [
    now - auditRetentionDays * 86400000,
  ]);
}
const queryInput = z
  .object({
    action: z.enum(Object.keys(auditActions)).optional(),
    q: z.string().trim().max(120).optional(),
    target: z.string().trim().min(1).max(100).optional(),
    from: z.coerce.number().int().min(0).max(8640000000000000).optional(),
    to: z.coerce.number().int().min(0).max(8640000000000000).optional(),
    before: z
      .string()
      .regex(/^[1-9][0-9]{0,18}$/)
      .refine(
        (v) =>
          /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n,
      )
      .optional(),
  })
  .strict()
  .refine((v) => v.from === undefined || v.to === undefined || v.from < v.to);

export function registerAudit(app, { db, needUser, identity }) {
  let pending,
    stopped = false;
  const clean = () => {
    if (stopped || pending) return;
    pending = pruneAudit(db)
      .catch(() => {
        console.error("Audit retention cleanup failed");
      })
      .finally(() => {
        pending = undefined;
      });
  };
  clean();
  const interval = setInterval(clean, 60 * 60 * 1000);
  interval.unref();
  app.get("/api/admin/audit", needUser, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await identity(req))?.admin)
      return res.status(403).json({
        error: uiText("Nur die Administration darf das Aktivitätsprotokoll lesen."),
      });
    const parsed = queryInput.safeParse(req.query);
    if (!parsed.success)
      return res.status(400).json({
        error:
          uiText("Protokollfilter prüfen: gültigen Zeitraum, Ereignis und Suchtext wählen."),
      });
    const input = parsed.data;
    const values = [Date.now() - auditRetentionDays * 86400000];
    const where = ["created >= $1"];
    const condition = (sql, value) => {
      values.push(value);
      where.push(sql.replace("?", "$" + values.length));
    };
    if (input.action) condition("action = ?", input.action);
    if (input.target) condition("target_id = ?", input.target);
    if (input.before) condition("id < ?", input.before);
    if (input.from !== undefined) condition("created >= ?", input.from);
    if (input.to !== undefined) condition("created < ?", input.to);
    if (input.q) {
      values.push("%" + input.q.toLowerCase().replace(/[\\%_]/g, "\\$&") + "%");
      where.push(
        `(LOWER(actor_name) LIKE $${values.length} OR LOWER(target_name) LIKE $${values.length} OR LOWER(COALESCE(guest_details->>'boardTitle','')) LIKE $${values.length} OR LOWER(COALESCE(guest_details->>'teamName','')) LIKE $${values.length})`,
      );
    }
    const rows = (
      await db.query(
        `SELECT id,created,action,actor_id,actor_name,target_id,target_name,fields,guest_details FROM audit_events WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT 51`,
        values,
      )
    ).rows;
    const entries = rows.slice(0, 50).map((row) => ({
      ...row,
      id: String(row.id),
      created: Number(row.created),
    }));
    res.json({
      entries,
      next: rows.length > 50 ? entries.at(-1).id : null,
      retentionDays: auditRetentionDays,
    });
  });
  return {
    async stop() {
      stopped = true;
      clearInterval(interval);
      await pending;
    },
  };
}
