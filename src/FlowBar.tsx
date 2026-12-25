import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flag,
  ScrollText,
  Square,
} from "lucide-react";
import type { WorkshopFlow } from "./useWorkshopFlow";
import { flowDelay, plannedStart, type AgendaFrame } from "../shared/flow.mjs";
import { delayLabel, expectedEnd } from "./flow-plan";

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Shared bar of a moderated workshop: current section, plan status and —
 * for moderators — next/previous/stop. Everyone can jump to the section.
 */
export function FlowBar({
  flow,
  frames,
  description,
  canControl,
  follow,
  onFollow,
  onLocate,
  now,
}: {
  flow: WorkshopFlow;
  frames: AgendaFrame[];
  description?: string;
  canControl: boolean;
  follow: boolean;
  onFollow: (value: boolean) => void;
  onLocate: (frameId: string) => void;
  now: number;
}) {
  const [instructions, setInstructions] = useState(false);
  const state = flow.flow;
  if (!state.active || !state.frameId) return null;
  const index = frames.findIndex((f) => f.id === state.frameId);
  const frame = frames[index];
  const delay = flowDelay(state, frames);
  const end =
    state.stepStartedAt !== null
      ? expectedEnd(frames, state.frameId, state.stepStartedAt, now)
      : null;
  const planned = plannedStart(state);
  const go = (to: number) =>
    void flow.command({ action: "goto", frameId: frames[to].id });
  return (
    <section className="flow-bar" aria-label="Moderierter Ablauf">
      <div className="flow-main">
        <span className="flow-step">
          {index >= 0 ? `${index + 1}/${frames.length}` : "–"}
        </span>
        <div className="flow-title">
          <strong>{frame?.title ?? "Abschnitt entfernt"}</strong>
          <small aria-live="polite">
            {[
              delayLabel(delay),
              end ? `Ende ca. ${clock(end)}` : "",
              planned ? `Beginn geplant ${clock(planned)}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <div className="flow-actions">
          {description && (
            <button
              aria-expanded={instructions}
              title="Anleitung des Abschnitts"
              aria-label="Anleitung anzeigen"
              onClick={() => setInstructions(!instructions)}
            >
              <ScrollText size={17} />
            </button>
          )}
          <button
            title="Zum aktuellen Abschnitt"
            aria-label="Zum aktuellen Abschnitt"
            onClick={() => onLocate(state.frameId!)}
          >
            <Crosshair size={17} />
          </button>
          {canControl && (
            <>
              <button
                aria-label="Vorheriger Abschnitt"
                title="Vorheriger Abschnitt"
                disabled={flow.busy || index <= 0}
                onClick={() => go(index - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              {index < frames.length - 1 ? (
                <button
                  className="primary"
                  disabled={flow.busy || index < 0}
                  onClick={() => go(index + 1)}
                >
                  Weiter <ChevronRight size={18} aria-hidden="true" />
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={flow.busy}
                  onClick={() => void flow.command({ action: "stop" })}
                >
                  <Flag size={16} aria-hidden="true" /> Abschließen
                </button>
              )}
              {index < frames.length - 1 && (
                <button
                  aria-label="Ablauf beenden"
                  title="Ablauf beenden"
                  disabled={flow.busy}
                  onClick={() => void flow.command({ action: "stop" })}
                >
                  <Square size={15} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {!canControl && (
        <label className="flow-follow">
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => onFollow(e.target.checked)}
          />{" "}
          Automatisch zum nächsten Abschnitt mitgehen
        </label>
      )}
      {instructions && description && (
        <p className="flow-instructions">{description}</p>
      )}
      {flow.error && (
        <p className="error" role="alert">
          {flow.error}
        </p>
      )}
    </section>
  );
}
