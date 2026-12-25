import { uiText } from "../shared/i18n.mjs";
import { newItem, update, type Item } from "./model.ts";
import { movable } from "./editor.ts";
import {
  alignStart,
  slotDate,
  slotIndex,
  timelineColumns,
  today,
  TIMELINE_MAX_SLOTS,
  TIMELINE_SLOT_WIDTH,
  type Timeline,
} from "./timeline.ts";

/** Frame title bar and column header heights in board points. */
export const KANBAN_TITLE = 32;
export const KANBAN_HEADER = 40;
export const KANBAN_PAD = 12;
export const KANBAN_GAP = 12;
export const KANBAN_MIN_HEIGHT = 400;
export const KANBAN_MAX_COLUMNS = 12;

export type KanbanColumn = { id: string; title: string; limit?: number };

/** Frames whose cards are arranged in columns: kanbans and timelines. */
export const isKanban = (item: Item) =>
  item.type === "frame" &&
  !item.isDeleted &&
  (!!item.kanbanColumns?.length || !!item.timeline);
/** Columns of a kanban or the date slots of a timeline. */
export function columnsOf(frame: Item): KanbanColumn[] {
  if (frame.timeline) return timelineColumns(frame.timeline);
  return frame.kanbanColumns || [];
}

const cardTypes = new Set<Item["type"]>([
  "rectangle",
  "box",
  "text",
  "ellipse",
  "diamond",
  "image",
]);
/** Objects that are arranged as cards: simple, ungrouped, not locked. */
export const isCard = (item: Item) =>
  !item.isDeleted &&
  cardTypes.has(item.type) &&
  !item.groupPath?.length &&
  movable(item) &&
  (item.lock ?? "none") === "none";

export function columnWidth(kanban: Item) {
  return kanban.width / (columnsOf(kanban).length || 1);
}
const center = (item: Item) => ({
  x: item.x + item.width / 2,
  y: item.y + item.height / 2,
});
/** Column index under a board point, or -1 outside the card area. */
export function columnAt(kanban: Item, point: { x: number; y: number }) {
  const top = kanban.y + KANBAN_TITLE;
  if (
    point.x < kanban.x ||
    point.x > kanban.x + kanban.width ||
    point.y < top ||
    point.y > kanban.y + kanban.height
  )
    return -1;
  const count = columnsOf(kanban).length || 1;
  return Math.min(
    count - 1,
    Math.max(0, Math.floor((point.x - kanban.x) / columnWidth(kanban))),
  );
}
/** Point that decides the column: timelines use a card's left part, so a
 * bar spanning several periods belongs to the period where it starts. */
function anchor(item: Item, frame: Item) {
  return frame.timeline
    ? {
        x: item.x + Math.min(item.width, columnWidth(frame)) / 2,
        y: item.y + item.height / 2,
      }
    : center(item);
}
/** The topmost kanban whose card area contains the item's center. */
function kanbanFor(item: Item, kanbans: Item[]) {
  for (let i = kanbans.length - 1; i >= 0; i--)
    if (columnAt(kanbans[i], anchor(item, kanbans[i])) >= 0) return kanbans[i];
  return undefined;
}
const sortKey = (a: Item, b: Item) =>
  center(a).y - center(b).y || a.x - b.x || a.id.localeCompare(b.id);

/**
 * Cards of one kanban per column, in order. Order follows vertical position,
 * so dropping a card between two others places it there.
 */
export function kanbanCards(kanban: Item, scene: Item[]) {
  const kanbans = scene.filter(isKanban);
  const columns: Item[][] = columnsOf(kanban).map(() => []);
  for (const item of scene) {
    if (!isCard(item) || kanbanFor(item, kanbans)?.id !== kanban.id) continue;
    columns[columnAt(kanban, anchor(item, kanban))]?.push(item);
  }
  return columns.map((cards) => cards.sort(sortKey));
}

