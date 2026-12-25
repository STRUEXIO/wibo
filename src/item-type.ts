import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export const changeableTypes = [
  "rectangle",
  "text",
  "box",
  "ellipse",
  "diamond",
] as const;
export type ChangeableType = (typeof changeableTypes)[number];
export function canChangeType(item: Item) {
  return (
    !item.isDeleted &&
    (changeableTypes as readonly string[]).includes(item.type)
  );
}
export function typePreview(item: Item, type: ChangeableType): Item {
  if (
    !canChangeType(item) ||
    !(changeableTypes as readonly string[]).includes(type)
  )
    throw new Error(
      uiText("Nur Notizzettel, Text, Rechtecke, Ellipsen und Rauten können umgewandelt werden."),
    );
  const next = { ...item, type };
  if (type === "rectangle" || type === "text") {
    delete next.strokeWidth;
    delete next.strokeStyle;
    delete next.fillStyle;
  }
  return next;
}
export function changeItemTypes(
  current: Item[],
  originals: Item[],
  type: ChangeableType,
) {
  if (
    !originals.length ||
    originals.length > 200 ||
    new Set(originals.map((i) => i.id)).size !== originals.length
  )
    throw new Error(uiText("Bitte 1 bis 200 unterschiedliche Elemente auswählen."));
  const byId = new Map(current.map((item) => [item.id, item]));
  const changes = originals.flatMap((original) => {
    const item = byId.get(original.id);
    if (
      !canChangeType(original) ||
      !item ||
      !canChangeType(item) ||
      !editable(item)
    )
      throw new Error(
        uiText("Ein ausgewähltes Element wurde entfernt, gesperrt oder kann nicht umgewandelt werden. Bitte die Auswahl erneut öffnen."),
      );
    if (item.type !== original.type)
      throw new Error(
        uiText("Ein Objekttyp wurde inzwischen geändert. Bitte den Dialog mit dem aktuellen Stand erneut öffnen."),
      );
    const next = typePreview(item, type);
    if (item.type === type) return [];
    // Converting to text/sticky removes shape-only paint. Do not discard newly received paint edits.
    for (const key of ["strokeWidth", "strokeStyle", "fillStyle"] as const)
      if (next[key] === undefined && item[key] !== original[key])
        throw new Error(
          uiText("Die Kontur oder Füllung wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
        );
    return [update(next, {})];
  });
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(uiText("Die Umwandlung konnte nicht übernommen werden."));
  return changes;
}
