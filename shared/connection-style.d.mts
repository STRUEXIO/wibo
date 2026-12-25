import type { z } from "zod";
import type { Item } from "../src/model.ts";
export type ConnectionStyle = Pick<
  Required<Item>,
  "strokeWidth" | "strokeStyle" | "startMarker" | "endMarker"
>;
export const connectionStyleDefaults: ConnectionStyle;
export const connectionStyleSchema: z.ZodType<Partial<ConnectionStyle>>;
export function canStyleConnection(item: Pick<Item, "type">): boolean;
export function connectionStyle(item: Item): ConnectionStyle;
export function connectionPaint(item: Item): ConnectionStyle & {
  dash: string | undefined;
  start: "none" | "arrow" | "circle" | "diamond";
  end: "none" | "arrow" | "circle" | "diamond";
};
export const markerShapes: Record<
  "arrow" | "circle" | "diamond",
  { path: string; fill: string }
>;
