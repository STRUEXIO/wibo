import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import {
  guestStatusLabels,
  guestExpiryWindows,
} from "../shared/invite-status.mjs";
const queryInput = z
  .object({
    q: z.string().trim().max(120).optional(),
    status: z.enum(Object.keys(guestStatusLabels)).default("active"),
    sort: z.enum(["newest", "expiry"]).default("newest"),
    role: z.enum(["all", "viewer", "commenter", "editor"]).default("all"),
    teamId: z.string().min(1).max(100).optional(),
    boardId: z.string().min(1).max(100).optional(),
    before: z.coerce.number().int().min(0).max(8640000000000000).optional(),
    beforeId: z.string().min(1).max(100).optional(),
  })
  .strict()
  .refine((v) => (v.before === undefined) === (v.beforeId === undefined));
export function registerAdminInvites(
  app,
  {
    db,
    needUser,
    identity,
    revokeLink,
    updateExpiry,
    updateAccess,
    updateName,
    readLink,
    revokeExpired,
  },
) {
  async function admin(c, req) {
    const actor = await identity(req, c);
    if (!actor)
      throw Object.assign(new Error(uiText("Bitte erneut anmelden.")), { status: 401 });
    if (!actor.admin)
      throw Object.assign(
        new Error(
          uiText("Nur die Administration darf Gastlinks aller Teams verwalten."),
        ),
        { status: 403 },
      );
    return actor;
  }
  app.get("/api/admin/invites", needUser, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await admin(db, req);
    const parsed = queryInput.safeParse(req.query);
    if (!parsed.success)
      return res.status(400).json({
        error: uiText("Bitte Suche, Status, Gastzugriff und Sortierung prüfen."),
      });
    const input = parsed.data,
      now = Date.now(),
      values = [],
      where = ["1=1"];
    for (const word of (input.q || "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)) {
      values.push("%" + word.replace(/[\\%_]/g, "\\$&") + "%");
      const param = "$" + values.length;
      where.push(
        `(LOWER(i.label) LIKE ${param} OR LOWER(b.title) LIKE ${param} OR LOWER(t.name) LIKE ${param} OR LOWER(i.created_by_name) LIKE ${param})`,
      );
    }
    if (input.role !== "all") {
      values.push(input.role);
      where.push(`i.role=$${values.length}`);
    }
    if (input.teamId) {
      values.push(input.teamId);
      where.push(`t.id=$${values.length}`);
    }
    if (input.boardId) {
      values.push(input.boardId);
      where.push(`b.id=$${values.length}`);
    }
    const joins =
      "FROM invites i JOIN boards b ON b.id=i.board_id JOIN teams t ON t.id=b.team_id";
    values.push(now);
    const time = "$" + values.length;
    const [active, expired] = await Promise.all([
      db.query(
        `SELECT COUNT(*) AS n ${joins} WHERE ${where.join(" AND ")} AND i.expires>${time}`,
        values,
      ),
      db.query(
        `SELECT COUNT(*) AS n ${joins} WHERE ${where.join(" AND ")} AND i.expires<=${time}`,
        values,
      ),
    ]);
    if (input.status !== "all")
      where.push(`i.expires${input.status === "expired" ? "<=" : ">"}${time}`);
    else values.pop();
    const days = guestExpiryWindows[input.status];
    if (days) {
      values.push(now + days * 86400000);
      where.push(`i.expires<=$${values.length}`);
    }
    // Column/direction come exclusively from validated enum choices. The cursor
    // contains the sort value and id, so equal timestamps remain deterministic.
    const column = input.sort === "expiry" ? "i.expires" : "i.created";
    const comparison = input.sort === "expiry" ? ">" : "<";
    const direction = input.sort === "expiry" ? "ASC" : "DESC";
    if (input.before !== undefined) {
      values.push(input.before, input.beforeId);
      where.push(
        `(${column}${comparison}$${values.length - 1} OR (${column}=$${values.length - 1} AND i.id${comparison}$${values.length}))`,
      );
    }
    const rows = (
      await db.query(
        `SELECT i.id,i.label,i.role,i.created,i.expires,i.revision,i.created_by_name,b.id AS board_id,b.title AS board_title,t.id AS team_id,t.name AS team_name ${joins} WHERE ${where.join(" AND ")} ORDER BY ${column} ${direction},i.id ${direction} LIMIT 51`,
        values,
      )
    ).rows;
    const entries = rows.slice(0, 50).map((row) => ({
      id: row.id,
      label: row.label,
      role: row.role,
      created: Number(row.created),
      expires: Number(row.expires),
      revision: row.revision,
      createdBy: row.created_by_name,
      boardId: row.board_id,
      boardTitle: row.board_title,
      teamId: row.team_id,
      teamName: row.team_name,
    }));
    const last = entries.at(-1);
    res.json({
      entries,
      next:
        rows.length > 50
          ? { created: last.created, expires: last.expires, id: last.id }
          : null,
      counts: {
        active: Number(active.rows[0].n),
        expired: Number(expired.rows[0].n),
      },
      now,
    });
  });
  app.post("/api/admin/invites/revoke-expired", needUser, (req, res) =>
    revokeExpired(req, res, admin),
  );
  app.get("/api/admin/boards/:id/invites/:invite", needUser, (req, res) =>
    readLink(req, res, admin),
  );
  app.patch(
    "/api/admin/boards/:id/invites/:invite/name",
    needUser,
    (req, res) => updateName(req, res, admin),
  );
  app.delete("/api/admin/boards/:id/invites/:invite", needUser, (req, res) =>
    revokeLink(req, res, admin),
  );
  app.patch(
    "/api/admin/boards/:id/invites/:invite/expiry",
    needUser,
    (req, res) => updateExpiry(req, res, admin),
  );
  app.patch(
    "/api/admin/boards/:id/invites/:invite/access",
    needUser,
    (req, res) => updateAccess(req, res, admin),
  );
}
