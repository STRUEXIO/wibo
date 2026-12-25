import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { z } from "zod";
import { sceneSchema } from "../shared/scene-schema.mjs";
import {
  assertStorage,
  assertTeamQuota,
  lockTeam,
} from "./storage-cleanup.mjs";
import { appVersion } from "./system-status.mjs";

/**
 * Board archive: a plain (uncompressed) tar file with
 *   wibo-board.json  – format, title, scene and file list
 *   files/<id>       – every file the scene uses
 * It can be opened with any tar tool and imported into any WiBo instance.
 */
export const ARCHIVE_FORMAT = "wibo-board";
const MAX_FILE = 260 * 1024 * 1024;
const MAX_ARCHIVE = 2 * 1024 * 1024 * 1024;
const MAX_MANIFEST = 32 * 1024 * 1024;

function header(name, size) {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, "utf8");
  block.write("0000644\0", 100);
  block.write("0000000\0", 108);
  block.write("0000000\0", 116);
  block.write(size.toString(8).padStart(11, "0") + "\0", 124);
  block.write(
    Math.floor(Date.now() / 1000)
      .toString(8)
      .padStart(11, "0") + "\0",
    136,
  );
  block.write("        ", 148);
  block.write("0", 156);
  block.write("ustar\0", 257);
  block.write("00", 263);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return block;
}
const padding = (size) => Buffer.alloc((512 - (size % 512)) % 512);

/** Streams the archive of a board to `out` (an HTTP response). */
export async function writeBoardArchive(
  out,
  { board, attachments, store, comments },
) {
  const used = new Set(
    board.scene.elements
      .filter((i) => !i.isDeleted && i.assetId)
      .map((i) => i.assetId),
  );
  const files = attachments.filter((a) => used.has(a.id));
  const manifest = Buffer.from(
    JSON.stringify({
      format: ARCHIVE_FORMAT,
      version: 1,
      app: appVersion,
      exportedAt: new Date().toISOString(),
      title: board.title,
      scene: board.scene,
      // Discussions without the private author keys of this instance.
      comments: (comments?.threads || []).map((thread) => ({
        ...thread,
        messages: thread.messages.map(({ authorKey, ...message }) => message),
      })),
      files: files.map((a) => ({
        id: a.id,
        name: a.name,
        size: Number(a.size),
        mediaType: a.media_type,
        width: a.width,
        height: a.height,
      })),
    }),
  );
  const write = (chunk) =>
    new Promise((resolve, reject) =>
      out.write(chunk, (error) => (error ? reject(error) : resolve())),
    );
  await write(header("wibo-board.json", manifest.length));
  await write(manifest);
  await write(padding(manifest.length));
  for (const file of files) {
    const size = Number(file.size);
    await write(header(`files/${file.id}`, size));
    if (file.storage_key) {
      for await (const chunk of createReadStream(store.file(file.storage_key)))
        await write(chunk);
    } else await write(file.data);
    await write(padding(size));
  }
  await write(Buffer.alloc(1024));
  out.end();
}

/** Minimal streaming reader over an async iterable of Buffers. */
function reader(source) {
  const iterator = source[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0),
    total = 0,
    done = false;
  async function fill(n) {
    while (buffer.length < n && !done) {
      const next = await iterator.next();
      if (next.done) done = true;
      else {
        total += next.value.length;
        if (total > MAX_ARCHIVE)
          throw Object.assign(
            Error(uiText("Das Archiv ist zu groß (höchstens 2 GB).")),
            { status: 413, expose: true },
          );
        buffer = Buffer.concat([buffer, next.value]);
      }
    }
  }
  return {
    async read(n) {
      await fill(n);
      if (buffer.length < n)
        throw Object.assign(Error(uiText("Das Archiv ist unvollständig.")), {
          status: 422,
          expose: true,
        });
      const out = buffer.subarray(0, n);
      buffer = buffer.subarray(n);
      return out;
    },
    async *chunks(n) {
      let left = n;
      while (left > 0) {
        if (!buffer.length) await fill(1);
        if (!buffer.length)
          throw Object.assign(Error(uiText("Das Archiv ist unvollständig.")), {
            status: 422,
            expose: true,
          });
        const take = buffer.subarray(0, Math.min(left, buffer.length));
        buffer = buffer.subarray(take.length);
        left -= take.length;
        yield Buffer.from(take);
      }
    },
  };
}
const bad = (message) =>
  Object.assign(Error(message), { status: 422, expose: true });

