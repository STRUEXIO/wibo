import { uiLocale } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";

export type TimelineUnit = "day" | "week" | "month";
export type Timeline = { start: string; unit: TimelineUnit; count: number };
export const TIMELINE_MAX_SLOTS = 40;
export const TIMELINE_SLOT_WIDTH = 220;

const parse = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Monday of the week / first of the month for a date (UTC). */
export function alignStart(date: string, unit: TimelineUnit) {
  const d = parse(date);
  if (unit === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (unit === "month") d.setUTCDate(1);
  return iso(d);
}
/** First day of slot `index`. */
export function slotDate(timeline: Timeline, index: number) {
  const d = parse(timeline.start);
  if (timeline.unit === "day") d.setUTCDate(d.getUTCDate() + index);
  if (timeline.unit === "week") d.setUTCDate(d.getUTCDate() + index * 7);
  if (timeline.unit === "month") d.setUTCMonth(d.getUTCMonth() + index);
  return iso(d);
}
/** Slot index that contains a date (may be outside 0..count-1). */
export function slotIndex(timeline: Timeline, date: string) {
  const a = parse(timeline.start),
    b = parse(date);
  if (timeline.unit === "month")
    return (
      (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
      b.getUTCMonth() -
      a.getUTCMonth()
    );
  const days = Math.floor((b.getTime() - a.getTime()) / 86400000);
  return Math.floor(days / (timeline.unit === "week" ? 7 : 1));
}
/** ISO 8601 calendar week. */
export function isoWeek(date: string) {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return (
    1 +
    Math.round(
      ((d.getTime() - firstThursday.getTime()) / 86400000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    )
  );
}
const weekdays = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
export function slotLabel(timeline: Timeline, index: number) {
  const date = slotDate(timeline, index);
  const d = parse(date);
  const locale = uiLocale();
  const en = locale === "en-GB";
  const format = (options: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString(locale, { ...options, timeZone: "UTC" });
  if (timeline.unit === "month") return format({ month: "long", year: "numeric" });
  const dm = en ? format({ day: "numeric", month: "short" })
    : `${d.getUTCDate()}.${d.getUTCMonth() + 1}.`;
  if (timeline.unit === "week") return `${en ? "Week" : "KW"} ${isoWeek(date)} · ${dm}`;
  return `${en ? format({ weekday: "short" }) : weekdays[d.getUTCDay()]} ${dm}`;
}
/** Columns of a timeline frame, one per slot. */
export function timelineColumns(timeline: Timeline) {
  return Array.from({ length: timeline.count }, (_, i) => ({
    id: `slot-${i}`,
    title: slotLabel(timeline, i),
  }));
}
/** Fractional x position (0..count) of a date inside the timeline. */
export function datePosition(timeline: Timeline, date: string) {
  const index = slotIndex(timeline, date);
  const start = parse(slotDate(timeline, index)).getTime(),
    end = parse(slotDate(timeline, index + 1)).getTime();
  return index + (parse(date).getTime() - start) / (end - start);
}
export const today = () => {
  const now = new Date();
  return iso(
    new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())),
  );
};
export const isTimeline = (item: Item) =>
  item.type === "frame" && !item.isDeleted && !!item.timeline;
