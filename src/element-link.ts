import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
export type ElementTarget = { id?: string; invalid: boolean };
const validId = (value: string) => value.length > 0 && value.length <= 100;
export function readElementTarget(search: string): ElementTarget {
  const values = new URLSearchParams(search).getAll("object");
  if (!values.length) return { invalid: false };
  if (values.length !== 1 || !validId(values[0])) return { invalid: true };
  return { id: values[0], invalid: false };
}
export function elementLink(
  base: string,
  boardId: string,
  objectId: string,
  guest = "",
) {
  if (!validId(boardId) || !validId(objectId))
    throw new Error(uiText("Das Linkziel ist ungültig."));
  const url = new URL(base);
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error(uiText("Diese Adresse wird nicht unterstützt."));
  if (guest && !/^[a-f0-9]{64}$/.test(guest))
    throw new Error(uiText("Der vorhandene Gastzugang ist ungültig."));
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  url.searchParams.set("board", boardId);
  url.searchParams.set("object", objectId);
  if (guest) url.hash = new URLSearchParams({ guest }).toString();
  return url.href;
}
export function findElementTarget(items: Item[], target: ElementTarget) {
  if (target.invalid)
    return {
      error:
        uiText("Der Link enthält ein ungültiges Elementziel. Das Board bleibt zugänglich."),
    };
  if (!target.id) return {};
  const item = items.find((item) => item.id === target.id && !item.isDeleted);
  return item
    ? { item }
    : {
        error:
          uiText("Das verlinkte Element ist nicht mehr vorhanden oder gehört nicht zu diesem Board."),
      };
}
