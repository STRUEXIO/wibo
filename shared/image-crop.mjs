import { uiText } from "./i18n.mjs";
import { z } from "zod";

export const imageCropSchema = z
  .object({
    x: z.number().min(0).max(0.99),
    y: z.number().min(0).max(0.99),
    width: z.number().min(0.01).max(1),
    height: z.number().min(0.01).max(1),
  })
  .strict()
  .refine(
    (c) => c.x + c.width <= 1 + 1e-8 && c.y + c.height <= 1 + 1e-8,
    { error: () => uiText("Der Ausschnitt muss im Bild liegen.") },
  );

export const fullImageCrop = { x: 0, y: 0, width: 1, height: 1 };
export function imageViewport(item) {
  const crop = item.crop ?? fullImageCrop;
  const width = item.width / crop.width,
    height = item.height / crop.height;
  return {
    width,
    height,
    viewBox: `${crop.x * width} ${crop.y * height} ${item.width} ${item.height}`,
  };
}
