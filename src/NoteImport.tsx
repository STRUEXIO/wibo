import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { NOTE_TEXT_LIMIT, planNotes, type NoteMode } from "./note-import";
import {
  decodeTableFile,
  delimiterNames,
  readTable,
  TABLE_FILE_LIMIT,
  type TableOptions,
} from "./table-import";

export default function NoteImport({
  initialText,
  onClose,
  onPlace,
}: {
  initialText: string;
  onClose: () => void;
  onPlace: (
    text: string,
    mode: NoteMode,
    columns: number,
    color: string,
    options?: TableOptions,
  ) => void;
}) {
  const [text, setText] = useState(initialText),
    [mode, setMode] = useState<NoteMode>("single"),
    [columns, setColumns] = useState(3),
    [color, setColor] = useState("#fff0ab"),
    [placementError, setPlacementError] = useState("");
  const [tableOptions, setTableOptions] = useState<TableOptions>({
      delimiter: "auto",
      skipHeader: false,
    }),
    [busy, setBusy] = useState(false),
    [fileMessage, setFileMessage] = useState(""),
    [discard, setDiscard] = useState(false),
    [replacement, setReplacement] = useState<File>();
  const reading = useRef(false),
    alive = useRef(true),
    textField = useRef<HTMLTextAreaElement>(null),
    keepDraft = useRef<HTMLButtonElement>(null);
  const hasDraft = !!text.trim();
  useEffect(() => {
    if (!hasDraft && !busy) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [hasDraft, busy]);
  useEffect(() => {
    if (discard || replacement) keepDraft.current?.focus();
    else if (!busy) textField.current?.focus();
  }, [discard, replacement, busy]);
  function close() {
    if (reading.current) return;
    if (discard) setDiscard(false);
    else if (replacement) setReplacement(undefined);
    else if (hasDraft) setDiscard(true);
    else onClose();
  }
  function selectFile(file: File) {
    if (reading.current) return;
    // Reject unsuitable files before asking to replace a useful draft.
    if (file.size > TABLE_FILE_LIMIT) {
      setPlacementError(
        "Die Datei darf höchstens 200 kB groß sein. Der bisherige Textentwurf bleibt erhalten.",
      );
      return;
    }
    if (!/\.(csv|tsv)$/i.test(file.name)) {
      setPlacementError(
        "Bitte eine CSV- oder TSV-Datei auswählen. Der bisherige Textentwurf bleibt erhalten.",
      );
      return;
    }
    if (hasDraft) setReplacement(file);
    else void loadFile(file);
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const preview = useMemo(() => {
    try {
      const delimiter =
        mode === "csv"
          ? readTable(text, tableOptions.delimiter).delimiter
          : undefined;
      return {
        plan: planNotes(text, mode, columns, tableOptions),
        delimiter,
        error: "",
      };
    } catch (e) {
      return { plan: undefined, error: (e as Error).message };
    }
  }, [text, mode, columns, tableOptions]);
  async function loadFile(file: File) {
    if (reading.current) return;
    reading.current = true;
    setBusy(true);
    setPlacementError("");
    try {
      if (file.size > TABLE_FILE_LIMIT)
        throw new Error("Die Datei darf höchstens 200 kB groß sein.");
      if (!/\.(csv|tsv)$/i.test(file.name))
        throw new Error("Bitte eine CSV- oder TSV-Datei auswählen.");
      const next = decodeTableFile(
        file.name,
        new Uint8Array(await file.arrayBuffer()),
      );
      if (!alive.current) return;
      setText(next);
      setMode("csv");
      setTableOptions({
        delimiter: /\.tsv$/i.test(file.name) ? "\t" : "auto",
        skipHeader: false,
      });
      setFileMessage(
        `Geladen: ${file.name}. Bitte Aufteilung und Vorschau prüfen.`,
      );
    } catch (error) {
      if (alive.current)
        setPlacementError(
          `${(error as Error).message} Der bisherige Textentwurf bleibt erhalten.`,
        );
    } finally {
      reading.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog
        title={
          discard
            ? "Notizentwurf verwerfen?"
            : replacement
              ? "Text durch Datei ersetzen?"
              : "Notizen aus Text"
        }
        busy={busy}
        onClose={close}
      >
        {discard ? (
          <div className="note-import">
            <p>
              Deine vorbereiteten Notizen sind noch nicht auf dem Board. Beim
              Verwerfen gehen Text und Anordnung verloren.
            </p>
            <div className="note-import-actions">
              <button ref={keepDraft} onClick={() => setDiscard(false)}>
                Weiter bearbeiten
              </button>
              <button onClick={onClose}>Entwurf verwerfen</button>
            </div>
          </div>
        ) : replacement ? (
          <div className="note-import">
            <p>
              Die Datei <strong>{replacement.name}</strong> ersetzt deinen
              bisherigen Text. Aufteilung und Tabelleneinstellungen werden auf
              die neue Datei abgestimmt.
            </p>
            <div className="note-import-actions">
              <button ref={keepDraft} onClick={() => setReplacement(undefined)}>
                Bisherigen Text behalten
              </button>
              <button
                className="primary"
                onClick={() => {
                  const file = replacement;
                  setReplacement(undefined);
                  void loadFile(file);
                }}
              >
                Datei laden
              </button>
            </div>
          </div>
        ) : (
          <form
            className="note-import"
            onSubmit={(e) => {
              e.preventDefault();
              if (reading.current || !preview.plan) return;
              try {
                onPlace(text, mode, columns, color, tableOptions);
              } catch (error) {
                setPlacementError((error as Error).message);
              }
            }}
          >
            <p>
              Text, Listen, kopierte Tabellenzellen oder CSV-/TSV-Dateien
              einfügen. Die Notizen erscheinen in der Mitte deiner Ansicht und
              lassen sich gemeinsam rückgängig machen.
            </p>
            <label>
              CSV-/TSV-Datei laden
              <input
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                disabled={busy}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) selectFile(file);
                }}
              />
            </label>
            <small>
              UTF-8 · maximal 200 kB. Laden ersetzt den Textentwurf. Die Datei
              wird nur lokal gelesen; erst „Notizen einfügen“ übernimmt die
              Inhalte ins Board.
            </small>
            {(busy || fileMessage) && (
              <p role="status">{busy ? "Datei wird gelesen …" : fileMessage}</p>
            )}
            <label>
              Text für die Notizen
              <textarea
                ref={textField}
                value={text}
                rows={5}
                disabled={busy}
                onChange={(e) => {
                  setText(e.target.value);
                  setPlacementError("");
                  setFileMessage("");
                }}
                placeholder="Ideen hier eingeben oder einfügen …"
                aria-describedby="note-import-limits"
              />
            </label>
            <small id="note-import-limits">
              {text.length.toLocaleString("de-DE")} /{" "}
              {NOTE_TEXT_LIMIT.toLocaleString("de-DE")} Zeichen · bis zu 100
              Notizen · 5.000 Zeichen je Notiz
            </small>
            <div className="note-import-options">
              <label>
                Aufteilung
                <select
                  value={mode}
                  disabled={busy}
                  onChange={(e) => {
                    setMode(e.target.value as NoteMode);
                    setPlacementError("");
                  }}
                >
                  <option value="single">Alles in einer Notiz</option>
                  <option value="lines">Eine Notiz je Zeile</option>
                  <option value="table">Eine Notiz je Tabellenzelle</option>
                  <option value="csv">CSV/TSV: eine Notiz je Zelle</option>
                </select>
              </label>
              {mode === "lines" && (
                <label>
                  Spalten
                  <select
                    value={columns}
                    disabled={busy}
                    onChange={(e) => setColumns(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Farbe
                <select
                  value={color}
                  disabled={busy}
                  onChange={(e) => setColor(e.target.value)}
                >
                  <option value="#fff0ab">Gelb</option>
                  <option value="#ffd5c5">Pfirsich</option>
                  <option value="#d9ccff">Lavendel</option>
                  <option value="#c8eadb">Mint</option>
                  <option value="#cce6ff">Blau</option>
                  <option value="#ffffff">Weiß</option>
                </select>
              </label>
            </div>
            {mode === "csv" && (
              <div className="note-import-options">
                <label>
                  Trennzeichen
                  <select
                    value={tableOptions.delimiter}
                    disabled={busy}
                    onChange={(e) => {
                      setTableOptions({
                        ...tableOptions,
                        delimiter: e.target.value as TableOptions["delimiter"],
                      });
                      setPlacementError("");
                    }}
                  >
                    <option value="auto">Automatisch erkennen</option>
                    <option value=",">Komma</option>
                    <option value=";">Semikolon</option>
                    <option value={"\t"}>Tabulator</option>
                  </select>
                </label>
                <label className="note-import-header">
                  <input
                    type="checkbox"
                    checked={tableOptions.skipHeader}
                    disabled={busy}
                    onChange={(e) => {
                      setTableOptions({
                        ...tableOptions,
                        skipHeader: e.target.checked,
                      });
                      setPlacementError("");
                    }}
                  />
                  Erste Tabellenzeile als Kopfzeile auslassen
                </label>
                {preview.delimiter && (
                  <small role="status">
                    Verwendetes Trennzeichen:{" "}
                    {delimiterNames[preview.delimiter]}.
                  </small>
                )}
              </div>
            )}
            <p className="note-import-hint">
              {mode === "csv"
                ? "Jede befüllte Zelle wird eine Notiz. Leere Zwischenräume und Zeilenumbrüche in umschlossenen Zellen bleiben erhalten. Formeln werden als Text übernommen."
                : mode === "table"
                  ? "Tabulatoren trennen Spalten. Leere Zellen bleiben als Lücken erhalten; umschlossene Zeilenumbrüche bleiben innerhalb einer Notiz."
                  : mode === "lines"
                    ? "Leere Zeilen werden übersprungen. Die Reihenfolge bleibt erhalten."
                    : "Zeilenumbrüche bleiben erhalten. Längere Texte sind über die Textbearbeitung vollständig zugänglich."}
            </p>
            {preview.plan && (
              <section aria-label="Notizvorschau">
                <strong role="status">
                  {preview.plan.notes.length}{" "}
                  {preview.plan.notes.length === 1 ? "Notiz" : "Notizen"} ·{" "}
                  {preview.plan.columns}{" "}
                  {preview.plan.columns === 1 ? "Spalte" : "Spalten"} ×{" "}
                  {preview.plan.rows}{" "}
                  {preview.plan.rows === 1 ? "Zeile" : "Zeilen"}
                </strong>
                <div
                  className="note-import-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Vorschau verschieben"
                >
                  <div
                    className="note-import-preview"
                    style={{
                      gridTemplateColumns: `repeat(${preview.plan.columns}, 140px)`,
                    }}
                  >
                    {preview.plan.notes.map((note, i) => (
                      <div
                        key={i}
                        className="note-import-card"
                        style={{
                          background: color,
                          gridRow: note.row + 1,
                          gridColumn: note.column + 1,
                        }}
                      >
                        <small>Notiz {i + 1}</small>
                        <span>{note.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
            {(preview.error || placementError) && (
              <p role="alert" className="error">
                {placementError || preview.error}
              </p>
            )}
            <div className="note-import-actions">
              <button type="button" disabled={busy} onClick={close}>
                Abbrechen
              </button>
              <button
                className="primary"
                disabled={busy || !preview.plan}
                type="submit"
              >
                {preview.plan?.notes.length === 1
                  ? "Notiz einfügen"
                  : "Notizen einfügen"}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
