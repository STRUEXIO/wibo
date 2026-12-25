import type { FileKind, FileSort, FileUsageFilter } from "./file-library.ts";

export type FileLibraryView = {
  query: string;
  kind: FileKind;
  sort: FileSort;
  usageFilter: FileUsageFilter;
  limit: number;
};
export function newFileLibraryView(): FileLibraryView {
  return {
    query: "",
    kind: "all",
    sort: "newest",
    usageFilter: "all",
    limit: 20,
  };
}
export function changeFileLibraryView(
  current: FileLibraryView,
  change: Partial<Omit<FileLibraryView, "limit">>,
): FileLibraryView {
  const next = { ...current, ...change };
  return next.query === current.query &&
    next.kind === current.kind &&
    next.sort === current.sort &&
    next.usageFilter === current.usageFilter
    ? current
    : { ...next, limit: 20 };
}
/** Explicit recovery starts a new search; ordinary panel remounts do not. */
export function reviewFileLibraryView(kind: "image" | "all"): FileLibraryView {
  return {
    ...newFileLibraryView(),
    kind,
    usageFilter: kind === "image" ? "unplaced" : "all",
  };
}
