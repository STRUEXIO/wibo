import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { TimerPanel } from "./WorkshopTimer";
import type { WorkshopTimer } from "./useWorkshopTimer";
import type { Item } from "./model";
import { agendaTimerPreset, type AgendaTimerPreset } from "./agenda";

export function PresentationTimer({
  timer,
  writable,
  connected,
  frame,
  onClose,
}: {
  timer: WorkshopTimer;
  writable: boolean;
  connected: boolean;
  frame?: Item;
  onClose: () => void;
}) {
  const [preset, setPreset] = useState<AgendaTimerPreset>();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preset)
      root.current
        ?.querySelector<HTMLElement>(
          ".timer-panel input:not(:disabled), .timer-panel button.primary:not(:disabled)",
        )
        ?.focus();
  }, [preset]);
  let suggestion: AgendaTimerPreset | undefined;
  if (frame) {
    try {
      suggestion = agendaTimerPreset([frame], frame.id);
    } catch {
      /* No valid plan. */
    }
  }
  return (
    <div
      ref={root}
      className="presentation-timer"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Dialog title="Workshop-Timer" busy={false} onClose={onClose}>
        {writable &&
          suggestion &&
          (!preset ||
            preset.frameId !== suggestion.frameId ||
            preset.seconds !== suggestion.seconds ||
            preset.title !== suggestion.title) && (
            <div className="presentation-timer-suggestion">
              <p>
                Aktueller Abschnitt: <strong>{suggestion.title}</strong> ·{" "}
                {suggestion.seconds / 60} Min. geplant
              </p>
              <button
                disabled={timer.busy || !connected || !timer.loaded}
                onClick={() => setPreset(suggestion)}
              >
                Abschnittsdauer übernehmen
              </button>
              <small>
                Übernimmt nur die Vorgabe. Starten und Zurücksetzen erfolgen
                ausdrücklich.
              </small>
            </div>
          )}
        <TimerPanel
          compact
          timer={timer}
          writable={writable}
          connected={connected}
          preset={preset}
          onClearPreset={() => setPreset(undefined)}
        />
      </Dialog>
    </div>
  );
}
