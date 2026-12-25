import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
import { update } from "./model.ts";
import { editable } from "./editor.ts";
import { canRotate, normalizeAngle } from "../shared/rotation.mjs";
export function rotationChanges(
  scene: Item[],
  original: Item,
  degrees: number,
): Item[] {
  const current = scene.find((i) => i.id === original.id && !i.isDeleted);
  if (!current || !canRotate(current) || !editable(current))
    throw new Error(
      uiText("Das Element kann gerade nicht gedreht werden. Bitte Auswahl und Sperre prüfen."),
    );
  if (!Number.isFinite(degrees))
    throw new Error(uiText("Bitte einen gültigen Winkel eingeben."));
  if (
    ["x", "y", "width", "height", "type", "rotation"].some(
      (k) => current[k as keyof Item] !== original[k as keyof Item],
    )
  )
    throw new Error(
      uiText("Das Element wurde inzwischen verändert. Bitte erneut drehen."),
    );
  const rotation = normalizeAngle(degrees);
  return (current.rotation || 0) === rotation
    ? []
    : [update(current, { rotation })];
}
