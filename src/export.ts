import { uiText } from "../shared/i18n.mjs";
import { richLines } from "./rich-layout.ts";
import { localRotation } from "../shared/rotation.mjs";
import type { Item, Scene } from "./model.ts";
import { bounds, expandGroups, type Box } from "./editor.ts";
import { layoutUnits } from "./layout.ts";
import { connectorPath, isConnector, renderBox } from "./geometry.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { textBox, textFormat } from "./text-format.ts";
import { connectionLabel, labelFont, labelSize } from "./connection-label.ts";
import { connectionPaint, markerShapes } from "../shared/connection-style.mjs";
import { strokePaint } from "../shared/stroke-style.mjs";
import { imageViewport } from "../shared/image-crop.mjs";
import { KANBAN_HEADER, KANBAN_TITLE, columnsOf } from "./kanban.ts";
import { columnFractions } from "./table.ts";

export const exportFont = '"Segoe UI", Arial, sans-serif';
export type Measure = (
  text: string,
  size: number,
  weight: number,
  italic: boolean,
) => number;
const xml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

export function exportItems(scene: Item[], selected?: string[]): Item[] {
  const include =
    selected &&
    new Set([
      ...expandGroups(scene, selected).map((i) => i.id),
      ...layoutUnits(scene, selected).flatMap((u) => u.items.map((i) => i.id)),
    ]);
  const items = scene
    .filter((i) => !i.isDeleted && (!include || include.has(i.id)))
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index));
  if (!items.length)
    throw new Error(uiText("Keine Objekte zum Exportieren ausgewählt."));
  if (items.length > 2000)
    throw new Error(uiText("Bitte höchstens 2.000 Objekte auf einmal exportieren."));
  return items;
}
export function exportBounds(items: Item[], scene: Item[]): Box {
  const b = bounds(items.map((i) => renderBox(i, scene)));
  return {
    x: b.x - 24,
    y: b.y - 24,
    width: b.width + 48,
    height: b.height + 48,
  };
}
export function rasterSize(box: Box, scale: number) {
  const factor = Math.min(
    scale,
    4096 / box.width,
    4096 / box.height,
    Math.sqrt(16000000 / (box.width * box.height)),
  );
  return {
    width: Math.max(1, Math.floor(box.width * factor)),
    height: Math.max(1, Math.floor(box.height * factor)),
  };
}

