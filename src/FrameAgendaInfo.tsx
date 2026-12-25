import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model";
export function FrameAgendaInfo({ frame }: { frame: Item }) {
  if (!frame.frameDescription && !frame.frameMinutes) return null;
  const duration = frame.frameMinutes
    ? uiText("{0} Min. geplant", frame.frameMinutes)
    : uiText("Ohne Zeitvorgabe");
  return frame.frameDescription ? (
    <details className="frame-agenda-info" key={frame.id}>
      <summary>{duration} {uiText("· Anleitung")}</summary>
      <p tabIndex={0}>{frame.frameDescription}</p>
    </details>
  ) : (
    <p className="frame-agenda-info">{duration}</p>
  );
}
