import { uiText } from "../shared/i18n.mjs";
import { rotatePoint, centerOf } from "../shared/rotation.mjs";
import type { Item } from "./model.ts";
import { update } from "./model.ts";
import { editable } from "./editor.ts";
import { fullImageCrop, imageCropSchema } from "../shared/image-crop.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
export type ImageCrop = { x: number; y: number; width: number; height: number };
export function cropImage(
  scene: Item[],
  original: Item,
  next: ImageCrop,
): Item[] {
  const parsed = imageCropSchema.safeParse(next);
  if (!parsed.success)
    throw new Error(
      uiText("Bitte einen Ausschnitt innerhalb des Bildes wählen, mindestens 1 % je Seite."),
    );
  const current = scene.find((item) => item.id === original.id);
  if (
    !current ||
    current.isDeleted ||
    current.type !== "image" ||
    !editable(current)
  )
    throw new Error(
      uiText("Das Bild wurde entfernt oder gesperrt. Bitte den Dialog erneut öffnen."),
    );
  const before = original.crop ?? fullImageCrop,
    now = current.crop ?? fullImageCrop;
  if (
    current.assetId !== original.assetId ||
    current.rotation !== original.rotation ||
    current.width !== original.width ||
    current.height !== original.height ||
    ["x", "y", "width", "height"].some(
      (key) => before[key as keyof ImageCrop] !== now[key as keyof ImageCrop],
    )
  )
    throw new Error(
      uiText("Bildgröße oder Ausschnitt wurden inzwischen geändert. Bitte den Dialog erneut öffnen."),
    );
  if (
    ["x", "y", "width", "height"].every(
      (key) =>
        Math.abs(next[key as keyof ImageCrop] - now[key as keyof ImageCrop]) <=
        1e-9,
    )
  )
    return [];
  const width = current.width / now.width,
    height = current.height / now.height;
  const crop = parsed.data;
  const changed = update(current, {
    x: current.x + (crop.x - now.x) * width,
    y: current.y + (crop.y - now.y) * height,
    width: width * crop.width,
    height: height * crop.height,
    crop:
      crop.x === 0 && crop.y === 0 && crop.width === 1 && crop.height === 1
        ? undefined
        : crop,
  });
  const rotatedCenter = rotatePoint(
    centerOf(changed),
    centerOf(current),
    current.rotation || 0,
  );
  changed.x = rotatedCenter.x - changed.width / 2;
  changed.y = rotatedCenter.y - changed.height / 2;
  if (!sceneSchema.safeParse({ elements: [changed], files: {} }).success)
    throw new Error(
      uiText("Der Ausschnitt überschreitet die erlaubten Objektmaße. Bitte das Bild vorher skalieren."),
    );
  return [changed];
}
