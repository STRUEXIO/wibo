import { uiText } from "../shared/i18n.mjs";
import {
  canReadProtectedAsset,
  privacyOwner,
  protectedBoard,
} from "./privacy.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { parseCookie, stringifySetCookie } from "cookie";
import { z } from "zod";
import { mediaLimit, mediaTypes } from "../shared/media.mjs";
import { assertStorage } from "./storage-cleanup.mjs";

const fail = (message, status = 422) => {
  throw Object.assign(Error(message), { status });
};
export function validateMedia(prefix, size, type) {
  const ascii = (start, end) => prefix.toString("ascii", start, end);
  const mp4 = prefix.length >= 12 && ascii(4, 8) === "ftyp";
  const webm =
    prefix.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
    prefix.includes(Buffer.from("webm"));
  const matches = {
    "audio/mpeg":
      ascii(0, 3) === "ID3" ||
      (prefix[0] === 0xff && (prefix[1] & 0xe0) === 0xe0),
    "audio/wav": ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE",
    "audio/ogg": ascii(0, 4) === "OggS",
    "audio/mp4": mp4,
    "video/mp4": mp4,
    "audio/webm": webm,
    "video/webm": webm,
  };
  if (size < 12 || !matches[type])
    fail(
      uiText("Dateiformat nicht erkannt. Bitte eine unterstützte Audio- oder Videodatei auswählen."),
    );
}
export function byteRange(value, size) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return false;
  let start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  let end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (
    ![start, end, Number(match[1] || 0), Number(match[2] || 0)].every(
      Number.isSafeInteger,
    ) ||
    start < 0 ||
    start > end ||
    start >= size ||
    (!match[1] && Number(match[2]) === 0)
  )
    return false;
  return { start, end };
}
export function registerMedia(
  app,
  {
    db,
    assetStore,
    boardAccess,
    manageFiles,
    boardWrite,
    access,
    production,
    broadcast,
    storage = { teamBytes: 0, reserveBytes: 0 },
    webhooks,
  },
) {
  // Scoped, short-lived HttpOnly grants let native players authenticate guests.
  // Each range request still checks the current invite and board permissions.
  const grants = new Map();
  const prune = () => {
    for (const [key, grant] of grants)
      if (grant.expires <= Date.now()) grants.delete(key);
  };
  app.post("/api/boards/:id/media/session", boardAccess, (req, res) => {
    const path = `/api/boards/${req.params.id}/media`;
    const guest = req.headers["x-guest-token"];
    if (typeof guest === "string") {
      prune();
      const previous = parseCookie(req.headers.cookie || "").wibo_media;
      const old = grants.get(previous);
      let key =
        old?.board === req.params.id && old.guest === guest
          ? previous
          : randomBytes(32).toString("hex");
      if (grants.size >= 10000 && !grants.has(key))
        return res.status(503).json({
          error: uiText("Medienzugang ausgelastet. Bitte später erneut versuchen."),
        });
      grants.set(key, {
        board: req.params.id,
        guest,
        expires: Date.now() + 3600000,
      });
      res.append(
        "Set-Cookie",
        stringifySetCookie({
          name: "wibo_media",
          value: key,
          path,
          httpOnly: true,
          sameSite: "strict",
          secure: production,
          maxAge: 3600,
        }),
      );
    }
    res.set("Cache-Control", "no-store").json({ ok: true });
  });
  app.post(
    "/api/boards/:id/media",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const input = z
        .object({
          name: z
            .string()
            .trim()
            .min(1)
            .max(180)
            .refine((s) => !/[\x00-\x1f/\\]/.test(s)),
          type: z.enum(Object.keys(mediaTypes)),
        })
        .parse(req.query);
      if (req.headers["content-type"] !== "application/octet-stream")
        return res
          .status(415)
          .json({ error: uiText("Binärer Medienupload erforderlich.") });
      if (!assetStore)
        return res
          .status(503)
          .json({ error: uiText("Dateispeicher nicht verfügbar.") });
      if (Number(req.headers["content-length"]) > mediaLimit)
        return res
          .status(413)
          .json({ error: uiText("Maximal 250 MB pro Mediendatei.") });
      // Fast rejection before streaming; rechecked exactly before attaching.
      await assertStorage(db, assetStore, storage, {
        teamId: req.access.board.team_id,
        bytes: Number(req.headers["content-length"]) || 0,
      });
      const stored = await assetStore.ingest(req, {
        limit: mediaLimit,
        validate: (prefix, size) => validateMedia(prefix, size, input.type),
      });
      const id = randomUUID();
      // Recheck rights after the potentially long upload, before attaching it.
      await boardWrite(
        req,
        async (c) => {
          await assertStorage(c, null, storage, {
            teamId: req.access.board.team_id,
            bytes: stored.size,
          });
          return c.query(
            "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key,media_type) VALUES ($1,$2,$3,NULL,$4,$5,$6,$7)",
            [
              id,
              req.params.id,
              input.name,
              stored.size,
              Date.now(),
              stored.storage_key,
              input.type,
            ],
          );
        },
        "files",
      );
      broadcast(req.params.id, { type: "files" });
      webhooks?.board("file.uploaded", req.access.board, {
        file: {
          id,
          name: input.name,
          size: stored.size,
          mediaType: input.type,
        },
      });
      res.status(201).json({
        id,
        name: input.name,
        size: stored.size,
        media_type: input.type,
      });
    },
  );
  app.get("/api/boards/:id/media/:file", async (req, res) => {
    const key = parseCookie(req.headers.cookie || "").wibo_media;
    const grant = grants.get(key);
    if (
      grant?.board === req.params.id &&
      grant.expires > Date.now() &&
      !req.headers["x-guest-token"]
    )
      req.headers["x-guest-token"] = grant.guest;
    res.set("Cache-Control", "private, no-store");
    const allowed = await access(req, req.params.id);
    if (
      !allowed ||
      !canReadProtectedAsset(
        allowed.board,
        privacyOwner(allowed),
        req.params.file,
      )
    )
      return res.sendStatus(403);
    const record = (
      await db.query(
        "SELECT storage_key,size,media_type,name FROM attachments WHERE id=$1 AND board_id=$2",
        [req.params.file, req.params.id],
      )
    ).rows[0];
    if (!record || !mediaTypes[record.media_type] || !record.storage_key)
      return res.sendStatus(404);
    if (req.query.download === "1")
      res.set(
        "Content-Disposition",
        "attachment; filename*=UTF-8''" + encodeURIComponent(record.name),
      );
    const range = byteRange(
      req.headers["if-range"] ? undefined : req.headers.range,
      record.size,
    );
    res.set("Accept-Ranges", "bytes").type(record.media_type);
    if (range === false)
      return res
        .status(416)
        .set("Content-Range", `bytes */${record.size}`)
        .end();
    const { start, end } = range || { start: 0, end: record.size - 1 };
    if (range)
      res
        .status(206)
        .set("Content-Range", `bytes ${start}-${end}/${record.size}`);
    res.set("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") return res.end();
    const handle = await open(assetStore.file(record.storage_key), "r");
    try {
      if ((await handle.stat()).size !== record.size)
        throw Error("Asset size mismatch");
      await pipeline(handle.createReadStream({ start, end }), res);
    } catch (error) {
      if (!res.destroyed && error.code !== "ERR_STREAM_PREMATURE_CLOSE")
        throw error;
    } finally {
      await handle.close().catch(() => {});
    }
  });
  app.post(
    "/api/boards/:id/media/copy",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const input = z
        .object({ source: z.string().uuid(), asset: z.string().uuid() })
        .parse(req.body);
      const id = randomUUID();
      await boardWrite(
        req,
        async (c) => {
          const sourceAccess = await access(req, input.source, c);
          if (!sourceAccess || protectedBoard(sourceAccess.board))
            fail(uiText("Kein Zugriff auf das Quellboard."), 403);
          const a = (
            await c.query(
              "SELECT * FROM attachments WHERE board_id=$1 AND id=$2",
              [input.source, input.asset],
            )
          ).rows[0];
          if (!a || !mediaTypes[a.media_type])
            fail(uiText("Mediendatei nicht gefunden."), 404);
          await c.query(
            "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key,media_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [
              id,
              req.params.id,
              a.name,
              a.data,
              a.size,
              Date.now(),
              a.storage_key,
              a.media_type,
            ],
          );
        },
        "files",
      );
      broadcast(req.params.id, { type: "files" });
      res.status(201).json({ id });
    },
  );
}
