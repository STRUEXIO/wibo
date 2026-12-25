import type { z } from "zod";
import type { Item } from "../src/model.ts";
export const imageCropSchema: z.ZodType<NonNullable<Item["crop"]>>;
export const fullImageCrop: NonNullable<Item["crop"]>;
export function imageViewport(item: Pick<Item, "width" | "height" | "crop">): {
  width: number;
  height: number;
  viewBox: string;
};
