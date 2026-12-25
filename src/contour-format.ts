import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import {
  canFillShape,
  canStyleStroke,
  contourSchema,
  contourStyle,
  type ContourStyle,
} from "../shared/stroke-style.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
export type ContourPatch = Partial<ContourStyle>;
export function validateContourPatch(patch: ContourPatch) {
  const parsed = contourSchema.safeParse(patch);
  if (
    !parsed.success ||
    Object.values(patch).some((value) => value === undefined)
  )
    throw new Error(
      uiText("Bitte eine Breite von 1 bis 12 in 0,5-Schritten, eine gültige Farbe und ein Linienmuster wählen."),
    );
  return parsed.data;
}
export function formatContours(
  scene: Item[],
  originals: Item[],
  patch: ContourPatch,
): Item[] {
  validateContourPatch(patch);
  const current = new Map(scene.map((item) => [item.id, item]));
  const changes = originals
    .map((original) => {
      const applicable = Object.fromEntries(
        Object.entries(patch).filter(
          ([key]) => key !== "fillStyle" || canFillShape(original),
        ),
      ) as ContourPatch;
      const keys = Object.keys(applicable) as (keyof ContourStyle)[];
      if (!keys.length) return undefined;
      const item = current.get(original.id);
      if (
        !item ||
        item.isDeleted ||
        item.type !== original.type ||
        !canStyleStroke(item) ||
        !editable(item)
      )
        throw new Error(
          uiText("Ein ausgewähltes Element wurde entfernt, geändert oder gesperrt. Bitte den Dialog erneut öffnen."),
        );
      const before = contourStyle(original),
        now = contourStyle(item);
      if (keys.some((key) => before[key] !== now[key]))
        throw new Error(
          uiText("Die Kontur oder Füllung wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
        );
      return keys.some((key) => now[key] !== applicable[key])
        ? update(item, applicable)
        : undefined;
    })
    .filter((item): item is Item => !!item);
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(uiText("Die Gestaltung konnte nicht übernommen werden."));
  return changes;
}
