import { uiText, uiLocale } from "../shared/i18n.mjs";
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
      aria-label={uiText("Lokale Wiederherstellung")}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div>
        <strong>{uiText("Ungespeicherte Änderungen aus diesem Tab gefunden.")}</strong>
        <p>
          {copy.entries.length}{" "}
          {copy.entries.length === 1
            ? uiText("betroffenes Element")
            : uiText("betroffene Elemente")}{" "}
          {uiText("· Kopie vom")} {new Date(copy.savedAt).toLocaleString(uiLocale())}.
        </p>
        <p>
          {uiText("Das Board zeigt den Serverstand. Vor der Wiederherstellung werden Rechte, Sperren und zwischenzeitliche Änderungen erneut geprüft. Bis zur Entscheidung ist die Zeichenfläche schreibgeschützt.")}
        </p>
        <details>
          <summary>{uiText("Gesicherte Texte ansehen")}</summary>
          <pre>{text.slice(0, 12000)}</pre>
          {text.length > 12000 && (
            <p>
              {uiText("Vorschau auf 12.000 Zeichen begrenzt. „Texte sichern“ enthält sämtliche gesicherten Texte.")}
            </p>
          )}
        </details>
        {issue && <p role="alert">{issue}</p>}
        <div className="recovery-actions">
          <button disabled={busy || !canRestore} onClick={onRestore}>
            {busy ? uiText("Prüft Serverstand …") : uiText("Änderungen wiederherstellen")}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              saveBlob(
                new Blob([recoveryText(copy)], {
                  type: "text/plain;charset=utf-8",
                }),
                uiText("WiBo - gerettete Texte.txt"),
              )
            }
          >
            {uiText("Texte sichern")}
          </button>
          <button disabled={busy} onClick={() => setDiscard(!discard)}>
            {discard ? uiText("Kopie behalten") : uiText("Lokale Kopie verwerfen …")}
          </button>
        </div>
        {discard && (
          <p>
            {uiText("Nur die lokale Wiederherstellungskopie wird entfernt. Der Serverstand bleibt erhalten.")}{" "}
            <button disabled={busy} onClick={onDiscard}>
              {uiText("Kopie endgültig verwerfen")}
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
