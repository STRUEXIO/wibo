import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { canStyleText, textBox, textFormat } from "./text-format.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { reconcileText, type TextRun } from "../shared/rich-text.mjs";

export type TextHeightMeasure = (item: Item) => number;
/** Fit once at the current width. Position and all unedited fields stay live. */
export function fitTextItems(
  scene: Item[],
  originals: Item[],
  measure: TextHeightMeasure,
  text?: string,
  richText?: TextRun[],
): Item[] {
  if (originals.length > 200)
    throw new Error(uiText("Bitte höchstens 200 Textelemente gleichzeitig anpassen."));
  if (
    text !== undefined &&
    (originals.length !== 1 || typeof text !== "string" || text.length > 5000)
  )
    throw new Error(uiText("Bitte einen Text mit höchstens 5.000 Zeichen eingeben."));
  const current = new Map(scene.map((item) => [item.id, item]));
  const unique = new Map(originals.map((item) => [item.id, item]));
  // Validate every object before invoking the browser's measurement function.
  const candidates = [...unique.values()].map((original) => {
    const item = current.get(original.id);
    if (
      !item ||
      item.isDeleted ||
      item.type !== original.type ||
      !canStyleText(item) ||
      !editable(item)
    )
      throw new Error(
        uiText("Ein Textelement wurde entfernt, geändert oder gesperrt. Bitte die Bearbeitung erneut öffnen."),
      );
    const before = textFormat(original),
      now = textFormat(item);
    if (
      item.text !== original.text ||
      JSON.stringify(item.richText) !== JSON.stringify(original.richText) ||
      item.width !== original.width ||
      item.height !== original.height ||
      (["fontSize", "fontWeight", "fontStyle"] as const).some(
        (key) => before[key] !== now[key],
      )
    )
      throw new Error(
        uiText("Text, Größe oder Schrift wurden inzwischen geändert. Bitte deinen Entwurf kopieren und die Bearbeitung erneut öffnen."),
      );
    const box = textBox(item);
    if (box.x + box.width > item.width - box.x + 0.00001)
      throw new Error(
        uiText("Ein Textelement ist zu schmal. Bitte zuerst seine Breite vergrößern."),
      );
    return {
      current: item,
      proposed: {
        ...item,
        text: text ?? item.text,
        richText: richText ?? reconcileText(item, text ?? item.text),
      },
    };
  });
  const changes = candidates
    .map(({ current: item, proposed }) => {
      const measured = measure(proposed);
      if (!Number.isFinite(measured) || measured < 0)
        throw new Error(
          uiText("Der Text konnte nicht ausgemessen werden. Bitte erneut versuchen."),
        );
      const contentHeight =
        Math.max(textFormat(proposed).fontSize * 1.4, measured) + 2;
      const height = Math.ceil(
        proposed.type === "diamond" ? contentHeight * 2 : contentHeight + 28,
      );
      if (height > 10000)
        throw new Error(
          uiText("Der Text benötigt mehr als 10.000 Boardpunkte Höhe. Bitte das Element verbreitern oder den Text kürzen."),
        );
      return height === item.height &&
        proposed.text === item.text &&
        JSON.stringify(proposed.richText) === JSON.stringify(item.richText)
        ? undefined
        : update(item, {
            text: proposed.text,
            richText: proposed.richText,
            height,
          });
    })
    .filter((item): item is Item => !!item);
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(uiText("Die Textgröße konnte nicht übernommen werden."));
  return changes;
}
