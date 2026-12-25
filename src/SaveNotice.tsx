import type { ConnectionState, SaveFeedback } from "./save-status";
export function SaveNotice({
  state,
  connection,
  connectionIssue,
  onRetry,
  localCopyStatus = "",
  localCopyFailed = false,
  onReloadCopy,
}: {
  state: SaveFeedback;
  connection: ConnectionState;
  connectionIssue: string;
  onRetry: () => void;
  localCopyStatus?: string;
  localCopyFailed?: boolean;
  onReloadCopy?: () => void;
}) {
  if (!state.issue && connection !== "offline" && !localCopyFailed) return null;
  const pending = state.phase !== "idle";
  return (
    <section
      className="save-notice"
      aria-label="Verbindung und Speicherung"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div role="status">
        <strong>
          {pending
            ? "Änderungen sind noch nicht vollständig gespeichert."
            : connection === "offline"
              ? "Live-Verbindung unterbrochen."
              : "Lokale Wiederherstellung eingeschränkt."}
        </strong>
        <p>
          {pending
            ? "Bitte diesen Tab geöffnet lassen. Ausstehende Änderungen liegen nur in diesem Tab und können beim Schließen verloren gehen."
            : connection === "offline"
              ? "Neue Änderungen anderer Personen sind möglicherweise noch nicht sichtbar. Die Verbindung wird automatisch wiederhergestellt."
              : "Die Speicherung auf dem Server bleibt unabhängig von der lokalen Kopie."}
        </p>
        {state.issue && <p>{state.issue}</p>}
        {localCopyStatus && <p>{localCopyStatus}</p>}
        {!state.issue && connectionIssue && <p>{connectionIssue}</p>}
        {pending && (
          <small>
            {state.phase === "saving"
              ? "Ein Speicherversuch läuft …"
              : state.blocked
                ? "Automatische Speicherung angehalten. Ursache beheben und danach ausdrücklich erneut versuchen."
                : state.retryDelay
                  ? `Automatische Wiederholung mit bis zu ${state.retryDelay / 1000} Sekunden Abstand.`
                  : "Die Speicherung wird automatisch erneut versucht."}
          </small>
        )}
        {state.lastSavedAt && (
          <small>
            Letzte Speicherbestätigung:{" "}
            {new Date(state.lastSavedAt).toLocaleTimeString("de-DE")}.
          </small>
        )}
      </div>
      {pending && (
        <div className="recovery-actions">
          <button
            type="button"
            disabled={state.phase === "saving"}
            onClick={onRetry}
          >
            Speicherung erneut versuchen
          </button>
          {onReloadCopy && (
            <button
              type="button"
              disabled={state.phase === "saving"}
              onClick={onReloadCopy}
            >
              Mit lokaler Kopie neu laden
            </button>
          )}
        </div>
      )}
    </section>
  );
}
