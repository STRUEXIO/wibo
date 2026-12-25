import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import { formatTimer, timerRemaining, timerPhase } from "../shared/timer.mjs";
import type { WorkshopTimer } from "./useWorkshopTimer";
import type { AgendaTimerPreset } from "./agenda";

function useClock(timer: WorkshopTimer) {
  const [tick, setTick] = useState(performance.now());
  useEffect(() => {
    const interval = setInterval(() => setTick(performance.now()), 250);
    return () => clearInterval(interval);
  }, []);
  const now =
    timer.clock.serverNow + Math.max(0, tick - timer.clock.receivedAt);
  return {
    remaining: timerRemaining(timer.clock.timer, now),
    phase: timerPhase(timer.clock.timer, now),
  };
}
const phases = {
  get idle() { return uiText("Bereit"); },
  get running() { return uiText("Läuft"); },
  get paused() { return uiText("Pausiert"); },
  get finished() { return uiText("Zeit abgelaufen"); },
};
export function TimerBadge({
  timer,
  connected,
  onOpen,
  expanded,
}: {
  timer: WorkshopTimer;
  connected: boolean;
  onOpen?: () => void;
  expanded?: boolean;
}) {
  const { remaining, phase } = useClock(timer);
  if (onOpen)
    return (
      <button
        className={`workshop-clock ${phase}`}
        aria-label={uiText("Workshop-Timer öffnen")}
        title={uiText("Workshop-Timer in der Präsentation öffnen")}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        onClick={onOpen}
      >
        <Clock3 size={16} />
        {timer.loaded && phase !== "idle" ? (
          <span role="timer" aria-live="off">
            {formatTimer(remaining)}
          </span>
        ) : (
          <span>{uiText("Timer")}</span>
        )}
        <small>
          {!timer.loaded ? uiText("Lädt …") : connected ? phases[phase] : "Offline"}
        </small>
      </button>
    );
  if (!timer.loaded || phase === "idle") return null;
  return (
    <output
      className={`workshop-clock ${phase}`}
      aria-label={uiText("Workshop-Timer: {0}{1}", phases[phase], connected ? "" : ", offline")}
    >
      <Clock3 size={16} />
      <span role="timer" aria-live="off">
        {formatTimer(remaining)}
      </span>
      <small>{connected ? phases[phase] : "Offline"}</small>
    </output>
  );
}
export function TimerPanel({
  timer,
  writable,
  connected,
  preset,
  onClearPreset,
  compact = false,
}: {
  timer: WorkshopTimer;
  writable: boolean;
  connected: boolean;
  preset?: AgendaTimerPreset;
  onClearPreset?: () => void;
  compact?: boolean;
}) {
  const { remaining, phase } = useClock(timer);
  const [seconds, setSeconds] = useState(preset?.seconds ?? 300);
  useEffect(
    () => setSeconds(preset?.seconds ?? timer.clock.timer.durationMs / 1000),
    [timer.clock.timer.durationMs, preset],
  );
  const disabled =
    !connected || !timer.loaded || timer.busy || !!timer.commandError;
  const panel = useRef<HTMLDivElement>(null);
  const commandTrigger = useRef<HTMLElement | null>(null);
  function command(
    action: Parameters<WorkshopTimer["command"]>[0],
    duration?: number,
  ) {
    commandTrigger.current = document.activeElement as HTMLElement | null;
    void timer.command(action, duration);
  }
  useEffect(() => {
    const trigger = commandTrigger.current;
    if (timer.busy || !trigger) return;
    commandTrigger.current = null;
    // A successful start/pause/resume replaces its button. Keep keyboard users
    // inside the panel without stealing focus after they have moved elsewhere.
    if (document.activeElement === document.body)
      (
        (trigger.isConnected && !(trigger as HTMLButtonElement).disabled
          ? trigger
          : null) ??
        panel.current?.querySelector<HTMLElement>(
          "button.primary:not(:disabled)",
        ) ??
        panel.current?.querySelector<HTMLElement>("input:not(:disabled)") ??
        panel.current?.querySelector<HTMLElement>("button:not(:disabled)")
      )?.focus();
  }, [phase, timer.busy]);
  return (
    <div className="timer-panel" ref={panel}>
      {preset && (
        <div className="agenda-timer-preset">
          <strong>{uiText("Vorgemerkt:")} {preset.title}</strong>
          <p>
            {compact
              ? uiText("{0} Minuten vorgemerkt. Start erfolgt ausdrücklich.", preset.seconds / 60)
              : uiText("{0} Minuten aus der Agenda. Der Timer wurde dadurch nicht geändert.", preset.seconds / 60)}
          </p>
          {(phase === "running" || phase === "paused") && (
            <small>
              {compact
                ? uiText("Laufenden Timer vor einem Neustart zurücksetzen.")
                : uiText("Der aktuelle Timer bleibt aktiv. Zum Starten der vorgemerkten Zeit zuerst bewusst zurücksetzen.")}
            </small>
          )}
          <button onClick={onClearPreset}>{uiText("Vorgabe verwerfen")}</button>
        </div>
      )}
      {!compact && (
        <p>
          {uiText("Ein gemeinsamer Timer für dieses Board. Er läuft auch weiter, wenn du das Board verlässt.")}
        </p>
      )}
      <strong className="timer-digits" role="timer" aria-live="off">
        {formatTimer(remaining)}
      </strong>
      <p role="status">
        {!timer.loaded
          ? uiText("Timer wird geladen …")
          : !connected
            ? uiText("Offline – Anzeige läuft lokal weiter, Bedienung nach Wiederverbindung.")
            : phases[phase]}
      </p>
      {timer.error && (
        <p className="error" role="alert">
          {timer.error}
        </p>
      )}
      {timer.commandError && (
        <div className="timer-command-review">
          <p className="error" role="alert">
            {timer.commandError}
          </p>
          <button
            disabled={!connected || timer.busy}
            onClick={() => {
              commandTrigger.current =
                document.activeElement as HTMLElement | null;
              void timer.review();
            }}
          >
            {timer.busy
              ? uiText("Timerstand wird geprüft …")
              : uiText("Aktuellen Timerstand prüfen")}
          </button>
        </div>
      )}
      {writable ? (
        <>
          {(phase === "idle" || phase === "finished") && (
            <>
              <div
                className="timer-presets"
                aria-label={uiText("Timer-Voreinstellungen")}
              >
                {[30, 60, 180, 300, 600, 1500].map((value) => (
                  <button
                    key={value}
                    aria-pressed={seconds === value}
                    onClick={() => setSeconds(value)}
                    disabled={disabled}
                  >
                    {value < 60 ? uiText("{0} Sek.", value) : uiText("{0} Min.", value / 60)}
                  </button>
                ))}
              </div>
              <label>
                {uiText("Dauer in Sekunden")}
                <input
                  type="number"
                  min="10"
                  max="7200"
                  step="1"
                  value={seconds}
                  onChange={(e) => setSeconds(Number(e.target.value))}
                  disabled={disabled}
                />
              </label>
              <small>{uiText("10 Sekunden bis 120 Minuten.")}</small>
              <button
                className="primary"
                disabled={
                  disabled ||
                  !Number.isInteger(seconds) ||
                  seconds < 10 ||
                  seconds > 7200
                }
                onClick={() => command("start", seconds)}
              >
                {uiText("Timer starten")}
              </button>
            </>
          )}
          {phase === "running" && (
            <button
              className="primary"
              disabled={disabled}
              onClick={() => command("pause")}
            >
              {uiText("Timer pausieren")}
            </button>
          )}
          {phase === "paused" && (
            <button
              className="primary"
              disabled={disabled}
              onClick={() => command("resume")}
            >
              {uiText("Timer fortsetzen")}
            </button>
          )}
          {(phase === "running" || phase === "paused") && (
            <button
              disabled={disabled || remaining + 60000 > 7200000}
              onClick={() => command("extend")}
            >
              {uiText("Eine Minute hinzufügen")}
            </button>
          )}
          {phase !== "idle" && (
            <button disabled={disabled} onClick={() => command("reset")}>
              {uiText("Timer zurücksetzen")}
            </button>
          )}
          <small>
            {uiText("Mit Workshoprechten kannst du den Timer für alle steuern.")}
          </small>
        </>
      ) : (
        <p>
          {uiText("Du kannst den Timer ansehen. Zum Steuern benötigst du Workshoprechte.")}
        </p>
      )}
      {timer.clock.timer.updatedBy && (
        <small>{uiText("Zuletzt geändert von")} {timer.clock.timer.updatedBy}.</small>
      )}
    </div>
  );
}
