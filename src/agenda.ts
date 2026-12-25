import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { orderedFrames } from "./frame-order.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export type AgendaInput = { minutes: string; description: string };
export function agendaValues(input: AgendaInput) {
  if (
    typeof input.minutes !== "string" ||
    typeof input.description !== "string" ||
    input.description.length > 2000
  )
    throw new Error(uiText("Die Anleitung darf höchstens 2.000 Zeichen enthalten."));
  const minutes = input.minutes.trim();
  if (
    minutes &&
    (!/^\d{1,3}$/.test(minutes) || Number(minutes) < 1 || Number(minutes) > 120)
  )
    throw new Error(
      uiText("Bitte eine ganze Minutenzahl von 1 bis 120 eingeben oder die Dauer leer lassen."),
    );
  return {
    frameMinutes: minutes ? Number(minutes) : undefined,
    frameDescription: input.description.trim() ? input.description : undefined,
  };
}

export function agendaChanges(
  scene: Item[],
  original: Item,
  input: AgendaInput,
): Item[] {
  const values = agendaValues(input);
  const current = scene.find((i) => i.id === original.id && !i.isDeleted);
  if (
    original.type !== "frame" ||
    !current ||
    current.type !== "frame" ||
    !editable(current)
  )
    throw new Error(
      uiText("Der Rahmen wurde entfernt oder gesperrt. Bitte die Planung erneut öffnen."),
    );
  const patch: Partial<Item> = {};
  for (const key of ["frameMinutes", "frameDescription"] as const) {
    if (values[key] === original[key]) continue;
    if (current[key] !== original[key])
      throw new Error(
        uiText("Dieser Teil der Planung wurde inzwischen geändert. Bitte deinen Entwurf sichern und den Dialog erneut öffnen."),
      );
    Object.assign(patch, { [key]: values[key] });
  }
  if (!Object.keys(patch).length) return [];
  const changed = update(current, patch);
  if (!sceneSchema.safeParse({ elements: [changed], files: {} }).success)
    throw new Error(uiText("Die Workshopplanung konnte nicht übernommen werden."));
  return [changed];
}

export function agendaSummary(items: Item[]) {
  const frames = orderedFrames(items);
  return {
    frames,
    totalMinutes: frames.reduce(
      (sum, frame) => sum + (frame.frameMinutes ?? 0),
      0,
    ),
    unplanned: frames.filter((frame) => frame.frameMinutes === undefined)
      .length,
  };
}

export type AgendaTimerPreset = {
  frameId: string;
  title: string;
  seconds: number;
};
export function agendaTimerPreset(
  scene: Item[],
  frameId: string,
): AgendaTimerPreset {
  const frame = scene.find(
    (i) => i.id === frameId && !i.isDeleted && i.type === "frame",
  );
  if (
    !frame ||
    !Number.isInteger(frame.frameMinutes) ||
    frame.frameMinutes! < 1 ||
    frame.frameMinutes! > 120
  )
    throw new Error(uiText("Dieser Rahmen hat keine gültige Zeitvorgabe mehr."));
  return {
    frameId,
    title: frame.text || uiText("Rahmen"),
    seconds: frame.frameMinutes! * 60,
  };
}