const manifestSchema = z.object({
  format: z.literal(ARCHIVE_FORMAT),
  version: z.literal(1),
  title: z.string().trim().min(1).max(120),
  scene: z.unknown(),
  comments: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        objectId: z.string().min(1).max(120).nullable(),
        anchor: z
          .object({ x: z.number(), y: z.number() })
          .nullable()
          .optional(),
        version: z.number().int().min(1),
        resolved: z.boolean(),
        createdAt: z.number(),
        updatedAt: z.number(),
        messages: z
          .array(
            z.object({
              id: z.string().min(1).max(100),
              body: z.string().min(1).max(2000),
              author: z.string().max(120),
              createdAt: z.number(),
            }),
          )
          .min(1)
          .max(100),
      }),
    )
    .max(200)
    .optional(),
  files: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        name: z.string().min(1).max(255),
        size: z.number().int().min(0).max(MAX_FILE),
        mediaType: z.string().min(1).max(100),
        width: z.number().int().nullable().optional(),
        height: z.number().int().nullable().optional(),
      }),
    )
    .max(2000),
});

/**
 * Reads an archive and stores its files. Returns the manifest, the parsed
 * scene and the stored files keyed by their archive id. Files are checked
 * against the declared size; unknown entries are rejected.
 */
export async function readBoardArchive(source, { store, beforeFile }) {
  const input = reader(source);
  let manifest,
    scene,
    declared = new Map();
  const files = new Map();
  for (;;) {
    const block = await input.read(512);
    if (block.every((b) => b === 0)) break;
    const name = block.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(
      block.subarray(124, 136).toString("ascii").replace(/\0.*$/s, "").trim() ||
        "0",
      8,
    );
    const type = String.fromCharCode(block[156] || 48);
    if (!Number.isFinite(size) || size < 0)
      throw bad(uiText("Ungültiger Archiveintrag."));
    const skip = async () => {
      for await (const _ of input.chunks(size + padding(size).length));
    };
    if (type !== "0") {
      // Directories and metadata entries of other tar tools are ignored.
      await skip();
      continue;
    }
    if (name === "wibo-board.json") {
      if (manifest) throw bad(uiText("Das Archiv enthält zwei Boardbeschreibungen."));
      if (size > MAX_MANIFEST) throw bad(uiText("Die Boardbeschreibung ist zu groß."));
      const raw = await input.read(size);
      await input.read(padding(size).length);
      let parsed;
      try {
        parsed = manifestSchema.parse(JSON.parse(raw.toString("utf8")));
      } catch {
        throw bad(uiText("Das ist kein gültiges WiBo-Boardarchiv."));
      }
      const result = sceneSchema.safeParse(parsed.scene);
      if (!result.success)
        throw bad(
          uiText("Der Boardinhalt im Archiv ist ungültig oder zu neu für diese Version."),
        );
      manifest = parsed;
      scene = result.data;
      declared = new Map(parsed.files.map((f) => [f.id, f]));
      continue;
    }
    const match = /^files\/([^/]{1,100})$/.exec(name);
    if (!manifest || !match || !declared.has(match[1]) || files.has(match[1]))
      throw bad(uiText("Das Archiv enthält unerwartete Dateien."));
    const info = declared.get(match[1]);
    if (info.size !== size) throw bad(uiText("Eine Datei im Archiv ist beschädigt."));
    // Quota by the bytes actually arriving, not by a declared request size.
    if (beforeFile) await beforeFile(size);
    let stored;
    if (store)
      stored = await store.ingest(input.chunks(size), {
        limit: MAX_FILE,
        validate: () => {},
      });
    else {
      const parts = [];
      for await (const chunk of input.chunks(size)) parts.push(chunk);
      stored = { data: Buffer.concat(parts), storage_key: null, size };
    }
    await input.read(padding(size).length);
    files.set(match[1], { ...info, ...stored });
  }
  if (!manifest) throw bad(uiText("Das ist kein gültiges WiBo-Boardarchiv."));
  const used = new Set(
    scene.elements
      .filter((i) => !i.isDeleted && i.assetId)
      .map((i) => i.assetId),
  );
  for (const id of used)
    if (!files.has(id)) throw bad(uiText("Im Archiv fehlt eine verwendete Datei."));
  return { manifest, scene, files };
}

