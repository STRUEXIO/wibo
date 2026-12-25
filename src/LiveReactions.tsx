import { useEffect, useRef, useState } from "react";
import { Smile } from "lucide-react";
import {
  activeReactions,
  reactionCooldown,
  reactionKinds,
  type ReactionKind,
} from "../shared/reactions.mjs";
import type { usePresence } from "./usePresence";
import { reactionSummary } from "./reaction-summary";

const labels: Record<ReactionKind, { icon: string; label: string }> = {
  agree: { icon: "👍", label: "Zustimmung" },
  applause: { icon: "👏", label: "Applaus" },
  idea: { icon: "💡", label: "Gute Idee" },
  question: { icon: "❓", label: "Frage" },
  break: { icon: "☕", label: "Pausenwunsch" },
};
export function LiveReactions({
  presence,
}: {
  presence: ReturnType<typeof usePresence>;
}) {
  const open = presence.feedbackPanel === "reactions";
  const setOpen = (value: boolean) =>
    presence.setFeedbackPanel(value ? "reactions" : null);
  const [tick, setTick] = useState(performance.now());
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const timer = setInterval(() => setTick(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const now =
    presence.clock.serverNow + Math.max(0, tick - presence.clock.receivedAt);
  const active =
    presence.hideReactions || presence.feedbackPanel === "hands"
      ? []
      : activeReactions(presence.peers, now);
  const connected =
    !!presence.self && presence.peers.some((peer) => peer.id === presence.self);
  const cooling = tick - presence.reactionAt < reactionCooldown;
  return (
    <div
      className="live-reactions"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          toggle.current?.focus();
        } else if (e.key !== "Tab" && e.key !== "Escape") e.stopPropagation();
      }}
    >
      <div className={`reaction-popover${open ? " expanded" : ""}`}>
        <ul
          className={`reaction-feed${presence.compactReactions ? " reaction-summary" : ""}`}
          role="log"
          aria-label="Live-Reaktionen"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {presence.compactReactions
            ? reactionSummary(active, now, presence.self).map((group) => (
                <li key={group.kind}>
                  <span aria-hidden="true">{labels[group.kind].icon}</span>
                  <span>
                    {labels[group.kind].label}
                    {group.own && <small>inkl. dir</small>}
                  </span>
                  <strong
                    aria-label={`${group.count} ${group.count === 1 ? "Reaktion" : "Reaktionen"}`}
                  >
                    {group.count}
                  </strong>
                </li>
              ))
            : active.slice(0, 6).map((peer) => (
                <li key={peer.reaction!.id}>
                  <span aria-hidden="true">
                    {labels[peer.reaction!.kind].icon}
                  </span>
                  <span>
                    <strong>
                      {peer.name}
                      {peer.id === presence.self ? " (du)" : ""}
                    </strong>
                    : {labels[peer.reaction!.kind].label}
                  </span>
                </li>
              ))}
        </ul>
        {!presence.compactReactions && active.length > 6 && (
          <small>{active.length - 6} weitere aktive Reaktionen</small>
        )}
        {open && (
          <div
            className="reaction-picker"
            role="group"
            aria-label="Reaktion auswählen"
          >
            <div className="reaction-buttons">
              {reactionKinds.map((kind) => (
                <button
                  key={kind}
                  disabled={!connected}
                  aria-disabled={cooling || !connected}
                  title={labels[kind].label}
                  aria-label={`${labels[kind].label} senden`}
                  onClick={() => {
                    if (!cooling) presence.react(kind);
                  }}
                >
                  <span aria-hidden="true">{labels[kind].icon}</span>
                </button>
              ))}
            </div>
            <small>
              {!connected
                ? "Offline – Reaktionen nach Wiederverbindung."
                : cooling
                  ? "Kurz warten …"
                  : "Für alle im Board 6 Sekunden sichtbar. Auch Gäste können reagieren."}
            </small>
            <button
              aria-pressed={presence.compactReactions}
              onClick={() =>
                presence.setCompactReactions(!presence.compactReactions)
              }
            >
              {presence.compactReactions
                ? "Reaktionen einzeln anzeigen"
                : "Reaktionen bündeln"}
            </button>
            {presence.compactReactions && (
              <small>
                Aktuell sichtbare Reaktionen pro Verbindung, keine Abstimmung.
                Diese Ansicht gilt nur für dich.
              </small>
            )}
            <button
              aria-pressed={presence.hideReactions}
              onClick={() => presence.setHideReactions(!presence.hideReactions)}
            >
              {presence.hideReactions
                ? "Reaktionen wieder anzeigen"
                : "Anzeige für mich ausblenden"}
            </button>
          </div>
        )}
      </div>
      <button
        ref={toggle}
        aria-label="Reaktionen"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Smile size={18} />
        <span>Reaktionen</span>
      </button>
    </div>
  );
}
