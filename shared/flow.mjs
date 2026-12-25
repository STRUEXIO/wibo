import { uiText } from "./i18n.mjs";
import { z } from "zod";

/**
 * Moderated workshop flow of one board: shared planned start and the
 * currently running agenda section. Timer handling stays in timer.mjs.
 */
const revision = z.number().int().nonnegative();
const frameId = z.string().min(1).max(120);
export const flowCommand = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("schedule"),
      revision,
      startDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
      startTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("start"),
      revision,
      frameId,
      autoTimer: z.boolean(),
    })
    .strict(),
  z.object({ action: z.literal("goto"), revision, frameId }).strict(),
  z.object({ action: z.literal("stop"), revision }).strict(),
]);

export const emptyFlow = () => ({
  revision: 0,
  startDate: null,
  startTime: null,
  active: false,
  frameId: null,
  startedAt: null,
  stepStartedAt: null,
  autoTimer: true,
  steps: [],
  updatedBy: "",
});

/**
 * Applies a command. `frames` are the board's agenda frames in order
 * ({ id, minutes }). Returns the next state and whether the section changed.
 */
export function changeFlow(state, input, now, actor, frames) {
  const command = flowCommand.parse(input);
  const conflict = (message, status = 409) => {
    throw Object.assign(new Error(message), { status });
  };
  if (command.revision !== state.revision)
    conflict(
      uiText("Der Ablauf wurde inzwischen geändert. Der aktuelle Stand wurde geladen; bitte erneut wählen."),
    );
  const next = {
    ...emptyFlow(),
    ...state,
    revision: state.revision + 1,
    updatedBy: actor,
  };
  const known = (id) => {
    if (!frames.some((f) => f.id === id))
      conflict(uiText("Dieser Abschnitt ist nicht mehr Teil der Agenda."), 422);
  };
  let entered = false;
  if (command.action === "schedule") {
    if (!command.startTime && command.startDate)
      conflict(uiText("Bitte zum Datum auch eine Uhrzeit angeben."), 422);
    next.startDate = command.startDate;
    next.startTime = command.startTime;
  } else if (command.action === "start") {
    known(command.frameId);
    next.active = true;
    next.frameId = command.frameId;
    next.startedAt = now;
    next.stepStartedAt = now;
    next.autoTimer = command.autoTimer;
    next.steps = [{ frameId: command.frameId, at: now }];
    entered = true;
  } else if (command.action === "goto") {
    if (!state.active) conflict(uiText("Der Ablauf läuft nicht."));
    known(command.frameId);
    if (command.frameId !== state.frameId) {
      next.frameId = command.frameId;
      next.stepStartedAt = now;
      next.steps = [
        ...(state.steps || []),
        { frameId: command.frameId, at: now },
      ].slice(-200);
      entered = true;
    }
  } else {
    if (!state.active) conflict(uiText("Der Ablauf läuft nicht."));
    next.active = false;
    next.frameId = null;
    next.stepStartedAt = null;
    next.steps = [...(state.steps || []), { frameId: null, at: now }].slice(
      -200,
    );
  }
  return { flow: next, entered };
}

/**
 * Planned start (ms) of the shared schedule. Without a date the time refers
 * to the day the flow was started (or today).
 */
export function plannedStart(flow, reference = flow.startedAt ?? Date.now()) {
  if (!flow.startTime) return null;
  const day = new Date(reference);
  const date =
    flow.startDate ||
    `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  const at = new Date(`${date}T${flow.startTime}:00`);
  return Number.isNaN(at.getTime()) ? null : at.getTime();
}

/**
 * Delay of the current section against plan, in whole minutes (positive =
 * behind). The plan starts at the shared start, else when the run started.
 */
export function flowDelay(flow, frames) {
  if (!flow.active || !flow.frameId || !flow.stepStartedAt) return null;
  const index = frames.findIndex((f) => f.id === flow.frameId);
  if (index < 0) return null;
  const before = frames
    .slice(0, index)
    .reduce((sum, f) => sum + (f.minutes ?? 0), 0);
  const base = plannedStart(flow) ?? flow.startedAt;
  return Math.round((flow.stepStartedAt - (base + before * 60000)) / 60000);
}

/** Agenda frames in presentation order (same rule as the board). */
export function agendaFrames(elements) {
  const created = elements
    .filter((i) => i.type === "frame" && !i.isDeleted)
    .sort((a, b) => a.index.localeCompare(b.index) || a.id.localeCompare(b.id));
  const positions = new Map(created.map((i, n) => [i.id, n]));
  return [...created]
    .sort(
      (a, b) =>
        (a.frameOrder ?? positions.get(a.id)) -
          (b.frameOrder ?? positions.get(b.id)) ||
        a.index.localeCompare(b.index) ||
        a.id.localeCompare(b.id),
    )
    .map((f) => ({
      id: f.id,
      title: f.text || uiText("Rahmen"),
      minutes: f.frameMinutes,
    }));
}
