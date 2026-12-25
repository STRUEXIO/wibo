import { uiText } from "../shared/i18n.mjs";
import { type Item, update } from "./model.ts";
import { editable } from "./editor.ts";
import { normalizeItemLink } from "../shared/item-link.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";

export function itemLinkChanges(
  scene: Item[],
  original: Item,
  input: string,
): Item[] {
  const link = normalizeItemLink(input);
  const current = scene.find((item) => item.id === original.id);
  if (
    !current ||
    current.isDeleted ||
    current.type !== original.type ||
    !editable(current)
  )
    throw new Error(
      uiText("Das Element wurde entfernt, geändert oder gesperrt. Bitte den Dialog erneut öffnen."),
    );
  if (current.link !== original.link)
    throw new Error(
      uiText("Der Link wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
    );
  if (link === current.link) return [];
  const changed = update(current, { link });
  if (!sceneSchema.safeParse({ elements: [changed], files: {} }).success)
    throw new Error(uiText("Der Link konnte nicht gespeichert werden."));
  return [changed];
}
