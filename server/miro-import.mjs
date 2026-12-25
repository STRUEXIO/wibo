import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sceneSchema } from "../shared/scene-schema.mjs";
import {
  assertStorage,
  assertTeamQuota,
  lockTeam,
} from "./storage-cleanup.mjs";

/**
 * Import from Miro through its REST API v2 with a token of the person
 * (read access to the board). The token is used for this request only and
 * never stored.
 */
const API = "https://api.miro.com/v2";
const MAX_ITEMS = 9000;
const MAX_IMAGE = 25 * 1024 * 1024;

/** Board id from a board link (…/app/board/<id>/) or the id itself. */
export function miroBoardId(input) {
  const value = String(input || "").trim();
  const match = /\/app\/board\/([^/?#]+)/.exec(value);
  const id = decodeURIComponent(match ? match[1] : value);
  return /^[A-Za-z0-9_=-]{6,64}$/.test(id) ? id : null;
}

const stickyColors = {
  gray: "#e6e6e6",
  light_yellow: "#fff0ab",
  yellow: "#ffe166",
  orange: "#ffc27a",
  light_green: "#d5f692",
  green: "#c8eadb",
  dark_green: "#93d275",
  cyan: "#b8ecf2",
  light_pink: "#ffd6e0",
  pink: "#ffaacc",
  violet: "#d9ccff",
  red: "#ffb3a7",
  light_blue: "#cfe3ff",
  blue: "#9cc5ff",
  dark_blue: "#8fa8ff",
  black: "#4a4a4a",
};
const hex = (value, fallback) =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}/.test(value)
    ? value.slice(0, 7).toLowerCase()
    : fallback;

/** Plain text from Miro's inline HTML. */
export function htmlText(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 5000);
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const alignX = (v) => (["left", "center", "right"].includes(v) ? v : undefined);
const alignY = (v) =>
  v === "middle"
    ? "middle"
    : v === "bottom"
      ? "bottom"
      : v === "top"
        ? "top"
        : undefined;
const fontSize = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? clamp(n, 8, 96) : undefined;
};

/**
 * Converts Miro items and connectors into WiBo objects. Returns the objects,
 * the images to download and a count of skipped item types.
 */
