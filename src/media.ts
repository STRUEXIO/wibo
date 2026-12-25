import { uiText } from "../shared/i18n.mjs";
import { newItem, type Item } from "./model.ts";
export type MediaAsset = { id: string; name: string; media_type: string };
export type PlayerMode = "bar" | "window" | "modal";
export const playerModes = () => [
  ["bar", uiText("Schmale Leiste")],
  ["window", uiText("Playerfenster")],
  ["modal", uiText("Im Dialog öffnen")],
] as const;
export function mediaItem(
  asset: MediaAsset,
  x: number,
  y: number,
  mode: PlayerMode = "window",
): Item {
  const type = asset.media_type.startsWith("audio/") ? "audio" : "video";
  return {
    ...newItem(type, x, y, "#edf2f0"),
    assetId: asset.id,
    text: asset.name,
    playerMode: mode,
    ...playerSize(mode),
  };
}
export function playerSize(mode: PlayerMode) {
  return {
    width: mode === "modal" ? 300 : 400,
    height: mode === "window" ? 280 : mode === "bar" ? 106 : 100,
  };
}
