import { uiLocale } from "../shared/i18n.mjs";
import { isAssetItem } from "../shared/media.mjs";
import type { Item } from "./model.ts";
import { normalizeSearch } from "./navigation.ts";

export type BoardFile = {
  id: string;
  name: string;
  size: number;
  created: number;
  media_type: string | null;
  width: number | null;
  height: number | null;
  revision: number;
};
export type FileKind = "all" | "image" | "pdf" | "audio" | "video" | "other";
export type FileSort = "newest" | "name" | "largest";
export type FileUsageFilter = "all" | "active" | "retained" | "unplaced";
export function fileObjects(items: Item[], assetId: string) {
  return items.filter(
    (item) => isAssetItem(item) && item.assetId === assetId && !item.isDeleted,
  );
}
export function fileKind(file: BoardFile): Exclude<FileKind, "all"> {
  if (file.media_type?.startsWith("audio/")) return "audio";
  if (file.media_type?.startsWith("video/")) return "video";
  if (file.media_type === "image/webp") return "image";
  return /\.pdf$/i.test(file.name) ? "pdf" : "other";
}
export function fileUsage(items: Item[]) {
  const usage = new Map<string, { active: number; retained: number }>();
  for (const item of items) {
    if (!isAssetItem(item) || !item.assetId) continue;
    const counts = usage.get(item.assetId) ?? { active: 0, retained: 0 };
    if (item.isDeleted) counts.retained++;
    else counts.active++;
    usage.set(item.assetId, counts);
  }
  return usage;
}
export function findFiles(
  files: BoardFile[],
  query: string,
  kind: FileKind,
  sort: FileSort,
  usageFilter: FileUsageFilter = "all",
  usage: ReadonlyMap<string, { active: number; retained: number }> = new Map(),
) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  return files
    .filter((file) => {
      const counts = usage.get(file.id);
      const active = counts?.active ?? 0,
        retained = counts?.retained ?? 0;
      return (
        (usageFilter === "all" ||
          (usageFilter === "active"
            ? active > 0
            : usageFilter === "retained"
              ? active === 0 && retained > 0
              : active === 0 && retained === 0)) &&
        (kind === "all" || fileKind(file) === kind) &&
        words.every((word) => normalizeSearch(file.name).includes(word))
      );
    })
    .sort(
      (a, b) =>
        (sort === "name"
          ? a.name.localeCompare(b.name, uiLocale(), {
              numeric: true,
              sensitivity: "base",
            })
          : sort === "largest"
            ? b.size - a.size
            : b.created - a.created) || a.id.localeCompare(b.id),
    );
}
export function fileSize(bytes: number) {
  return bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} KB`
      : bytes < 1024 * 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} MB`
        : `${(bytes / (1024 * 1024 * 1024)).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} GB`;
}
