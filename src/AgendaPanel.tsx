import { uiText } from "../shared/i18n.mjs";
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
        {uiText("Rahmen bilden die Abschnitte deines Workshops. Reihenfolge, Zeitvorgaben und Anleitungen sind für alle sichtbar.")}
      </p>
      <output className="agenda-total" aria-live="polite">
        {frames.length} {frames.length === 1 ? uiText("Abschnitt") : uiText("Abschnitte")} ·{" "}
        {totalMinutes} {uiText("Min. geplant")}
        {unplanned ? uiText(" · {0} ohne Zeitvorgabe", unplanned) : ""}
      </output>
      <button
        ref={exportTrigger}
        disabled={!frames.length}
        onClick={() => setExporting(true)}
      >
        <Download size={17} aria-hidden="true" /> {uiText("Agenda exportieren")}
      </button>
      {!!frames.length && (
        <details
          className="agenda-schedule"
          open={scheduleExpanded}
          onToggle={(e) => setScheduleExpanded(e.currentTarget.open)}
        >
          <summary>
            <Clock3 size={17} aria-hidden="true" /> {uiText("Uhrzeiten planen")}
          </summary>
          <div className="agenda-start">
            <label>
              {uiText("Datum (optional)")}
              <input
                type="date"
                value={dateDraft}
                disabled={!canControl || flow.busy}
                onChange={(e) => setDateDraft(e.target.value)}
                onBlur={() => commitSchedule()}
              />
            </label>
            <label>
              {uiText("Gemeinsamer Beginn")}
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
              ? uiText("Gilt für alle in diesem Board. Uhrzeiten der Abschnitte und die Abweichung im moderierten Ablauf rechnen damit.")
              : uiText("Von der Moderation für alle festgelegt.")}
          </small>
          {startTime && (
            <>
              <output aria-live="polite">
                {schedule.valid
                  ? schedule.end !== undefined
                    ? uiText("Geplantes Ende: {0}", agendaClock(schedule.end))
                    : uiText("Ende offen – bitte fehlende Zeitvorgaben ergänzen.")
                  : uiText("Bitte eine gültige Startzeit eingeben.")}
              </output>
              {canControl && (
                <button onClick={() => onSchedule("", "")}>
                  {uiText("Beginn entfernen")}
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
        {uiText("Präsentation starten")}
      </button>
      {writable && onSortByPosition && frames.length > 1 && (
        <div className="agenda-sort">
          <button
            disabled={busy || sorted}
            title={uiText("Zeilen von oben nach unten, jede Zeile von links nach rechts")}
            onClick={() => {
              const changed = onSortByPosition();
              setSortNote(
                changed > 0
                  ? uiText("Reihenfolge an die Anordnung angepasst. Rückgängig mit Strg+Z.")
                  : changed === 0
                    ? uiText("Die Reihenfolge entspricht bereits der Anordnung.")
                    : "",
              );
            }}
          >
            {uiText("Nach Anordnung sortieren")}
          </button>
          <small role="status">
            {sortNote ||
              (sorted
                ? uiText("Reihenfolge entspricht der Anordnung: Zeile für Zeile, von links nach rechts.")
                : uiText("Die Reihenfolge weicht von der Anordnung ab. Sortieren ordnet Zeile für Zeile, von links nach rechts."))}
          </small>
        </div>
      )}
      {canControl && !!frames.length && (
        <div className="agenda-flow">
          {flow.flow.active ? (
            <p role="status">
              {uiText("Moderierter Ablauf läuft · Abschnitt")}{" "}
              {frames.findIndex((f) => f.id === flow.flow.frameId) + 1} {uiText("von")}{" "}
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
                {uiText("Ablauf moderieren")}
              </button>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={autoTimer}
                  onChange={(e) => setAutoTimer(e.target.checked)}
                />{" "}
                {uiText("Timer je Abschnitt automatisch starten")}
              </label>
              <small>
                {uiText("Alle sehen den aktuellen Abschnitt und gehen auf Wunsch automatisch mit; Weiter und Zurück steuert die Moderation.")}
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
          ? uiText("Mit den Pfeilen die Präsentationsreihenfolge ändern. ")
          : uiText("Gespeicherte Präsentationsreihenfolge. ")}
        {uiText("Ein Folienwechsel startet oder beendet den Timer nicht.")}
      </small>
      {!!frames.length && (
        <div className="agenda-search">
          <label>
            {uiText("Abschnitte suchen")}
            <input
              ref={search}
              type="search"
              value={query}
              placeholder={uiText("Titel, Anleitung oder Nummer")}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
          <label>
            {uiText("Planung filtern")}
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as AgendaFilter);
                setLimit(20);
              }}
            >
              <option value="all">{uiText("Alle Abschnitte")}</option>
              <option value="untimed">{uiText("Ohne Zeitvorgabe")}</option>
              <option value="uninstructed">{uiText("Ohne Anleitung")}</option>
            </select>
          </label>
          <small role="status">
            {Math.min(limit, entries.length)} {uiText("von")} {entries.length} {uiText("Treffern ·")}{" "}
            {frames.length} {uiText("insgesamt")}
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
              {uiText("Suche und Filter zurücksetzen")}
            </button>
          )}
          {(query || filter !== "all") && writable && (
            <small>
              {uiText("Die Pfeile verschieben im gesamten Ablauf, auch an ausgeblendeten Abschnitten vorbei.")}
            </small>
          )}
        </div>
      )}
      {!frames.length && (
        <p>{uiText("Noch keine Rahmen. Mit F aufziehen oder eine Auswahl einrahmen.")}</p>
      )}
      {!!frames.length && !entries.length && <p>{uiText("Keine passenden Abschnitte.")}</p>}
      {entries.slice(0, limit).map(({ frame, number, plannedBefore }) => {
        const n = number - 1;
        const timing = schedule.entries.get(frame.id);
        return (
          <article className="agenda-entry" key={frame.id}>
            <div className="frame-entry">
              <button className="frame-row" onClick={() => onLocate(frame)}>
                <span>{n + 1}</span>
                <div>
                  {frame.text || uiText("Rahmen")}
                  <small>
                    {frameContents(frame, items).length} {uiText("enthaltene Objekte")}
                  </small>
                </div>
              </button>
              {writable && (
                <div className="frame-order-actions">
                  <button
                    aria-label={uiText("{0}. {1}: früher präsentieren", n + 1, frame.text || uiText("Rahmen"))}
                    disabled={n === 0 || busy}
                    onClick={() => {
                      onOrder(frame.id, -1);
                      if (query || filter !== "all") search.current?.focus();
                    }}
                  >
                    <ChevronUp size={18} />
                  </button>
                  <button
                    aria-label={uiText("{0}. {1}: später präsentieren", n + 1, frame.text || uiText("Rahmen"))}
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
              {plannedBefore} {uiText("Min. davor geplant")}
              {unplanned ? uiText(" · offene Zeiten nicht eingerechnet") : ""}
            </small>
            <button
              onClick={() => onPresent(frame.id)}
              aria-label={uiText("{0}. {1}: ab hier präsentieren", number, frame.text || uiText("Rahmen"))}
            >
              {uiText("Ab hier präsentieren")}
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
                  {uiText("Im Ablauf hierher springen")}
                </button>
              )}
            {!frame.frameMinutes && !frame.frameDescription && (
              <small>{uiText("Noch keine Zeitvorgabe oder Anleitung.")}</small>
            )}
            {(writable || canControl) && (
              <div className="agenda-actions">
                {writable && (
                  <button
                    disabled={busy || !editable(frame)}
                    onClick={() => onEdit(frame)}
                    aria-label={uiText("{0}. {1}: Ablauf planen", n + 1, frame.text || uiText("Rahmen"))}
                  >
                    {uiText("Ablauf planen")}
                  </button>
                )}
                {canControl && frame.frameMinutes && (
                  <button
                    disabled={busy}
                    onClick={() => onTimer(frame.id)}
                    aria-label={uiText("{0}. {1}: Zeit im Timer vorbereiten", n + 1, frame.text || uiText("Rahmen"))}
                  >
                    {uiText("Zeit im Timer vorbereiten")}
                  </button>
                )}
              </div>
            )}
            {writable && !editable(frame) && (
              <small>
                {uiText("Zum Ändern der Planung zuerst den Rahmen entsperren.")}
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
          {uiText("Weitere Abschnitte anzeigen")}
        </button>
      )}
    </div>
  );
}
