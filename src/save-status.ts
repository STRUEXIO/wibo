import { uiText } from "../shared/i18n.mjs";
export type ConnectionState = "connecting" | "online" | "offline";
export type SaveFeedback = {
  phase: "idle" | "pending" | "saving" | "failed";
  lastSavedAt?: number;
  issue?: string;
  blocked?: boolean;
  retryDelay?: number;
};
export function saveLabel(state: SaveFeedback, connection: ConnectionState) {
  if (state.phase === "saving") return uiText("Speichert …");
  if (state.phase === "failed") return uiText("Nicht gespeichert");
  if (state.phase === "pending") return uiText("Änderungen noch nicht gespeichert");
  if (connection === "offline")
    return state.lastSavedAt
      ? uiText("Gespeichert · Live-Verbindung unterbrochen")
      : uiText("Live-Verbindung unterbrochen");
  if (connection === "connecting") return uiText("Verbinden …");
  return state.lastSavedAt ? uiText("Gespeichert") : uiText("Verbunden");
}
export function saveFailure(error: unknown, attempt: number) {
  const status = (error as { status?: number } | null)?.status;
  const blocked =
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429;
  const delay = Math.min(
    30000,
    2000 * 2 ** Math.min(4, Math.max(0, attempt - 1)),
  );
  return {
    blocked,
    retryDelay: blocked ? undefined : delay,
    issue:
      error instanceof TypeError
        ? uiText("Der Server ist momentan nicht erreichbar.")
        : error instanceof Error
          ? error.message
          : uiText("Die Speicherung ist fehlgeschlagen."),
  };
}

/** Deadline covers fetch and body decoding; even a transport ignoring abort cannot settle the caller later. */
export async function requestWithDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
  timeoutMs = 20000,
): Promise<T> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let onAbort: () => void = () => {};
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        const abort = (reason: unknown) => {
          reject(reason);
          controller.abort(reason);
        };
        onAbort = () =>
          abort(
            signal?.reason ??
              new DOMException(uiText("Anfrage abgebrochen."), "AbortError"),
          );
        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener("abort", onAbort, { once: true });
        timeout = setTimeout(
          () =>
            abort(
              new Error(
                uiText("Die Anfrage hat zu lange gedauert. Bitte die Verbindung prüfen."),
              ),
            ),
          timeoutMs,
        );
      }),
      Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return operation(controller.signal);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}