export function miroToScene(items, connectors = []) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const ids = new Map();
  const skipped = {};
  const images = [];
  const elements = [];
  let n = 0;
  // Absolute top-left box in board coordinates (children of frames are
  // positioned relative to the frame's top-left corner).
  const box = (item, depth = 0) => {
    const w = clamp(Number(item.geometry?.width) || 100, 1, 10000);
    const h = clamp(
      Number(item.geometry?.height) || (item.type === "text" ? 40 : w),
      1,
      10000,
    );
    let cx = Number(item.position?.x) || 0,
      cy = Number(item.position?.y) || 0;
    if (item.position?.relativeTo === "parent_top_left" && depth < 5) {
      const parent = byId.get(item.parent?.id);
      if (parent) {
        const p = box(parent, depth + 1);
        cx += p.x;
        cy += p.y;
      }
    }
    return {
      x: clamp(Math.round(cx - w / 2), -1000000, 1000000),
      y: clamp(Math.round(cy - h / 2), -1000000, 1000000),
      width: Math.round(w),
      height: Math.round(h),
    };
  };
  const base = (item, type, extra) => {
    const id = randomUUID();
    ids.set(item.id, id);
    return {
      id,
      type,
      ...box(item),
      text: "",
      color: "#ffffff",
      index: String(++n).padStart(6, "0"),
      version: 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      isDeleted: false,
      z: n,
      ...extra,
    };
  };
  const style = (item) => ({
    textAlign: alignX(item.style?.textAlign),
    verticalAlign: alignY(item.style?.textAlignVertical),
    fontSize: fontSize(item.style?.fontSize),
    textColor: hex(item.style?.color, undefined),
  });
  // Frames first so they lie behind their content.
  const ordered = [
    ...items.filter((i) => i.type === "frame"),
    ...items.filter((i) => i.type !== "frame"),
  ];
  for (const item of ordered) {
    const d = item.data || {};
    if (item.type === "frame") {
      elements.push(
        base(item, "frame", {
          text: htmlText(d.title).slice(0, 200) || uiText("Rahmen"),
          color: hex(item.style?.fillColor, "#ffffff"),
          z: -100000 + n,
        }),
      );
    } else if (item.type === "sticky_note") {
      elements.push(
        base(item, "rectangle", {
          text: htmlText(d.content),
          color: stickyColors[item.style?.fillColor] ?? "#fff0ab",
          ...style(item),
        }),
      );
    } else if (item.type === "text") {
      elements.push(
        base(item, "text", { text: htmlText(d.content), ...style(item) }),
      );
    } else if (item.type === "shape") {
      const shape = d.shape || "rectangle";
      const type = ["circle", "ellipse", "flow_chart_connector"].includes(shape)
        ? "ellipse"
        : ["rhombus", "flow_chart_decision"].includes(shape)
          ? "diamond"
          : "box";
      const opacity = Number(item.style?.fillOpacity ?? 1);
      elements.push(
        base(item, type, {
          text: htmlText(d.content),
          color: hex(item.style?.fillColor, "#ffffff"),
          ...(opacity === 0 ? { fillStyle: "none" } : {}),
          stroke: hex(item.style?.borderColor, undefined),
          ...(item.style?.borderStyle === "dashed"
            ? { strokeStyle: "dashed" }
            : item.style?.borderStyle === "dotted"
              ? { strokeStyle: "dotted" }
              : {}),
          ...style(item),
        }),
      );
    } else if (item.type === "card" || item.type === "app_card") {
      const text = [htmlText(d.title), htmlText(d.description)]
        .filter(Boolean)
        .join("\n\n");
      elements.push(
        base(item, "box", {
          text: text.slice(0, 5000),
          color: hex(item.style?.cardTheme, "#ffffff"),
          textAlign: "left",
          verticalAlign: "top",
        }),
      );
    } else if (item.type === "image" && d.imageUrl) {
      const element = base(item, "image", { assetId: "pending" });
      images.push({ element, url: d.imageUrl, title: d.title });
      elements.push(element);
    } else if (item.type === "preview" && d.url) {
      elements.push(
        base(item, "box", {
          text: htmlText(d.title) || d.url,
          link: /^https?:\/\//.test(d.url) ? d.url.slice(0, 2048) : undefined,
        }),
      );
    } else skipped[item.type] = (skipped[item.type] || 0) + 1;
  }
  for (const c of connectors) {
    const start = ids.get(c.startItem?.id),
      end = ids.get(c.endItem?.id);
    if (!start || !end) {
      skipped.connector = (skipped.connector || 0) + 1;
      continue;
    }
    const a = elements.find((e) => e.id === start),
      b = elements.find((e) => e.id === end);
    const side = (from, to) => {
      const dx = to.x + to.width / 2 - (from.x + from.width / 2),
        dy = to.y + to.height / 2 - (from.y + from.height / 2);
      return Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? "right"
          : "left"
        : dy > 0
          ? "bottom"
          : "top";
    };
    const caps = [c.style?.startStrokeCap, c.style?.endStrokeCap ?? "stealth"];
    const arrow = caps.some((cap) => cap && cap !== "none");
    const x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y);
    const id = randomUUID();
    elements.push({
      id,
      type: arrow ? "arrow" : "line",
      x,
      y,
      width: Math.max(1, Math.max(a.x + a.width, b.x + b.width) - x),
      height: Math.max(1, Math.max(a.y + a.height, b.y + b.height) - y),
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      startBinding: { id: start, side: side(a, b) },
      endBinding: { id: end, side: side(b, a) },
      ...(c.shape === "elbowed" ? { routing: "orthogonal" } : {}),
      ...(arrow
        ? {
            startMarker:
              c.style?.startStrokeCap && c.style.startStrokeCap !== "none"
                ? "arrow"
                : "none",
            endMarker:
              (c.style?.endStrokeCap ?? "stealth") !== "none"
                ? "arrow"
                : "none",
          }
        : {}),
      stroke: hex(c.style?.strokeColor, "#34564c"),
      text: htmlText(c.captions?.[0]?.content).slice(0, 200),
      color: "#ffffff",
      index: String(++n).padStart(6, "0"),
      version: 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      isDeleted: false,
      z: n,
    });
  }
  return { elements, images, skipped };
}

async function miroGet(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 401 || response.status === 403)
    throw Object.assign(
      new Error(
        uiText("Miro lehnt den Zugriff ab. Bitte Token und Boardrechte prüfen (Leserecht „boards:read“)."),
      ),
      { status: 422, expose: true },
    );
  if (response.status === 404)
    throw Object.assign(new Error(uiText("Board in Miro nicht gefunden.")), {
      status: 422,
      expose: true,
    });
  if (response.status === 429)
    throw Object.assign(
      new Error(uiText("Miro begrenzt gerade die Anfragen. Bitte später erneut.")),
      { status: 503, expose: true },
    );
  if (!response.ok)
    throw Object.assign(
      new Error(uiText("Miro antwortet mit HTTP {0}.", response.status)),
      {
        status: 502,
        expose: true,
      },
    );
  return response.json();
}

