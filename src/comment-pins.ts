import { uiText } from "../shared/i18n.mjs";
import type { CommentThread } from "../shared/comments.mjs";
import type { Item } from "./model.ts";
import { renderBox } from "./geometry.ts";

export function commentPins(threads: CommentThread[], items: Item[]) {
  const pins = new Map<
    string,
    { x: number; y: number; threadId: string; count: number; label: string }
  >();
  for (const thread of threads) {
    if (thread.resolved || !thread.objectId || !thread.anchor) continue;
    const existing = pins.get(thread.objectId);
    if (existing) {
      existing.count++;
      continue;
    }
    const item = items.find((i) => i.id === thread.objectId && !i.isDeleted);
    const box = item ? renderBox(item, items) : null;
    pins.set(thread.objectId, {
      x: box ? box.x + box.width : thread.anchor.x,
      y: box ? box.y : thread.anchor.y,
      threadId: thread.id,
      count: 1,
      label: item ? item.text || uiText("Objekt") : uiText("Entferntes Objekt"),
    });
  }
  return [...pins.values()];
}
