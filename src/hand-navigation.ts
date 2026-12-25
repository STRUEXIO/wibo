import type { Peer } from "./Presence";
import { handQueue } from "../shared/hands.mjs";
import { normalizeSearch } from "./navigation.ts";

/** Filtering preserves positions in the complete live queue. */
export function handEntries(peers: Peer[], query = "") {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  return handQueue(peers)
    .map((peer, index) => ({ peer, position: index + 1 }))
    .filter(({ peer, position }) => {
      const text = normalizeSearch(`${peer.name} ${position}`);
      return words.every((word) => text.includes(word));
    });
}

export function ownHandPage(peers: Peer[], self: string) {
  const entry = handEntries(peers).find(({ peer }) => peer.id === self);
  return entry
    ? {
        handId: entry.peer.hand!.id,
        limit: Math.ceil(entry.position / 20) * 20,
      }
    : undefined;
}
