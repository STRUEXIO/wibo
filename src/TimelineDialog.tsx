import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import {
  alignStart,
  slotDate,
  slotLabel,
  today,
  TIMELINE_MAX_SLOTS,
  type Timeline,
  type TimelineUnit,
} from "./timeline";

const units: Record<TimelineUnit, string> = {
  get day() { return uiText("Tage"); },
  get week() { return uiText("Wochen"); },
  get month() { return uiText("Monate"); },
};

/** Start, unit and length of a timeline frame. */
export default function TimelineDialog({
  frame,
  onClose,
  onApply,
}: {
  frame: Item;
  onClose: () => void;
  onApply: (timeline: Timeline | null) => void;
}) {
  const existing = frame.timeline;
  const [start, setStart] = useState(existing?.start ?? today());
  const [unit, setUnit] = useState<TimelineUnit>(existing?.unit ?? "week");
  const [count, setCount] = useState(existing?.count ?? 8);
  const [error, setError] = useState("");
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(start) &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= TIMELINE_MAX_SLOTS;
  const preview: Timeline | undefined = valid
    ? { start: alignStart(start, unit), unit, count }
    : undefined;
  const last = preview && slotDate(preview, count);
  return (
    <Dialog
      title={
        existing ? uiText("Zeitleiste einstellen") : uiText("Rahmen als Zeitleiste nutzen")
      }
      busy={false}
      onClose={onClose}
    >
      <form
        className="timeline-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!preview) {
            setError(
              uiText("Bitte ein Startdatum und 1 bis {0} Abschnitte wählen.", TIMELINE_MAX_SLOTS),
            );
            return;
          }
          onApply(preview);
        }}
      >
        <p className="muted">
          {uiText("Jeder Abschnitt ist eine Spalte. Notizen und Formen, die in einen Abschnitt gezogen werden, ordnen sich dort untereinander ein. Beim Ändern behalten Karten ihr Datum; was außerhalb liegt, kommt an den Anfang oder das Ende.")}
        </p>
        <div className="settings-grid">
          <label>
            {uiText("Beginn")}
            <input
              type="date"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            {uiText("Einteilung")}
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as TimelineUnit)}
            >
              {Object.entries(units).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {uiText("Anzahl")}
            <input
              type="number"
              min={1}
              max={TIMELINE_MAX_SLOTS}
              required
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
        </div>
        {preview && last && (
          <p role="status">
            {slotLabel(preview, 0)} {uiText("bis")}{" "}
            {new Date(
              Date.parse(`${last}T00:00:00Z`) - 86400000,
            ).toLocaleDateString(uiLocale(), {
              timeZone: "UTC",
              dateStyle: "medium",
            })}{" "}
            · {count} {units[unit]}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          {existing && (
            <button
              type="button"
              title={uiText("Datumsspalten entfernen, Karten bleiben liegen")}
              onClick={() => onApply(null)}
            >
              {uiText("Zeitleiste aufheben")}
            </button>
          )}
          <button type="button" onClick={onClose}>
            {uiText("Abbrechen")}
          </button>
          <button type="submit" className="primary">
            {uiText("Übernehmen")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
