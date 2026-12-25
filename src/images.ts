import { newItem, type Item } from "./model.ts";
export type ImageAsset = {
  id: string;
  name: string;
  width: number;
  height: number;
  media_type?: string;
};
export function imageItem(
  asset: ImageAsset,
  center: { x: number; y: number },
  maxSize = 480,
): Item {
  const scale = Math.min(1, maxSize / Math.max(asset.width, asset.height)),
    width = Math.max(1, asset.width * scale),
    height = Math.max(1, asset.height * scale);
  return {
    ...newItem("image", center.x - width / 2, center.y - height / 2),
    width,
    height,
    assetId: asset.id,
    text: asset.name,
  };
}
export function resizeImage(item: Item, dx: number, dy: number) {
  const delta =
    Math.abs(dx / item.width) > Math.abs(dy / item.height)
      ? dx / item.width
      : dy / item.height;
  const scale = Math.max(
    1 / Math.min(item.width, item.height),
    Math.min(10000 / Math.max(item.width, item.height), 1 + delta),
  );
  return { width: item.width * scale, height: item.height * scale };
}
