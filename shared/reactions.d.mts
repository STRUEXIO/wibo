import type { ZodType } from "zod";
export type ReactionKind = "agree" | "applause" | "idea" | "question" | "break";
export type Reaction = { id: string; kind: ReactionKind; expires: number };
export const reactionKinds: ReactionKind[];
export const reactionDuration: number;
export const reactionCooldown: number;
export const reactionInput: ZodType<{ type: "reaction"; kind: ReactionKind }>;
export function nextReaction(
  previous: Reaction | null | undefined,
  kind: ReactionKind,
  now: number,
  id: string,
): Reaction;
export function visibleReaction(
  reaction: Reaction | null | undefined,
  now: number,
): Reaction | null;
export function activeReactions<
  T extends { id: string; reaction?: Reaction | null },
>(peers: T[], now: number): T[];
