import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
import { orderedFrames } from "./frame-order.ts";
import { slideObjects } from "./presentation.ts";
import { exportItems } from "./export.ts";

export function exportFrames(items: Item[], selected?: string[]) {
  const ids = selected && new Set(selected);
  return orderedFrames(items).filter((frame) => !ids || ids.has(frame.id));
}

/** Frame pages are cropped spatial views, not expanded logical groups. */
export function frameExportPages(items: Item[], selected?: string[]) {
  const frames = exportFrames(items, selected);
  if (!frames.length)
    throw new Error(uiText("Bitte mindestens einen Rahmen auswählen."));
  if (frames.length > 30)
    throw new Error(uiText("Bitte höchstens 30 Rahmen auf einmal exportieren."));
  return frames.map((frame) => {
    const ids = new Set(slideObjects(frame, items).map((item) => item.id));
    return {
      frame,
      items: exportItems(items.filter((item) => ids.has(item.id))),
      box: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
    };
  });
}
