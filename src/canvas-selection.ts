import { expandGroups } from "./editor.ts";
import type { Item } from "./model.ts";

/** Canvas selection follows groups; individual locked members remain available in Layers. */
export function selectCanvasItem(
  items: Item[],
  selected: string[],
  id: string,
  mode: "replace" | "toggle" | "preserve" = "replace",
) {
  const alive = new Set(
    items.filter((item) => !item.isDeleted).map((item) => item.id),
  );
  const current = [...new Set(selected)].filter((id) => alive.has(id));
  const target = items.find((item) => item.id === id && !item.isDeleted);
  if (!target || target.lock === "all") return current;
  const peers = expandGroups(items, [id]).map((item) => item.id);
  if (mode === "toggle") {
    const selectedIds = new Set(current),
      peerIds = new Set(peers);
    return peers.every((peer) => selectedIds.has(peer))
      ? current.filter((peer) => !peerIds.has(peer))
      : [...new Set([...current, ...peers])];
  }
  return mode === "preserve" && current.includes(id) ? current : peers;
}
