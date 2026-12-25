import { z } from "zod";
export const reactionKinds = ["agree", "applause", "idea", "question", "break"];
export const reactionDuration = 6000;
export const reactionCooldown = 2000;
export const reactionInput = z
  .object({ type: z.literal("reaction"), kind: z.enum(reactionKinds) })
  .strict();
export function nextReaction(previous, kind, now, id) {
  reactionInput.parse({ type: "reaction", kind });
  if (previous && now < previous.expires - reactionDuration + reactionCooldown)
    return previous;
  return { id, kind, expires: now + reactionDuration };
}
export function visibleReaction(reaction, now) {
  return reaction &&
    reactionKinds.includes(reaction.kind) &&
    Number.isFinite(reaction.expires) &&
    reaction.expires > now
    ? reaction
    : null;
}
export function activeReactions(peers, now) {
  return peers
    .filter((peer) => visibleReaction(peer.reaction, now))
    .sort(
      (a, b) =>
        b.reaction.expires - a.reaction.expires || a.id.localeCompare(b.id),
    );
}
