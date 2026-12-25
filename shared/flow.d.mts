export type FlowState = {
  revision: number;
  startDate: string | null;
  startTime: string | null;
  active: boolean;
  frameId: string | null;
  startedAt: number | null;
  stepStartedAt: number | null;
  autoTimer: boolean;
  steps: { frameId: string | null; at: number }[];
  updatedBy: string;
};
export type FlowSnapshot = { flow: FlowState; serverNow: number };
export type AgendaFrame = { id: string; title: string; minutes?: number };
export type FlowCommand =
  | {
      action: "schedule";
      revision: number;
      startDate: string | null;
      startTime: string | null;
    }
  | { action: "start"; revision: number; frameId: string; autoTimer: boolean }
  | { action: "goto"; revision: number; frameId: string }
  | { action: "stop"; revision: number };
export const flowCommand: import("zod").ZodType<FlowCommand>;
export function emptyFlow(): FlowState;
export function changeFlow(
  state: FlowState,
  input: unknown,
  now: number,
  actor: string,
  frames: AgendaFrame[],
): { flow: FlowState; entered: boolean };
export function plannedStart(flow: FlowState, reference?: number): number | null;
export function flowDelay(
  flow: FlowState,
  frames: AgendaFrame[],
): number | null;
export function agendaFrames(elements: unknown[]): AgendaFrame[];