/** Stack the given cards per column and grow the frame to fit them. */
/**
 * Timelines: a card wider than one period becomes a bar over several
 * periods. Cards are packed from the top (in order of their height on the
 * board) into the lowest free row of all periods they cover.
 */
function placeTimeline(frame: Item, columns: Item[][]): Item[] {
  const width = columnWidth(frame),
    count = columns.length;
  const top = frame.y + KANBAN_TITLE + KANBAN_HEADER + KANBAN_PAD;
  const bottoms = Array(count).fill(top);
  const entries = columns
    .flatMap((cards, column) => cards.map((card, i) => ({ card, column, i })))
    .sort(
      (a, b) =>
        a.card.y - b.card.y ||
        a.column - b.column ||
        a.i - b.i ||
        a.card.id.localeCompare(b.card.id),
    );
  const changes: Item[] = [];
  for (const { card, column } of entries) {
    const span = Math.max(
      1,
      Math.min(
        count - column,
        Math.round((card.width + 2 * KANBAN_PAD) / width),
      ),
    );
    const covered = bottoms.slice(column, column + span);
    const y = Math.max(...covered);
    const x = Math.round(frame.x + column * width + KANBAN_PAD);
    const cardWidth = Math.max(40, Math.round(span * width - 2 * KANBAN_PAD));
    if (card.x !== x || card.y !== y || card.width !== cardWidth)
      changes.push(update(card, { x, y, width: cardWidth }));
    for (let c = column; c < column + span; c++)
      bottoms[c] = y + card.height + KANBAN_GAP;
  }
  const bottom = Math.max(
    frame.y + KANBAN_MIN_HEIGHT,
    ...bottoms.map((b) => b - KANBAN_GAP + KANBAN_PAD),
  );
  const height = Math.min(10000, Math.max(frame.height, bottom - frame.y));
  if (height !== frame.height) changes.push(update(frame, { height }));
  return changes;
}
function placeColumns(kanban: Item, columns: Item[][]): Item[] {
  if (kanban.timeline) return placeTimeline(kanban, columns);
  const width = columnWidth(kanban);
  const changes: Item[] = [];
  let bottom = kanban.y + KANBAN_MIN_HEIGHT;
  columns.forEach((cards, column) => {
    let y = kanban.y + KANBAN_TITLE + KANBAN_HEADER + KANBAN_PAD;
    const x = Math.round(kanban.x + column * width + KANBAN_PAD);
    const cardWidth = Math.max(40, Math.round(width - 2 * KANBAN_PAD));
    for (const card of cards) {
      // Cards keep their height; everything gets the column width.
      if (card.x !== x || card.y !== y || card.width !== cardWidth)
        changes.push(update(card, { x, y, width: cardWidth }));
      y += card.height + KANBAN_GAP;
    }
    bottom = Math.max(bottom, y - KANBAN_GAP + KANBAN_PAD);
  });
  const height = Math.min(10000, Math.max(kanban.height, bottom - kanban.y));
  if (height !== kanban.height) changes.push(update(kanban, { height }));
  return changes;
}
export function layoutKanban(kanban: Item, scene: Item[]): Item[] {
  return placeColumns(kanban, kanbanCards(kanban, scene));
}

/**
 * Applied to every local change: kanbans that are touched (moved cards,
 * new cards, resized or re-columned boards) are laid out again. Returns the
 * proposed items plus the resulting card and frame changes.
 */
