import { uiText, uiLocale } from "../shared/i18n.mjs";
import { protectedBoard } from "./privacy.mjs";
import { sendAsset } from "./asset-store.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  templatePatchInput,
  changeTemplateMetadata,
} from "../shared/template-metadata.mjs";
import {
  builtinTemplates, createBuiltinTemplates,
  cloneTemplate,
  templateScene,
} from "../shared/templates.mjs";
let englishTemplates;
function builtins() {
  if (uiLocale() === "de-DE") return builtinTemplates;
  return englishTemplates ??= createBuiltinTemplates();
}
const title = z.string().trim().min(1).max(120);
const info = (t) => ({
  id: t.id,
  title: t.title,
  description: t.description,
  builtin: !!t.builtin,
  category: t.builtin ? t.category : "custom",
  archived: t.archived,
  revision: t.revision ?? 0,
  version: t.version ?? 1,
  versionNote: t.version_note || "",
  versionCreated: t.version_created
    ? Number(t.version_created)
    : t.created
      ? Number(t.created)
      : undefined,
  versionBy: t.version_by || "",
  created: t.created ? Number(t.created) : undefined,
  objectCount: t.object_count ?? t.scene.elements.length,
  imageCount:
    t.image_count ??
    new Set(t.scene.elements.filter((i) => i.assetId).map((i) => i.assetId))
      .size,
});
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
export function registerTemplates(
  app,
  {
    db,
    assetStore,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    webhooks,
  },
) {
  async function authorizeWrite(req, connection) {
    await connection.query(
      "SELECT id FROM account_guard WHERE id=1 FOR UPDATE",
    );
    req.user = await identity(req, connection);
    if (
      !["owner", "editor"].includes(
        await teamRole(req, req.params.id, connection),
      )
    )
      fail(uiText("Kein Schreibzugriff auf die Vorlagen dieses Teams."), 403);
  }
  /** Visible objects and used files of a board, checked for template limits. */
  async function boardSnapshot(c, req, boardId) {
    if (!(await memberCapability(req, boardId, req.params.id, "content", c)))
      fail(uiText("Keine Bearbeitungsrechte für das Quellboard."), 403);
    const board = (
      await c.query(
        "SELECT scene,privacy FROM boards WHERE id=$1 AND team_id=$2 FOR UPDATE",
        [boardId, req.params.id],
      )
    ).rows[0];
    if (!board) fail(uiText("Quellboard gehört nicht zu diesem Team."), 404);
    if (protectedBoard(board))
      fail(
        uiText("Geschützte Boards können erst nach dem Aufdecken kopiert werden."),
        409,
      );
    const scene = templateScene(board.scene),
      assetIds = [
        ...new Set(
          scene.elements.filter((i) => i.assetId).map((i) => i.assetId),
        ),
      ];
    const assets = [];
    let bytes = 0;
    for (const assetId of assetIds) {
      const asset = (
        await c.query("SELECT * FROM attachments WHERE board_id=$1 AND id=$2", [
          boardId,
          assetId,
        ])
      ).rows[0];
      if (!asset)
        fail(uiText("Eine verwendete Datei fehlt. Bitte das Quellboard prüfen."));
      assets.push(asset);
      bytes += asset.size;
    }
    if (bytes > 1024 * 1024 * 1024)
      fail(
        uiText("Dateien einer Vorlage dürfen zusammen höchstens 1 GB groß sein."),
        422,
      );
    return { scene, assets, assetIds };
  }
  const access = async (req, res, next) => {
    req.templateRole = await teamRole(req, req.params.id);
    if (!req.templateRole)
      return res
        .status(403)
        .json({ error: uiText("Kein Zugriff auf die Vorlagen dieses Teams.") });
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const edit = (req, res, next) =>
    ["owner", "editor"].includes(req.templateRole)
      ? next()
      : res.status(403).json({
          error:
            uiText("Nur Bearbeiter und Besitzer können Vorlagen verwalten und Boards anlegen."),
        });
  const source = async (client, teamId, key, lock = false) => {
    const builtin = builtins().find((t) => t.id === key);
    if (builtin) return builtin;
    const row = (
      await client.query(
        `SELECT * FROM templates WHERE id=$1 AND team_id=$2${lock ? " FOR UPDATE" : ""}`,
        [key, teamId],
      )
    ).rows[0];
    if (!row) fail(uiText("Vorlage nicht gefunden."), 404);
    return row;
  };
  app.get("/api/teams/:id/templates", needUser, access, async (req, res) => {
    const rows = (
      await db.query(
        "SELECT id,title,description,created,archived,revision,version,version_note,version_created,version_by,object_count,image_count FROM templates WHERE team_id=$1 ORDER BY created DESC",
        [req.params.id],
      )
    ).rows;
    res.json([...builtins(), ...rows].map(info));
  });
  app.get(
    "/api/teams/:id/templates/:template",
    needUser,
    access,
    async (req, res) => {
      const t = await source(db, req.params.id, req.params.template);
      res.json({ ...info(t), scene: t.scene });
    },
  );
  app.get(
    "/api/teams/:id/templates/:template/images/:asset",
    needUser,
    access,
    async (req, res) => {
      const asset = (
        await db.query(
          "SELECT a.data,a.storage_key,a.size FROM template_assets a JOIN templates t ON t.id=a.template_id WHERE a.template_id=$1 AND a.id=$2 AND t.team_id=$3 AND a.media_type='image/webp'",
          [req.params.template, req.params.asset, req.params.id],
        )
      ).rows[0];
      if (!asset) return res.sendStatus(404);
      await sendAsset(assetStore, asset, res.type("image/webp"));
    },
  );
  app.post(
    "/api/teams/:id/templates",
    needUser,
    access,
    edit,
    async (req, res) => {
      const parsed = z
        .object({
          title,
          description: z.string().trim().max(500),
          boardId: z.uuid(),
        })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json({ error: uiText("Titel, Beschreibung und Quellboard prüfen.") });
      const input = parsed.data,
        c = await db.connect(),
        id = randomUUID();
      let saved;
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        await c.query("SELECT id FROM teams WHERE id=$1 FOR UPDATE", [
          req.params.id,
        ]);
        const count = (
          await c.query("SELECT id FROM templates WHERE team_id=$1", [
            req.params.id,
          ])
        ).rows.length;
        if (count >= 100)
          fail(
            uiText("Maximal 100 eigene Vorlagen pro Team, einschließlich Archiv."),
            422,
          );
        const { scene, assets, assetIds } = await boardSnapshot(
          c,
          req,
          input.boardId,
        );
        saved = {
          id,
          team_id: req.params.id,
          title: input.title,
          description: input.description,
          scene,
          created: Date.now(),
          archived: false,
          version_by: req.user.name,
        };
        await c.query(
          "INSERT INTO templates (id,team_id,title,description,scene,created,object_count,image_count,version,version_note,version_created,version_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,'',$6,$9)",
          [
            id,
            req.params.id,
            input.title,
            input.description,
            JSON.stringify(scene),
            saved.created,
            scene.elements.length,
            assetIds.length,
            req.user.name,
          ],
        );
        for (const a of assets)
          await c.query(
            "INSERT INTO template_assets (id,template_id,name,data,size,width,height,storage_key,media_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [
              a.id,
              id,
              a.name,
              a.data,
              a.size,
              a.width,
              a.height,
              a.storage_key,
              a.media_type,
            ],
          );
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      res.status(201).json(info(saved));
    },
  );
  app.patch(
    "/api/teams/:id/templates/:template",
    needUser,
    access,
    edit,
    async (req, res) => {
      const parsed = templatePatchInput.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({
          error:
            uiText("Vorlagenname (1–120 Zeichen), Beschreibung (bis 500 Zeichen) und Änderungsstand oder Archivstatus prüfen."),
        });
      if (req.params.template.startsWith("builtin:"))
        return res
          .status(422)
          .json({ error: uiText("Mitgelieferte Vorlagen bleiben verfügbar.") });
      const c = await db.connect();
      let saved;
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        const previous = await source(
          c,
          req.params.id,
          req.params.template,
          true,
        );
        const next = changeTemplateMetadata(previous, parsed.data);
        saved = previous;
        if (next !== previous) {
          saved = (
            await c.query(
              "UPDATE templates SET title=$1,description=$2,archived=$3,revision=revision+1 WHERE id=$4 AND team_id=$5 AND revision=$6 RETURNING *",
              [
                next.title,
                next.description,
                next.archived,
                previous.id,
                req.params.id,
                previous.revision,
              ],
            )
          ).rows[0];
          if (!saved)
            fail(
              uiText("Diese Vorlage wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
            );
        }
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      res.json({ ok: true, ...info(saved) });
    },
  );
  app.post(
    "/api/teams/:id/templates/:template/boards",
    needUser,
    access,
    edit,
    async (req, res) => {
      const parsed = z.object({ title }).strict().safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({
          error: uiText("Bitte einen Board-Titel mit 1 bis 120 Zeichen angeben."),
        });
      const c = await db.connect(),
        id = randomUUID();
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        const t = await source(c, req.params.id, req.params.template, true);
        if (t.archived)
          fail(
            uiText("Diese Vorlage wurde archiviert. Bitte zuerst wiederherstellen."),
          );
        const assets = t.builtin
          ? []
          : (
              await c.query(
                "SELECT * FROM template_assets WHERE template_id=$1",
                [t.id],
              )
            ).rows;
        const ids = new Map(assets.map((a) => [a.id, randomUUID()]));
        const scene = cloneTemplate(t.scene, ids, randomUUID),
          now = Date.now();
        await c.query(
          "INSERT INTO boards (id,team_id,title,scene,updated,template_id,template_version) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          [
            id,
            req.params.id,
            parsed.data.title,
            JSON.stringify(scene),
            now,
            t.id,
            t.builtin ? null : t.version,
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
      webhooks?.board("board.created", {
        id,
        team_id: req.params.id,
        title: parsed.data.title,
      });
      res.status(201).json({ id, title: parsed.data.title });
    },
  );

  // ---- Versions -----------------------------------------------------------
  const MAX_VERSIONS = 20;
  const versionInfo = (row, current = false) => ({
    version: row.version,
    title: row.title,
    note: row.note ?? row.version_note ?? "",
    created: Number(row.created ?? row.version_created ?? 0),
    createdBy: row.created_by ?? row.version_by ?? "",
    objectCount: row.object_count,
    imageCount: row.image_count,
    current,
  });
  const custom = (req) => {
    if (req.params.template.startsWith("builtin:"))
      fail(uiText("Mitgelieferte Vorlagen haben keine Versionen."), 422);
  };
  /** Moves the current state into the history and drops the oldest entries. */
  async function supersede(c, t) {
    await c.query(
      "INSERT INTO template_versions (template_id,version,title,description,note,scene,created,created_by,object_count,image_count) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (template_id,version) DO NOTHING",
      [
        t.id,
        t.version,
        t.title,
        t.description,
        t.version_note || "",
        JSON.stringify(t.scene),
        Number(t.version_created ?? t.created),
        t.version_by || "",
        t.object_count,
        t.image_count,
      ],
    );
    const old = (
      await c.query(
        "SELECT version FROM template_versions WHERE template_id=$1 ORDER BY version DESC OFFSET $2",
        [t.id, MAX_VERSIONS - 1],
      )
    ).rows.map((r) => r.version);
    if (old.length)
      await c.query(
        "DELETE FROM template_versions WHERE template_id=$1 AND version = ANY($2)",
        [t.id, old],
      );
  }
  /** Removes template files no kept version uses any more. */
  async function pruneAssets(c, templateId, currentScene) {
    const used = new Set(
      currentScene.elements.filter((i) => i.assetId).map((i) => i.assetId),
    );
    for (const row of (
      await c.query(
        "SELECT scene FROM template_versions WHERE template_id=$1",
        [templateId],
      )
    ).rows)
      for (const i of row.scene.elements) if (i.assetId) used.add(i.assetId);
    await c.query(
      "DELETE FROM template_assets WHERE template_id=$1 AND NOT (id = ANY($2))",
      [templateId, [...used]],
    );
  }
  async function makeCurrent(c, req, t, next) {
    const now = Date.now();
    const saved = (
      await c.query(
        "UPDATE templates SET scene=$1,object_count=$2,image_count=$3,version=version+1,version_note=$4,version_created=$5,version_by=$6,revision=revision+1 WHERE id=$7 AND team_id=$8 AND revision=$9 RETURNING *",
        [
          JSON.stringify(next.scene),
          next.scene.elements.length,
          next.imageCount,
          next.note,
          now,
          req.user.name,
          t.id,
          req.params.id,
          t.revision,
        ],
      )
    ).rows[0];
    if (!saved)
      fail(
        uiText("Diese Vorlage wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
      );
    return saved;
  }
  app.get(
    "/api/teams/:id/templates/:template/versions",
    needUser,
    access,
    async (req, res) => {
      custom(req);
      const t = await source(db, req.params.id, req.params.template);
      const history = (
        await db.query(
          "SELECT version,title,note,created,created_by,object_count,image_count FROM template_versions WHERE template_id=$1 ORDER BY version DESC",
          [t.id],
        )
      ).rows;
      const counts = new Map(
        (
          await db.query(
            "SELECT template_version, count(*)::int AS n FROM boards WHERE team_id=$1 AND template_id=$2 GROUP BY template_version",
            [req.params.id, t.id],
          )
        ).rows.map((r) => [r.template_version, r.n]),
      );
      res.json(
        [versionInfo(t, true), ...history.map((r) => versionInfo(r))].map(
          (v) => ({ ...v, boards: counts.get(v.version) ?? 0 }),
        ),
      );
    },
  );
  app.get(
    "/api/teams/:id/templates/:template/versions/:version",
    needUser,
    access,
    async (req, res) => {
      custom(req);
      const t = await source(db, req.params.id, req.params.template);
      const version = Number(req.params.version);
      if (version === t.version)
        return res.json({ ...versionInfo(t, true), scene: t.scene });
      const row = (
        await db.query(
          "SELECT * FROM template_versions WHERE template_id=$1 AND version=$2",
          [t.id, Number.isInteger(version) ? version : -1],
        )
      ).rows[0];
      if (!row) fail(uiText("Diese Version gibt es nicht (mehr)."), 404);
      res.json({ ...versionInfo(row), scene: row.scene });
    },
  );
  const note = z.string().trim().max(300).default("");
  app.post(
    "/api/teams/:id/templates/:template/versions",
    needUser,
    access,
    edit,
    async (req, res) => {
      custom(req);
      const parsed = z
        .object({ boardId: z.uuid(), note, revision: z.number().int() })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({
          error: uiText("Quellboard, Änderungshinweis (bis 300 Zeichen) prüfen."),
        });
      const c = await db.connect();
      let saved;
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        const t = await source(c, req.params.id, req.params.template, true);
        if (t.revision !== parsed.data.revision)
          fail(
            uiText("Diese Vorlage wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        const { scene, assets, assetIds } = await boardSnapshot(
          c,
          req,
          parsed.data.boardId,
        );
        await supersede(c, t);
        for (const a of assets)
          await c.query(
            "INSERT INTO template_assets (id,template_id,name,data,size,width,height,storage_key,media_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (template_id,id) DO NOTHING",
            [
              a.id,
              t.id,
              a.name,
              a.data,
              a.size,
              a.width,
              a.height,
              a.storage_key,
              a.media_type,
            ],
          );
        saved = await makeCurrent(c, req, t, {
          scene,
          imageCount: assetIds.length,
          note: parsed.data.note,
        });
        await pruneAssets(c, t.id, scene);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      res.status(201).json(info(saved));
    },
  );
  app.post(
    "/api/teams/:id/templates/:template/versions/:version/restore",
    needUser,
    access,
    edit,
    async (req, res) => {
      custom(req);
      const parsed = z
        .object({ revision: z.number().int() })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: uiText("Änderungsstand fehlt.") });
      const c = await db.connect();
      let saved;
      try {
        await c.query("BEGIN");
        await authorizeWrite(req, c);
        const t = await source(c, req.params.id, req.params.template, true);
        if (t.revision !== parsed.data.revision)
          fail(
            uiText("Diese Vorlage wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        const row = (
          await c.query(
            "SELECT * FROM template_versions WHERE template_id=$1 AND version=$2",
            [t.id, Number(req.params.version) || -1],
          )
        ).rows[0];
        if (!row) fail(uiText("Diese Version gibt es nicht (mehr)."), 404);
        await supersede(c, t);
        saved = await makeCurrent(c, req, t, {
          scene: row.scene,
          imageCount: row.image_count,
          note: uiText("Wiederhergestellt aus Version {0}", row.version),
        });
        await pruneAssets(c, t.id, row.scene);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      res.json(info(saved));
    },
  );
}
