import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";

const example = () => uiText("MINT-Tag 2027\n  Programm\n    Workshops\n    Bühne\n  Organisation\n    Raum\n    Catering\n  Werbung");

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
    <Dialog title={uiText("Mindmap aus Gliederung")} busy={false} onClose={onClose}>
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
          {uiText("Erste Zeile = zentrales Thema. Einrückung (Leerzeichen oder Tab) bestimmt die Ebene; Aufzählungszeichen wie „-“, „•“ oder „1.“ werden entfernt. Eine Gliederung lässt sich über „Gliederung kopieren“ auch aus einer Mindmap holen.")}
        </p>
        <label>
          {uiText("Gliederung")}
          <textarea
            rows={12}
            maxLength={200000}
            value={text}
            placeholder={example()}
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
            {uiText("Abbrechen")}
          </button>
          <button type="submit" className="primary" disabled={!text.trim()}>
            {uiText("Mindmap einfügen")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