export function arrangeKanbans(scene: Item[], proposed: Item[]): Item[] {
  const before = new Map(scene.map((i) => [i.id, i]));
  const after = new Map(scene.map((i) => [i.id, i]));
  for (const item of proposed) after.set(item.id, item);
  const kanbansBefore = scene.filter(isKanban);
  const kanbansAfter = [...after.values()].filter(isKanban);
  const touched = new Set<string>();
  for (const item of proposed) {
    const old = before.get(item.id);
    if (isKanban(item)) {
      // A newly placed kanban does not pull in objects lying underneath.
      if (
        old &&
        (old.width !== item.width ||
          old.height !== item.height ||
          JSON.stringify([old.kanbanColumns, old.timeline]) !==
            JSON.stringify([item.kanbanColumns, item.timeline]))
      )
        touched.add(item.id);
      continue;
    }
    if (item.type === "frame") continue;
    if (
      old &&
      old.x === item.x &&
      old.y === item.y &&
      old.width === item.width &&
      old.height === item.height &&
      old.isDeleted === item.isDeleted
    )
      continue;
    const from = old && isCard(old) && kanbanFor(old, kanbansBefore);
    const to = isCard(item) && kanbanFor(item, kanbansAfter);
    if (from) touched.add(from.id);
    if (to) touched.add(to.id);
  }
  if (!touched.size) return proposed;
  const moved = new Set(proposed.map((i) => i.id));
  const result = new Map(proposed.map((i) => [i.id, i]));
  for (const id of touched) {
    const kanban = after.get(id);
    if (!kanban || !isKanban(kanban)) continue;
    const previous = kanbansBefore.find((k) => k.id === id);
    const count = columnsOf(kanban).length;
    const columns: { card: Item; at: number }[][] = Array.from(
      { length: count },
      () => [],
    );
    for (const card of after.values()) {
      if (!isCard(card)) continue;
      // Changed cards count where they are now; untouched cards where they
      // were, so resizing a kanban keeps every card in its column.
      const [probe, frames] =
        moved.has(card.id) || !previous
          ? [card, kanbansAfter]
          : [before.get(card.id)!, kanbansBefore];
      if (!probe || !isCard(probe)) continue;
      const owner = kanbanFor(probe, frames);
      if (owner?.id !== id) continue;
      const c = anchor(probe, owner);
      columns[Math.min(count - 1, Math.max(0, columnAt(owner, c)))].push({
        card,
        at: c.y - owner.y,
      });
    }
    const ordered = columns.map((list) =>
      list
        .sort(
          (a, b) =>
            a.at - b.at ||
            a.card.x - b.card.x ||
            a.card.id.localeCompare(b.card.id),
        )
        .map((entry) => entry.card),
    );
    for (const change of placeColumns(kanban, ordered)) {
      const base = result.get(change.id);
      const merged = base
        ? {
            ...base,
            x: change.x,
            y: change.y,
            width: change.width,
            height: change.height,
          }
        : change;
      result.set(change.id, merged);
      after.set(change.id, merged);
    }
  }
  return [...result.values()];
}

const defaultColumns = () => [uiText("Offen"), uiText("In Arbeit"), uiText("Erledigt")];
/** A new kanban frame centered on a board point. */
export function newKanban(point: { x: number; y: number }, scene: Item[]) {
  const columns = defaultColumns().map((title) => ({
    id: crypto.randomUUID(),
    title,
  }));
  const width = 280 * columns.length;
  return {
    ...newItem(
      "frame",
      Math.round(point.x - width / 2),
      Math.round(point.y - KANBAN_MIN_HEIGHT / 2),
      "#ffffff",
    ),
    width,
    height: KANBAN_MIN_HEIGHT,
    text: "Kanban",
    kanbanColumns: columns,
    z:
      Math.min(0, ...scene.filter((i) => !i.isDeleted).map((i) => i.z ?? 0)) -
      1,
  } satisfies Item;
}

/**
 * Apply edited columns. Cards of removed columns move to the nearest
 * remaining column; the frame keeps the column width when columns are added
 * or removed.
 */
