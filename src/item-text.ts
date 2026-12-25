import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import {
  richTextSchema,
  plainText,
  reconcileText,
  type TextRun,
} from "../shared/rich-text.mjs";
export function itemTextChanges(
  scene: Item[],
  original: Item,
  text: string,
  richText?: TextRun[],
): Item[] {
  const current = scene.find((item) => item.id === original.id);
  if (!current || current.isDeleted || current.type !== original.type)
    throw new Error(
      uiText("Das Element ist nicht mehr verfügbar. Bitte die Bearbeitung erneut öffnen."),
    );
  if (!editable(current) || current.type === "pen")
    throw new Error(
      uiText("Dieses Element kann gerade nicht beschriftet werden. Bitte gegebenenfalls zuerst entsperren."),
    );
  if (typeof text !== "string" || text.length > 5000)
    throw new Error(uiText("Der Text darf höchstens 5.000 Zeichen enthalten."));
  const runs = richText ?? reconcileText(original, text);
  if (
    runs &&
    (!richTextSchema.safeParse(runs).success || plainText(runs) !== text)
  )
    throw new Error(uiText("Die Textformatierung ist ungültig oder zu lang."));
  if (
    text === original.text &&
    JSON.stringify(runs) === JSON.stringify(original.richText)
  )
    return [];
  if (
    current.text !== original.text ||
    JSON.stringify(current.richText) !== JSON.stringify(original.richText)
  )
    throw new Error(
      uiText("Der Text wurde inzwischen geändert. Bitte deinen Entwurf kopieren und die Bearbeitung mit dem aktuellen Stand erneut öffnen."),
    );
  return [update(current, { text, richText: runs })];
}
