import type { ParticipantActivity, ParticipantRole } from "./participants";

export type ParticipantView = {
  query: string;
  role: ParticipantRole;
  activity: ParticipantActivity;
  limit: number;
};
export function newParticipantView(): ParticipantView {
  return { query: "", role: "all", activity: "all", limit: 20 };
}
/** Live presence and reopening a panel must not collapse an expanded list. */
export function changeParticipantView(
  current: ParticipantView,
  change: Partial<Omit<ParticipantView, "limit">>,
): ParticipantView {
  const next = { ...current, ...change };
  return next.query === current.query &&
    next.role === current.role &&
    next.activity === current.activity
    ? current
    : { ...next, limit: 20 };
}
