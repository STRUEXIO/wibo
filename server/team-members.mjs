import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
const revision = z.string().min(1).max(100);
const role = z.enum(["owner", "editor", "commenter", "viewer"]);
const fail = (message, status = 422, conflictId) => {
  throw Object.assign(new Error(message), { status, conflictId });
};

// Call under account_guard, shared with account deactivation and membership writes.
export async function keepActiveOwners(c, userId, teamId) {
  const owned = (
    await c.query(
      "SELECT team_id FROM members WHERE user_id=$1 AND role='owner'",
      [userId],
    )
  ).rows;
  for (const m of owned) {
    if (teamId && m.team_id !== teamId) continue;
    const owners = (
      await c.query(
        "SELECT u.id FROM members m JOIN users u ON u.id=m.user_id WHERE m.team_id=$1 AND m.role='owner' AND u.disabled=false",
        [m.team_id],
      )
    ).rows;
    if (!owners.some((u) => u.id !== userId))
      fail(
        uiText("Mindestens ein aktiver Besitzer muss im Team bleiben. Bitte zuerst ein weiteres aktives Mitglied zum Besitzer ernennen."),
      );
  }
}

export function registerTeamMembers(
  app,
  { db, needUser, identity, teamRole, refreshMember },
) {
  app.get("/api/teams/:id/members", needUser, async (req, res) => {
    if (!(await teamRole(req, req.params.id)))
      return res.status(403).json({ error: uiText("Kein Zugriff auf dieses Team.") });
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await db.query(
          "SELECT u.id,u.name,u.email,u.disabled,m.role,m.revision FROM users u JOIN members m ON m.user_id=u.id WHERE m.team_id=$1 ORDER BY u.name,u.id",
          [req.params.id],
        )
      ).rows,
    );
  });
  async function write(req, fn) {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req);
      if (!actor) fail(uiText("Bitte erneut anmelden."), 401);
      const own = (
        await c.query(
          "SELECT role FROM members WHERE team_id=$1 AND user_id=$2",
          [req.params.id, actor.id],
        )
      ).rows[0];
      if (!own) fail(uiText("Kein Zugriff auf dieses Team."), 403);
      const result = await fn(c, actor, own.role);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  app.post("/api/teams/:id/members", needUser, async (req, res) => {
    const input = z
      .object({
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        role: z.enum(["editor", "commenter", "viewer"]),
      })
      .strict()
      .parse(req.body);
    await write(req, async (c, actor, ownRole) => {
      if (ownRole !== "owner")
        fail(uiText("Nur Besitzer können Mitglieder hinzufügen."), 403);
      const user = (
        await c.query(
          "SELECT id FROM users WHERE email=$1 AND disabled=false",
          [input.email],
        )
      ).rows[0];
      if (!user)
        fail(
          uiText("Ein aktives Konto muss in der Benutzerverwaltung vorhanden sein."),
          404,
        );
      const existing = (
        await c.query(
          "SELECT user_id FROM members WHERE team_id=$1 AND user_id=$2",
          [req.params.id, user.id],
        )
      ).rows[0];
      if (existing)
        fail(
          uiText("Dieses Konto ist bereits Mitglied. Seine Rolle kann unter „Rolle ändern“ angepasst werden."),
          409,
        );
      await c.query(
        "INSERT INTO members (team_id,user_id,role,revision) VALUES ($1,$2,$3,$4)",
        [req.params.id, user.id, input.role, randomUUID()],
      );
    });
    res.json({ ok: true });
  });
  async function change(req, res, remove) {
    const input = (
      remove ? z.object({ revision }) : z.object({ revision, role })
    )
      .strict()
      .parse(req.body);
    await write(req, async (c, actor, ownRole) => {
      if (ownRole !== "owner" && !(remove && actor.id === req.params.user))
        fail(uiText("Nur Besitzer können andere Mitgliedschaften verwalten."), 403);
      const member = (
        await c.query(
          "SELECT m.role,m.revision,u.disabled FROM members m JOIN users u ON u.id=m.user_id WHERE m.team_id=$1 AND m.user_id=$2",
          [req.params.id, req.params.user],
        )
      ).rows[0];
      if (!member) fail(uiText("Mitgliedschaft nicht gefunden."), 404);
      if (member.revision !== input.revision)
        fail(
          uiText("Die Mitgliedschaft wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          409,
          req.params.user,
        );
      if (!remove && input.role === "owner" && member.disabled)
        fail(uiText("Ein deaktiviertes Konto kann nicht zum Besitzer ernannt werden."));
      if (member.role === "owner" && (remove || input.role !== "owner"))
        await keepActiveOwners(c, req.params.user, req.params.id);
      if (remove) {
        await c.query(
          "DELETE FROM board_permissions WHERE user_id=$1 AND board_id IN (SELECT id FROM boards WHERE team_id=$2)",
          [req.params.user, req.params.id],
        );
        await c.query("DELETE FROM members WHERE team_id=$1 AND user_id=$2", [
          req.params.id,
          req.params.user,
        ]);
      } else if (member.role !== input.role)
        await c.query(
          "UPDATE members SET role=$1,revision=$2 WHERE team_id=$3 AND user_id=$4",
          [input.role, randomUUID(), req.params.id, req.params.user],
        );
    });
    await refreshMember(req.params.id, req.params.user);
    res.json({ ok: true });
  }
  app.put("/api/teams/:id/members/:user", needUser, (req, res) =>
    change(req, res, false),
  );
  app.delete("/api/teams/:id/members/:user", needUser, (req, res) =>
    change(req, res, true),
  );
}
