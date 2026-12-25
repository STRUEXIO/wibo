import { uiLocale } from "../shared/i18n.mjs";
import { tableText } from "./table.ts";
import type { Item } from "./model.ts";
import { labels, renderBox } from "./geometry.ts";
export type Camera = { x: number; y: number; z: number };
export type Rectangle = { x: number; y: number; width: number; height: number };
export type SearchKind = "all" | Item["type"];
export const normalizeSearch = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(uiLocale());

/** Search is read-only: locked objects stay discoverable, tombstones do not. */
export function findBoardItems(items: Item[], query: string, kind: SearchKind) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  return items
    .filter((item) => {
      if (item.isDeleted || (kind !== "all" && item.type !== kind))
        return false;
      const text = normalizeSearch(
        `${item.text} ${tableText(item, " ")} ${labels[item.type]}`,
      );
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

export function nextResult<T extends { id: string }>(
  results: T[],
  current: string | undefined,
  step: -1 | 1,
) {
  if (!results.length) return undefined;
  const index = results.findIndex((item) => item.id === current);
  return results[
    index < 0
      ? step === 1
        ? 0
        : results.length - 1
      : (index + step + results.length) % results.length
  ];
}

export function sceneMap(items: Item[]) {
  const visible = items.filter((item) => !item.isDeleted);
  const boxes = visible.map((item) => renderBox(item, visible));
  if (!boxes.length)
    return { boxes, area: { x: -140, y: -80, width: 280, height: 160 } };
  const minX = Math.min(...boxes.map((b) => b.x)),
    minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width)),
    maxY = Math.max(...boxes.map((b) => b.y + b.height));
  const width = Math.max(
      280,
      (maxX - minX) * 1.15,
      (maxY - minY) * 1.15 * 1.75,
    ),
    height = width / 1.75;
  return {
    boxes,
    area: {
      x: (minX + maxX - width) / 2,
      y: (minY + maxY - height) / 2,
      width,
      height,
    },
  };
}

export function visibleWorld(
  view: Camera,
  size: { width: number; height: number },
): Rectangle {
  return {
    x: -view.x / view.z,
    y: -view.y / view.z,
    width: size.width / view.z,
    height: size.height / view.z,
  };
}
export function centerCamera(
  point: { x: number; y: number },
  view: Camera,
  size: { width: number; height: number },
): Camera {
  return {
    z: view.z,
    x: size.width / 2 - point.x * view.z,
    y: size.height / 2 - point.y * view.z,
  };
}
export function mapPoint(area: Rectangle, u: number, v: number) {
  return {
    x: area.x + Math.max(0, Math.min(1, u)) * area.width,
    y: area.y + Math.max(0, Math.min(1, v)) * area.height,
  };
}
