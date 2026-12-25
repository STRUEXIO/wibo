import { useEffect, useRef, useState } from "react";
import { ChevronUp, ChevronDown, Clock3, Download } from "lucide-react";
import type { Item } from "./model";
import { editable } from "./editor";
import { frameContents } from "./frames";
import { agendaSummary } from "./agenda";
import { FrameAgendaInfo } from "./FrameAgendaInfo";
import { agendaEntries, type AgendaFilter } from "./agenda-navigation";
import {
  agendaSchedule,
  agendaClock,
  agendaTimeLabel,
} from "./agenda-schedule";
import { AgendaExport } from "./AgendaExport";
import { orderMatchesPosition } from "./slide-layout";
import type { WorkshopFlow } from "./useWorkshopFlow";

export function AgendaPanel({
  items,
  title,
  writable,
  canControl,
  busy,
  onLocate,
  onOrder,
  onSortByPosition,
  onEdit,
  onTimer,
  onPresent,
  startTime,
  startDate,
  onSchedule,
  flow,
}: {
  items: Item[];
  title: string;
  writable: boolean;
  canControl: boolean;
  busy: boolean;
  onLocate: (frame: Item) => void;
  onOrder: (id: string, direction: -1 | 1) => void;
  onSortByPosition?: () => number;
  onEdit: (frame: Item) => void;
  onTimer: (id: string) => void;
  onPresent: (id?: string) => void;
  startTime: string;
  startDate: string;
  onSchedule: (date: string, time: string) => void;
  flow: WorkshopFlow;
}) {
  const [timeDraft, setTimeDraft] = useState(startTime);
  const [sortNote, setSortNote] = useState("");
  const sorted = orderMatchesPosition(items);
  useEffect(() => setSortNote(""), [sorted]);
  const [dateDraft, setDateDraft] = useState(startDate);
  const [autoTimer, setAutoTimer] = useState(true);
  useEffect(() => setTimeDraft(startTime), [startTime]);
  useEffect(() => setDateDraft(startDate), [startDate]);
  const commitSchedule = (date = dateDraft, time = timeDraft) => {
    if (date === startDate && time === startTime) return;
    onSchedule(date, time);
  };
  const { frames, totalMinutes, unplanned } = agendaSummary(items);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AgendaFilter>("all");
  const [limit, setLimit] = useState(20);
  const [scheduleExpanded, setScheduleExpanded] = useState(!!startTime);
  const [exporting, setExporting] = useState(false);
  const exportTrigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!exporting && returnFocus.current) {
      returnFocus.current = false;
      exportTrigger.current?.focus();
    }
  }, [exporting]);
  const search = useRef<HTMLInputElement>(null);
  const entries = agendaEntries(items, query, filter);
  const schedule = agendaSchedule(items, startTime);
  if (exporting)
    return (
      <AgendaExport
        items={items}
        title={title}
        startTime={startTime}
        onBack={() => {
          returnFocus.current = true;
          setExporting(false);
        }}
      />
    );
  return (
    <div className="agenda-panel">
      <p>
        Rahmen bilden die Abschnitte deines Workshops. Reihenfolge, Zeitvorgaben
        und Anleitungen sind für alle sichtbar.
      </p>
      <output className="agenda-total" aria-live="polite">
        {frames.length} {frames.length === 1 ? "Abschnitt" : "Abschnitte"} ·{" "}
        {totalMinutes} Min. geplant
        {unplanned ? ` · ${unplanned} ohne Zeitvorgabe` : ""}
      </output>
      <button
        ref={exportTrigger}
        disabled={!frames.length}
        onClick={() => setExporting(true)}
      >
        <Download size={17} aria-hidden="true" /> Agenda exportieren
      </button>
      {!!frames.length && (
        <details
          className="agenda-schedule"
          open={scheduleExpanded}
          onToggle={(e) => setScheduleExpanded(e.currentTarget.open)}
        >
          <summary>
            <Clock3 size={17} aria-hidden="true" /> Uhrzeiten planen
          </summary>
          <div className="agenda-start">
            <label>
              Datum (optional)
              <input
                type="date"
                value={dateDraft}
                disabled={!canControl || flow.busy}
                onChange={(e) => setDateDraft(e.target.value)}
                onBlur={() => commitSchedule()}
              />
            </label>
            <label>
              Gemeinsamer Beginn
              <input
                type="time"
                value={timeDraft}
                disabled={!canControl || flow.busy}
                onChange={(e) => setTimeDraft(e.target.value)}
                onBlur={() => commitSchedule()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitSchedule();
                }}
                aria-describedby="agenda-clock-hint"
              />
            </label>
          </div>
          <small id="agenda-clock-hint">
            {canControl
              ? "Gilt für alle in diesem Board. Uhrzeiten der Abschnitte und die Abweichung im moderierten Ablauf rechnen damit."
              : "Von der Moderation für alle festgelegt."}
          </small>
          {startTime && (
            <>
              <output aria-live="polite">
                {schedule.valid
                  ? schedule.end !== undefined
                    ? `Geplantes Ende: ${agendaClock(schedule.end)}`
                    : "Ende offen – bitte fehlende Zeitvorgaben ergänzen."
                  : "Bitte eine gültige Startzeit eingeben."}
              </output>
              {canControl && (
                <button onClick={() => onSchedule("", "")}>
                  Beginn entfernen
                </button>
              )}
            </>
          )}
        </details>
      )}
      <button
        className="primary"
        disabled={!frames.length}
        onClick={() => onPresent(frames[0]?.id)}
      >
        Präsentation starten
      </button>
      {writable && onSortByPosition && frames.length > 1 && (
        <div className="agenda-sort">
          <button
            disabled={busy || sorted}
            title="Zeilen von oben nach unten, jede Zeile von links nach rechts"
            onClick={() => {
              const changed = onSortByPosition();
              setSortNote(
                changed > 0
                  ? "Reihenfolge an die Anordnung angepasst. Rückgängig mit Strg+Z."
                  : changed === 0
                    ? "Die Reihenfolge entspricht bereits der Anordnung."
                    : "",
              );
            }}
          >
            Nach Anordnung sortieren
          </button>
          <small role="status">
            {sortNote ||
              (sorted
                ? "Reihenfolge entspricht der Anordnung: Zeile für Zeile, von links nach rechts."
                : "Die Reihenfolge weicht von der Anordnung ab. Sortieren ordnet Zeile für Zeile, von links nach rechts.")}
          </small>
        </div>
      )}
      {canControl && !!frames.length && (
        <div className="agenda-flow">
          {flow.flow.active ? (
            <p role="status">
              Moderierter Ablauf läuft · Abschnitt{" "}
              {frames.findIndex((f) => f.id === flow.flow.frameId) + 1} von{" "}
              {frames.length}
            </p>
          ) : (
            <>
              <button
                disabled={flow.busy}
                onClick={() =>
                  void flow.command({
                    action: "start",
                    frameId: frames[0].id,
                    autoTimer,
                  })
                }
              >
                Ablauf moderieren
              </button>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={autoTimer}
                  onChange={(e) => setAutoTimer(e.target.checked)}
                />{" "}
                Timer je Abschnitt automatisch starten
              </label>
              <small>
                Alle sehen den aktuellen Abschnitt und gehen auf Wunsch
                automatisch mit; Weiter und Zurück steuert die Moderation.
              </small>
            </>
          )}
          {flow.error && (
            <p className="error" role="alert">
              {flow.error}
            </p>
          )}
        </div>
      )}
      <small>
        {writable
          ? "Mit den Pfeilen die Präsentationsreihenfolge ändern. "
          : "Gespeicherte Präsentationsreihenfolge. "}
        Ein Folienwechsel startet oder beendet den Timer nicht.
      </small>
      {!!frames.length && (
        <div className="agenda-search">
          <label>
            Abschnitte suchen
            <input
              ref={search}
              type="search"
              value={query}
              placeholder="Titel, Anleitung oder Nummer"
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
          <label>
            Planung filtern
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as AgendaFilter);
                setLimit(20);
              }}
            >
              <option value="all">Alle Abschnitte</option>
              <option value="untimed">Ohne Zeitvorgabe</option>
              <option value="uninstructed">Ohne Anleitung</option>
            </select>
          </label>
          <small role="status">
            {Math.min(limit, entries.length)} von {entries.length} Treffern ·{" "}
            {frames.length} insgesamt
          </small>
          {(query || filter !== "all") && (
            <button
              onClick={() => {
                setQuery("");
                setFilter("all");
                setLimit(20);
                search.current?.focus();
              }}
            >
              Suche und Filter zurücksetzen
            </button>
          )}
          {(query || filter !== "all") && writable && (
            <small>
              Die Pfeile verschieben im gesamten Ablauf, auch an ausgeblendeten
              Abschnitten vorbei.
            </small>
          )}
        </div>
      )}
      {!frames.length && (
        <p>Noch keine Rahmen. Mit F aufziehen oder eine Auswahl einrahmen.</p>
      )}
      {!!frames.length && !entries.length && <p>Keine passenden Abschnitte.</p>}
      {entries.slice(0, limit).map(({ frame, number, plannedBefore }) => {
        const n = number - 1;
        const timing = schedule.entries.get(frame.id);
        return (
          <article className="agenda-entry" key={frame.id}>
            <div className="frame-entry">
              <button className="frame-row" onClick={() => onLocate(frame)}>
                <span>{n + 1}</span>
                <div>
                  {frame.text || "Rahmen"}
                  <small>
                    {frameContents(frame, items).length} enthaltene Objekte
                  </small>
                </div>
              </button>
              {writable && (
                <div className="frame-order-actions">
                  <button
                    aria-label={`${n + 1}. ${frame.text || "Rahmen"}: früher präsentieren`}
                    disabled={n === 0 || busy}
                    onClick={() => {
                      onOrder(frame.id, -1);
                      if (query || filter !== "all") search.current?.focus();
                    }}
                  >
                    <ChevronUp size={18} />
                  </button>
                  <button
                    aria-label={`${n + 1}. ${frame.text || "Rahmen"}: später präsentieren`}
                    disabled={n === frames.length - 1 || busy}
                    onClick={() => {
                      onOrder(frame.id, 1);
                      if (query || filter !== "all") search.current?.focus();
                    }}
                  >
                    <ChevronDown size={18} />
                  </button>
                </div>
              )}
            </div>
            <FrameAgendaInfo frame={frame} />
            {timing && (
              <p className="agenda-clock">
                <Clock3 size={16} aria-hidden="true" />
                <span>{agendaTimeLabel(timing)}</span>
              </p>
            )}
            <small>
              {plannedBefore} Min. davor geplant
              {unplanned ? " · offene Zeiten nicht eingerechnet" : ""}
            </small>
            <button
              onClick={() => onPresent(frame.id)}
              aria-label={`${number}. ${frame.text || "Rahmen"}: ab hier präsentieren`}
            >
              Ab hier präsentieren
            </button>
            {canControl &&
              flow.flow.active &&
              flow.flow.frameId !== frame.id && (
                <button
                  disabled={flow.busy}
                  onClick={() =>
                    void flow.command({ action: "goto", frameId: frame.id })
                  }
                >
                  Im Ablauf hierher springen
                </button>
              )}
            {!frame.frameMinutes && !frame.frameDescription && (
              <small>Noch keine Zeitvorgabe oder Anleitung.</small>
            )}
            {(writable || canControl) && (
              <div className="agenda-actions">
                {writable && (
                  <button
                    disabled={busy || !editable(frame)}
                    onClick={() => onEdit(frame)}
                    aria-label={`${n + 1}. ${frame.text || "Rahmen"}: Ablauf planen`}
                  >
                    Ablauf planen
                  </button>
                )}
                {canControl && frame.frameMinutes && (
                  <button
                    disabled={busy}
                    onClick={() => onTimer(frame.id)}
                    aria-label={`${n + 1}. ${frame.text || "Rahmen"}: Zeit im Timer vorbereiten`}
                  >
                    Zeit im Timer vorbereiten
                  </button>
                )}
              </div>
            )}
            {writable && !editable(frame) && (
              <small>
                Zum Ändern der Planung zuerst den Rahmen entsperren.
              </small>
            )}
          </article>
        );
      })}
      {entries.length > limit && (
        <button
          onClick={() => {
            setLimit((value) => value + 20);
            search.current?.focus();
          }}
        >
          Weitere Abschnitte anzeigen
        </button>
      )}
    </div>
  );
}
