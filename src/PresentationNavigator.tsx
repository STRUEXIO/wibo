import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { Item } from "./model";
import {
  agendaEntries,
  agendaRemaining,
  agendaReveal,
} from "./agenda-navigation";
import { agendaSchedule, agendaTimeLabel } from "./agenda-schedule";
import { Dialog } from "./Dialog";

export function PresentationNavigator({
  items,
  activeId,
  startTime,
  onChoose,
  onClose,
}: {
  items: Item[];
  activeId?: string;
  startTime?: string;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const [locating, setLocating] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const currentButton = useRef<HTMLButtonElement>(null);
  const entries = agendaEntries(items, query);
  const current = agendaEntries(items).find(
    ({ frame }) => frame.id === activeId,
  );
  const remaining = agendaRemaining(items, activeId);
  const schedule = agendaSchedule(items, startTime || "");
  const reveal = agendaReveal(items, activeId);
  const currentVisible = entries
    .slice(0, limit)
    .some(({ frame }) => frame.id === activeId);
  useEffect(() => {
    if (!locating) return;
    if (!reveal) {
      setLocating(false);
      search.current?.focus();
      return;
    }
    if (query) {
      setQuery("");
      return;
    }
    if (limit < reveal.limit) {
      setLimit(reveal.limit);
      return;
    }
    currentButton.current?.focus({ preventScroll: true });
    currentButton.current?.scrollIntoView({
      block: "center",
      behavior: "auto",
    });
    setLocating(false);
  }, [locating, query, limit, reveal?.id, reveal?.limit]);
  return (
    <div
      className="presentation-navigator"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Abschnitt auswählen")} busy={false} onClose={onClose}>
        <div className="agenda-search">
          <div className="presentation-current-section">
            <p>
              {uiText("Aktuell:")}{" "}
              {current
                ? `${current.number}. ${current.frame.text || uiText("Rahmen")}`
                : uiText("Kein Abschnitt")}
            </p>
            <button
              disabled={!current}
              aria-label={uiText("Aktuellen Abschnitt in der Liste finden")}
              title={uiText("Suche zurücksetzen und aktuellen Abschnitt in der Liste finden")}
              onClick={() => setLocating(true)}
            >
              <LocateFixed size={20} aria-hidden="true" />
            </button>
          </div>
          {current && !currentVisible && (
            <small role="status">
              {query
                ? uiText("Die Suche blendet den aktuellen Abschnitt aus oder begrenzt die Trefferliste. Mit dem Zielsymbol setzt du die Suche zurück und findest ihn wieder.")
                : uiText("Der aktuelle Abschnitt liegt außerhalb der eingeblendeten Treffer. Mit dem Zielsymbol kannst du ihn einblenden.")}
            </small>
          )}
          {remaining && (
            <output className="agenda-total" aria-live="polite">
              {uiText("Ab diesem Abschnitt:")} {remaining.count}{" "}
              {remaining.count === 1 ? uiText("Abschnitt") : uiText("Abschnitte")} ·{" "}
              {remaining.minutes} {uiText("Min. geplant")}
              {remaining.unplanned
                ? uiText(" · {0} ohne Zeitvorgabe", remaining.unplanned)
                : ""}
            </output>
          )}
          {!!schedule.entries.size && (
            <small>
              {uiText("Persönlicher Zeitplan ab")} {startTime}{uiText(". Geplante Uhrzeiten, kein Countdown.")}
            </small>
          )}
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
          <small role="status">
            {Math.min(limit, entries.length)} {uiText("von")} {entries.length} {uiText("Treffern")}
          </small>
          {query && (
            <button
              onClick={() => {
                setQuery("");
                setLimit(20);
                search.current?.focus();
              }}
            >
              {uiText("Suche zurücksetzen")}
            </button>
          )}
          {!entries.length && <p>{uiText("Keine passenden Abschnitte.")}</p>}
          <div className="presentation-section-list">
            {entries.slice(0, limit).map(({ frame, number, plannedBefore }) => (
              <article key={frame.id} className="presentation-section-entry">
                <button
                  ref={frame.id === activeId ? currentButton : undefined}
                  aria-label={uiText("{0}. {1}: Abschnitt anzeigen", number, frame.text || uiText("Rahmen"))}
                  aria-current={frame.id === activeId ? "step" : undefined}
                  onClick={() => onChoose(frame.id)}
                >
                  <strong>
                    {number}. {frame.text || uiText("Rahmen")}
                    {frame.id === activeId ? uiText(" · Aktuell") : ""}
                  </strong>
                  <small>
                    {frame.frameMinutes === undefined
                      ? uiText("Ohne Zeitvorgabe")
                      : uiText("{0} Min.", frame.frameMinutes)}{" "}
                    · {plannedBefore} {uiText("Min. davor geplant")}
                  </small>
                  {schedule.entries.has(frame.id) && (
                    <small className="presentation-section-clock">
                      {agendaTimeLabel(schedule.entries.get(frame.id)!)}
                    </small>
                  )}
                </button>
                {frame.frameDescription && (
                  <details className="presentation-section-instructions">
                    <summary>
                      {uiText("Anleitung:")} {frame.text || uiText("Abschnitt {0}", number)}
                    </summary>
                    <p tabIndex={0}>{frame.frameDescription}</p>
                  </details>
                )}
              </article>
            ))}
          </div>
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
          <small>
            {uiText("Geplante Minuten enthalten den aktuellen Abschnitt vollständig; offene Dauern werden nicht eingerechnet. Anleitungen lassen sich ohne Folienwechsel lesen. Die Auswahl eines Abschnitts lässt den Timer unverändert weiterlaufen.")}
          </small>
        </div>
      </Dialog>
    </div>
  );
}
