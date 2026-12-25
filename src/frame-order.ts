import type { Item } from "./model.ts";

export function orderedFrames(items: Item[]): Item[] {
  const created = items
    .filter((i) => i.type === "frame" && !i.isDeleted)
    .sort((a, b) => a.index.localeCompare(b.index) || a.id.localeCompare(b.id));
  const positions = new Map(created.map((i, n) => [i.id, n]));
  return [...created].sort(
    (a, b) =>
      (a.frameOrder ?? positions.get(a.id)!) -
        (b.frameOrder ?? positions.get(b.id)!) ||
      a.index.localeCompare(b.index) ||
      a.id.localeCompare(b.id),
  );
}

/** Copies append to the destination agenda while retaining source slide order. */
export function appendFrameOrders(
  copies: Item[],
  source: Item[],
  destination: Item[],
): Item[] {
  const existing = orderedFrames(destination);
  const base =
    Math.max(existing.length - 1, ...existing.map((i) => i.frameOrder ?? -1)) +
    1;
  const ranks = new Map(orderedFrames(source).map((i, n) => [i.id, n]));
  return copies.map((copy, n) =>
    copy.type === "frame"
      ? { ...copy, frameOrder: base + (ranks.get(source[n].id) ?? 0) }
      : copy,
  );
}
