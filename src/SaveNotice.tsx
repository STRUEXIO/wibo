import { uiText, uiLocale } from "../shared/i18n.mjs";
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
      aria-label={uiText("Verbindung und Speicherung")}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div role="status">
        <strong>
          {pending
            ? uiText("Änderungen sind noch nicht vollständig gespeichert.")
            : connection === "offline"
              ? uiText("Live-Verbindung unterbrochen.")
              : uiText("Lokale Wiederherstellung eingeschränkt.")}
        </strong>
        <p>
          {pending
            ? uiText("Bitte diesen Tab geöffnet lassen. Ausstehende Änderungen liegen nur in diesem Tab und können beim Schließen verloren gehen.")
            : connection === "offline"
              ? uiText("Neue Änderungen anderer Personen sind möglicherweise noch nicht sichtbar. Die Verbindung wird automatisch wiederhergestellt.")
              : uiText("Die Speicherung auf dem Server bleibt unabhängig von der lokalen Kopie.")}
        </p>
        {state.issue && <p>{state.issue}</p>}
        {localCopyStatus && <p>{localCopyStatus}</p>}
        {!state.issue && connectionIssue && <p>{connectionIssue}</p>}
        {pending && (
          <small>
            {state.phase === "saving"
              ? uiText("Ein Speicherversuch läuft …")
              : state.blocked
                ? uiText("Automatische Speicherung angehalten. Ursache beheben und danach ausdrücklich erneut versuchen.")
                : state.retryDelay
                  ? uiText("Automatische Wiederholung mit bis zu {0} Sekunden Abstand.", state.retryDelay / 1000)
                  : uiText("Die Speicherung wird automatisch erneut versucht.")}
          </small>
        )}
        {state.lastSavedAt && (
          <small>
            {uiText("Letzte Speicherbestätigung:")}{" "}
            {new Date(state.lastSavedAt).toLocaleTimeString(uiLocale())}.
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
            {uiText("Speicherung erneut versuchen")}
          </button>
          {onReloadCopy && (
            <button
              type="button"
              disabled={state.phase === "saving"}
              onClick={onReloadCopy}
            >
              {uiText("Mit lokaler Kopie neu laden")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
