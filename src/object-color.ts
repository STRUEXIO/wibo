import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export function canColorSurface(item: Item) {
  return [
    "rectangle",
    "box",
    "ellipse",
    "diamond",
    "text",
    "frame",
    "table",
  ].includes(item.type);
}

export function colorSurfaces(
  scene: Item[],
  originals: Item[],
  color: string,
): Item[] {
  if (!/^#[0-9a-f]{6}$/i.test(color))
    throw new Error(
      uiText("Bitte eine Farbe als Hexwert mit sechs Stellen eingeben, z. B. #2459a6."),
    );
  const current = new Map(scene.map((item) => [item.id, item]));
  const changes: Item[] = [];
  for (const original of originals.filter(canColorSurface)) {
    const item = current.get(original.id);
    if (
      !item ||
      item.isDeleted ||
      item.type !== original.type ||
      !editable(item)
    )
      throw new Error(
        uiText("Ein ausgewähltes Element wurde entfernt, geändert oder gesperrt. Bitte neu auswählen."),
      );
    if (item.color.toLowerCase() !== original.color.toLowerCase())
      throw new Error(
        uiText("Eine Objektfarbe wurde inzwischen geändert. Bitte die Auswahl erneut prüfen."),
      );
    if (item.color.toLowerCase() !== color.toLowerCase())
      changes.push(update(item, { color: color.toLowerCase() }));
  }
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(uiText("Die Objektfarbe konnte nicht übernommen werden."));
  return changes;
}
