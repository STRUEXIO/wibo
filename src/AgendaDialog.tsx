import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import { agendaValues, type AgendaInput } from "./agenda";

export default function AgendaDialog({
  frame,
  onClose,
  onApply,
}: {
  frame: Item;
  onClose: () => void;
  onApply: (input: AgendaInput) => void;
}) {
  const [minutes, setMinutes] = useState(
      frame.frameMinutes === undefined ? "" : String(frame.frameMinutes),
    ),
    [description, setDescription] = useState(frame.frameDescription || ""),
    [error, setError] = useState("");
  let issue = "",
    changed = false;
  try {
    const values = agendaValues({ minutes, description });
    changed =
      values.frameMinutes !== frame.frameMinutes ||
      values.frameDescription !== frame.frameDescription;
  } catch (e) {
    issue = (e as Error).message;
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Workshopabschnitt planen")} busy={false} onClose={onClose}>
        <form
          className="agenda-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (issue || !changed) return;
            try {
              onApply({ minutes, description });
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            <strong>{frame.text || uiText("Rahmen")}</strong>
          </p>
          <label>
            {uiText("Geplante Dauer in Minuten")}
            <input
              type="number"
              min={1}
              max={120}
              step={1}
              value={minutes}
              placeholder={uiText("Noch offen")}
              onChange={(e) => {
                setMinutes(e.target.value);
                setError("");
              }}
            />
          </label>
          <small>
            {uiText("1–120 Minuten. Leer lassen, um die Zeitvorgabe zu entfernen.")}
          </small>
          <label>
            {uiText("Anleitung für alle")}
            <textarea
              rows={5}
              maxLength={2000}
              value={description}
              placeholder={uiText("Was soll die Gruppe in diesem Abschnitt tun?")}
              onChange={(e) => {
                setDescription(e.target.value);
                setError("");
              }}
            />
          </label>
          <small>
            {description.length} {uiText("/ 2.000 Zeichen. Für alle Personen mit Boardzugriff sichtbar, auch Gäste. Keine privaten Moderationsnotizen.")}
          </small>
          <p>
            {uiText("Die Dauer dient der Planung. Der gemeinsame Timer wird separat gestartet; ein Folienwechsel startet oder beendet ihn nicht.")}
          </p>
          {(issue || error) && (
            <p role="alert" className="error">
              {issue || error}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!!issue || !changed}
            >
              {uiText("Planung speichern")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
