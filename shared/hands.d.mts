import type { ZodType } from "zod";
export type RaisedHand = { id: string; raisedAt: number };
export const handInput: ZodType<{ type: "hand"; raised: boolean }>;
export const completeHandInput: ZodType<{
  type: "complete-hand";
  requestId: string;
  peerId: string;
  handId: string;
}>;
export function nextHand(
  previous: RaisedHand | null | undefined,
  raised: boolean,
  now: number,
  id: string,
): RaisedHand | null;
export function handQueue<T extends { id: string; hand?: RaisedHand | null }>(
  peers: T[],
): T[];
