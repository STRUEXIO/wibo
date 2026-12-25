import { uiText } from "../shared/i18n.mjs";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { visualBox } from "../shared/rotation.mjs";
import { sceneSchema } from "./scene.mjs";

export const privacyState = (board) => ({
  revision: 0,
  active: false,
  hidden: {},
  ...board?.privacy,
});
export const protectedBoard = (board) => {
  const p = privacyState(board);
  return p.active || Object.keys(p.hidden).length > 0;
};
export const privacyOwner = (access) => access?.role === "owner";
const fail = (message, status = 403) => {
  throw Object.assign(new Error(message), { status });
};
export function hiddenIds(scene, state) {
  const ids = new Set(Object.values(state.hidden || {}).flat());
  const frames = scene.elements.filter((i) =>
    Object.hasOwn(state.hidden || {}, i.id),
  );
  for (const frame of frames) {
    ids.add(frame.id);
    for (const item of scene.elements) {
      const b = visualBox(item);
      if (
        item.id !== frame.id &&
        (item.type === "frame"
          ? b.x >= frame.x &&
            b.y >= frame.y &&
            b.x + b.width <= frame.x + frame.width &&
            b.y + b.height <= frame.y + frame.height
          : b.x < frame.x + frame.width &&
            b.x + b.width > frame.x &&
            b.y < frame.y + frame.height &&
            b.y + b.height > frame.y)
      )
        ids.add(item.id);
    }
  }
  let again = true;
  while (again) {
    again = false;
    const groups = new Set(
      scene.elements
        .filter((i) => ids.has(i.id))
        .flatMap((i) => i.groupPath || []),
    );
    const assets = new Set(
      scene.elements
        .filter((i) => ids.has(i.id) && i.assetId)
        .map((i) => i.assetId),
    );
    for (const i of scene.elements)
      if (
        !ids.has(i.id) &&
        ((i.groupPath || []).some((g) => groups.has(g)) ||
          assets.has(i.assetId) ||
          ids.has(i.startBinding?.id) ||
          ids.has(i.endBinding?.id) ||
          ids.has(i.mindmapParent))
      ) {
        ids.add(i.id);
        again = true;
      }
  }
  return ids;
}
export function projectBoard(board, owner = false) {
  const state = privacyState(board),
    restricted = protectedBoard(board);
  const hidden = hiddenIds(board.scene, state);
  const elements = owner
    ? board.scene.elements
    : board.scene.elements.filter((i) => !hidden.has(i.id));
  const covers = owner
    ? []
    : board.scene.elements
        .filter((i) => Object.hasOwn(state.hidden, i.id) && !i.isDeleted)
        .map((i) => ({
          id: i.id,
          type: "frame",
          x: i.x,
          y: i.y,
          width: i.width,
          height: i.height,
          text: uiText("Verdeckter Bereich"),
          color: "#e4e9e5",
          index: i.index,
          version: i.version,
          versionNonce: i.versionNonce,
          isDeleted: false,
          lock: "all",
        }));
  return {
    ...board,
    scene: {
      elements: [...elements, ...covers],
      files: restricted ? {} : board.scene.files,
    },
    privacy: {
      revision: state.revision,
      active: state.active,
      restricted,
      canManage: owner,
      canCollect: false,
      hiddenFrames: owner ? Object.keys(state.hidden) : [],
      session: state.active ? state.session : null,
    },
  };
}
export function canReadProtectedAsset(board, owner, assetId) {
  if (!protectedBoard(board) || owner) return true;
  const hidden = hiddenIds(board.scene, privacyState(board));
  return (
    board.scene.elements.some(
      (i) => i.assetId === assetId && !i.isDeleted && !hidden.has(i.id),
    ) &&
    !board.scene.elements.some((i) => i.assetId === assetId && hidden.has(i.id))
  );
}
export function createPrivacy({
  db,
  access,
  identity,
  guests,
  broadcast,
  invalidateLive,
}) {
  const actor = (req) => {
    const guest = guests.read(req);
    if (!req.user && !guest) fail(uiText("Bitte das Board erneut öffnen."));
    return createHash("sha256")
      .update(req.user ? `account:${req.user.id}` : `guest:${guest.id}`)
      .digest("hex");
  };
  async function guard(req, res, next) {
    let path;
    try {
      path = decodeURIComponent(req.path).replace(/\/+/g, "/");
    } catch {
      return res.sendStatus(400);
    }
    const match = path.match(/^\/boards\/([^/]+)(\/.*)?$/i);
    // Board copies, template snapshots and asset copies must not bypass the board routes.
    const source = req.body?.boardId || req.body?.source;
    if (typeof source === "string") {
      const b = (
        await db.query("SELECT privacy FROM boards WHERE id=$1", [source])
      ).rows[0];
      if (b && protectedBoard(b))
        return res.status(409).json({
          error:
            uiText("Während geschützter Phasen sind Kopien, Vorlagen und Importe aus diesem Board pausiert."),
        });
    }
    if (!match) return next();
    const board = (
      await db.query("SELECT * FROM boards WHERE id=$1", [match[1]])
    ).rows[0];
    if (!board || !protectedBoard(board)) return next();
    const tail = (match[2] || "").replace(/\/$/, "").toLowerCase();
    if (
      (tail === "" && req.method === "GET") ||
      tail.startsWith("/privacy") ||
      tail === "/ticket" ||
      tail === "/guest-profile" ||
      tail === "/comment-author"
    )
      return next();
    // Native media obtains its guest identity from a scoped cookie inside the route.
    if (req.method === "GET" && /^\/media\/[^/]+$/.test(tail)) return next();
    const allowed = await access(req, board.id);
    if (!allowed) return res.sendStatus(403);
    const file = tail.match(/^\/(?:images|files)\/([^/]+)$/);
    if (
      req.method === "GET" &&
      file &&
      canReadProtectedAsset(
        board,
        privacyOwner(allowed),
        match[2].split("/").at(-1),
      )
    )
      return next();
    if (tail === "/media/session") return next();

    return res.status(409).json({
      error:
        uiText("Diese Funktion pausiert während Privatmodus oder verdeckten Rahmen. Zuerst gemeinsam aufdecken."),
    });
  }
  const command = z.discriminatedUnion("action", [
    z
      .object({
        action: z.literal("cancel"),
        revision: z.number().int().min(0),
      })
      .strict(),
    z
      .object({ action: z.literal("start"), revision: z.number().int().min(0) })
      .strict(),
    z
      .object({
        action: z.literal("reveal"),
        revision: z.number().int().min(0),
      })
      .strict(),
    z
      .object({
        action: z.literal("hide"),
        revision: z.number().int().min(0),
        frameId: z.string().min(1).max(100),
      })
      .strict(),
    z
      .object({
        action: z.literal("show"),
        revision: z.number().int().min(0),
        frameId: z.string().min(1).max(100),
      })
      .strict(),
  ]);
  function register(app, { boardAccess }) {
    app.get("/api/boards/:id/privacy", boardAccess, async (req, res) => {
      if (!req.user) guests.ensure(req, res);
      const board = req.access.board,
        p = privacyState(board);
      const draft = p.active
        ? (
            await db.query(
              "SELECT revision,notes FROM private_notes WHERE board_id=$1 AND session_id=$2 AND actor=$3",
              [board.id, p.session, actor(req)],
            )
          ).rows[0]
        : null;
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ...projectBoard(board, privacyOwner(req.access)).privacy,
        canCollect: req.access.originalCapabilities.content,
        draftRevision: draft?.revision || 0,
        notes: draft?.notes || [],
      });
    });
    app.put("/api/boards/:id/privacy/notes", boardAccess, async (req, res) => {
      const input = z
        .object({
          session: z.uuid(),
          revision: z.number().int().min(0),
          notes: z
            .array(
              z
                .object({
                  id: z.uuid(),
                  text: z.string().trim().min(1).max(2000),
                })
                .strict(),
            )
            .max(50)
            .refine(
              (rows) => new Set(rows.map((n) => n.id)).size === rows.length,
            ),
        })
        .strict()
        .parse(req.body);
      if (!req.user) guests.ensure(req, res);
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR SHARE");
        req.user = await identity(req, c);
        if (!req.user) guests.ensure(req, res);
        const a = await access(req, req.params.id, c);
        if (!a || !a.originalCapabilities.content)
          fail(uiText("Zum Sammeln sind Bearbeitungsrechte nötig."));
        const b = (
            await c.query("SELECT privacy FROM boards WHERE id=$1 FOR UPDATE", [
              req.params.id,
            ])
          ).rows[0],
          p = privacyState(b);
        if (!p.active || p.session !== input.session)
          fail(
            uiText("Die Sammelphase ist beendet. Dein Entwurf bleibt zum Kopieren erhalten."),
            409,
          );
        const who = actor(req),
          old = (
            await c.query(
              "SELECT revision FROM private_notes WHERE board_id=$1 AND session_id=$2 AND actor=$3",
              [req.params.id, p.session, who],
            )
          ).rows[0];
        if ((old?.revision || 0) !== input.revision)
          fail(
            uiText("Deine Notizen wurden in einem anderen Tab geändert. Bitte den Stand neu laden."),
            409,
          );
        const count = Number(
          (
            await c.query(
              "SELECT COUNT(*) AS count FROM private_notes WHERE board_id=$1 AND session_id=$2",
              [req.params.id, p.session],
            )
          ).rows[0].count,
        );
        if (!old && count >= 200)
          fail(uiText("Maximal 200 sammelnde Personen pro Phase."), 422);
        await c.query(
          "INSERT INTO private_notes (board_id,session_id,actor,revision,notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (board_id,session_id,actor) DO UPDATE SET revision=EXCLUDED.revision,notes=EXCLUDED.notes",
          [
            req.params.id,
            p.session,
            who,
            input.revision + 1,
            JSON.stringify(input.notes),
          ],
        );
        await c.query("COMMIT");
        res.json({ revision: input.revision + 1 });
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    });
    app.post("/api/boards/:id/privacy", boardAccess, async (req, res) => {
      const input = command.parse(req.body),
        c = await db.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
        req.user = await identity(req, c);
        const a = await access(req, req.params.id, c);
        if (!req.user || !privacyOwner(a))
          fail(uiText("Nur Team-Besitzer steuern geschützte Phasen."));
        const b = (
            await c.query("SELECT * FROM boards WHERE id=$1 FOR UPDATE", [
              req.params.id,
            ])
          ).rows[0],
          p = privacyState(b);
        if (p.revision !== input.revision)
          fail(
            uiText("Die Sichtbarkeit wurde inzwischen geändert. Bitte neu laden."),
            409,
          );
        if (input.action === "start") {
          if (p.active || Object.keys(p.hidden).length)
            fail(
              uiText("Bitte zuerst die aktuelle Phase oder alle verdeckten Rahmen aufdecken."),
              409,
            );
          p.active = true;
          p.session = randomUUID();
        }
        if (input.action === "reveal") {
          if (!p.active) fail(uiText("Keine aktive Sammelphase."), 409);
          const rows = (
            await c.query(
              "SELECT notes FROM private_notes WHERE board_id=$1 AND session_id=$2 ORDER BY actor",
              [b.id, p.session],
            )
          ).rows;
          const notes = rows.flatMap((r) => r.notes),
            bottom = Math.max(
              0,
              ...b.scene.elements
                .filter((i) => !i.isDeleted)
                .map((i) => i.y + i.height),
            );
          const elements = notes.map((n, index) => ({
            id: randomUUID(),
            type: "rectangle",
            x: (index % 6) * 270,
            y: bottom + 100 + Math.floor(index / 6) * 210,
            width: 240,
            height: 180,
            text: n.text,
            color: "#fff0ab",
            index: `private-${p.session}-${String(index).padStart(5, "0")}`,
            version: 1,
            versionNonce: 0,
            isDeleted: false,
          }));
          b.scene = {
            elements: [...b.scene.elements, ...elements],
            files: b.scene.files,
          };
          if (
            b.scene.elements.length > 10000 ||
            JSON.stringify(b.scene).length > 12000000 ||
            !sceneSchema.safeParse(b.scene).success
          )
            fail(
              uiText("Das Board ist zu voll. Die privaten Notizen bleiben erhalten."),
              422,
            );
          await c.query("DELETE FROM private_notes WHERE board_id=$1", [b.id]);
          p.active = false;
          delete p.session;
        }
        if (input.action === "cancel") {
          if (!p.active) fail(uiText("Keine aktive Sammelphase."), 409);
          await c.query("DELETE FROM private_notes WHERE board_id=$1", [b.id]);
          p.active = false;
          delete p.session;
        }
        if (input.action === "hide") {
          if (p.active) fail(uiText("Bitte zuerst die Sammelphase aufdecken."), 409);
          const frame = b.scene.elements.find(
            (i) => i.id === input.frameId && i.type === "frame" && !i.isDeleted,
          );
          if (!frame) fail(uiText("Rahmen nicht gefunden."), 404);
          if (Object.hasOwn(p.hidden, input.frameId))
            fail(uiText("Dieser Rahmen ist bereits verdeckt."), 409);
          const local = { hidden: { [input.frameId]: [] } };
          p.hidden = {
            ...p.hidden,
            [input.frameId]: [...hiddenIds(b.scene, local)],
          };
        }
        if (input.action === "show") {
          if (!Object.hasOwn(p.hidden, input.frameId))
            fail(uiText("Dieser Rahmen ist nicht verdeckt."), 409);
          delete p.hidden[input.frameId];
        }
        p.revision++;
        await c.query(
          "UPDATE boards SET privacy=$1,scene=$2,updated=$3 WHERE id=$4",
          [JSON.stringify(p), JSON.stringify(b.scene), Date.now(), b.id],
        );
        await c.query("COMMIT");
        await broadcast(b.id, { type: "privacy", revision: p.revision });
        invalidateLive(b.id);
        res.json({ ok: true });
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    });
  }
  return { guard, register };
}