export function editKanbanColumns(
  kanban: Item,
  columns: KanbanColumn[],
  scene: Item[],
): Item[] {
  if (!columns.length || columns.length > KANBAN_MAX_COLUMNS)
    throw new Error(uiText("Bitte 1 bis {0} Spalten anlegen.", KANBAN_MAX_COLUMNS));
  if (columns.some((c) => c.title.trim().length > 80))
    throw new Error(uiText("Spaltennamen höchstens 80 Zeichen."));
  const old = kanban.kanbanColumns || [];
  const oldCards = old.length ? kanbanCards(kanban, scene) : [];
  const width = old.length
    ? Math.min(
        10000,
        Math.max(120, Math.round(columnWidth(kanban) * columns.length)),
      )
    : kanban.width;
  const next = update(kanban, {
    width,
    kanbanColumns: columns.map((c) => ({
      id: c.id,
      title: c.title.trim(),
      ...(c.limit ? { limit: c.limit } : {}),
    })),
  });
  // Cards follow their column (by id); cards of removed columns go to the
  // nearest remaining column on the left, else the first one.
  const grouped: Item[][] = columns.map(() => []);
  old.forEach((column, index) => {
    let target = columns.findIndex((c) => c.id === column.id);
    for (let i = index - 1; target < 0 && i >= 0; i--)
      target = columns.findIndex((c) => c.id === old[i].id);
    grouped[Math.max(0, target)].push(...(oldCards[index] || []));
  });
  const laid = placeColumns(next, grouped);
  const grown = laid.find((i) => i.id === next.id);
  return [
    grown ? { ...next, height: grown.height } : next,
    ...laid.filter((i) => i.id !== next.id),
  ];
}

/** A new timeline frame (one slot per day, week or month) at a board point. */
export function newTimeline(
  point: { x: number; y: number },
  scene: Item[],
  timeline: Timeline = {
    start: alignStart(today(), "week"),
    unit: "week",
    count: 8,
  },
) {
  const width = TIMELINE_SLOT_WIDTH * timeline.count;
  return {
    ...newItem(
      "frame",
      Math.round(point.x - width / 2),
      Math.round(point.y - KANBAN_MIN_HEIGHT / 2),
      "#ffffff",
    ),
    width,
    height: KANBAN_MIN_HEIGHT,
    text: uiText("Zeitleiste"),
    timeline,
    z:
      Math.min(0, ...scene.filter((i) => !i.isDeleted).map((i) => i.z ?? 0)) -
      1,
  } satisfies Item;
}

/**
 * Change start, unit or length of a timeline. Cards keep their date where
 * possible; cards outside the new range go to the first or last slot.
 */
export function editTimeline(
  frame: Item,
  timeline: Timeline,
  scene: Item[],
): Item[] {
  if (
    !Number.isInteger(timeline.count) ||
    timeline.count < 1 ||
    timeline.count > TIMELINE_MAX_SLOTS
  )
    throw new Error(uiText("Bitte 1 bis {0} Zeitabschnitte wählen.", TIMELINE_MAX_SLOTS));
  const aligned = {
    ...timeline,
    start: alignStart(timeline.start, timeline.unit),
  };
  const oldCount = columnsOf(frame).length;
  const slot = oldCount ? columnWidth(frame) : TIMELINE_SLOT_WIDTH;
  const next = update(frame, {
    timeline: aligned,
    kanbanColumns: undefined,
    width: Math.min(10000, Math.max(120, Math.round(slot * aligned.count))),
  });
  const grouped: Item[][] = Array.from({ length: aligned.count }, () => []);
  if (oldCount) {
    const cards = kanbanCards(frame, scene);
    cards.forEach((list, index) => {
      const date = frame.timeline ? slotDate(frame.timeline, index) : undefined;
      const target = date
        ? slotIndex(aligned, date)
        : Math.round((index * aligned.count) / oldCount);
      grouped[Math.max(0, Math.min(aligned.count - 1, target))].push(...list);
    });
  }
  const laid = placeColumns(next, grouped);
  const grown = laid.find((i) => i.id === next.id);
  return [
    grown ? { ...next, height: grown.height } : next,
    ...laid.filter((i) => i.id !== next.id),
  ];
}
