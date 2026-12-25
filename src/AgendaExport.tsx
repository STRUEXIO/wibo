import { useMemo, useState } from "react";
import type { Item } from "./model";
import { saveBlob } from "./api";
import {
  agendaSnapshot,
  agendaSignature,
  exportAgenda,
  type AgendaExportOptions,
} from "./agenda-export";

export function AgendaExport({
  items,
  title,
  startTime,
  onBack,
}: {
  items: Item[];
  title: string;
  startTime: string;
  onBack: () => void;
}) {
  const current = useMemo(() => {
    try {
      return { snapshot: agendaSnapshot(title, items, startTime), error: "" };
    } catch (error) {
      return { snapshot: undefined, error: (error as Error).message };
    }
  }, [items, title, startTime]);
  const [captured, setCaptured] = useState(current);
  const [options, setOptions] = useState<AgendaExportOptions>({
    format: "text",
    instructions: true,
    times: true,
  });
  const [notice, setNotice] = useState("");
  const result = useMemo(
    () =>
      captured.snapshot ? exportAgenda(captured.snapshot, options) : undefined,
    [captured, options],
  );
  const changed =
    captured.snapshot &&
    (!current.snapshot ||
      agendaSignature(captured.snapshot) !== agendaSignature(current.snapshot));
  function change(patch: Partial<AgendaExportOptions>) {
    setOptions((value) => ({ ...value, ...patch }));
    setNotice("");
  }
  return (
    <div
      className="export-options content-export"
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <button autoFocus onClick={onBack}>
        Zurück zur Agenda
      </button>
      <h3>Agenda exportieren</h3>
      <p>
        Alle Abschnitte in Präsentationsreihenfolge, unabhängig von Suche und
        Filter. Die Vorschau verwendet den lokal verfügbaren Boardstand; noch
        nicht bestätigte Änderungen können enthalten sein.
      </p>
      <label>
        Agenda-Format
        <select
          value={options.format}
          onChange={(e) =>
            change({ format: e.target.value as AgendaExportOptions["format"] })
          }
        >
          <option value="text">Textdatei (.txt)</option>
          <option value="csv">CSV-Tabelle (.csv)</option>
        </select>
      </label>
      <label className="content-export-empty">
        <input
          type="checkbox"
          checked={options.instructions}
          onChange={(e) => change({ instructions: e.target.checked })}
        />
        Anleitungen einschließen
      </label>
      <label className="content-export-empty">
        <input
          type="checkbox"
          checked={options.times && !!captured.snapshot?.startTime}
          disabled={!captured.snapshot?.startTime}
          onChange={(e) => change({ times: e.target.checked })}
        />
        Persönliche Uhrzeiten einschließen
      </label>
      <small>
        {captured.snapshot?.startTime
          ? "Die Uhrzeiten stammen aus deiner persönlichen Planung, ohne Kalenderdatum oder Zeitzonenumrechnung. Offene Dauern lassen spätere Zeiten offen."
          : "Für Uhrzeiten zuerst in der Agenda einen geplanten Beginn eingeben. Dauern werden immer übernommen."}
      </small>
      {options.format === "csv" && (
        <small>
          UTF-8 mit Semikolon; formelähnliche Zellwerte werden als Text
          geschützt.
        </small>
      )}
      {captured.snapshot && (
        <p role="status">
          Stand der Vorschau:{" "}
          {new Date(captured.snapshot.capturedAt).toLocaleString("de-DE")} ·{" "}
          {result?.count} Abschnitte
        </p>
      )}
      {changed && (
        <p className="library-conflict" role="status">
          Der Ablauf hat sich geändert. Die Vorschau bleibt bis zur
          ausdrücklichen Aktualisierung unverändert.
        </p>
      )}
      <button
        onClick={() => {
          setCaptured({
            ...current,
            snapshot: current.snapshot
              ? { ...current.snapshot, capturedAt: Date.now() }
              : undefined,
          });
          setNotice("");
        }}
      >
        Aktuellen Ablauf übernehmen
      </button>
      {captured.error && (
        <p className="error" role="alert">
          {captured.error}
        </p>
      )}
      {result && (
        <>
          <label>
            Agenda-Vorschau
            <textarea readOnly rows={10} value={result.text.slice(0, 12000)} />
          </label>
          {result.text.length > 12000 && (
            <small>
              Vorschau auf 12.000 Zeichen begrenzt. Der Download enthält den
              vollständigen Ablauf.
            </small>
          )}
          {!result.count && (
            <p>
              Keine Abschnitte vorhanden. Lege zuerst Rahmen auf dem Board an.
            </p>
          )}
          <button
            className="primary"
            disabled={!result.count}
            onClick={() => {
              try {
                saveBlob(
                  new Blob([result.text], { type: result.mime }),
                  result.name,
                );
                setNotice(`Download gestartet: ${result.name}`);
              } catch {
                setNotice(
                  "Download konnte nicht gestartet werden. Bitte erneut versuchen.",
                );
              }
            }}
          >
            {options.format === "csv"
              ? "Agenda als CSV herunterladen"
              : "Agenda als Text herunterladen"}
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
