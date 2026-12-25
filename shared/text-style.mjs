import { z } from "zod";

export const textStyleDefaults = {
  fontSize: 18,
  fontWeight: 400,
  fontStyle: "normal",
  textAlign: "left",
  verticalAlign: "top",
  textColor: "#283e32",
};
export const textFormatSchema = z
  .object({
    fontSize: z.number().int().min(8).max(96).optional(),
    fontWeight: z.union([z.literal(400), z.literal(700)]).optional(),
    fontStyle: z.enum(["normal", "italic"]).optional(),
    textAlign: z.enum(["left", "center", "right"]).optional(),
    verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
    textColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  })
  .strict();
export function canStyleText(item) {
  return ["rectangle", "text", "box", "ellipse", "diamond"].includes(item.type);
}
