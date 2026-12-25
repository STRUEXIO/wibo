import { uiText } from "../shared/i18n.mjs";
import { type CSSProperties } from "react";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import {
  canStyleText,
  textFormatSchema,
  textStyleDefaults,
} from "../shared/text-style.mjs";
export { canStyleText };
export type TextFormat = Pick<
  Required<Item>,
  | "fontSize"
  | "fontWeight"
  | "fontStyle"
  | "textAlign"
  | "verticalAlign"
  | "textColor"
>;
export type TextPatch = Partial<TextFormat>;
export const textKeys = Object.keys(textStyleDefaults) as (keyof TextFormat)[];
export function textFormat(item: Item): TextFormat {
  return Object.fromEntries(
    textKeys.map((key) => [key, item[key] ?? textStyleDefaults[key]]),
  ) as TextFormat;
}
export function textCss(item: Item): CSSProperties {
  const style = textFormat(item);
  return {
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    textAlign: style.textAlign,
    color: style.textColor,
    marginTop: style.verticalAlign === "top" ? 0 : "auto",
    marginBottom: style.verticalAlign === "middle" ? "auto" : 0,
  };
}
export function textBox(item: Item) {
  const frame = item.type === "frame",
    diamond = item.type === "diamond";
  return {
    x: frame ? 12 : diamond ? item.width * 0.22 : 16,
    y: frame ? 6 : diamond ? item.height * 0.25 : 14,
    width: Math.max(
      20,
      frame ? item.width - 24 : diamond ? item.width * 0.56 : item.width - 32,
    ),
    height: Math.max(
      20,
      frame ? 24 : diamond ? item.height * 0.5 : item.height - 28,
    ),
  };
}
export function validateTextPatch(patch: TextPatch) {
  const parsed = textFormatSchema.safeParse(patch);
  if (!parsed.success)
    throw new Error(
      uiText("Bitte eine ganze Schriftgröße von 8 bis 96 und gültige Formatwerte wählen."),
    );
  return parsed.data as TextPatch;
}
export function formatTextItems(
  current: Item[],
  originals: Item[],
  patch: TextPatch,
) {
  validateTextPatch(patch);
  const keys = Object.keys(patch) as (keyof TextFormat)[];
  if (!keys.length) return [];
  const byId = new Map(current.map((i) => [i.id, i]));
  const items = originals
    .map((original) => {
      const item = byId.get(original.id);
      if (!item || item.isDeleted || !canStyleText(item) || !editable(item))
        throw new Error(
          uiText("Ein ausgewähltes Element wurde entfernt oder gesperrt. Bitte die Auswahl erneut öffnen."),
        );
      const before = textFormat(original),
        now = textFormat(item);
      if (keys.some((key) => before[key] !== now[key]))
        throw new Error(
          uiText("Die Textgestaltung wurde inzwischen geändert. Bitte den Dialog schließen und mit dem aktuellen Stand erneut öffnen."),
        );
      const marks = [
        ...(patch.fontWeight !== undefined ? ["bold" as const] : []),
        ...(patch.fontStyle !== undefined ? ["italic" as const] : []),
        ...(patch.textColor !== undefined ? ["color" as const] : []),
      ];
      const hasOverrides = item.richText?.some((run) =>
        marks.some((key) => run[key] !== undefined),
      );
      if (
        marks.length &&
        JSON.stringify(item.richText) !== JSON.stringify(original.richText)
      )
        throw new Error(
          uiText("Die Textgestaltung wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
        );
      const richText = hasOverrides
        ? item.richText!.map((run) => {
            const next = { ...run };
            for (const key of marks) delete next[key];
            return next;
          })
        : undefined;
      return keys.some((key) => now[key] !== patch[key]) || hasOverrides
        ? update(item, { ...patch, ...(richText ? { richText } : {}) })
        : undefined;
    })
    .filter((i): i is Item => !!i);
  if (!sceneSchema.safeParse({ elements: items, files: {} }).success)
    throw new Error(uiText("Die Textgestaltung konnte nicht übernommen werden."));
  return items;
}
