import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
import { orderedFrames } from "./frame-order.ts";
import { normalizeSearch } from "./navigation.ts";

export type AgendaFilter = "all" | "untimed" | "uninstructed";

/** Reveal the active section in the full agenda using the existing 20-row pages. */
export function agendaReveal(items: Item[], activeId?: string) {
  const frames = orderedFrames(items);
  const index = frames.findIndex((frame) => frame.id === activeId);
  if (index < 0) return undefined;
  return { id: frames[index].id, limit: Math.ceil((index + 1) / 20) * 20 };
}

/** Planned durations from the current section onward, never elapsed time. */
export function agendaRemaining(items: Item[], activeId?: string) {
  const frames = orderedFrames(items);
  const index = frames.findIndex((frame) => frame.id === activeId);
  if (index < 0) return undefined;
  const remaining = frames.slice(index);
  return {
    count: remaining.length,
    minutes: remaining.reduce(
      (sum, frame) => sum + (frame.frameMinutes ?? 0),
      0,
    ),
    unplanned: remaining.filter((frame) => frame.frameMinutes === undefined)
      .length,
  };
}

/** Number and timing always refer to the complete, live workshop order. */
export function agendaEntries(
  items: Item[],
  query = "",
  filter: AgendaFilter = "all",
) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  let plannedBefore = 0;
  return orderedFrames(items)
    .map((frame, index) => {
      const entry = { frame, number: index + 1, plannedBefore };
      plannedBefore += frame.frameMinutes ?? 0;
      return entry;
    })
    .filter(({ frame, number }) => {
      const text = normalizeSearch(
        `${number} ${frame.text || uiText("Rahmen")} ${frame.frameDescription || ""}`,
      );
      return (
        (filter !== "untimed" || frame.frameMinutes === undefined) &&
        (filter !== "uninstructed" || !frame.frameDescription?.trim()) &&
        words.every((word) => text.includes(word))
      );
    });
}
