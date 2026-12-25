import { z } from "zod";
export const strokeSchema = z
  .object({
    strokeWidth: z.number().min(1).max(12).multipleOf(0.5).optional(),
    strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
  })
  .strict();
export function canFillShape(item) {
  return ["box", "ellipse", "diamond"].includes(item.type);
}
export function canStyleStroke(item) {
  return canFillShape(item) || ["pen", "line", "arrow"].includes(item.type);
}
export function defaultStrokeWidth(item) {
  return item.type === "pen"
    ? 3
    : ["line", "arrow"].includes(item.type)
      ? 2.5
      : 2;
}
export function strokePaint(item) {
  const width = item.strokeWidth ?? defaultStrokeWidth(item),
    style = item.strokeStyle ?? "solid";
  return {
    width,
    style,
    dash:
      style === "dashed"
        ? `${width * 4} ${width * 3}`
        : style === "dotted"
          ? `0 ${width * 3}`
          : undefined,
    dotRadius: Math.max(2, width / 2),
  };
}
export const contourSchema = strokeSchema
  .extend({
    stroke: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    fillStyle: z.enum(["solid", "none"]).optional(),
  })
  .strict();
export function contourStyle(item) {
  return {
    strokeWidth: item.strokeWidth ?? defaultStrokeWidth(item),
    strokeStyle: item.strokeStyle ?? "solid",
    stroke: item.stroke ?? "#34564c",
    fillStyle: item.fillStyle ?? "solid",
  };
}
