import { uiText } from "../shared/i18n.mjs";
import type { ImageCrop } from "./image-crop.ts";
import { imageCropSchema } from "../shared/image-crop.mjs";

export type CropCorner = "nw" | "ne" | "sw" | "se";
export function tidyCrop(crop: ImageCrop): ImageCrop {
  return Object.fromEntries(
    Object.entries(crop).map(([key, value]) => [
      key,
      Math.round(value * 1e10) / 1e10,
    ]),
  ) as ImageCrop;
}
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
function valid(crop: ImageCrop, ...values: number[]) {
  if (
    !imageCropSchema.safeParse(crop).success ||
    values.some((v) => !Number.isFinite(v))
  )
    throw new Error(uiText("Der Bildausschnitt ist ungültig."));
}
/** Ratio in source-image coordinates, not normalized percentage coordinates. */
export function fitCropRatio(
  crop: ImageCrop,
  imageWidth: number,
  imageHeight: number,
  ratio: number,
): ImageCrop {
  valid(crop, imageWidth, imageHeight, ratio);
  if (Math.min(imageWidth, imageHeight, ratio) <= 0)
    throw new Error(uiText("Ungültiges Seitenverhältnis."));
  const normalized = (ratio * imageHeight) / imageWidth;
  const width = Math.min(crop.width, crop.height * normalized),
    height = width / normalized;
  if (width < 0.01 - 1e-10 || height < 0.01 - 1e-10)
    throw new Error(
      uiText("Für dieses Seitenverhältnis ist der Ausschnitt zu klein. Bitte zuerst Ganzes Bild wählen."),
    );
  return tidyCrop({
    x: crop.x + (crop.width - width) / 2,
    y: crop.y + (crop.height - height) / 2,
    width,
    height,
  });
}
export function moveCrop(crop: ImageCrop, dx: number, dy: number): ImageCrop {
  valid(crop, dx, dy);
  return tidyCrop({
    ...crop,
    x: clamp(crop.x + dx, 0, 1 - crop.width),
    y: clamp(crop.y + dy, 0, 1 - crop.height),
  });
}
export function resizeCrop(
  crop: ImageCrop,
  corner: CropCorner,
  px: number,
  py: number,
  imageWidth: number,
  imageHeight: number,
  ratio?: number,
): ImageCrop {
  valid(
    crop,
    px,
    py,
    imageWidth,
    imageHeight,
    ...(ratio === undefined ? [] : [ratio]),
  );
  if (
    !["nw", "ne", "sw", "se"].includes(corner) ||
    Math.min(imageWidth, imageHeight, ratio ?? 1) <= 0
  )
    throw new Error(uiText("Ungültiger Zuschnittgriff."));
  const left = corner.includes("w"),
    top = corner.includes("n");
  const ax = left ? crop.x + crop.width : crop.x,
    ay = top ? crop.y + crop.height : crop.y;
  const maxWidth = left ? ax : 1 - ax,
    maxHeight = top ? ay : 1 - ay;
  let width = clamp((px - ax) * (left ? -1 : 1), 0.01, maxWidth),
    height = clamp((py - ay) * (top ? -1 : 1), 0.01, maxHeight);
  if (ratio !== undefined) {
    const r = (ratio * imageHeight) / imageWidth;
    const minWidth = Math.max(0.01, 0.01 * r),
      max = Math.min(maxWidth, maxHeight * r);
    if (max < minWidth) return crop;
    // Project the pointer onto the aspect-ratio diagonal in visible image units.
    const dx = (px - ax) * (left ? -1 : 1),
      dy = (py - ay) * (top ? -1 : 1);
    width = clamp(
      (dx * imageWidth ** 2 + (dy * imageHeight ** 2) / r) /
        (imageWidth ** 2 + imageHeight ** 2 / r ** 2),
      minWidth,
      max,
    );
    height = width / r;
  }
  return tidyCrop({
    x: left ? ax - width : ax,
    y: top ? ay - height : ay,
    width,
    height,
  });
}
