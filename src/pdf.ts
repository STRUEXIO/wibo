import { uiText } from "../shared/i18n.mjs";
import { imageItem, type ImageAsset } from "./images.ts";
export function parsePages(input: string, count: number): number[] {
  const pages = new Set<number>();
  if (!input.trim())
    throw new Error(uiText("Bitte Seiten angeben, zum Beispiel 1-3, 5."));
  for (const part of input.split(",")) {
    const match = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part.trim());
    if (!match)
      throw new Error(uiText("Seiten als Zahlen oder Bereiche angeben: 1-3, 5."));
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 1 ||
      end > count ||
      end < start
    )
      throw new Error(uiText("Bitte Seiten zwischen 1 und {0} auswählen.", count));
    if (end - start >= 10) throw new Error(uiText("Maximal zehn Seiten je Import."));
    for (let p = start; p <= end; p++) pages.add(p);
    if (pages.size > 10) throw new Error(uiText("Maximal zehn Seiten je Import."));
  }
  return [...pages].sort((a, b) => a - b);
}
export function pdfPageItems(
  assets: ImageAsset[],
  center: { x: number; y: number },
  topZ: number,
) {
  if (!assets.length) return [];
  const items = assets.map((a) => imageItem(a, { x: 0, y: 0 }, 420));
  const columns = Math.min(3, items.length),
    rows = Math.ceil(items.length / columns);
  const cellWidth = Math.max(...items.map((i) => i.width)) + 32,
    cellHeight = Math.max(...items.map((i) => i.height)) + 48;
  return items.map((i, n) => ({
    ...i,
    x:
      center.x -
      (columns * cellWidth) / 2 +
      (n % columns) * cellWidth +
      (cellWidth - i.width) / 2,
    y:
      center.y - (rows * cellHeight) / 2 + Math.floor(n / columns) * cellHeight,
    z: topZ + n + 1,
  }));
}
export function pdfScale(width: number, height: number, maxEdge: number) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw new Error(uiText("Ungültige PDF-Seitengröße."));
  return Math.min(2, maxEdge / Math.max(width, height));
}
