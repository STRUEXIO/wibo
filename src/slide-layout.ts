import { uiText } from "../shared/i18n.mjs";
/**
 * Presentation order from the board layout: rows from top to bottom, each
 * row from left to right ("eine Zeile = ein Thema").
 */
import { newItem, update, type Item } from "./model.ts";
import { editable, movable } from "./editor.ts";
import { frameContents } from "./frames.ts";
import { orderedFrames } from "./frame-order.ts";

const frames = (items: Item[]) =>
  items.filter((i) => i.type === "frame" && !i.isDeleted);

/**
 * Group frames into rows. A frame joins a row when its vertical centre lies
 * within the row's band, so slightly uneven rows and nested detail frames
 * still read as one row.
 */
export function frameRows(items: Item[]): Item[][] {
  const sorted = [...frames(items)].sort(
    (a, b) => a.y + a.height / 2 - (b.y + b.height / 2) || a.x - b.x,
  );
  const rows: { top: number; bottom: number; items: Item[] }[] = [];
  for (const frame of sorted) {
    const centre = frame.y + frame.height / 2;
    const row = rows.find((r) => centre >= r.top && centre <= r.bottom);
    if (row) {
      row.items.push(frame);
      row.top = Math.min(row.top, frame.y);
      row.bottom = Math.max(row.bottom, frame.y + frame.height);
    } else
      rows.push({
        top: frame.y,
        bottom: frame.y + frame.height,
        items: [frame],
      });
  }
  return rows
    .sort((a, b) => a.top - b.top)
    .map((r) =>
      r.items.sort(
        (a, b) =>
          a.x - b.x ||
          a.y - b.y ||
          a.index.localeCompare(b.index) ||
          a.id.localeCompare(b.id),
      ),
    );
}

export function framesByPosition(items: Item[]): Item[] {
  return frameRows(items).flat();
}

function renumber(order: Item[], changed = new Map<string, Item>()) {
  order.forEach((frame, n) => {
    if (frame.frameOrder === n) return;
    if (!editable(frame))
      throw new Error(
        uiText("Die Reihenfolge betrifft gesperrte Rahmen. Bitte diese zuerst entsperren."),
      );
    const base = changed.get(frame.id) ?? frame;
    changed.set(frame.id, update(base, { frameOrder: n }));
  });
  return changed;
}

/** Changes that set the presentation order to the reading order. */
export function sortFramesByPosition(items: Item[]): Item[] {
  return [...renumber(framesByPosition(items)).values()];
}

/** True when the current order already follows the layout. */
export function orderMatchesPosition(items: Item[]): boolean {
  const a = orderedFrames(items).map((f) => f.id),
    b = framesByPosition(items).map((f) => f.id);
  return a.length === b.length && a.every((id, n) => id === b[n]);
}

/**
 * Add a slide to the right of a frame. Later slides of the same row move
 * right together with their content; the new slide follows directly in the
 * presentation order.
 */
export function insertSlideAfter(
  items: Item[],
  frameId: string,
): { changes: Item[]; slide: Item } {
  const frame = frames(items).find((f) => f.id === frameId);
  if (!frame) throw new Error(uiText("Bitte einen Rahmen auswählen."));
  const row = frameRows(items).find((r) => r.some((f) => f.id === frameId))!;
  const right = row.filter(
    (f) => f.id !== frame.id && f.x >= frame.x + frame.width - 1,
  );
  const next = right[0],
    gap =
      next && next.x - (frame.x + frame.width) > 0
        ? next.x - (frame.x + frame.width)
        : Math.max(60, Math.round(frame.width * 0.075));
  const shift = frame.width + gap;
  const moving = new Map<string, Item>();
  for (const f of right) {
    moving.set(f.id, f);
    for (const content of frameContents(f, items))
      moving.set(content.id, content);
  }
  if ([...moving.values()].some((i) => !movable(i)))
    throw new Error(
      uiText("Rechts daneben liegen gesperrte Rahmen oder Inhalte. Bitte diese zuerst entsperren."),
    );
  const changed = new Map<string, Item>();
  for (const item of moving.values())
    changed.set(item.id, update(item, { x: item.x + shift }));
  const slide: Item = {
    ...newItem("frame", frame.x + frame.width + gap, frame.y, frame.color),
    width: frame.width,
    height: frame.height,
    text: uiText("Neue Folie"),
    z: frame.z,
  };
  const order = orderedFrames(items),
    at = order.findIndex((f) => f.id === frame.id);
  order.splice(at + 1, 0, slide);
  order.forEach((f, n) => {
    if (f.id === slide.id) slide.frameOrder = n;
    else if ((changed.get(f.id) ?? f).frameOrder !== n) {
      if (!editable(f))
        throw new Error(
          uiText("Die Reihenfolge betrifft gesperrte Rahmen. Bitte diese zuerst entsperren."),
        );
      changed.set(f.id, update(changed.get(f.id) ?? f, { frameOrder: n }));
    }
  });
  return { changes: [...changed.values(), slide], slide };
}
