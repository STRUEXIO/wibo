import type { ZodType } from "zod";
export type TimerState = {
  revision: number;
  status: "idle" | "running" | "paused";
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
  updatedBy: string;
};
export type TimerCommand =
  | { action: "start"; revision: number; seconds: number }
  | { action: "pause" | "resume" | "extend" | "reset"; revision: number };
export type TimerSnapshot = { timer: TimerState; serverNow: number };
export const timerCommand: ZodType<TimerCommand>;
export function emptyTimer(): TimerState;
export function timerRemaining(state: TimerState, now: number): number;
export function timerPhase(
  state: TimerState,
  now: number,
): TimerState["status"] | "finished";
export function formatTimer(ms: number): string;
export function changeTimer(
  state: TimerState,
  input: TimerCommand,
  now: number,
  actor: string,
): TimerState;
