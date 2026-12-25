import { uiText } from "../shared/i18n.mjs";
import { protectedBoard } from "./privacy.mjs";
import { sendAsset } from "./asset-store.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { versionScene, copyVersionScene } from "../shared/versions.mjs";
const title = z.string().trim().min(1).max(120);
const meta = (v) => ({
  id: v.id,
  title: v.title,
  created: Number(v.created),
  sourceUpdated: Number(v.source_updated),
  author: v.author,
  objectCount: v.object_count,
  imageCount: v.image_count,
});
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
export function registerVersions(
  app,
  {
    db,
    assetStore,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    broadcast,
  },
) {
  const access = async (req, res, next) => {
    const board = (
      await db.query("SELECT id,team_id,project_id FROM boards WHERE id=$1", [
        req.params.id,
      ])
    ).rows[0];
    const role = board && (await memberBoardRole(req, board.id, board.team_id));
    if (!role)
      return res.status(403).json({
        error:
          uiText("Gespeicherte Stände sind nur für Mitglieder dieses Teams verfügbar."),
      });
    req.versionBoard = board;
    req.versionRole = role;
    req.versionWritable = await memberCapability(
      req,
      board.id,
      board.team_id,
      "content",
    );
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const edit = (req, res, next) =>
    req.versionWritable
      ? next()
      : res.status(403).json({
          error:
            uiText("Zum Sichern oder Kopieren sind Bearbeitungsrechte erforderlich."),
        });
  async function authorizeWrite(req, c, copying = false) {
    await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
    req.user = await identity(req, c);
    if (
      protectedBoard(
        (
          await c.query("SELECT privacy FROM boards WHERE id=$1", [
            req.params.id,
          ])
        ).rows[0],
      )
    )
      fail(uiText("Gespeicherte Stände pausieren während geschützter Phasen."), 409);
    if (
      !(await memberCapability(
        req,
        req.params.id,
        req.versionBoard.team_id,
        "content",
        c,
      )) ||
      (copying &&
        !["owner", "editor"].includes(
          await teamRole(req, req.versionBoard.team_id, c),
        ))
    )
      fail(uiText("Für diese Aktion fehlen die Board- oder Teamrechte."), 403);
  }
  const source = async (c, board, id, lock = false) => {
    const row = (
      await c.query(
        `SELECT * FROM board_versions WHERE id=$1 AND board_id=$2${lock ? " FOR UPDATE" : ""}`,
        [id, board],
      )
    ).rows[0];
    if (!row) fail(uiText("Gespeicherter Stand nicht gefunden."), 404);
    return row;
  };
  app.get("/api/boards/:id/versions", needUser, access, async (req, res) => {
    const rows = (
      await db.query(
        "SELECT id,title,created,source_updated,author,object_count,image_count FROM board_versions WHERE board_id=$1 ORDER BY created DESC,id DESC",
        [req.params.id],
      )
    ).rows;
    res.json(rows.map(meta));
  });
  app.get(
    "/api/boards/:id/versions/:version",
    needUser,
    access,
    async (req, res) => {
      const v = await source(db, req.params.id, req.params.version);
      res.json({ ...meta(v), scene: v.scene });
    },
  );
  app.get(
    "/api/boards/:id/versions/:version/images/:asset",
    needUser,
    access,
    async (req, res) => {
      const a = (
        await db.query(
          "SELECT a.data,a.storage_key,a.size FROM version_assets a JOIN board_versions v ON v.id=a.version_id WHERE a.version_id=$1 AND a.id=$2 AND v.board_id=$3 AND a.media_type='image/webp'",
          [req.params.version, req.params.asset, req.params.id],
        )
      ).rows[0];
      if (!a) return res.status(404).json({ error: uiText("Bild nicht gefunden.") });
      await sendAsset(assetStore, a, res.type("image/webp"));
    },
  );
  app.post(
    "/api/boards/:id/versions",
    needUser,
    access,
    edit,
    async (req, res) => {
      const input = z.object({ id: z.uuid(), title }).strict().parse(req.body),
        c = await db.connect();
      let result,
        repeated = false;
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        const board = (
          await c.query(
            "SELECT scene,updated FROM boards WHERE id=$1 FOR UPDATE",
            [req.params.id],
          )
        ).rows[0];
        if (!board) fail(uiText("Board nicht gefunden."), 404);
        const existing = (
          await c.query("SELECT * FROM board_versions WHERE id=$1", [input.id])
        ).rows[0];
        if (existing) {
          if (
            existing.board_id !== req.params.id ||
            existing.title !== input.title
          )
            fail(uiText("Diese Speicheranfrage wurde bereits anders verwendet."));
          result = existing;
          repeated = true;
        } else {
          const count = (
            await c.query("SELECT id FROM board_versions WHERE board_id=$1", [
              req.params.id,
            ])
          ).rows.length;
          if (count >= 30)
            fail(
              uiText("Maximal 30 gespeicherte Stände pro Board. Ein Besitzer kann nicht mehr benötigte Stände löschen."),
              422,
            );
          const scene = versionScene(board.scene),
            assetIds = [
              ...new Set(
                scene.elements.filter((i) => i.assetId).map((i) => i.assetId),
              ),
            ],
            assets = [];
          let bytes = 0;
          for (const assetId of assetIds) {
            const a = (
              await c.query(
                "SELECT * FROM attachments WHERE id=$1 AND board_id=$2",
                [assetId, req.params.id],
              )
            ).rows[0];
            if (!a)
              fail(
                uiText("Eine verwendete Datei fehlt. Der Stand wurde nicht gespeichert."),
              );
            bytes += a.size;
            assets.push(a);
          }
          if (bytes > 1024 * 1024 * 1024)
            fail(
              uiText("Die Dateien eines gespeicherten Stands dürfen zusammen höchstens 1 GB groß sein."),
              422,
            );
          result = {
            id: input.id,
            title: input.title,
            created: Date.now(),
            source_updated: board.updated,
            author: req.user.name,
            object_count: scene.elements.length,
            image_count: assetIds.length,
          };
          await c.query(
            "INSERT INTO board_versions (id,board_id,title,scene,created,source_updated,author,object_count,image_count) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [
              input.id,
              req.params.id,
              input.title,
              JSON.stringify(scene),
              result.created,
              board.updated,
              req.user.name,
              result.object_count,
              result.image_count,
            ],
          );
          for (const a of assets)
            await c.query(
              "INSERT INTO version_assets (id,version_id,name,data,size,width,height,storage_key,media_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
              [
                a.id,
                input.id,
                a.name,
                a.data,
                a.size,
                a.width,
                a.height,
                a.storage_key,
                a.media_type,
              ],
            );
        }
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      if (!repeated) await broadcast(req.params.id, { type: "versions" }, true);
      res.status(repeated ? 200 : 201).json(meta(result));
    },
  );
  app.post(
    "/api/boards/:id/versions/:version/copies",
    needUser,
    access,
    edit,
    async (req, res) => {
      const input = z.object({ title }).strict().parse(req.body),
        c = await db.connect(),
        id = randomUUID();
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c, true);
        const v = await source(c, req.params.id, req.params.version, true);
        const assets = (
          await c.query("SELECT * FROM version_assets WHERE version_id=$1", [
            v.id,
          ])
        ).rows;
        const ids = new Map(assets.map((a) => [a.id, randomUUID()])),
          scene = copyVersionScene(v.scene, ids, randomUUID),
          now = Date.now();
        await c.query(
          "INSERT INTO boards (id,team_id,title,scene,updated,project_id) VALUES ($1,$2,$3,$4,$5,$6)",
          [
            id,
            req.versionBoard.team_id,
            input.title,
            JSON.stringify(scene),
            now,
            req.versionBoard.project_id,
          ],
        );
        for (const a of assets)
          await c.query(
            "INSERT INTO attachments (id,board_id,name,data,size,created,media_type,width,height,storage_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
            [
              ids.get(a.id),
              id,
              a.name,
              a.data,
              a.size,
              now,
              a.media_type,
              a.width,
              a.height,
              a.storage_key,
            ],
          );
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      res.status(201).json({ id, title: input.title });
    },
  );
  app.delete(
    "/api/boards/:id/versions/:version",
    needUser,
    access,
    async (req, res) => {
      if (req.versionRole !== "owner")
        return res.status(403).json({
          error: uiText("Nur Team-Besitzer dürfen gespeicherte Stände löschen."),
        });
      await db.query("DELETE FROM board_versions WHERE id=$1 AND board_id=$2", [
        req.params.version,
        req.params.id,
      ]);
      await broadcast(req.params.id, { type: "versions" }, true);
      res.json({ ok: true });
    },
  );
}