/** Word wrapping with long-word fallback, bounded by the visible text box. */
export function wrapText(
  text: string,
  width: number,
  maxLines: number,
  measure: (s: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const token of paragraph.split(/(\s+)/).filter(Boolean)) {
      if (line && measure(line + token) > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (lines.length >= maxLines) return lines.slice(0, maxLines);
      if (!line && /^\s+$/.test(token)) continue;
      for (const character of token) {
        if (line && measure(line + character) > width) {
          lines.push(line);
          line = "";
        }
        if (lines.length >= maxLines) return lines.slice(0, maxLines);
        line += character;
      }
    }
    lines.push(line.trimEnd());
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

export function renderSvg(
  scene: Scene,
  items: Item[],
  images: Map<string, string>,
  measure: Measure,
  white = true,
  viewport?: Box,
): { svg: string; box: Box } {
  const validated = sceneSchema.parse(scene);
  const live = validated.elements;
  const selectedIds = new Set(items.map((i) => i.id));
  items = exportItems(live.filter((i) => selectedIds.has(i.id)));
  if (!items.length) throw new Error(uiText("Keine Objekte zum Exportieren."));
  const box = viewport ?? exportBounds(items, live);
  const defs: string[] = [];
  const parts: string[] = [];
  let bytes = 0;
  for (const [n, i] of items.entries()) {
    const s = i.stroke ?? "#34564c",
      b = renderBox(i, live);
    const contour = strokePaint(i),
      fill = i.fillStyle === "none" ? "none" : i.color;
    const shapeStroke = `stroke="${s}" stroke-width="${contour.width}" stroke-linejoin="round" stroke-linecap="${contour.style === "dotted" ? "round" : "butt"}"${contour.dash ? ` stroke-dasharray="${contour.dash}"` : ""}`;
    let body = "";
    if (i.type === "image") {
      const data = images.get(i.assetId!);
      if (
        !data ||
        !/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(data)
      )
        throw new Error(
          uiText("Ein Bild ist nicht verfügbar. Der Export wurde abgebrochen."),
        );
      const viewport = imageViewport(i);
      body = `<svg width="${i.width}" height="${i.height}" viewBox="${viewport.viewBox}" overflow="hidden"><image width="${viewport.width}" height="${viewport.height}" preserveAspectRatio="xMidYMid meet" href="${data}"/></svg>`;
    } else if (i.type === "audio" || i.type === "video") {
      body = `<rect width="${i.width}" height="${i.height}" rx="10" fill="#edf2f0" stroke="#34564c"/><text x="16" y="30" font-size="16" fill="#283e32">${i.type === "video" ? "Video" : uiText("Audio")} · ${xml(i.text.slice(0, 60))}</text><text x="16" y="54" font-size="12" fill="#34564c">Auf dem Board abspielen</text>`;
    } else if (isConnector(i)) {
      const route = connectorPath(i, live);
      const label = connectionLabel(i, route);
      const points = route.map((p) => `${p.x - b.x},${p.y - b.y}`).join(" ");
      const paint = connectionPaint(i);
      for (const end of ["start", "end"] as const) {
        const kind = paint[end];
        if (kind === "none") continue;
        const shape = markerShapes[kind];
        defs.push(
          `<marker id="${end === "end" ? "arrow" : "start"}${n}" markerUnits="userSpaceOnUse" viewBox="-24 -12 48 24" markerWidth="48" markerHeight="24" refX="0" refY="0" orient="auto-start-reverse"><path d="${shape.path}" fill="${shape.fill === "stroke" ? s : "white"}" stroke="${kind === "arrow" ? "none" : s}" stroke-width="1"/></marker>`,
        );
      }
      body = `<polyline points="${points}" fill="none" stroke="${s}" stroke-width="${paint.strokeWidth}" stroke-linejoin="round" stroke-linecap="${paint.strokeStyle === "dotted" ? "round" : "butt"}"${paint.dash ? ` stroke-dasharray="${paint.dash}"` : ""}${paint.start !== "none" ? ` marker-start="url(#start${n})"` : ""}${paint.end !== "none" ? ` marker-end="url(#arrow${n})"` : ""}/>`;
      if (label) {
        body += `<rect x="${label.x - b.x}" y="${label.y - b.y}" width="${label.width}" height="${label.height}" rx="6" fill="white" stroke="#c9d8ce"/>`;
        body += `<text font-family="${xml(labelFont)}" font-size="${labelSize}" fill="#283e32" text-anchor="middle">${label.lines.map((line, row) => `<tspan x="${label.center.x - b.x}" y="${label.y - b.y + 24 + row * 20}"${label.widths[row] ? ` textLength="${label.widths[row]}" lengthAdjust="spacingAndGlyphs"` : ""}>${xml(line)}</tspan>`).join("")}</text>`;
      }
    } else if (i.type === "pen") {
      const points = i.points!;
      body =
        points.length === 1
          ? `<circle cx="${points[0].x * i.width}" cy="${points[0].y * i.height}" r="${contour.dotRadius}" fill="${s}"/>`
          : `<polyline points="${points.map((p) => `${p.x * i.width},${p.y * i.height}`).join(" ")}" fill="none" stroke="${s}" stroke-width="${contour.width}"${contour.dash ? ` stroke-dasharray="${contour.dash}"` : ""} stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (i.type === "table") {
      body = tableSvg(i, s, measure, `t${n}`, defs);
    } else {
      if (i.type === "frame")
        body = `<rect width="${i.width}" height="${i.height}" rx="6" fill="${i.color}" fill-opacity=".4" stroke="${s}" stroke-opacity=".5" stroke-width="1.5"/><rect width="${i.width}" height="32" rx="6" fill="${i.color}"/>${kanbanSvg(i, s, measure)}`;
      else if (i.type === "ellipse")
        body = `<ellipse cx="${i.width / 2}" cy="${i.height / 2}" rx="${i.width / 2}" ry="${i.height / 2}" fill="${fill}" ${shapeStroke}/>`;
      else if (i.type === "diamond")
        body = `<polygon points="${i.width / 2},0 ${i.width},${i.height / 2} ${i.width / 2},${i.height} 0,${i.height / 2}" fill="${fill}" ${shapeStroke}/>`;
      else if (i.type !== "text")
        body = `<rect width="${i.width}" height="${i.height}" rx="${i.type === "box" ? 8 : 3}" fill="${fill}"${i.type === "box" ? ` ${shapeStroke}` : ""}/>`;
      const frame = i.type === "frame",
        style = textFormat(i),
        size = frame ? 14 : style.fontSize,
        weight = frame ? 650 : style.fontWeight,
        italic = !frame && style.fontStyle === "italic";
      const { x, y, width, height } = textBox(i);
      if (i.richText) {
        const lines = richLines(
          i,
          width,
          Math.ceil(height / (size * 1.4)),
          measure,
        );
        const align = style.textAlign;
        const tx =
          x + (align === "center" ? width / 2 : align === "right" ? width : 0);
        const spare = Math.max(0, height - lines.length * size * 1.4);
        const offset =
          style.verticalAlign === "top"
            ? 0
            : style.verticalAlign === "middle"
              ? spare / 2
              : spare;
        defs.push(
          `<clipPath id="text${n}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath>`,
        );
        body += `<text clip-path="url(#text${n})" font-family="${xml(exportFont)}" font-size="${size}" font-weight="${weight}" font-style="${italic ? "italic" : "normal"}" text-anchor="${align === "center" ? "middle" : align === "right" ? "end" : "start"}" fill="${style.textColor}" xml:space="preserve">${lines.map((runs, row) => `<tspan x="${tx}" y="${y + offset + size + row * size * 1.4}">${runs.map((r) => `<tspan${r.bold === undefined ? "" : ` font-weight="${r.bold ? 700 : 400}"`}${r.italic === undefined ? "" : ` font-style="${r.italic ? "italic" : "normal"}"`}${r.underline ? ` text-decoration="underline"` : ""}${r.color ? ` fill="${r.color}"` : ""}>${xml(r.text)}</tspan>`).join("")}</tspan>`).join("")}</text>`;
      } else {
        const lines = wrapText(
          i.text || (frame ? uiText("Rahmen") : ""),
          width,
          frame ? 1 : Math.ceil(height / (size * 1.4)),
          (t) => measure(t, size, weight, italic),
        );
        const align = frame ? "left" : style.textAlign;
        const textX =
          x + (align === "center" ? width / 2 : align === "right" ? width : 0);
        const anchor =
          align === "center" ? "middle" : align === "right" ? "end" : "start";
        const spareHeight = Math.max(0, height - lines.length * size * 1.4);
        const offset =
          frame || style.verticalAlign === "top"
            ? 0
            : style.verticalAlign === "middle"
              ? spareHeight / 2
              : spareHeight;
        defs.push(
          `<clipPath id="text${n}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath>`,
        );
        body += `<text clip-path="url(#text${n})" font-family="${xml(exportFont)}" font-size="${size}" font-weight="${weight}" font-style="${italic ? "italic" : "normal"}" text-anchor="${anchor}" fill="${frame ? "#34564c" : style.textColor}" xml:space="preserve">${lines.map((line, index) => `<tspan x="${textX}" y="${y + offset + size + index * size * 1.4}">${xml(line)}</tspan>`).join("")}</text>`;
      }
    }
    bytes += new TextEncoder().encode(body).length;
    if (bytes > 40 * 1024 * 1024)
      throw new Error(
        uiText("Der Export ist zu groß (maximal 40 MB). Bitte eine kleinere Auswahl exportieren."),
      );
    parts.push(
      `<g transform="translate(${b.x},${b.y})${localRotation(i) ? " " + localRotation(i) : ""}">${body}</g>`,
    );
  }
  return {
    box,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}"><defs>${defs.join("")}</defs>${white ? `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="white"/>` : ""}${parts.join("")}</svg>`,
  };
}

