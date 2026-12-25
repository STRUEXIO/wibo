import { uiText } from "../shared/i18n.mjs";
import type { Item, Scene } from "./model.ts";
import { bounds } from "./editor.ts";
import { renderBox } from "./geometry.ts";
import { orderedFrames } from "./frame-order.ts";
import { slideObjects } from "./presentation.ts";

export const previewObjectLimit = 500;
export const previewImageLimit = 20;

/** Read-only projection; keep full source geometry for bound connectors. */
export function boardPreview(scene: Scene, frameId = "") {
  const live = scene.elements.filter((item) => !item.isDeleted);
  const frames = orderedFrames(live);
  const frame = frames.find((item) => item.id === frameId);
  const candidates = frame
    ? slideObjects(frame, live)
    : live
        .map((item) => renderBox(item, live))
        .sort(
          (a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index),
        );
  const box =
    frame ||
    (candidates.length
      ? bounds(candidates)
      : { x: 0, y: 0, width: 640, height: 360 });
  const elements = candidates.slice(0, previewObjectLimit);
  const imageIds = new Set(
    elements
      .filter((item) => item.type === "image")
      .slice(0, previewImageLimit)
      .map((item) => item.id),
  );
  return {
    elements,
    frames,
    frame,
    box,
    imageIds,
    total: candidates.length,
    images: candidates.filter((item) => item.type === "image").length,
    boardTotal: live.length,
    truncated: candidates.length > elements.length,
  };
}

export function previewImagePlaceholder(item: Item): Item {
  return {
    ...item,
    type: "box",
    text: item.text ? uiText("Bild: {0}", item.text) : uiText("Bild"),
    color: "#edf1ec",
    textColor: "#34564c",
    fillStyle: "solid",
    fontSize: 20,
    fontWeight: 400,
    fontStyle: "normal",
    textAlign: "center",
    verticalAlign: "middle",
  };
}