/** Reads a whole board (all pages) from Miro. */
export async function fetchMiroBoard(
  boardId,
  token,
  { fetchImpl = fetch, api = API } = {},
) {
  const board = await miroGet(
    fetchImpl,
    `${api}/boards/${encodeURIComponent(boardId)}`,
    token,
  );
  const all = async (path) => {
    const list = [];
    let cursor = "";
    for (let page = 0; page < 400; page++) {
      const data = await miroGet(
        fetchImpl,
        `${api}/boards/${encodeURIComponent(boardId)}/${path}?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        token,
      );
      list.push(...(data.data || []));
      if (list.length > MAX_ITEMS)
        throw Object.assign(
          new Error(uiText("Das Miro-Board ist zu groß (höchstens 9.000 Objekte).")),
          { status: 422, expose: true },
        );
      if (!data.cursor) break;
      cursor = data.cursor;
    }
    return list;
  };
  return {
    name: String(board.name || uiText("Aus Miro")).slice(0, 120),
    items: await all("items"),
    connectors: await all("connectors"),
  };
}

/** Downloads an image item; null when Miro does not hand it out. */
async function miroImage(url, token, fetchImpl) {
  try {
    const target = new URL(url);
    target.searchParams.set("format", "original");
    target.searchParams.set("redirect", "false");
    const meta = await miroGet(fetchImpl, target.href, token);
    if (!meta?.url) return null;
    const response = await fetchImpl(meta.url, {
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") || "";
    if (!/^image\/(png|jpeg|webp|gif)/.test(type)) return null;
    const data = Buffer.from(await response.arrayBuffer());
    return data.length && data.length <= MAX_IMAGE ? { data, type } : null;
  } catch {
    return null;
  }
}

const input = z
  .object({
    board: z.string().trim().min(6).max(500),
    token: z.string().trim().min(10).max(2000),
    title: z.string().trim().max(120).optional(),
  })
  .strict();

export function registerMiroImport(
  app,
  {
    db,
    needUser,
    teamRole,
    assetStore,
    storage,
    webhooks,
    prepareImage,
    storeAsset,
    fetchImpl = fetch,
    api = API,
  },
) {
  app.post("/api/teams/:id/boards/import/miro", needUser, async (req, res) => {
    if (!["owner", "editor"].includes(await teamRole(req, req.params.id)))
      return res
        .status(403)
        .json({ error: uiText("Nur Bearbeiter und Besitzer können Boards anlegen.") });
    const parsed = input.safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: uiText("Bitte Boardlink und Miro-Token angeben.") });
    const boardId = miroBoardId(parsed.data.board);
    if (!boardId)
      return res.status(422).json({
        error: uiText("Der Miro-Link ist ungültig (erwartet …/app/board/<id>/)."),
      });
    const source = await fetchMiroBoard(boardId, parsed.data.token, {
      fetchImpl,
      api,
    });
    const { elements, images, skipped } = miroToScene(
      source.items,
      source.connectors,
    );
    const id = randomUUID(),
      now = Date.now();
    const files = [];
    let missing = 0,
      incoming = 0;
    for (const image of images.slice(0, 200)) {
      const fetched = await miroImage(image.url, parsed.data.token, fetchImpl);
      if (!fetched) {
        missing++;
        continue;
      }
      try {
        const prepared = await prepareImage(fetched.data);
        // Cumulative: all images of this import count together.
        await assertStorage(db, assetStore, storage || {}, {
          teamId: req.params.id,
          bytes: incoming + prepared.data.length,
        });
        incoming += prepared.data.length;
        const stored = await storeAsset(assetStore, prepared.data);
        const fileId = randomUUID();
        files.push({
          fileId,
          prepared,
          stored,
          name: `${(image.title || "Miro-Bild").slice(0, 170)}.webp`,
        });
        image.element.assetId = fileId;
      } catch (error) {
        if (error.storage) throw error;
        missing++;
      }
    }
    // Images that could not be loaded become a labelled placeholder box.
    const finished = elements.map((e) =>
      e.type === "image" && e.assetId === "pending"
        ? {
            ...e,
            type: "box",
            assetId: undefined,
            text: uiText("Bild aus Miro (nicht übernommen)"),
            color: "#eeeeee",
          }
        : e,
    );
    const scene = sceneSchema.safeParse({ elements: finished, files: {} });
    if (!scene.success)
      return res.status(422).json({
        error: uiText("Der Inhalt des Miro-Boards konnte nicht übernommen werden."),
      });
    const title = parsed.data.title || source.name || uiText("Aus Miro");
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      if (!["owner", "editor"].includes(await teamRole(req, req.params.id, c)))
        throw Object.assign(Error(uiText("Kein Schreibzugriff.")), { status: 403 });
      await lockTeam(c, req.params.id);
      await c.query(
        "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,$2,$3,$4,$5)",
        [id, req.params.id, title, JSON.stringify(scene.data), now],
      );
      for (const f of files)
        await c.query(
          "INSERT INTO attachments (id,board_id,name,data,size,created,media_type,width,height,storage_key) VALUES ($1,$2,$3,$4,$5,$6,'image/webp',$7,$8,$9)",
          [
            f.fileId,
            id,
            f.name,
            f.stored.data,
            f.prepared.data.length,
            now,
            f.prepared.width,
            f.prepared.height,
            f.stored.storage_key,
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
    res.status(201).json({
      id,
      title,
      objects: finished.length,
      images: files.length,
      missingImages: missing,
      skipped,
    });
  });
}
