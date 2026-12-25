import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  effectiveBoardRole,
  boardCapabilities,
} from "../shared/permissions.mjs";
const fail = (message, status = 403) => {
  throw Object.assign(new Error(message), { status });
};
export function boardPermissions({ db, identity, teamRole, refreshMember }) {
  async function memberAccess(req, boardId, teamId, connection = db) {
    const inherited = await teamRole(req, teamId, connection);
    if (!inherited || inherited === "owner")
      return { role: inherited, capabilities: boardCapabilities(inherited) };
    const override = (
      await connection.query(
        "SELECT role,capabilities FROM board_permissions WHERE board_id=$1 AND user_id=$2",
        [boardId, req.user.id],
      )
    ).rows[0];
    const role = effectiveBoardRole(inherited, override?.role);
    return {
      role,
      capabilities: boardCapabilities(
        role,
        override?.role ? override.capabilities : null,
      ),
    };
  }
  async function memberRole(...args) {
    return (await memberAccess(...args)).role;
  }
  async function memberCapability(req, boardId, teamId, key, connection = db) {
    return (
      (await memberAccess(req, boardId, teamId, connection)).capabilities[
        key
      ] === true
    );
  }
  async function owner(req, c) {
    req.user = await identity(req, c);
    const board = (
      await c.query("SELECT id,team_id FROM boards WHERE id=$1", [
        req.params.id,
      ])
    ).rows[0];
    if (!board || (await teamRole(req, board.team_id, c)) !== "owner")
      fail(uiText("Nur Team-Besitzer dürfen Boardrechte verwalten."));
    return board;
  }
  async function members(c, board) {
    return (
      await c.query(
        "SELECT u.id,u.name,u.email,u.disabled,m.role AS team_role,m.revision AS member_revision,p.role AS override_role,p.revision,p.capabilities AS custom_capabilities FROM members m JOIN users u ON u.id=m.user_id LEFT JOIN board_permissions p ON p.user_id=m.user_id AND p.board_id=$1 WHERE m.team_id=$2 ORDER BY u.name,u.id",
        [board.id, board.team_id],
      )
    ).rows.map((row) => ({
      ...row,
      effective_role: effectiveBoardRole(row.team_role, row.override_role),
      capabilities: boardCapabilities(
        effectiveBoardRole(row.team_role, row.override_role),
        row.override_role ? row.custom_capabilities : null,
      ),
    }));
  }
  function register(app, needUser) {
    app.get("/api/boards/:id/permissions", needUser, async (req, res) => {
      const board = await owner(req, db);
      res.setHeader("Cache-Control", "no-store");
      res.json(await members(db, board));
    });
    app.put("/api/boards/:id/permissions/:user", needUser, async (req, res) => {
      const input = z
        .object({
          role: z.enum(["viewer", "commenter", "editor", "none"]).nullable(),
          revision: z.string().nullable(),
          memberRevision: z.string(),
          capabilities: z
            .object({
              content: z.boolean(),
              comments: z.boolean(),
              files: z.boolean(),
              workshop: z.boolean(),
            })
            .strict()
            .nullable()
            .optional(),
        })
        .strict()
        .parse(req.body);
      if (input.capabilities && (!input.role || input.role === "none"))
        return res
          .status(400)
          .json({ error: uiText("Einzelrechte benötigen eine aktive Boardrolle.") });
      const c = await db.connect();
      let board;
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
        board = await owner(req, c);
        const member = (await members(c, board)).find(
          (row) => row.id === req.params.user,
        );
        if (!member) fail(uiText("Diese Person ist nicht mehr im Team."), 404);
        if (member.team_role === "owner")
          fail(uiText("Besitzer behalten den vollständigen Zugriff."));
        if (
          member.member_revision !== input.memberRevision ||
          (member.revision ?? null) !== input.revision
        )
          fail(
            uiText("Team- oder Boardrechte wurden inzwischen geändert. Bitte den aktuellen Stand laden."),
            409,
          );
        // Keep an explicit inheritance row: revisions also protect set/reset races.
        await c.query(
          "INSERT INTO board_permissions (board_id,user_id,role,revision,capabilities) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (board_id,user_id) DO UPDATE SET role=EXCLUDED.role,revision=EXCLUDED.revision,capabilities=EXCLUDED.capabilities",
          [
            board.id,
            member.id,
            input.role,
            randomUUID(),
            input.capabilities ? JSON.stringify(input.capabilities) : null,
          ],
        );
        await c.query("COMMIT");
      } catch (error) {
        await c.query("ROLLBACK");
        throw error;
      } finally {
        c.release();
      }
      await refreshMember(board.team_id, req.params.user);
      res.json({ ok: true });
    });
  }
  return { memberRole, memberAccess, memberCapability, register };
}
