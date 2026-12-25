import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import {
  emptyFlow,
  type FlowCommand,
  type FlowSnapshot,
  type FlowState,
} from "../shared/flow.mjs";

type Distribute<T> = T extends unknown ? Omit<T, "revision"> : never;

/** Shared agenda start and moderated flow of a board (live via WebSocket). */
export function useWorkshopFlow(boardId: string) {
  const [flow, setFlow] = useState<FlowState>(emptyFlow);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const current = useRef(flow),
    activeBoard = useRef(boardId),
    alive = useRef(true),
    pending = useRef(false);
  activeBoard.current = boardId;
  function receive(snapshot: FlowSnapshot) {
    if (!alive.current || activeBoard.current !== boardId) return;
    if (snapshot.flow.revision < current.current.revision) return;
    current.current = snapshot.flow;
    setFlow(snapshot.flow);
  }
  async function refresh() {
    try {
      receive(
        await requestWithDeadline((signal) =>
          api<FlowSnapshot>(`/boards/${boardId}/flow`, "GET", undefined, {
            signal,
          }),
        ),
      );
      return true;
    } catch {
      return false;
    }
  }
  useEffect(() => {
    alive.current = true;
    current.current = emptyFlow();
    setFlow(emptyFlow());
    setError("");
    const stop = visiblePolling(() => refresh());
    return () => {
      alive.current = false;
      stop();
    };
  }, [boardId]);
  async function command(input: Distribute<FlowCommand>) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      receive(
        await api<FlowSnapshot>(`/boards/${boardId}/flow`, "PUT", {
          ...input,
          revision: current.current.revision,
        }),
      );
      return true;
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message);
        if ((e as { status?: number }).status === 409) void refresh();
      }
      return false;
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return { flow, busy, error, refresh, receive, command, setError };
}
export type WorkshopFlow = ReturnType<typeof useWorkshopFlow>;
