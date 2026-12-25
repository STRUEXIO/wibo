import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { guestRoleName, type GuestLink } from "./guest-library";
export type CleanupEntry = GuestLink & {
  boardId: string;
  boardTitle?: string;
  teamName?: string;
};
export function GuestCleanupDialog({
  entries,
  onClose,
  onSaved,
  onReload,
  onBusyChange,
  boardId,
}: {
  entries: readonly CleanupEntry[];
  onClose: () => void;
  onSaved: (count: number) => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  boardId?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [uncertain, setUncertain] = useState(false);
  const alive = useRef(true),
    pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  async function save() {
    if (
      pending.current ||
      busy ||
      error ||
      !entries.length ||
      entries.length > 50
    )
      return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await requestWithDeadline((signal) =>
        api<{ revoked: number }>(
          boardId
            ? `/boards/${boardId}/invites/revoke-expired`
            : "/admin/invites/revoke-expired",
          "POST",
          {
            entries: entries.map(({ id, boardId, revision }) => ({
              id,
              boardId,
              revision,
            })),
          },
          { signal },
        ),
      );
      if (alive.current) onSaved(result.revoked);
    } catch (reason) {
      if (alive.current) {
        setError((reason as Error).message);
        const status = (reason as { status?: number }).status;
        setUncertain(!status || status >= 500);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div onKeyDown={(e) => e.stopPropagation()}>
      <Dialog
        title={uiText("Abgelaufene Gastlinks aufräumen")}
        busy={busy}
        onClose={error ? onReload : onClose}
      >
        <p>
          <strong>{entries.length} {uiText("abgelaufene Gastlinks")}</strong> {uiText("werden endgültig widerrufen und aus der Übersicht entfernt. Dadurch werden Plätze für neue Freigaben frei. Ihr Änderungsverlauf bleibt im Rahmen der 90-Tage-Aufbewahrung erhalten.")}
        </p>
        <p>
          {uiText("Prüfe die Auswahl. Falls inzwischen ein Link geändert, ersetzt oder entfernt wurde, wird die gesamte Aktion abgebrochen.")}
        </p>
        <ol
          className="guest-cleanup-list"
          aria-label={uiText("Ausgewählte abgelaufene Gastlinks")}
        >
          {entries.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.label}</strong>
              {(entry.teamName || entry.boardTitle) && (
                <span>
                  {[entry.teamName, entry.boardTitle]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              <small>
                {guestRoleName(entry.role)} {uiText("· Abgelaufen am")}{" "}
                {new Date(entry.expires).toLocaleString(uiLocale())}
              </small>
            </li>
          ))}
        </ol>
        {error && (
          <>
            <p className="error" role="alert">
              {error}
            </p>
            {uncertain && (
              <p>
                {uiText("Bei einer unterbrochenen Verbindung kann die Aktion bereits gespeichert sein. Lade vor einem weiteren Versuch die Liste neu und prüfe die verbleibenden Freigaben.")}
              </p>
            )}
            <button disabled={busy} onClick={onReload}>
              {uiText("Liste aktualisieren und neu auswählen")}
            </button>
          </>
        )}
        <div className="actions">
          <button disabled={busy} onClick={error ? onReload : onClose}>
            {error ? uiText("Schließen und aktualisieren") : uiText("Zurück zur Auswahl")}
          </button>
          <button
            className="primary"
            disabled={busy || Boolean(error)}
            onClick={() => void save()}
          >
            {uiText("Ausgewählte Links widerrufen")}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
