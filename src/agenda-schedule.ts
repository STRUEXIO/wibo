import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
import { orderedFrames } from "./frame-order.ts";

export type AgendaTime = { start?: number; end?: number };

export function agendaTimeLabel(timing: AgendaTime) {
  return timing.start === undefined
    ? uiText("Uhrzeit offen · vorherige Zeitvorgabe fehlt")
    : timing.end === undefined
      ? uiText("Ab {0} · Ende offen", agendaClock(timing.start))
      : `${agendaClock(timing.start)} – ${agendaClock(timing.end)}`;
}

/** Wall-clock planning only: no date, timezone conversion or timer operation. */
export function agendaSchedule(items: Item[], startTime: string) {
  const entries = new Map<string, AgendaTime>();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime))
    return { entries, end: undefined, valid: false };
  const [hours, minutes] = startTime.split(":").map(Number);
  let cursor: number | undefined = hours * 60 + minutes;
  for (const frame of orderedFrames(items)) {
    const start = cursor;
    const duration = frame.frameMinutes;
    cursor =
      cursor !== undefined &&
      duration !== undefined &&
      Number.isInteger(duration) &&
      duration >= 1 &&
      duration <= 120
        ? cursor + duration
        : undefined;
    entries.set(frame.id, { start, end: cursor });
  }
  return { entries, end: entries.size ? cursor : undefined, valid: true };
}

export function agendaClock(minutes: number) {
  if (!Number.isSafeInteger(minutes) || minutes < 0)
    throw new Error(uiText("Ungültige Planzeit."));
  const days = Math.floor(minutes / 1440);
  const time = `${String(Math.floor((minutes % 1440) / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return time + (days ? ` (+${days} ${days === 1 ? uiText("Tag") : uiText("Tage")})` : "");
}
