import { z } from "zod";
export const handInput = z
  .object({ type: z.literal("hand"), raised: z.boolean() })
  .strict();
export const completeHandInput = z
  .object({
    type: z.literal("complete-hand"),
    requestId: z.string().uuid(),
    peerId: z.string().uuid(),
    handId: z.string().uuid(),
  })
  .strict();
export function nextHand(previous, raised, now, id) {
  if (!raised) return null;
  return previous ?? { id, raisedAt: now };
}
/** Ties remain deterministic; repeated raising never changes the original position. */
export function handQueue(peers) {
  return peers
    .filter((peer) => peer.hand && Number.isFinite(peer.hand.raisedAt))
    .sort(
      (a, b) => a.hand.raisedAt - b.hand.raisedAt || a.id.localeCompare(b.id),
    );
}
