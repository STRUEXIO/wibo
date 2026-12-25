import { uiText, uiLocale } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  projectInput,
  projectUpdate,
  boardOrganization,
} from "../shared/organization.mjs";
const fail = (message, status = 409, conflictId) => {
  throw Object.assign(new Error(message), { status, conflictId });
};
export function registerOrganization(
  app,
  {
    db,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    broadcast,
  },
) {
  const access = async (req, res, next) => {
    req.organizationRole = await teamRole(req, req.params.team);
    if (!req.organizationRole)
      return res
        .status(403)
        .json({ error: uiText("Kein Zugriff auf diesen Arbeitsbereich.") });
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const edit = (req, res, next) =>
    ["owner", "editor"].includes(req.organizationRole)
      ? next()
      : res.status(403).json({
          error:
            uiText("Nur Bearbeiter und Besitzer dürfen Projekte und Boardzuordnungen ändern."),
        });
  app.get("/api/teams/:team/projects", needUser, access, async (req, res) => {
    res.json(
      (
        await db.query(
          "SELECT id,title,description,color,revision FROM projects WHERE team_id=$1 ORDER BY title",
          [req.params.team],
        )
      ).rows,
    );
  });
  async function saveProject(req, res, updating) {
    const parsed = (updating ? projectUpdate : projectInput).safeParse(
      req.body,
    );
    if (!parsed.success)
      return res.status(400).json({
        error:
          uiText("Projekt prüfen: Name bis 80 Zeichen, Beschreibung bis 500 Zeichen und eine verfügbare Farbe."),
      });
    const input = parsed.data,
      c = await db.connect(),
      id = updating ? req.params.project : randomUUID();
    let result;
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [
        req.params.team,
      ]);
      const projects = (
        await c.query(
          "SELECT id,title,revision FROM projects WHERE team_id=$1",
          [req.params.team],
        )
      ).rows;
      const previous = projects.find((p) => p.id === id);
      if (updating && !previous) fail(uiText("Projekt nicht gefunden."), 404);
      if (updating && previous.revision !== input.revision)
        fail(
          uiText("Das Projekt wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          409,
          id,
        );
      if (!updating && projects.length >= 100)
        fail(uiText("Maximal 100 Projekte pro Team."), 422);
      if (
        projects.some(
          (p) =>
            p.id !== id &&
            p.title.toLocaleLowerCase(uiLocale()) ===
              input.title.toLocaleLowerCase(uiLocale()),
        )
      )
        fail(uiText("Ein Projekt mit diesem Namen existiert bereits."));
      const revision = updating ? previous.revision + 1 : 0;
      if (updating)
        await c.query(
          "UPDATE projects SET title=$1,description=$2,color=$3,revision=$4 WHERE id=$5 AND team_id=$6",
          [
            input.title,
            input.description,
            input.color,
            revision,
            id,
            req.params.team,
          ],
        );
      else
        await c.query(
          "INSERT INTO projects (id,team_id,title,description,color,revision) VALUES ($1,$2,$3,$4,$5,$6)",
          [
            id,
            req.params.team,
            input.title,
            input.description,
            input.color,
            revision,
          ],
        );
      await c.query("COMMIT");
      result = {
        id,
        title: input.title,
        description: input.description,
        color: input.color,
        revision,
      };
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    res.status(updating ? 200 : 201).json(result);
  }
  app.post("/api/teams/:team/projects", needUser, access, edit, (req, res) =>
    saveProject(req, res, false),
  );
  app.patch(
    "/api/teams/:team/projects/:project",
    needUser,
    access,
    edit,
    (req, res) => saveProject(req, res, true),
  );
  app.put(
    "/api/teams/:team/boards/:board/organization",
    needUser,
    access,
    async (req, res) => {
      const parsed = boardOrganization.safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: uiText("Board-Titel und Projektzuordnung prüfen.") });
      const input = parsed.data,
        c = await db.connect();
      let result;
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
        req.user = await identity(req, c);
        if (
          !(await memberCapability(
            req,
            req.params.board,
            req.params.team,
            "content",
            c,
          ))
        )
          fail(uiText("Keine Bearbeitungsrechte für dieses Board."), 403);
        const board = (
          await c.query(
            "SELECT id,title,project_id,metadata_version FROM boards WHERE id=$1 AND team_id=$2 FOR UPDATE",
            [req.params.board, req.params.team],
          )
        ).rows[0];
        if (!board) fail(uiText("Board nicht gefunden."), 404);
        if (board.metadata_version !== input.revision)
          fail(
            uiText("Das Board wurde inzwischen umbenannt oder verschoben. Bitte den aktuellen Stand laden."),
            409,
            board.id,
          );
        if (
          input.projectId &&
          !(
            await c.query(
              "SELECT id FROM projects WHERE id=$1 AND team_id=$2",
              [input.projectId, req.params.team],
            )
          ).rows.length
        )
          fail(uiText("Das Projekt gehört nicht zu diesem Team."), 422);
        const revision = board.metadata_version + 1,
          updated = Date.now();
        await c.query(
          "UPDATE boards SET title=$1,project_id=$2,metadata_version=$3,updated=$4 WHERE id=$5",
          [input.title, input.projectId, revision, updated, board.id],
        );
        await c.query("COMMIT");
        result = {
          id: board.id,
          title: input.title,
          project_id: input.projectId,
          metadata_version: revision,
          updated,
        };
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      broadcast(result.id, {
        type: "board-meta",
        title: result.title,
        metadata_version: result.metadata_version,
      });
      res.json(result);
    },
  );
  app.put(
    "/api/teams/:team/boards/:board/favorite",
    needUser,
    access,
    async (req, res) => {
      const parsed = z
        .object({ favorite: z.boolean() })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: uiText("Favoritenstatus prüfen.") });
      const board = (
        await db.query("SELECT id FROM boards WHERE id=$1 AND team_id=$2", [
          req.params.board,
          req.params.team,
        ])
      ).rows[0];
      if (!board)
        return res.status(404).json({ error: uiText("Board nicht gefunden.") });
      if (!(await memberBoardRole(req, board.id, req.params.team)))
        return res
          .status(403)
          .json({ error: uiText("Kein Zugriff auf dieses Board.") });
      if (parsed.data.favorite)
        await db.query(
          "INSERT INTO board_favorites (board_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [board.id, req.user.id],
        );
      else
        await db.query(
          "DELETE FROM board_favorites WHERE board_id=$1 AND user_id=$2",
          [board.id, req.user.id],
        );
      res.json({ favorite: parsed.data.favorite });
    },
  );
}
