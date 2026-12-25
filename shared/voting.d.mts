import type { ZodType } from "zod";
export type Allocation = { objectId: string; count: number };
export type VotingTarget = { id: string; label: string };
export type VotingResult = {
  id: string;
  title: string;
  budget: number;
  perObject: number;
  startedAt: number;
  closedAt: number | null;
  startedBy: string;
  participants: number;
  results: (VotingTarget & { count: number })[];
};
export type VotingRound = {
  id: string;
  title: string;
  status: "open" | "closed";
  budget: number;
  perObject: number;
  targets: VotingTarget[];
  startedAt: number;
  closedAt: number | null;
  startedBy: string;
  ballots: { actor: string; version: number; allocations: Allocation[] }[];
};
export type VotingState = {
  revision: number;
  round: VotingRound | null;
  history: VotingResult[];
};
export type VotingSnapshot = {
  revision: number;
  round:
    | (Omit<VotingRound, "ballots"> & {
        participants: number;
        mine: { version: number; allocations: Allocation[] };
        results: VotingResult["results"] | null;
      })
    | null;
  history: VotingResult[];
};
export type VotingCommand =
  | {
      action: "start";
      id: string;
      revision: number;
      title: string;
      budget: number;
      perObject: number;
      targets: string[];
    }
  | { action: "close"; roundId: string }
  | {
      action: "ballot";
      roundId: string;
      version: number;
      allocations: Allocation[];
    };
export const votingCommand: ZodType<VotingCommand>;
export function emptyVoting(): VotingState;
export function votingSnapshot(
  state: VotingState,
  actor: string,
): VotingSnapshot;
export function changeVoting(
  state: VotingState,
  input: VotingCommand,
  items: { id: string; text: string; type: string; isDeleted: boolean }[],
  now: number,
  actor: string,
  name: string,
): VotingState;
