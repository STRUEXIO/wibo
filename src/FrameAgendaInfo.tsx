import type { Item } from "./model";
export function FrameAgendaInfo({ frame }: { frame: Item }) {
  if (!frame.frameDescription && !frame.frameMinutes) return null;
  const duration = frame.frameMinutes
    ? `${frame.frameMinutes} Min. geplant`
    : "Ohne Zeitvorgabe";
  return frame.frameDescription ? (
    <details className="frame-agenda-info" key={frame.id}>
      <summary>{duration} · Anleitung</summary>
      <p tabIndex={0}>{frame.frameDescription}</p>
    </details>
  ) : (
    <p className="frame-agenda-info">{duration}</p>
  );
}
