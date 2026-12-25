import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import {
  emptyTimer,
  type TimerSnapshot,
  type TimerCommand,
} from "../shared/timer.mjs";

export function useWorkshopTimer(boardId: string) {
  const [clock, setClock] = useState({
    timer: emptyTimer(),
    serverNow: Date.now(),
    receivedAt: performance.now(),
  });
  const [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [commandError, setCommandError] = useState(""),
    [error, setError] = useState("");
  const current = useRef(clock),
    activeBoard = useRef(boardId),
    alive = useRef(true),
    pending = useRef(false);
  const refreshing = useRef<Promise<boolean> | undefined>(undefined);
  const commandAbort = useRef<AbortController | undefined>(undefined);
  const needsReview = useRef(false);
  const preserveRefreshError = useRef(false);
  activeBoard.current = boardId;
  function receive(snapshot: TimerSnapshot) {
    if (!alive.current || activeBoard.current !== boardId) return;
    if (
      snapshot.timer.revision < current.current.timer.revision ||
      (snapshot.timer.revision === current.current.timer.revision &&
        snapshot.serverNow < current.current.serverNow)
    )
      return;
    const next = { ...snapshot, receivedAt: performance.now() };
    current.current = next;
    setClock(next);
    setLoaded(true);
  }
  function refresh(keepError = false): Promise<boolean> {
    if (keepError) preserveRefreshError.current = true;
    if (refreshing.current) return refreshing.current;
    const task = loadTimer().finally(() => {
      if (refreshing.current === task) {
        refreshing.current = undefined;
        preserveRefreshError.current = false;
      }
    });
    refreshing.current = task;
    return task;
  }
  async function loadTimer() {
    try {
      receive(
        await requestWithDeadline((signal) =>
          api<TimerSnapshot>(`/boards/${boardId}/timer`, "GET", undefined, {
            signal,
          }),
        ),
      );
      if (
        !preserveRefreshError.current &&
        alive.current &&
        activeBoard.current === boardId
      )
        setError("");
      return true;
    } catch (e) {
      if (alive.current && activeBoard.current === boardId)
        setError((e as Error).message);
      return false;
    }
  }
  useEffect(() => {
    alive.current = true;
    const initial = {
      timer: emptyTimer(),
      serverNow: 0,
      receivedAt: performance.now(),
    };
    current.current = initial;
    setClock(initial);
    setLoaded(false);
    setError("");
    setCommandError("");
    needsReview.current = false;
    const stopPolling = visiblePolling(() => refresh());
    return () => {
      alive.current = false;
      commandAbort.current?.abort();
      stopPolling();
    };
  }, [boardId]);
  async function command(action: TimerCommand["action"], seconds?: number) {
    if (pending.current || !loaded || needsReview.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    commandAbort.current = controller;
    try {
      receive(
        await requestWithDeadline(
          (signal) =>
            api<TimerSnapshot>(
              `/boards/${boardId}/timer`,
              "PUT",
              {
                action,
                revision: current.current.timer.revision,
                ...(action === "start" ? { seconds } : {}),
              },
              { signal },
            ),
          controller.signal,
        ),
      );
    } catch (e) {
      if (alive.current && activeBoard.current === boardId) {
        needsReview.current = true;
        const status = (e as { status?: number })?.status;
        setCommandError(
          status === 409
            ? uiText("Der Befehl passt nicht mehr zum aktuellen Timerstand. Bitte den Stand prüfen und danach neu entscheiden.")
            : status && status >= 400 && status < 500 && status !== 408
              ? uiText("{0} Bitte den aktuellen Timerstand prüfen.", (e as Error).message)
              : uiText("Die Timeraktion wurde nicht bestätigt und kann bereits ausgeführt worden sein. Sie wird nicht automatisch wiederholt. Bitte den aktuellen Timerstand prüfen."),
        );
      }
    } finally {
      if (commandAbort.current === controller) commandAbort.current = undefined;
      pending.current = false;
      if (alive.current && activeBoard.current === boardId) setBusy(false);
    }
  }
  async function review() {
    if (pending.current || !needsReview.current) return;
    pending.current = true;
    setBusy(true);
    try {
      // Wait out an older poll, then explicitly read a fresh snapshot.
      if (refreshing.current) await refreshing.current;
      if (!alive.current || activeBoard.current !== boardId) return;
      if (await refresh()) {
        if (!alive.current || activeBoard.current !== boardId) return;
        needsReview.current = false;
        setCommandError("");
      }
    } finally {
      pending.current = false;
      if (alive.current && activeBoard.current === boardId) setBusy(false);
    }
  }
  return {
    clock,
    loaded,
    busy,
    error,
    commandError,
    refresh,
    receive,
    command,
    review,
  };
}
export type WorkshopTimer = ReturnType<typeof useWorkshopTimer>;
