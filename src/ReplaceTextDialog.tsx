import { uiText } from "../shared/i18n.mjs";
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
    `${n} ${n === 1 ? "Element" : uiText("Elemente")}`;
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
      <Dialog title={uiText("Suchen und Ersetzen")} busy={false} onClose={onClose}>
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
            {uiText("Bereich")}
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as typeof scope);
                reset();
              }}
            >
              <option value="all">
                {uiText("Ganzes Board (")}{elementCount(draft.all.length)})
              </option>
              <option value="selected" disabled={!draft.selected.length}>
                {uiText("Auswahl (")}{elementCount(draft.selected.length)})
              </option>
            </select>
          </label>
          <div className="replace-text-fields">
            <label>
              {uiText("Suchen nach")}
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
              {uiText("Ersetzen durch")}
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
            {uiText("Groß-/Kleinschreibung beachten")}
          </label>
          <small>
            {uiText("Wörtliche Suche einschließlich Leerzeichen und Zeilenumbrüchen. Ein leeres Ersatzfeld entfernt die Fundstellen. Rahmen: nur Titel; Bilder: nur Beschreibung. Links, Kommentare und Dateinamen werden nicht durchsucht.")}
          </small>
          <output aria-live="polite">
            {preview
              ? `${preview.occurrences} ${preview.occurrences === 1 ? uiText("Fundstelle") : uiText("Fundstellen")} · ${preview.changes === 1 ? uiText("1 Element wird geändert") : uiText("{0} Elemente werden geändert", preview.changes)}`
              : uiText("Suchtext eingeben, um die Vorschau zu sehen.")}
          </output>
          {preview && !preview.occurrences && (
            <p>{uiText("Keine Fundstellen in diesem Bereich.")}</p>
          )}
          {preview?.occurrences && !preview.changes ? (
            <p>{uiText("Die Texte bleiben unverändert.")}</p>
          ) : null}
          {!!preview?.rows.length && (
            <section
              aria-label={uiText("Ersetzungsvorschau")}
              className="replace-text-preview"
            >
              {preview.rows.slice(0, limit).map((row, index) => (
                <article key={row.original.id}>
                  <strong>
                    {index + 1}. {labels[row.original.type]} · {row.occurrences}{" "}
                    {row.occurrences === 1 ? uiText("Fundstelle") : uiText("Fundstellen")}
                  </strong>
                  <div className="replace-text-fields">
                    <div>
                      <small>{uiText("Bisher")}</small>
                      <pre
                        tabIndex={0}
                        aria-label={uiText("Bisheriger Text {0}", index + 1)}
                      >
                        {row.original.text || uiText("(leer)")}
                      </pre>
                    </div>
                    <div>
                      <small>
                        {uiText("Danach")}{!row.changed ? uiText(" · unverändert") : ""}
                      </small>
                      <pre tabIndex={0} aria-label={uiText("Neuer Text {0}", index + 1)}>
                        {row.issue?.includes("5.000")
                          ? uiText("Keine gültige Vorschau")
                          : row.after || uiText("(leer)")}
                      </pre>
                    </div>
                  </div>
                  {row.issue && <p className="error">{row.issue}</p>}
                </article>
              ))}
              {preview.rows.length > limit && (
                <button type="button" onClick={() => setLimit((n) => n + 20)}>
                  {uiText("Weitere Vorschauen anzeigen")}
                </button>
              )}
              {preview.rows.length === 200 && (
                <small>
                  {uiText("Die Vorschau zeigt höchstens 200 passende Elemente, Änderungen zuerst.")}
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
            {uiText("Stand beim Öffnen. Neue Elemente werden erst nach erneutem Öffnen berücksichtigt. Alle Änderungen werden gemeinsam übernommen und lassen sich mit einem Schritt rückgängig machen. Größen bleiben erhalten.")}
          </small>
          <div className="actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!preview?.changes || !!preview.issue}
            >
              {uiText("Alle ersetzen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
