import { activeReactions, reactionKinds } from "../shared/reactions.mjs";
import type { Peer } from "./Presence";

/** Counts the current reaction per connection, never an accumulated vote. */
export function reactionSummary(peers: Peer[], now: number, self: string) {
  const active = activeReactions(peers, now);
  return reactionKinds
    .map((kind) => {
      const members = active.filter((peer) => peer.reaction!.kind === kind);
      return {
        kind,
        count: members.length,
        own: members.some((peer) => peer.id === self),
      };
    })
    .filter((group) => group.count > 0);
}
