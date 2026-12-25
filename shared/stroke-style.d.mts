import type { z } from "zod";
import type { Item } from "../src/model.ts";
export type ContourStyle = Pick<
  Required<Item>,
  "strokeWidth" | "strokeStyle" | "stroke" | "fillStyle"
>;
export const strokeSchema: z.ZodType<
  Pick<Partial<ContourStyle>, "strokeWidth" | "strokeStyle">
>;
export const contourSchema: z.ZodType<Partial<ContourStyle>>;
export function canFillShape(item: Pick<Item, "type">): boolean;
export function canStyleStroke(item: Pick<Item, "type">): boolean;
export function defaultStrokeWidth(item: Pick<Item, "type">): number;
export function strokePaint(item: Item): {
  width: number;
  style: NonNullable<Item["strokeStyle"]>;
  dash: string | undefined;
  dotRadius: number;
};
export function contourStyle(item: Item): ContourStyle;
