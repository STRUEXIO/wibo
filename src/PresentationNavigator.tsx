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
      <Dialog title="Abschnitt auswählen" busy={false} onClose={onClose}>
        <div className="agenda-search">
          <div className="presentation-current-section">
            <p>
              Aktuell:{" "}
              {current
                ? `${current.number}. ${current.frame.text || "Rahmen"}`
                : "Kein Abschnitt"}
            </p>
            <button
              disabled={!current}
              aria-label="Aktuellen Abschnitt in der Liste finden"
              title="Suche zurücksetzen und aktuellen Abschnitt in der Liste finden"
              onClick={() => setLocating(true)}
            >
              <LocateFixed size={20} aria-hidden="true" />
            </button>
          </div>
          {current && !currentVisible && (
            <small role="status">
              {query
                ? "Die Suche blendet den aktuellen Abschnitt aus oder begrenzt die Trefferliste. Mit dem Zielsymbol setzt du die Suche zurück und findest ihn wieder."
                : "Der aktuelle Abschnitt liegt außerhalb der eingeblendeten Treffer. Mit dem Zielsymbol kannst du ihn einblenden."}
            </small>
          )}
          {remaining && (
            <output className="agenda-total" aria-live="polite">
              Ab diesem Abschnitt: {remaining.count}{" "}
              {remaining.count === 1 ? "Abschnitt" : "Abschnitte"} ·{" "}
              {remaining.minutes} Min. geplant
              {remaining.unplanned
                ? ` · ${remaining.unplanned} ohne Zeitvorgabe`
                : ""}
            </output>
          )}
          {!!schedule.entries.size && (
            <small>
              Persönlicher Zeitplan ab {startTime}. Geplante Uhrzeiten, kein
              Countdown.
            </small>
          )}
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
          <small role="status">
            {Math.min(limit, entries.length)} von {entries.length} Treffern
          </small>
          {query && (
            <button
              onClick={() => {
                setQuery("");
                setLimit(20);
                search.current?.focus();
              }}
            >
              Suche zurücksetzen
            </button>
          )}
          {!entries.length && <p>Keine passenden Abschnitte.</p>}
          <div className="presentation-section-list">
            {entries.slice(0, limit).map(({ frame, number, plannedBefore }) => (
              <article key={frame.id} className="presentation-section-entry">
                <button
                  ref={frame.id === activeId ? currentButton : undefined}
                  aria-label={`${number}. ${frame.text || "Rahmen"}: Abschnitt anzeigen`}
                  aria-current={frame.id === activeId ? "step" : undefined}
                  onClick={() => onChoose(frame.id)}
                >
                  <strong>
                    {number}. {frame.text || "Rahmen"}
                    {frame.id === activeId ? " · Aktuell" : ""}
                  </strong>
                  <small>
                    {frame.frameMinutes === undefined
                      ? "Ohne Zeitvorgabe"
                      : `${frame.frameMinutes} Min.`}{" "}
                    · {plannedBefore} Min. davor geplant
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
                      Anleitung: {frame.text || `Abschnitt ${number}`}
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
              Weitere Abschnitte anzeigen
            </button>
          )}
          <small>
            Geplante Minuten enthalten den aktuellen Abschnitt vollständig;
            offene Dauern werden nicht eingerechnet. Anleitungen lassen sich
            ohne Folienwechsel lesen. Die Auswahl eines Abschnitts lässt den
            Timer unverändert weiterlaufen.
          </small>
        </div>
      </Dialog>
    </div>
  );
}
