import { useMemo, useState } from "react";
import { Dialog } from "./Dialog";
import { labels } from "./geometry";
import {
  replacePreview,
  type ReplaceSource,
  type ReplaceOptions,
} from "./text-replace";

export type ReplaceDraft = {
  all: ReplaceSource[];
  selected: ReplaceSource[];
  scope: "all" | "selected";
};
export default function ReplaceTextDialog({
  draft,
  onClose,
  onApply,
}: {
  draft: ReplaceDraft;
  onClose: () => void;
  onApply: (sources: ReplaceSource[], options: ReplaceOptions) => void;
}) {
  const [scope, setScope] = useState(draft.scope),
    [search, setSearch] = useState(""),
    [replacement, setReplacement] = useState(""),
    [caseSensitive, setCaseSensitive] = useState(false),
    [error, setError] = useState(""),
    [limit, setLimit] = useState(20);
  const sources = scope === "all" ? draft.all : draft.selected;
  const elementCount = (n: number) =>
    `${n} ${n === 1 ? "Element" : "Elemente"}`;
  const options = { search, replacement, caseSensitive };
  const preview = useMemo(
    () =>
      search
        ? replacePreview(sources, { search, replacement, caseSensitive })
        : undefined,
    [sources, search, replacement, caseSensitive],
  );
  const reset = () => {
    setError("");
    setLimit(20);
  };
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title="Suchen und Ersetzen" busy={false} onClose={onClose}>
        <form
          className="replace-text-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!preview?.changes || preview.issue) return;
            try {
              onApply(sources, options);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <label>
            Bereich
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as typeof scope);
                reset();
              }}
            >
              <option value="all">
                Ganzes Board ({elementCount(draft.all.length)})
              </option>
              <option value="selected" disabled={!draft.selected.length}>
                Auswahl ({elementCount(draft.selected.length)})
              </option>
            </select>
          </label>
          <div className="replace-text-fields">
            <label>
              Suchen nach
              <textarea
                rows={2}
                maxLength={5000}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  reset();
                }}
              />
            </label>
            <label>
              Ersetzen durch
              <textarea
                rows={2}
                maxLength={5000}
                value={replacement}
                onChange={(e) => {
                  setReplacement(e.target.value);
                  reset();
                }}
              />
            </label>
          </div>
          <label className="text-fit-option">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => {
                setCaseSensitive(e.target.checked);
                reset();
              }}
            />
            Groß-/Kleinschreibung beachten
          </label>
          <small>
            Wörtliche Suche einschließlich Leerzeichen und Zeilenumbrüchen. Ein
            leeres Ersatzfeld entfernt die Fundstellen. Rahmen: nur Titel;
            Bilder: nur Beschreibung. Links, Kommentare und Dateinamen werden
            nicht durchsucht.
          </small>
          <output aria-live="polite">
            {preview
              ? `${preview.occurrences} ${preview.occurrences === 1 ? "Fundstelle" : "Fundstellen"} · ${preview.changes === 1 ? "1 Element wird geändert" : `${preview.changes} Elemente werden geändert`}`
              : "Suchtext eingeben, um die Vorschau zu sehen."}
          </output>
          {preview && !preview.occurrences && (
            <p>Keine Fundstellen in diesem Bereich.</p>
          )}
          {preview?.occurrences && !preview.changes ? (
            <p>Die Texte bleiben unverändert.</p>
          ) : null}
          {!!preview?.rows.length && (
            <section
              aria-label="Ersetzungsvorschau"
              className="replace-text-preview"
            >
              {preview.rows.slice(0, limit).map((row, index) => (
                <article key={row.original.id}>
                  <strong>
                    {index + 1}. {labels[row.original.type]} · {row.occurrences}{" "}
                    {row.occurrences === 1 ? "Fundstelle" : "Fundstellen"}
                  </strong>
                  <div className="replace-text-fields">
                    <div>
                      <small>Bisher</small>
                      <pre
                        tabIndex={0}
                        aria-label={`Bisheriger Text ${index + 1}`}
                      >
                        {row.original.text || "(leer)"}
                      </pre>
                    </div>
                    <div>
                      <small>
                        Danach{!row.changed ? " · unverändert" : ""}
                      </small>
                      <pre tabIndex={0} aria-label={`Neuer Text ${index + 1}`}>
                        {row.issue?.includes("5.000")
                          ? "Keine gültige Vorschau"
                          : row.after || "(leer)"}
                      </pre>
                    </div>
                  </div>
                  {row.issue && <p className="error">{row.issue}</p>}
                </article>
              ))}
              {preview.rows.length > limit && (
                <button type="button" onClick={() => setLimit((n) => n + 20)}>
                  Weitere Vorschauen anzeigen
                </button>
              )}
              {preview.rows.length === 200 && (
                <small>
                  Die Vorschau zeigt höchstens 200 passende Elemente, Änderungen
                  zuerst.
                </small>
              )}
            </section>
          )}
          {(preview?.issue || error) && (
            <p role="alert" className="error">
              {preview?.issue || error}
            </p>
          )}
          <small>
            Stand beim Öffnen. Neue Elemente werden erst nach erneutem Öffnen
            berücksichtigt. Alle Änderungen werden gemeinsam übernommen und
            lassen sich mit einem Schritt rückgängig machen. Größen bleiben
            erhalten.
          </small>
          <div className="actions">
            <button type="button" onClick={onClose}>
              Abbrechen
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!preview?.changes || !!preview.issue}
            >
              Alle ersetzen
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
