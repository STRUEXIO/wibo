import type { AgendaFrame } from "../shared/flow.mjs";

const duration = (minutes: number) =>
  minutes >= 60
    ? `${Math.floor(minutes / 60)} Std.${minutes % 60 ? ` ${minutes % 60} Min.` : ""}`
    : `${minutes} Min.`;
export function delayLabel(delay: number | null) {
  if (delay === null) return "";
  if (Math.abs(delay) < 1) return "im Plan";
  return delay > 0
    ? `${duration(delay)} hinter Plan`
    : `${duration(-delay)} vor Plan`;
}

/** Expected end: current section ends at its planned length (or now). */
export function expectedEnd(
  frames: AgendaFrame[],
  frameId: string,
  stepStartedAt: number,
  now: number,
) {
  const index = frames.findIndex((f) => f.id === frameId);
  if (index < 0) return null;
  const current = frames[index];
  const rest = frames.slice(index + 1);
  if (
    current.minutes === undefined ||
    rest.some((f) => f.minutes === undefined)
  )
    return null;
  const sectionEnd = Math.max(now, stepStartedAt + current.minutes * 60000);
  return sectionEnd + rest.reduce((sum, f) => sum + f.minutes! * 60000, 0);
}