/** Column dividers and headers of a kanban frame (export). */
function kanbanSvg(frame: Item, stroke: string, measure: Measure) {
  const columns = columnsOf(frame);
  const width = frame.width / (columns.length || 1);
  return columns
    .map((column, index) => {
      const x = index * width;
      const title = wrapText(column.title || uiText("Spalte"), width - 28, 1, (t) =>
        measure(t, 13, 650, false),
      )[0];
      return (
        (index
          ? `<line x1="${x}" x2="${x}" y1="${KANBAN_TITLE}" y2="${frame.height}" stroke="${stroke}" stroke-opacity=".25"/>`
          : "") +
        `<rect x="${x + 6}" y="${KANBAN_TITLE + 4}" width="${Math.max(1, width - 12)}" height="${KANBAN_HEADER - 8}" rx="6" fill="${stroke}" fill-opacity=".08"/>` +
        `<text x="${x + 14}" y="${KANBAN_TITLE + 25}" font-family="${xml(exportFont)}" font-size="13" font-weight="650" fill="#34564c">${xml(title || "")}</text>`
      );
    })
    .join("");
}

/** Grid, header fill and clipped, wrapped cell texts of a table (export). */
function tableSvg(
  table: Item,
  stroke: string,
  measure: Measure,
  id: string,
  defs: string[],
) {
  const cells = table.tableCells || [[""]];
  const rows = cells.length,
    columns = cells[0].length;
  const fractions = columnFractions(table);
  const lefts = fractions.map((_, i) =>
    fractions.slice(0, i).reduce((sum, f) => sum + f * table.width, 0),
  );
  const h = table.height / rows;
  const size = 14,
    lineHeight = size * 1.35;
  let body = `<rect width="${table.width}" height="${table.height}" rx="4" fill="white"/>`;
  if (table.tableHeader)
    body += `<rect width="${table.width}" height="${h}" rx="4" fill="${table.color}"/>`;
  table.tableCellColors?.forEach((line, r) =>
    line.forEach((color, c) => {
      if (color)
        body += `<rect x="${lefts[c]}" y="${r * h}" width="${fractions[c] * table.width}" height="${h}" fill="${color}"/>`;
    }),
  );
  for (let c = 1; c < columns; c++)
    body += `<line x1="${lefts[c]}" x2="${lefts[c]}" y1="0" y2="${table.height}" stroke="${stroke}" stroke-opacity=".33"/>`;
  for (let r = 1; r < rows; r++)
    body += `<line x1="0" x2="${table.width}" y1="${r * h}" y2="${r * h}" stroke="${stroke}" stroke-opacity=".33"/>`;
  cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (!cell.trim()) return;
      const weight = r === 0 && table.tableHeader ? 650 : 400;
      const w = fractions[c] * table.width;
      const lines = wrapText(
        cell,
        Math.max(1, w - 16),
        Math.max(1, Math.floor((h - 8) / lineHeight)),
        (t) => measure(t, size, weight, false),
      );
      const clip = `${id}-${r}-${c}`;
      defs.push(
        `<clipPath id="${clip}"><rect x="${lefts[c] + 4}" y="${r * h + 2}" width="${Math.max(1, w - 8)}" height="${Math.max(1, h - 4)}"/></clipPath>`,
      );
      const top = r * h + (h - lines.length * lineHeight) / 2;
      body += `<text clip-path="url(#${clip})" font-family="${xml(exportFont)}" font-size="${size}" font-weight="${weight}" fill="#283e32" xml:space="preserve">${lines.map((line, index) => `<tspan x="${lefts[c] + 8}" y="${top + size + index * lineHeight}">${xml(line)}</tspan>`).join("")}</text>`;
    }),
  );
  body += `<rect width="${table.width}" height="${table.height}" rx="4" fill="none" stroke="${stroke}" stroke-width="1.5"/>`;
  return body;
}

