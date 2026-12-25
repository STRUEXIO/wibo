import { useState } from "react";
import { Dialog } from "./Dialog";
import { Drawing } from "./Drawing";
import { labels } from "./geometry";
import { editable } from "./editor";
import { changeableTypes, typePreview, type ChangeableType } from "./item-type";
import type { Item } from "./model";

export default function ItemTypeDialog({
  items,
  onClose,
  onApply,
}: {
  items: Item[];
  onClose: () => void;
  onApply: (type: ChangeableType) => void;
}) {
  const [type, setType] = useState<ChangeableType>(
      items[0].type as ChangeableType,
    ),
    [error, setError] = useState("");
  const affected = items.filter((item) => item.type !== type);
  const locked = items.some((item) => !editable(item));
  const sample = items.find((item) => item.type !== type) || items[0];
  const preview = typePreview(sample, type);
  const removingPaint = affected.some(
    (item) =>
      (type === "text" || type === "rectangle") &&
      [item.strokeWidth, item.strokeStyle, item.fillStyle].some(
        (value) => value !== undefined,
      ),
  );
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title="Objekttyp ändern" busy={false} onClose={onClose}>
        <form
          className="item-type-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!affected.length || locked || items.length > 200) return;
            try {
              onApply(type);
            } catch (failure) {
              setError((failure as Error).message);
            }
          }}
        >
          <p>
            {items.length} ausgewählte Elemente. Text, Textgestaltung, Größe,
            Position, Ebenen und Gruppierung bleiben erhalten. Bestehende
            Verbindungen behalten ihre Ziele. Rahmen, Bilder, Linien und
            Freihand sind nicht umwandelbar.
          </p>
          <label>
            Neuer Objekttyp
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value as ChangeableType);
                setError("");
              }}
            >
              {changeableTypes.map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          </label>
          <p role="status">
            {affected.length}{" "}
            {affected.length === 1 ? "Element wird" : "Elemente werden"}{" "}
            geändert · {items.length - affected.length} bereits vom gewählten
            Typ.
          </p>
          <div className="item-type-preview">
            {[sample, preview].map((item, index) => (
              <figure key={index}>
                <figcaption>
                  {index ? "Nachher" : "Vorher"}: {labels[item.type]}
                </figcaption>
                <svg
                  viewBox={`-12 -12 ${item.width + 24} ${item.height + 24}`}
                  role="img"
                  aria-label={`${index ? "Nachher" : "Vorher"}: ${labels[item.type]}`}
                >
                  <Drawing item={item} items={[item]} boardId="" />
                </svg>
              </figure>
            ))}
          </div>
          <small>
            Beispiel eines ausgewählten Elements. Der verfügbare Textbereich
            kann sich ändern, besonders bei Rauten. Text wird nicht gekürzt; die
            Schriftgröße bleibt gleich.
          </small>
          {removingPaint && (
            <p role="status">
              Notizzettel und Textfelder unterstützen keine Formkonturbreite,
              Linienmuster oder transparente Formfüllung. Diese Eigenschaften
              entfallen beim Umwandeln; Rückgängig stellt sie wieder her. Farben
              bleiben gespeichert.
            </p>
          )}
          {locked && (
            <p role="alert" className="error">
              Die Auswahl enthält gesperrte Elemente. Auch „Nur verschieben“
              verhindert das Umwandeln.
            </p>
          )}
          {items.length > 200 && (
            <p role="alert" className="error">
              Bitte höchstens 200 Elemente gleichzeitig umwandeln.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={onClose}>
              Abbrechen
            </button>
            <button
              className="primary"
              disabled={!affected.length || locked || items.length > 200}
              type="submit"
            >
              Objekttyp übernehmen
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
