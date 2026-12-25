import { useState } from "react";
import { saveBlob } from "./api";
import { recoveryText, type RecoveryCopy } from "./local-recovery";

export function RecoveryNotice({
  copy,
  issue,
  busy,
  canRestore,
  onRestore,
  onDiscard,
}: {
  copy: RecoveryCopy;
  issue: string;
  busy: boolean;
  canRestore: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const [discard, setDiscard] = useState(false);
  const text = recoveryText(copy);
  return (
    <section
      className="save-notice recovery-notice"
      aria-label="Lokale Wiederherstellung"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div>
        <strong>Ungespeicherte Änderungen aus diesem Tab gefunden.</strong>
        <p>
          {copy.entries.length}{" "}
          {copy.entries.length === 1
            ? "betroffenes Element"
            : "betroffene Elemente"}{" "}
          · Kopie vom {new Date(copy.savedAt).toLocaleString("de-DE")}.
        </p>
        <p>
          Das Board zeigt den Serverstand. Vor der Wiederherstellung werden
          Rechte, Sperren und zwischenzeitliche Änderungen erneut geprüft. Bis
          zur Entscheidung ist die Zeichenfläche schreibgeschützt.
        </p>
        <details>
          <summary>Gesicherte Texte ansehen</summary>
          <pre>{text.slice(0, 12000)}</pre>
          {text.length > 12000 && (
            <p>
              Vorschau auf 12.000 Zeichen begrenzt. „Texte sichern“ enthält
              sämtliche gesicherten Texte.
            </p>
          )}
        </details>
        {issue && <p role="alert">{issue}</p>}
        <div className="recovery-actions">
          <button disabled={busy || !canRestore} onClick={onRestore}>
            {busy ? "Prüft Serverstand …" : "Änderungen wiederherstellen"}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              saveBlob(
                new Blob([recoveryText(copy)], {
                  type: "text/plain;charset=utf-8",
                }),
                "WiBo - gerettete Texte.txt",
              )
            }
          >
            Texte sichern
          </button>
          <button disabled={busy} onClick={() => setDiscard(!discard)}>
            {discard ? "Kopie behalten" : "Lokale Kopie verwerfen …"}
          </button>
        </div>
        {discard && (
          <p>
            Nur die lokale Wiederherstellungskopie wird entfernt. Der
            Serverstand bleibt erhalten.{" "}
            <button disabled={busy} onClick={onDiscard}>
              Kopie endgültig verwerfen
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
