import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import type { VotingSnapshot, VotingCommand } from "../shared/voting.mjs";
const empty = (): VotingSnapshot => ({ revision: 0, round: null, history: [] });
export function useVoting(boardId: string) {
  const [state, setState] = useState<VotingSnapshot>(empty),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState("");
  const current = useRef(state),
    alive = useRef(true),
    active = useRef(boardId),
    sending = useRef(false),
    fetching = useRef(false),
    again = useRef(false),
    refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  active.current = boardId;
  const valid = () => alive.current && active.current === boardId;
  function receive(next: VotingSnapshot) {
    if (!valid() || next.revision < current.current.revision) return;
    current.current = next;
    setState(next);
    setLoaded(true);
  }
  async function refresh() {
    if (fetching.current) {
      again.current = true;
      return;
    }
    fetching.current = true;
    try {
      receive(
        await requestWithDeadline((signal) =>
          api<VotingSnapshot>(`/boards/${boardId}/voting`, "GET", undefined, {
            signal,
          }),
        ),
      );
      if (valid()) setLoadError("");
    } catch (e) {
      if (valid()) setLoadError((e as Error).message);
    } finally {
      fetching.current = false;
      if (again.current && valid()) {
        again.current = false;
        invalidate();
      }
    }
  }
  function invalidate() {
    if (!valid()) return;
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => void refresh(), 100);
  }
  useEffect(() => {
    alive.current = true;
    current.current = empty();
    setState(current.current);
    setLoaded(false);
    setError("");
    setLoadError("");
    const stopPolling = visiblePolling(() => refresh());
    return () => {
      alive.current = false;
      stopPolling();
      clearTimeout(refreshTimer.current);
    };
  }, [boardId]);
  async function send(command: VotingCommand) {
    if (sending.current || !loaded) return false;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      receive(
        await api<VotingSnapshot>(`/boards/${boardId}/voting`, "POST", command),
      );
      return true;
    } catch (e) {
      if (valid()) {
        setError((e as Error).message);
        await refresh();
      }
      return false;
    } finally {
      sending.current = false;
      if (valid()) setBusy(false);
    }
  }
  return {
    state,
    loaded,
    busy,
    error: error || loadError,
    retry() {
      setError("");
      void refresh();
    },
    refresh,
    invalidate,
    send,
    vote(objectId: string, delta: number) {
      const r = current.current.round;
      if (!r || r.status !== "open") return;
      const count =
        (r.mine.allocations.find((a) => a.objectId === objectId)?.count || 0) +
        delta;
      const allocations = r.mine.allocations.filter(
        (a) => a.objectId !== objectId,
      );
      if (count > 0) allocations.push({ objectId, count });
      return send({
        action: "ballot",
        roundId: r.id,
        version: r.mine.version,
        allocations,
      });
    },
  };
}
export type Voting = ReturnType<typeof useVoting>;
