import { uiText } from "./i18n.mjs";
/**
 * Small building kit for the built-in templates: consistent colours,
 * locked layout elements (headers, zones, help boxes) and free, editable
 * content (notes, tables, kanban cards).
 */
export const C = {
  green: "#2f7a64",
  deep: "#1f4f43",
  mint: "#c8eadb",
  mintLight: "#e6f3ed",
  yellow: "#fff0ab",
  lilac: "#d9ccff",
  lilacLight: "#efe9ff",
  peach: "#ffd6c2",
  peachLight: "#fff0e8",
  blue: "#cfe3ff",
  blueLight: "#eaf3ff",
  rose: "#ffd6e0",
  roseLight: "#fff0f4",
  lime: "#d5f692",
  sky: "#b8ecf2",
  sand: "#f6efe2",
  grey: "#eeeeee",
  white: "#ffffff",
  ink: "#283e32",
  muted: "#5b7369",
  red: "#c2410c",
};

export const categories = {
  get workshop() { return uiText("Workshop & Moderation"); },
  get present() { return uiText("Präsentieren"); },
  get ideas() { return uiText("Ideen & Kreativität"); },
  get strategy() { return uiText("Strategie & Analyse"); },
  get projects() { return uiText("Projekte & Planung"); },
  get education() { return uiText("Bildung & MINT"); },
  get team() { return uiText("Team & Organisation"); },
};

const textStyle = (o = {}) => ({
  ...(o.size ? { fontSize: o.size } : {}),
  ...(o.bold ? { fontWeight: 700 } : {}),
  ...(o.italic ? { fontStyle: "italic" } : {}),
  ...(o.align ? { textAlign: o.align } : {}),
  ...(o.valign ? { verticalAlign: o.valign } : {}),
  ...(o.ink ? { textColor: o.ink } : {}),
});

/** Text boxes need 14 points padding above and below each line block. */
const fit = (text, h, size = 18) =>
  Math.max(h, text.split("\n").length * Math.ceil(size * 1.35) + 28);

const sides = {
  top: (e) => ({ x: e.x + e.width / 2, y: e.y }),
  right: (e) => ({ x: e.x + e.width, y: e.y + e.height / 2 }),
  bottom: (e) => ({ x: e.x + e.width / 2, y: e.y + e.height }),
  left: (e) => ({ x: e.x, y: e.y + e.height / 2 }),
};
const facing = (from, to) => {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2),
    dy = to.y + to.height / 2 - (from.y + from.height / 2);
  return Math.abs(dx) >= Math.abs(dy)
    ? dx > 0
      ? "right"
      : "left"
    : dy > 0
      ? "bottom"
      : "top";
};

