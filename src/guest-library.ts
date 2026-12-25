import { uiLocale } from "../shared/i18n.mjs";
import { uiText } from "../shared/i18n.mjs";
import { normalizeSearch } from "./navigation.ts";
import {
  matchesGuestStatus,
  type GuestStatus,
} from "../shared/invite-status.mjs";
export type { GuestStatus } from "../shared/invite-status.mjs";

export type GuestLink = {
  id: string;
  label: string;
  role: "viewer" | "commenter" | "editor";
  created: number;
  expires: number;
  revision: number;
  canRetrieve?: boolean;
  createdBy?: string;
};
export type GuestRole = GuestLink["role"] | "all";
export type GuestSort = "newest" | "expiry" | "name";
export const guestRoleName = (role: GuestLink["role"]) =>
  role === "viewer"
    ? uiText("Nur ansehen")
    : role === "commenter"
      ? uiText("Ansehen und kommentieren")
      : uiText("Bearbeiten");

export function findGuestLinks(
  rows: readonly GuestLink[],
  query: string,
  status: GuestStatus,
  role: GuestRole,
  sort: GuestSort,
  now: number,
) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  return rows
    .filter(
      (link) =>
        matchesGuestStatus(link.expires, status, now) &&
        (role === "all" || link.role === role) &&
        words.every((word) => normalizeSearch(link.label).includes(word)),
    )
    .sort(
      (a, b) =>
        (sort === "expiry"
          ? a.expires - b.expires
          : sort === "name"
            ? a.label.localeCompare(b.label, uiLocale(), {
                numeric: true,
                sensitivity: "base",
              })
            : b.created - a.created) || a.id.localeCompare(b.id),
    );
}
