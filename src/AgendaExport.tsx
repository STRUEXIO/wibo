import { uiText, uiLocale } from "../shared/i18n.mjs";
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
        {uiText("Zurück zur Agenda")}
      </button>
      <h3>{uiText("Agenda exportieren")}</h3>
      <p>
        {uiText("Alle Abschnitte in Präsentationsreihenfolge, unabhängig von Suche und Filter. Die Vorschau verwendet den lokal verfügbaren Boardstand; noch nicht bestätigte Änderungen können enthalten sein.")}
      </p>
      <label>
        {uiText("Agenda-Format")}
        <select
          value={options.format}
          onChange={(e) =>
            change({ format: e.target.value as AgendaExportOptions["format"] })
          }
        >
          <option value="text">{uiText("Textdatei (.txt)")}</option>
          <option value="csv">{uiText("CSV-Tabelle (.csv)")}</option>
        </select>
      </label>
      <label className="content-export-empty">
        <input
          type="checkbox"
          checked={options.instructions}
          onChange={(e) => change({ instructions: e.target.checked })}
        />
        {uiText("Anleitungen einschließen")}
      </label>
      <label className="content-export-empty">
        <input
          type="checkbox"
          checked={options.times && !!captured.snapshot?.startTime}
          disabled={!captured.snapshot?.startTime}
          onChange={(e) => change({ times: e.target.checked })}
        />
        {uiText("Persönliche Uhrzeiten einschließen")}
      </label>
      <small>
        {captured.snapshot?.startTime
          ? uiText("Die Uhrzeiten stammen aus deiner persönlichen Planung, ohne Kalenderdatum oder Zeitzonenumrechnung. Offene Dauern lassen spätere Zeiten offen.")
          : uiText("Für Uhrzeiten zuerst in der Agenda einen geplanten Beginn eingeben. Dauern werden immer übernommen.")}
      </small>
      {options.format === "csv" && (
        <small>
          {uiText("UTF-8 mit Semikolon; formelähnliche Zellwerte werden als Text geschützt.")}
        </small>
      )}
      {captured.snapshot && (
        <p role="status">
          {uiText("Stand der Vorschau:")}{" "}
          {new Date(captured.snapshot.capturedAt).toLocaleString(uiLocale())} ·{" "}
          {result?.count} {uiText("Abschnitte")}
        </p>
      )}
      {changed && (
        <p className="library-conflict" role="status">
          {uiText("Der Ablauf hat sich geändert. Die Vorschau bleibt bis zur ausdrücklichen Aktualisierung unverändert.")}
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
        {uiText("Aktuellen Ablauf übernehmen")}
      </button>
      {captured.error && (
        <p className="error" role="alert">
          {captured.error}
        </p>
      )}
      {result && (
        <>
          <label>
            {uiText("Agenda-Vorschau")}
            <textarea readOnly rows={10} value={result.text.slice(0, 12000)} />
          </label>
          {result.text.length > 12000 && (
            <small>
              {uiText("Vorschau auf 12.000 Zeichen begrenzt. Der Download enthält den vollständigen Ablauf.")}
            </small>
          )}
          {!result.count && (
            <p>
              {uiText("Keine Abschnitte vorhanden. Lege zuerst Rahmen auf dem Board an.")}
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
                setNotice(uiText("Download gestartet: {0}", result.name));
              } catch {
                setNotice(
                  uiText("Download konnte nicht gestartet werden. Bitte erneut versuchen."),
                );
              }
            }}
          >
            {options.format === "csv"
              ? uiText("Agenda als CSV herunterladen")
              : uiText("Agenda als Text herunterladen")}
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