export function kit(prefix) {
  let n = 0,
    groups = 0;
  const elements = [];
  const add = (type, x, y, width, height, extra = {}) => {
    n++;
    const element = {
      id: `${prefix}-${n}`,
      type,
      x: Math.round(x),
      y: Math.round(y),
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      text: "",
      color: C.white,
      index: String(n).padStart(4, "0"),
      version: 1,
      versionNonce: 1,
      isDeleted: false,
      ...extra,
      z: extra.z ?? n,
    };
    elements.push(element);
    return element;
  };
  const k = {
    elements,
    /** Editable sticky note. */
    note: (x, y, text, color = C.yellow, o = {}) =>
      add("rectangle", x, y, o.w ?? 200, o.h ?? 160, {
        text,
        color,
        ...textStyle({ size: o.size ?? 18, ...o }),
        z: 3000 + n,
      }),
    /** Locked free text (headings, labels). */
    text: (x, y, w, h, text, o = {}) =>
      add("text", x, y, w, fit(text, h, o.size), {
        text,
        ...textStyle(o),
        lock: o.lock ?? "all",
        z: o.z ?? 2000 + n,
      }),
    /** Locked shape (zones, decorations). type: box | ellipse | diamond. */
    shape: (type, x, y, w, h, text = "", o = {}) =>
      add(type, x, y, w, h, {
        text,
        color: o.fill ?? C.white,
        ...(o.noFill ? { fillStyle: "none" } : {}),
        ...(o.stroke ? { stroke: o.stroke } : {}),
        ...(o.strokeWidth ? { strokeWidth: o.strokeWidth } : {}),
        ...(o.dash ? { strokeStyle: o.dash } : {}),
        ...textStyle(o),
        lock: o.lock ?? "all",
        z: o.z ?? 1000 + n,
      }),
    frame: (x, y, w, h, title, o = {}) =>
      add("frame", x, y, w, h, {
        text: title,
        color: o.color ?? C.white,
        lock: o.lock ?? "all",
        z: o.z ?? -10000 + n,
        ...(o.order !== undefined ? { frameOrder: o.order } : {}),
        ...(o.minutes ? { frameMinutes: o.minutes } : {}),
        ...(o.description ? { frameDescription: o.description } : {}),
      }),
    /** Connector bound to two objects; follows them when they move. */
    arrow: (a, b, o = {}) => {
      const from = o.from ?? facing(a, b),
        to = o.to ?? facing(b, a);
      const p = sides[from](a),
        q = sides[to](b);
      const x = Math.min(p.x, q.x),
        y = Math.min(p.y, q.y),
        w = Math.max(1, Math.abs(p.x - q.x)),
        h = Math.max(1, Math.abs(p.y - q.y));
      return add(o.line ? "line" : "arrow", x, y, w, h, {
        points: [
          { x: (p.x - x) / w, y: (p.y - y) / h },
          { x: (q.x - x) / w, y: (q.y - y) / h },
        ],
        startBinding: { id: a.id, side: from },
        endBinding: { id: b.id, side: to },
        stroke: o.color ?? C.muted,
        ...(o.width ? { strokeWidth: o.width } : {}),
        ...(o.dash ? { strokeStyle: o.dash } : {}),
        ...(o.orthogonal ? { routing: "orthogonal" } : {}),
        text: o.label ?? "",
        lock: "all",
        z: 1500 + n,
      });
    },
    /** Free line between two points (axes, dividers). */
    line: (x1, y1, x2, y2, o = {}) => {
      const x = Math.min(x1, x2),
        y = Math.min(y1, y2),
        w = Math.max(1, Math.abs(x2 - x1)),
        h = Math.max(1, Math.abs(y2 - y1));
      return add(o.arrow ? "arrow" : "line", x, y, w, h, {
        points: [
          { x: (x1 - x) / w, y: (y1 - y) / h },
          { x: (x2 - x) / w, y: (y2 - y) / h },
        ],
        startBinding: null,
        endBinding: null,
        stroke: o.color ?? C.muted,
        ...(o.width ? { strokeWidth: o.width } : {}),
        ...(o.dash ? { strokeStyle: o.dash } : {}),
        text: o.label ?? "",
        lock: "all",
        z: 1500 + n,
      });
    },
    /** Editable table; widths in board points. */
    table: (x, y, cells, o = {}) => {
      const widths = o.widths ?? cells[0].map(() => o.col ?? 180);
      const total = widths.reduce((a, b) => a + b, 0);
      return add("table", x, y, total, cells.length * (o.row ?? 44), {
        tableCells: cells,
        tableHeader: o.header ?? true,
        tableColumnWidths: widths.map(
          (w) => Math.round((w / total) * 10000) / 100,
        ),
        ...(o.colors ? { tableCellColors: o.colors } : {}),
        color: o.color ?? C.mint,
        z: 2500 + n,
      });
    },
    /** Kanban frame with cards laid out exactly like the editor does. */
    kanban: (x, y, titles, cards = [], o = {}) => {
      const col = o.col ?? 280,
        cardH = o.cardH ?? 110;
      const top = 32 + 40 + 12;
      const heights = titles.map((_, i) =>
        (cards[i] ?? []).reduce((sum) => sum + cardH + 12, 0),
      );
      const height = Math.max(o.height ?? 400, top + Math.max(...heights));
      const frame = add("frame", x, y, col * titles.length, height, {
        text: o.title ?? "Kanban",
        color: o.color ?? C.white,
        kanbanColumns: titles.map((title, i) => ({
          id: `${prefix}-col-${i + 1}`,
          title,
          ...(o.limits?.[i] ? { limit: o.limits[i] } : {}),
        })),
        z: -10000 + n,
      });
      titles.forEach((_, c) =>
        (cards[c] ?? []).forEach(([text, color], i) =>
          k.note(
            x + c * col + 12,
            y + top + i * (cardH + 12),
            text,
            color ?? C.yellow,
            { w: col - 24, h: cardH, size: 16 },
          ),
        ),
      );
      return frame;
    },
    /** Timeline frame; bars = [column, span, text, color]. */
    timeline: (x, y, timeline, bars = [], o = {}) => {
      const slot = o.slot ?? 220,
        barH = o.barH ?? 64;
      const top = 32 + 40 + 12;
      const bottoms = Array(timeline.count).fill(y + top);
      const placed = bars.map(([column, span, text, color]) => {
        const cover = bottoms.slice(column, column + span);
        const by = Math.max(...cover);
        for (let c = column; c < column + span; c++)
          bottoms[c] = by + barH + 12;
        return { column, span, text, color, y: by };
      });
      const height = Math.max(
        o.height ?? 400,
        Math.max(...bottoms) - 12 + 12 - y,
      );
      const frame = add("frame", x, y, slot * timeline.count, height, {
        text: o.title ?? uiText("Zeitleiste"),
        color: o.color ?? C.white,
        timeline,
        z: -10000 + n,
      });
      for (const bar of placed)
        k.note(
          x + bar.column * slot + 12,
          bar.y,
          bar.text,
          bar.color ?? C.yellow,
          { w: bar.span * slot - 24, h: barH, size: 16, valign: "middle" },
        );
      return frame;
    },
    /** Groups objects so they move together. */
    group: (...items) => {
      const id = `${prefix}-g${++groups}`;
      for (const item of items) item.groupPath = [id];
      return items;
    },
    /** Title band with subtitle across the top. */
    header: (title, subtitle, width, o = {}) => {
      const band = k.shape("box", 0, 0, width, 110, title, {
        fill: o.color ?? C.green,
        stroke: o.color ?? C.green,
        ink: C.white,
        size: 44,
        bold: true,
        valign: "middle",
      });
      const sub = k.text(0, 124, width, 40, subtitle, {
        size: 20,
        ink: C.muted,
      });
      k.group(band, sub);
      return band;
    },
    /** „So geht's“ box with numbered steps. */
    help: (x, y, w, steps, o = {}) =>
      k.shape(
        "box",
        x,
        y,
        w,
        o.h ?? 60 + steps.length * 30,
        uiText("So geht's\n") + steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
        {
          fill: o.fill ?? C.sand,
          stroke: "#e2d6bf",
          size: 16,
          valign: "top",
        },
      ),
    /** Coloured zone with a title (locked background for notes). */
    zone: (x, y, w, h, title, fill, o = {}) => {
      const zone = k.shape("box", x, y, w, h, "", {
        fill,
        stroke: o.stroke ?? fill,
        z: 500 + n,
        ...(o.dash ? { dash: o.dash } : {}),
      });
      const label = k.text(x + 4, y + 6, w - 8, 40, title, {
        size: o.size ?? 22,
        bold: true,
        ink: o.ink ?? C.ink,
        ...(o.align ? { align: o.align } : {}),
      });
      const hint = o.hint
        ? k.text(x + 4, y + 50, w - 8, 36, o.hint, {
            size: 15,
            italic: true,
            ink: C.muted,
            ...(o.align ? { align: o.align } : {}),
          })
        : null;
      k.group(zone, label, ...(hint ? [hint] : []));
      return zone;
    },
  };
  return k;
}
