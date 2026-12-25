import type { z } from "zod";
import type { Item } from "../src/model.ts";
type TextFormat = Pick<
  Required<Item>,
  | "fontSize"
  | "fontWeight"
  | "fontStyle"
  | "textAlign"
  | "verticalAlign"
  | "textColor"
>;
export const textStyleDefaults: TextFormat;
export const textFormatSchema: z.ZodType<Partial<TextFormat>>;
export function canStyleText(item: Pick<Item, "type">): boolean;
