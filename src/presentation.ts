import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { inBox, editable } from "./editor.ts";
import { orderedFrames } from "./frame-order.ts";
import { renderBox } from "./geometry.ts";

/** Agenda order is independent from the visual layer order. */
export function presentationFrames(items: Item[]): Item[] {
  return orderedFrames(items);
}
export function moveSlide(
  items: Item[],
  id: string,
  direction: -1 | 1,
): Item[] {
  const frames = orderedFrames(items),
    index = frames.findIndex((i) => i.id === id);
  if (index < 0 || index + direction < 0 || index + direction >= frames.length)
    return [];
  [frames[index], frames[index + direction]] = [
    frames[index + direction],
    frames[index],
  ];
  const changes = frames.flatMap((i, n) =>
    i.frameOrder === n ? [] : [update(i, { frameOrder: n })],
  );
  if (changes.some((i) => !editable(i)))
    throw new Error(
      uiText("Die Reihenfolge betrifft gesperrte Rahmen. Bitte diese zuerst entsperren."),
    );
  return changes;
}
export function slideIndex(frames: Item[], id: string, previous = 0): number {
  if (!frames.length) return -1;
  const current = frames.findIndex((i) => i.id === id);
  return current >= 0
    ? current
    : Math.min(Math.max(0, previous), frames.length - 1);
}
export function slideObjects(frame: Item, scene: Item[]): Item[] {
  return scene
    .filter((i) => !i.isDeleted)
    .filter(
      (i) =>
        i.type !== "frame" ||
        i.id === frame.id ||
        (i.x >= frame.x &&
          i.y >= frame.y &&
          i.x + i.width <= frame.x + frame.width &&
          i.y + i.height <= frame.y + frame.height),
    )
    .map((i) => renderBox(i, scene))
    .filter((i) => inBox(i, frame))
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index));
}
/** All visible objects touching a board region, in drawing order. */
export function regionObjects(
  box: { x: number; y: number; width: number; height: number },
  scene: Item[],
): Item[] {
  return scene
    .filter((i) => !i.isDeleted)
    .map((i) => renderBox(i, scene))
    .filter((i) => inBox(i, box))
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index));
}
export function swipeSlide(
  dx: number,
  dy: number,
  elapsed: number,
): -1 | 0 | 1 {
  if (![dx, dy, elapsed].every(Number.isFinite)) return 0;
  if (
    elapsed > 1200 ||
    elapsed < 0 ||
    Math.abs(dx) < 48 ||
    Math.abs(dx) < Math.abs(dy) * 1.5
  )
    return 0;
  return dx < 0 ? 1 : -1;
}