export function registerBoardArchive(
  app,
  { db, needUser, teamRole, boardAccess, assetStore, storage, webhooks },
) {
  app.get(
    "/api/boards/:id/archive",
    needUser,
    boardAccess,
    async (req, res) => {
      if (!req.access.capabilities.files)
        return res.status(403).json({
          error: uiText("Zum Sichern des Boards werden Dateirechte benötigt."),
        });
      const board = (
        await db.query("SELECT id,title,scene FROM boards WHERE id=$1", [
          req.params.id,
        ])
      ).rows[0];
      const attachments = (
        await db.query(
          "SELECT id,name,size,media_type,width,height,storage_key,data FROM attachments WHERE board_id=$1",
          [req.params.id],
        )
      ).rows;
      const name =
        (board.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 100) ||
          "Board") + ".wibo.tar";
      res.setHeader("Content-Type", "application/x-tar");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="board.wibo.tar"; filename*=UTF-8''${encodeURIComponent(name)}`,
      );
      const comments = (
        await db.query("SELECT state FROM board_comments WHERE board_id=$1", [
          req.params.id,
        ])
      ).rows[0]?.state;
      await writeBoardArchive(res, {
        board,
        attachments,
        store: assetStore,
        comments,
      });
    },
  );
  app.post("/api/teams/:id/boards/import", needUser, async (req, res) => {
    if (!["owner", "editor"].includes(await teamRole(req, req.params.id)))
      return res
        .status(403)
        .json({ error: uiText("Nur Bearbeiter und Besitzer können Boards anlegen.") });
    const declared = Number(req.headers["content-length"] || 0);
    if (declared > MAX_ARCHIVE)
      return res
        .status(413)
        .json({ error: uiText("Das Archiv ist zu groß (höchstens 2 GB).") });
    await assertStorage(db, assetStore, storage || {}, {
      teamId: req.params.id,
      bytes: declared,
    });
    let incoming = 0;
    const { manifest, scene, files } = await readBoardArchive(req, {
      store: assetStore,
      beforeFile: async (bytes) => {
        incoming += bytes;
        await assertStorage(db, assetStore, storage || {}, {
          teamId: req.params.id,
          bytes: incoming,
        });
      },
    });
    const id = randomUUID(),
      now = Date.now();
    const assetIds = new Map(
      [...files.keys()].map((old) => [old, randomUUID()]),
    );
    const elements = scene.elements
      .filter((i) => !i.isDeleted)
      .map((i) => (i.assetId ? { ...i, assetId: assetIds.get(i.assetId) } : i));
    const title =
      typeof req.query.title === "string" && req.query.title.trim()
        ? req.query.title.trim().slice(0, 120)
        : manifest.title;
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR SHARE");
      if (!["owner", "editor"].includes(await teamRole(req, req.params.id, c)))
        throw Object.assign(Error("Kein Schreibzugriff."), { status: 403 });
      await lockTeam(c, req.params.id);
      await c.query(
        "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,$2,$3,$4,$5)",
        [
          id,
          req.params.id,
          title,
          JSON.stringify({ elements, files: {} }),
          now,
        ],
      );
      // Discussions of objects that exist (or of the whole board); imported
      // posts have no author key and therefore cannot be edited by anyone.
      const present = new Set(elements.map((i) => i.id));
      const threads = (manifest.comments || [])
        .filter((t) => !t.objectId || present.has(t.objectId))
        .map((t) => ({
          ...t,
          anchor: t.anchor ?? null,
          messages: t.messages.map((m) => ({
            id: m.id,
            body: m.body,
            author: m.author,
            createdAt: m.createdAt,
          })),
        }));
      if (threads.length)
        await c.query(
          "INSERT INTO board_comments (board_id,state) VALUES ($1,$2)",
          [id, JSON.stringify({ revision: 1, threads })],
        );
      for (const [old, file] of files)
        await c.query(
          "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key,media_type,width,height) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [
            assetIds.get(old),
            id,
            file.name,
            file.data,
            file.size,
            now,
            file.storage_key,
            file.mediaType,
            file.width ?? null,
            file.height ?? null,
          ],
        );
      await assertTeamQuota(c, storage, req.params.id);
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    webhooks?.board("board.created", { id, team_id: req.params.id, title });
    res
      .status(201)
      .json({ id, title, objects: elements.length, files: files.size });
  });
}
