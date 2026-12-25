import { uiText, uiLocale } from "../shared/i18n.mjs";
import { labels } from "./geometry.ts";
import type { Item } from "./model.ts";

export type LayerFilter = {
  query: string;
  type: Item["type"] | "";
  lock: "" | "locked" | "none" | "position" | "all";
  group: string;
  selectedOnly: boolean;
};
export const emptyLayerFilter: LayerFilter = {
  query: "",
  type: "",
  lock: "",
  group: "",
  selectedOnly: false,
};
export const lockLabels = {
  get none() { return uiText("Frei bearbeiten"); },
  get position() { return uiText("Nur verschieben"); },
  get all() { return uiText("Vollständig gesperrt"); },
};
export function layerTitle(item: Item) {
  return item.text.trim() || labels[item.type];
}
export function layerIndex(items: Item[]) {
  // Creation order, including tombstones, keeps group labels stable on reorder/deletion.
  const names = new Map<string, string>();
  for (const item of [...items].sort(
    (a, b) => a.index.localeCompare(b.index) || a.id.localeCompare(b.id),
  ))
    for (const id of item.groupPath ?? [])
      if (!names.has(id)) names.set(id, uiText("Gruppe {0}", names.size + 1));
  const ordered = items
    .filter((item) => !item.isDeleted)
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index))
    .reverse();
  const groups = new Map<
    string,
    { name: string; path: string; items: Item[] }
  >();
  for (const item of ordered)
    for (const [depth, id] of (item.groupPath ?? []).entries()) {
      if (!groups.has(id))
        groups.set(id, {
          name: names.get(id)!,
          path: item
            .groupPath!.slice(0, depth + 1)
            .map((part) => names.get(part))
            .join(" / "),
          items: [],
        });
      groups.get(id)!.items.push(item);
    }
  return { ordered, groups };
}
export function filterLayers(
  index: ReturnType<typeof layerIndex>,
  filter: LayerFilter,
  selected: string[],
) {
  const selectedIds = new Set(selected);
  const words = filter.query
    .toLocaleLowerCase(uiLocale())
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return index.ordered.filter((item) => {
    const lock = item.lock ?? "none";
    if (filter.type && item.type !== filter.type) return false;
    if (
      filter.lock &&
      (filter.lock === "locked" ? lock === "none" : lock !== filter.lock)
    )
      return false;
    if (filter.group && !item.groupPath?.includes(filter.group)) return false;
    if (filter.selectedOnly && !selectedIds.has(item.id)) return false;
    const text = [
      item.text,
      labels[item.type],
      lockLabels[lock],
      ...(item.groupPath ?? []).map((id) => index.groups.get(id)?.name ?? ""),
    ]
      .join(" ")
      .toLocaleLowerCase(uiLocale());
    return words.every((word) => text.includes(word));
  });
}

export function selectLayers(
  items: Item[],
  selected: string[],
  ids: string[],
  additive: boolean,
) {
  const alive = new Set(
    items.filter((item) => !item.isDeleted).map((item) => item.id),
  );
  const targets = [...new Set(ids)].filter((id) => alive.has(id));
  if (!additive) return targets;
  const current = new Set(selected.filter((id) => alive.has(id)));
  const remove = targets.length > 0 && targets.every((id) => current.has(id));
  for (const id of targets) {
    if (remove) current.delete(id);
    else current.add(id);
  }
  return [...current];
}