export type TextRun = {
  rotation?: number;
  rotationCenter?: { x: number; y: number };
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
};
/**
 * Texts of the exported objects in board coordinates, for an invisible,
 * searchable text layer in PDF exports.
 */
export function exportTextRuns(scene: Scene, items: Item[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of items) {
    if (item.isDeleted) continue;
    if (item.type === "table") {
      const cells = item.tableCells || [];
      const fractions = columnFractions(item);
      const h = item.height / (cells.length || 1);
      cells.forEach((row, r) => {
        let left = item.x;
        row.forEach((cell, c) => {
          const w = fractions[c] * item.width;
          if (cell.trim())
            runs.push({
              text: cell,
              x: left + 8,
              y: item.y + r * h + 4,
              width: Math.max(1, w - 16),
              height: Math.max(1, h - 8),
              size: 14,
            });
          left += w;
        });
      });
      continue;
    }
    if (item.type === "frame") {
      const columns = columnsOf(item);
      const width = item.width / (columns.length || 1);
      columns.forEach((column, index) =>
        runs.push({
          text: column.title,
          x: item.x + index * width + 14,
          y: item.y + KANBAN_TITLE + 8,
          width: Math.max(1, width - 28),
          height: KANBAN_HEADER - 16,
          size: 13,
        }),
      );
    }
    if (!item.text.trim() || isConnector(item) || item.type === "pen") continue;
    const box = textBox(item);
    runs.push({
      text: item.text,
      rotation: item.rotation,
      rotationCenter: {
        x: item.x + item.width / 2,
        y: item.y + item.height / 2,
      },
      x: item.x + box.x,
      y: item.y + box.y,
      width: box.width,
      height: box.height,
      size: item.type === "frame" ? 14 : textFormat(item).fontSize,
    });
  }
  return runs.filter((run) => scene && run.text.trim());
}
