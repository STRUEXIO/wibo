import { uiText, uiLocale } from "../shared/i18n.mjs";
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
        uiText("Die Datei darf höchstens 200 kB groß sein. Der bisherige Textentwurf bleibt erhalten."),
      );
      return;
    }
    if (!/\.(csv|tsv)$/i.test(file.name)) {
      setPlacementError(
        uiText("Bitte eine CSV- oder TSV-Datei auswählen. Der bisherige Textentwurf bleibt erhalten."),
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
        throw new Error(uiText("Die Datei darf höchstens 200 kB groß sein."));
      if (!/\.(csv|tsv)$/i.test(file.name))
        throw new Error(uiText("Bitte eine CSV- oder TSV-Datei auswählen."));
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
        uiText("Geladen: {0}. Bitte Aufteilung und Vorschau prüfen.", file.name),
      );
    } catch (error) {
      if (alive.current)
        setPlacementError(
          uiText("{0} Der bisherige Textentwurf bleibt erhalten.", (error as Error).message),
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
            ? uiText("Notizentwurf verwerfen?")
            : replacement
              ? uiText("Text durch Datei ersetzen?")
              : uiText("Notizen aus Text")
        }
        busy={busy}
        onClose={close}
      >
        {discard ? (
          <div className="note-import">
            <p>
              {uiText("Deine vorbereiteten Notizen sind noch nicht auf dem Board. Beim Verwerfen gehen Text und Anordnung verloren.")}
            </p>
            <div className="note-import-actions">
              <button ref={keepDraft} onClick={() => setDiscard(false)}>
                {uiText("Weiter bearbeiten")}
              </button>
              <button onClick={onClose}>{uiText("Entwurf verwerfen")}</button>
            </div>
          </div>
        ) : replacement ? (
          <div className="note-import">
            <p>
              {uiText("Die Datei")} <strong>{replacement.name}</strong> {uiText("ersetzt deinen bisherigen Text. Aufteilung und Tabelleneinstellungen werden auf die neue Datei abgestimmt.")}
            </p>
            <div className="note-import-actions">
              <button ref={keepDraft} onClick={() => setReplacement(undefined)}>
                {uiText("Bisherigen Text behalten")}
              </button>
              <button
                className="primary"
                onClick={() => {
                  const file = replacement;
                  setReplacement(undefined);
                  void loadFile(file);
                }}
              >
                {uiText("Datei laden")}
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
              {uiText("Text, Listen, kopierte Tabellenzellen oder CSV-/TSV-Dateien einfügen. Die Notizen erscheinen in der Mitte deiner Ansicht und lassen sich gemeinsam rückgängig machen.")}
            </p>
            <label>
              {uiText("CSV-/TSV-Datei laden")}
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
              {uiText("UTF-8 · maximal 200 kB. Laden ersetzt den Textentwurf. Die Datei wird nur lokal gelesen; erst „Notizen einfügen“ übernimmt die Inhalte ins Board.")}
            </small>
            {(busy || fileMessage) && (
              <p role="status">{busy ? uiText("Datei wird gelesen …") : fileMessage}</p>
            )}
            <label>
              {uiText("Text für die Notizen")}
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
                placeholder={uiText("Ideen hier eingeben oder einfügen …")}
                aria-describedby="note-import-limits"
              />
            </label>
            <small id="note-import-limits">
              {text.length.toLocaleString(uiLocale())} /{" "}
              {NOTE_TEXT_LIMIT.toLocaleString(uiLocale())} {uiText("Zeichen · bis zu 100 Notizen · 5.000 Zeichen je Notiz")}
            </small>
            <div className="note-import-options">
              <label>
                {uiText("Aufteilung")}
                <select
                  value={mode}
                  disabled={busy}
                  onChange={(e) => {
                    setMode(e.target.value as NoteMode);
                    setPlacementError("");
                  }}
                >
                  <option value="single">{uiText("Alles in einer Notiz")}</option>
                  <option value="lines">{uiText("Eine Notiz je Zeile")}</option>
                  <option value="table">{uiText("Eine Notiz je Tabellenzelle")}</option>
                  <option value="csv">{uiText("CSV/TSV: eine Notiz je Zelle")}</option>
                </select>
              </label>
              {mode === "lines" && (
                <label>
                  {uiText("Spalten")}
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
                {uiText("Farbe")}
                <select
                  value={color}
                  disabled={busy}
                  onChange={(e) => setColor(e.target.value)}
                >
                  <option value="#fff0ab">{uiText("Gelb")}</option>
                  <option value="#ffd5c5">{uiText("Pfirsich")}</option>
                  <option value="#d9ccff">{uiText("Lavendel")}</option>
                  <option value="#c8eadb">Mint</option>
                  <option value="#cce6ff">{uiText("Blau")}</option>
                  <option value="#ffffff">{uiText("Weiß")}</option>
                </select>
              </label>
            </div>
            {mode === "csv" && (
              <div className="note-import-options">
                <label>
                  {uiText("Trennzeichen")}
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
                    <option value="auto">{uiText("Automatisch erkennen")}</option>
                    <option value=",">{uiText("Komma")}</option>
                    <option value=";">{uiText("Semikolon")}</option>
                    <option value={"\t"}>{uiText("Tabulator")}</option>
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
                  {uiText("Erste Tabellenzeile als Kopfzeile auslassen")}
                </label>
                {preview.delimiter && (
                  <small role="status">
                    {uiText("Verwendetes Trennzeichen:")}{" "}
                    {delimiterNames[preview.delimiter]}.
                  </small>
                )}
              </div>
            )}
            <p className="note-import-hint">
              {mode === "csv"
                ? uiText("Jede befüllte Zelle wird eine Notiz. Leere Zwischenräume und Zeilenumbrüche in umschlossenen Zellen bleiben erhalten. Formeln werden als Text übernommen.")
                : mode === "table"
                  ? uiText("Tabulatoren trennen Spalten. Leere Zellen bleiben als Lücken erhalten; umschlossene Zeilenumbrüche bleiben innerhalb einer Notiz.")
                  : mode === "lines"
                    ? uiText("Leere Zeilen werden übersprungen. Die Reihenfolge bleibt erhalten.")
                    : uiText("Zeilenumbrüche bleiben erhalten. Längere Texte sind über die Textbearbeitung vollständig zugänglich.")}
            </p>
            {preview.plan && (
              <section aria-label={uiText("Notizvorschau")}>
                <strong role="status">
                  {preview.plan.notes.length}{" "}
                  {preview.plan.notes.length === 1 ? uiText("Notiz") : uiText("Notizen")} ·{" "}
                  {preview.plan.columns}{" "}
                  {preview.plan.columns === 1 ? uiText("Spalte") : uiText("Spalten")} ×{" "}
                  {preview.plan.rows}{" "}
                  {preview.plan.rows === 1 ? uiText("Zeile") : uiText("Zeilen")}
                </strong>
                <div
                  className="note-import-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label={uiText("Vorschau verschieben")}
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
                        <small>{uiText("Notiz")} {i + 1}</small>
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
                {uiText("Abbrechen")}
              </button>
              <button
                className="primary"
                disabled={busy || !preview.plan}
                type="submit"
              >
                {preview.plan?.notes.length === 1
                  ? uiText("Notiz einfügen")
                  : uiText("Notizen einfügen")}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
