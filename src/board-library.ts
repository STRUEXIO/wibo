import { uiLocale } from "../shared/i18n.mjs";
import type { BoardSummary, Project } from "../shared/organization.mjs";
export type LibraryView = {
  query: string;
  project: string;
  favorites: boolean;
  sort: "updated" | "title";
  layout: "cards" | "list";
  limit: number;
};
export const defaultLibraryView: LibraryView = {
  query: "",
  project: "",
  favorites: false,
  sort: "updated",
  layout: "cards",
  limit: 20,
};
const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(uiLocale());
export function filterBoards(
  boards: BoardSummary[],
  projects: Project[],
  view: LibraryView,
) {
  const terms = normalize(view.query).trim().split(/\s+/).filter(Boolean),
    names = new Map(projects.map((p) => [p.id, p.title]));
  const collator = new Intl.Collator(uiLocale(), {
    numeric: true,
    sensitivity: "base",
  });
  return boards
    .filter(
      (b) =>
        (!view.favorites || b.favorite) &&
        (!view.project ||
          (view.project === "none"
            ? !b.project_id
            : b.project_id === view.project)) &&
        terms.every((t) =>
          normalize(
            `${b.title} ${names.get(b.project_id || "") || ""}`,
          ).includes(t),
        ),
    )
    .sort((a, b) => {
      if (view.sort === "updated" && a.updated !== b.updated)
        return b.updated - a.updated;
      return collator.compare(a.title, b.title) || a.id.localeCompare(b.id);
    });
}
