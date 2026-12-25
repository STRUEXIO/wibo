import { uiText } from "./i18n.mjs";
import { z } from "zod";

export const timerCommand = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      revision: z.number().int().nonnegative(),
      seconds: z.number().int().min(10).max(7200),
    })
    .strict(),
  ...["pause", "resume", "extend", "reset"].map((action) =>
    z
      .object({
        action: z.literal(action),
        revision: z.number().int().nonnegative(),
      })
      .strict(),
  ),
]);
export const emptyTimer = () => ({
  revision: 0,
  status: "idle",
  durationMs: 300000,
  remainingMs: 300000,
  endsAt: null,
  updatedBy: "",
});
export function timerRemaining(state, now) {
  return Math.max(
    0,
    state.status === "running" ? state.endsAt - now : state.remainingMs,
  );
}
export function timerPhase(state, now) {
  return state.status === "running" && timerRemaining(state, now) === 0
    ? "finished"
    : state.status;
}
export function formatTimer(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
export function changeTimer(state, input, now, actor) {
  const command = timerCommand.parse(input);
  const conflict = (message) => {
    throw Object.assign(new Error(message), { status: 409 });
  };
  if (command.revision !== state.revision)
    conflict(
      uiText("Der Timer wurde inzwischen geändert. Der aktuelle Stand wurde geladen; bitte erneut wählen."),
    );
  const next = { ...state, revision: state.revision + 1, updatedBy: actor };
  const remaining = timerRemaining(state, now);
  if (command.action === "start") {
    next.status = "running";
    next.durationMs = command.seconds * 1000;
    next.remainingMs = next.durationMs;
    next.endsAt = now + next.durationMs;
  } else if (command.action === "pause") {
    if (state.status !== "running" || remaining === 0)
      conflict(uiText("Nur ein laufender Timer kann pausiert werden."));
    next.status = "paused";
    next.remainingMs = remaining;
    next.endsAt = null;
  } else if (command.action === "resume") {
    if (state.status !== "paused")
      conflict(uiText("Nur ein pausierter Timer kann fortgesetzt werden."));
    next.status = "running";
    next.endsAt = now + remaining;
  } else if (command.action === "extend") {
    if (state.status === "idle" || remaining === 0)
      conflict(uiText("Bitte zuerst einen Timer starten."));
    if (remaining + 60000 > 7200000)
      conflict(uiText("Maximal 120 Minuten verbleibende Zeit."));
    next.remainingMs = remaining + 60000;
    if (state.status === "running") next.endsAt = now + next.remainingMs;
  } else {
    next.status = "idle";
    next.remainingMs = state.durationMs;
    next.endsAt = null;
  }
  return next;
}
