import { uiText } from "../shared/i18n.mjs";
import { protectedBoard } from "./privacy.mjs";
import { z } from "zod";
import { effectiveBoardRole } from "../shared/permissions.mjs";

const input = z
  .object({
    q: z.string().trim().min(2).max(100),
    team: z.string().max(100).optional(),
  })
  .strict();

const like = (q) => "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";

/** Short excerpt around the first match, whitespace collapsed. */
export function excerpt(text, q, width = 120) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  const at = clean.toLowerCase().indexOf(q.toLowerCase());
  if (clean.length <= width || at < 0) return clean.slice(0, width);
  const start = Math.max(
    0,
    Math.min(at - Math.floor((width - q.length) / 2), clean.length - width),
  );
  return (
    (start > 0 ? "…" : "") +
    clean.slice(start, start + width) +
    (start + width < clean.length ? "…" : "")
  );
}

/**
 * Search across all boards the user can open: board titles, object texts
 * (notes, texts, shapes, frames), comments and file names. Board permission
 * exceptions are respected exactly like the board list.
 */
export function registerSearch(app, { db, needUser }) {
  app.get("/api/search", needUser, async (req, res) => {
    const parsed = input.safeParse(req.query);
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: uiText("Bitte mindestens zwei Zeichen eingeben.") });
    const { q, team } = parsed.data;
    res.setHeader("Cache-Control", "no-store");
    const boards = (
      await db.query(
        `SELECT b.id,b.privacy,b.title,b.updated,b.team_id,t.name AS team_name,m.role,p.role AS override_role
           FROM boards b
           JOIN members m ON m.team_id=b.team_id AND m.user_id=$1
           JOIN teams t ON t.id=b.team_id
           LEFT JOIN board_permissions p ON p.board_id=b.id AND p.user_id=$1
          WHERE ($2::text IS NULL OR b.team_id=$2)`,
        [req.user.id, team || null],
      )
    ).rows.filter(
      (b) => effectiveBoardRole(b.role, b.override_role) && !protectedBoard(b),
    );
    const byId = new Map(
      boards.map((b) => [
        b.id,
        {
          board: {
            id: b.id,
            title: b.title,
            teamId: b.team_id,
            teamName: b.team_name,
            updated: Number(b.updated),
          },
          titleMatch: b.title.toLowerCase().includes(q.toLowerCase()),
          hits: [],
          count: 0,
        },
      ]),
    );
    const ids = [...byId.keys()];
    const add = (boardId, hit) => {
      const entry = byId.get(boardId);
      if (!entry) return;
      entry.count++;
      if (entry.hits.length < 5) entry.hits.push(hit);
    };
    if (ids.length) {
      const pattern = like(q);
      // Up to five hits per board, but an exact count of all matches.
      const objects = await db.query(
        `SELECT b.id AS board_id, h.id, h.type, h.text, h.total
           FROM boards b
           CROSS JOIN LATERAL (
             SELECT e->>'id' AS id, e->>'type' AS type,
                    CASE WHEN e->>'type' = 'table' THEN concat_ws(' · ',
                      NULLIF(e->>'text',''),
                      (SELECT string_agg(c, ' · ')
                         FROM jsonb_array_elements(e->'tableCells') r,
                              jsonb_array_elements_text(r) c
                        WHERE c <> ''))
                    ELSE e->>'text' END AS text,
                    count(*) OVER () AS total
               FROM jsonb_array_elements(b.scene->'elements') e
              WHERE COALESCE((e->>'isDeleted')::boolean,false)=false
                AND (e->>'text' ILIKE $2 ESCAPE '\\'
                  -- Table cells: JSON text prefilter, cheap for other objects.
                  OR (e->>'type' = 'table'
                      AND jsonb_typeof(e->'tableCells') = 'array'
                      AND (e->'tableCells')::text ILIKE $2 ESCAPE '\\'))
             LIMIT 5
           ) h
          WHERE b.id = ANY($1)`,
        [ids, pattern],
      );
      const counted = new Set();
      for (const row of objects.rows) {
        const entry = byId.get(row.board_id);
        if (!counted.has(row.board_id)) {
          counted.add(row.board_id);
          entry.count += Number(row.total);
        }
        entry.hits.push({
          kind: row.type === "frame" ? "frame" : "object",
          id: row.id,
          type: row.type,
          text: excerpt(row.text, q),
        });
      }
      const files = await db.query(
        `SELECT board_id,id,name FROM attachments WHERE board_id = ANY($1) AND name ILIKE $2 ESCAPE '\\' LIMIT 500`,
        [ids, pattern],
      );
      for (const row of files.rows)
        add(row.board_id, { kind: "file", id: row.id, text: row.name });
      const comments = await db.query(
        "SELECT board_id,state FROM board_comments WHERE board_id = ANY($1)",
        [ids],
      );
      const needle = q.toLowerCase();
      for (const row of comments.rows)
        for (const thread of row.state?.threads || [])
          for (const message of thread.messages || [])
            if (
              String(message.body || "")
                .toLowerCase()
                .includes(needle)
            )
              add(row.board_id, {
                kind: "comment",
                id: thread.objectId || null,
                thread: thread.id,
                resolved: !!thread.resolved,
                text: excerpt(message.body, q),
              });
    }
    const results = [...byId.values()]
      .filter((r) => r.titleMatch || r.count)
      .sort(
        (a, b) =>
          Number(b.titleMatch) - Number(a.titleMatch) ||
          b.count - a.count ||
          b.board.updated - a.board.updated,
      );
    res.json({
      query: q,
      total: results.reduce(
        (sum, r) => sum + r.count + Number(r.titleMatch),
        0,
      ),
      boards: results.slice(0, 50),
      more: results.length > 50,
    });
  });
}
