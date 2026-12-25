import { uiLocale } from "../shared/i18n.mjs";
import { uiText } from "../shared/i18n.mjs";
import type { Peer } from "./Presence";
import { normalizeSearch } from "./navigation.ts";
import { handQueue } from "../shared/hands.mjs";
export type ParticipantRole =
  "all" | "owner" | "editor" | "commenter" | "viewer";
export type ParticipantActivity = "all" | "hands" | "sharing";
export const participantRoles: Record<string, string> = {
  get owner() { return uiText("Besitzer"); },
  get editor() { return uiText("Bearbeiter"); },
  get commenter() { return uiText("Kommentierende"); },
  get viewer() { return uiText("Betrachter"); },
};
export function participantList(
  peers: Peer[],
  self: string,
  query: string,
  role: ParticipantRole,
  activity: ParticipantActivity,
) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  const queue = handQueue(peers);
  const positions = new Map(queue.map((peer, index) => [peer.id, index]));
  return peers
    .filter((peer) => {
      const text = normalizeSearch(
        `${peer.name} ${participantRoles[peer.role] || peer.role} ${peer.id === self ? uiText("du") : ""}`,
      );
      return (
        (role === "all" || peer.role === role) &&
        (activity !== "hands" || positions.has(peer.id)) &&
        (activity !== "sharing" || !!peer.view) &&
        words.every((word) => text.includes(word))
      );
    })
    .sort((a, b) =>
      activity === "hands"
        ? positions.get(a.id)! - positions.get(b.id)!
        : Number(b.id === self) - Number(a.id === self) ||
          a.name.localeCompare(b.name, uiLocale(), {
            numeric: true,
            sensitivity: "base",
          }) ||
          a.id.localeCompare(b.id),
    );
}
export function participantPoint(peer: Peer | undefined) {
  const point = peer?.cursor;
  return point &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= 1000000 &&
    Math.abs(point.y) <= 1000000
    ? { x: point.x, y: point.y }
    : null;
}
