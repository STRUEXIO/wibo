import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Radio, Users, X, Pause, Play, LocateFixed } from "lucide-react";
import type { SharedView } from "../shared/workshop.mjs";
import type { Peer } from "./Presence";
import type { Scene } from "./model";
import { FrameAgendaInfo } from "./FrameAgendaInfo";
import { followedScene } from "./follow-view";
import { SlideStage, useIdle, type StageTarget } from "./SlideStage";
import { useTransitionPreference } from "./Presenter";
import { TRANSITION_MODES } from "./presentation-camera";
import { CHROME_IDLE_MS } from "./presentation-stage";

export function SharingControls({
  sharing,
  connected,
  sentAt,
  onShare,
  onInvite,
}: {
  sharing: boolean;
  connected: boolean;
  sentAt: number;
  onShare: (value: boolean) => void;
  onInvite: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!sentAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sentAt]);
  const cooldown = Math.max(0, Math.ceil((sentAt + 15000 - now) / 1000));
  return (
    <div className="sharing-controls">
      <button
        aria-pressed={sharing}
        disabled={!connected}
        onClick={() => onShare(!sharing)}
      >
        <Radio size={17} />
        {sharing ? uiText("Teilen beenden") : uiText("Ansicht teilen")}
      </button>
      {sharing && (
        <button disabled={!connected || cooldown > 0} onClick={onInvite}>
          <Users size={17} />
          {cooldown ? uiText("Gesendet · {0}s", cooldown) : uiText("Zum Folgen einladen")}
        </button>
      )}
      <small role="status">
        {sharing
          ? uiText("Andere können deiner Ansicht folgen. Sie entscheiden selbst, ob sie beitreten.")
          : uiText("Teile deinen Ausschnitt oder deine Präsentation mit diesem Board.")}
      </small>
    </div>
  );
}

export function FollowView({
  peer,
  scene,
  boardId,
  onClose,
  timerDisplay,
  reactionControls,
}: {
  peer?: Peer;
  scene: Scene;
  boardId: string;
  onClose: (location?: SharedView) => void;
  timerDisplay?: React.ReactNode;
  reactionControls?: React.ReactNode;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const [paused, setPaused] = useState<{ view: SharedView; name: string }>();
  const transitions = useTransitionPreference();
  const chrome = useIdle(CHROME_IDLE_MS);
  useEffect(() => {
    close.current?.focus();
  }, []);
  const shared = paused?.view ?? peer?.view;
  const { frame, box } = followedScene(scene.elements, shared);
  const target: StageTarget | undefined = frame
    ? { kind: "frame", frame }
    : box
      ? { kind: "canvas", box }
      : undefined;
  const live = peer?.view;
  const liveAvailable =
    !!live &&
    (live.kind === "canvas" ||
      scene.elements.some(
        (i) => i.id === live.frameId && i.type === "frame" && !i.isDeleted,
      ));
  return (
    <div
      className={`presentation follow-view stage-mode${chrome.idle ? " chrome-hidden" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={uiText("Geteilter Ansicht folgen")}
      onMouseMove={chrome.wake}
      onPointerDown={chrome.wake}
      onFocus={chrome.wake}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
        if (e.key === "Tab") {
          chrome.wake();
          const controls = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "button:not(:disabled), select:not(:disabled), summary, [tabindex='0']",
            ),
          ).filter((element) => element.getClientRects().length > 0);
          const first = controls[0],
            last = controls.at(-1);
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div className="presentation-stage">
        <SlideStage
          scene={scene.elements}
          boardId={boardId}
          target={target}
          transition={transitions.effective}
          pointer={paused ? null : (shared?.pointer ?? null)}
          blank={paused ? null : (shared?.blank ?? null)}
          label={
            frame
              ? uiText("Geteilter Rahmen: {0}", frame.text || uiText("Rahmen"))
              : uiText("Geteilter Boardausschnitt")
          }
          empty={
            <p role="status">
              {shared?.kind === "frame"
                ? uiText("Dieser Rahmen ist nicht mehr verfügbar.")
                : uiText("Die geteilte Ansicht wurde beendet oder die Verbindung ist unterbrochen.")}{" "}
              {uiText("Du kannst zu deinem Board zurückkehren.")}
            </p>
          }
        />
      </div>
      <div className="stage-chrome stage-chrome-top">
        <header className="presentation-header">
          <div>
            <small>{paused ? "ANSICHT PAUSIERT" : "DU FOLGST"}</small>
            <strong>
              {paused?.name || peer?.name || uiText("Verbindung beendet")}
            </strong>
          </div>
          <label className="presentation-transition">
            <span>{uiText("Übergang")}</span>
            <select
              value={transitions.transition}
              onChange={(e) => transitions.choose(e.target.value)}
            >
              {TRANSITION_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {timerDisplay}
          <button
            aria-label={paused ? uiText("Live folgen") : uiText("Folgen pausieren")}
            title={
              paused
                ? uiText("Zur aktuell geteilten Ansicht wechseln")
                : uiText("Ansicht zum Nachlesen pausieren")
            }
            disabled={paused ? !liveAvailable : !box}
            onClick={() => {
              if (paused) {
                if (liveAvailable) setPaused(undefined);
              } else if (shared && box && peer) {
                setPaused({ view: { ...shared }, name: peer.name });
              }
            }}
          >
            {paused ? <Play size={20} /> : <Pause size={20} />}
          </button>
          <button
            aria-label={uiText("Gezeigten Bereich im Board öffnen")}
            title={uiText("Folgen beenden und den gezeigten Bereich im eigenen Board öffnen")}
            disabled={!box}
            onClick={() => {
              if (box && shared) onClose({ ...shared });
            }}
          >
            <LocateFixed size={20} />
          </button>
          <button
            ref={close}
            onClick={() => onClose()}
            aria-label={uiText("Folgen beenden")}
            title={uiText("Folgen beenden und zur bisherigen Ansicht zurückkehren")}
          >
            <X size={20} />
            <span className="follow-close-label">{uiText("Folgen beenden")}</span>
          </button>
        </header>
        {paused && (
          <p className="follow-pause-status" role="status">
            {uiText("Ansicht pausiert. Inhalte und Timer bleiben live.")}
            {liveAvailable
              ? uiText(" Mit „Live folgen“ kehrst du zur aktuellen Ansicht zurück.")
              : uiText(" Die Freigabe ist derzeit nicht verfügbar. Du kannst das Folgen jederzeit beenden.")}
          </p>
        )}
        {frame && <FrameAgendaInfo frame={frame} />}
      </div>
      <div className="stage-chrome stage-chrome-bottom">
        <footer className="presentation-controls">
          {reactionControls}
          <span>{frame ? frame.text || uiText("Rahmen") : uiText("Live-Ansicht")}</span>
          <small>
            {uiText("Esc kehrt zu deiner bisherigen Ansicht zurück. Das Zielsymbol öffnet den gezeigten Bereich im Board.")}
          </small>
        </footer>
      </div>
    </div>
  );
}
