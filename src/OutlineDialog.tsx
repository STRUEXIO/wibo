import { useState } from "react";
import { Dialog } from "./Dialog";

const example = `MINT-Tag 2027
  Programm
    Workshops
    Bühne
  Organisation
    Raum
    Catering
  Werbung`;

/** Paste an indented list; it becomes a mindmap. */
export default function OutlineDialog({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog title="Mindmap aus Gliederung" busy={false} onClose={onClose}>
      <form
        className="outline-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            onApply(text);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <p className="muted">
          Erste Zeile = zentrales Thema. Einrückung (Leerzeichen oder Tab)
          bestimmt die Ebene; Aufzählungszeichen wie „-“, „•“ oder „1.“ werden
          entfernt. Eine Gliederung lässt sich über „Gliederung kopieren“ auch
          aus einer Mindmap holen.
        </p>
        <label>
          Gliederung
          <textarea
            rows={12}
            maxLength={200000}
            value={text}
            placeholder={example}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className="primary" disabled={!text.trim()}>
            Mindmap einfügen
          </button>
        </div>
      </form>
    </Dialog>
  );
}
