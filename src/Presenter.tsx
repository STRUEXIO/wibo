import { uiText, uiLocale } from "../shared/i18n.mjs";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Hash,
  Maximize,
  Minimize,
  LocateFixed,
  MonitorOff,
  Pointer as PointerIcon,
  Projector,
  QrCode,
  X,
} from "lucide-react";
import type { Scene } from "./model";
import { FrameAgendaInfo } from "./FrameAgendaInfo";
import { PresentationNavigator } from "./PresentationNavigator";
import { PresentationTimer } from "./PresentationTimer";
import { TimerBadge } from "./WorkshopTimer";
import type { WorkshopTimer } from "./useWorkshopTimer";
import { agendaSchedule, agendaTimeLabel } from "./agenda-schedule";
import { presentationFrames, slideIndex, swipeSlide } from "./presentation";
import {
  TRANSITION_MODES,
  TRANSITION_STORAGE_KEY,
  effectiveTransition,
  fitView,
  isTransitionMode,
  viewBox,
  type Box,
  type TransitionMode,
} from "./presentation-camera";
import {
  CHROME_IDLE_MS,
  PROGRESS_STORAGE_KEY,
  SLIDE_JUMP_TIMEOUT_MS,
  panBox,
  pointerIn,
  slideJump,
  toggleBlank,
  wheelFactor,
  zoomBox,
  type Blank,
  type Pointer,
} from "./presentation-stage";
import {
  SlideStage,
  targetBox,
  useIdle,
  type SlideStageHandle,
  type StageTarget,
} from "./SlideStage";
import { useBeamerWindow } from "./BeamerWindow";
import type { GuestViewerLink } from "./ViewerInvite";

const ViewerInvite = lazy(() =>
  import("./ViewerInvite").then((m) => ({ default: m.ViewerInvite })),
);
const QrSvg = lazy(() =>
  import("./ViewerInvite").then((m) => ({ default: m.QrSvg })),
);

/** What the audience should see in addition to the current frame. */
export type StageShare = {
  free: Box | null;
  pointer: Pointer | null;
  blank: Blank | null;
};

function stored<T extends string>(
  key: string,
  valid: (v: unknown) => v is T,
  fallback: T,
): T {
  try {
    const value = localStorage.getItem(key);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing may forbid storage; the choice still applies now.
  }
}
const isOnOff = (v: unknown): v is "on" | "off" => v === "on" || v === "off";

export function useReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const list = matchMedia(query),
      change = () => setReduced(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return reduced;
}

export function useTransitionPreference() {
  const [transition, setTransition] = useState<TransitionMode>(() =>
    stored(TRANSITION_STORAGE_KEY, isTransitionMode, "glide"),
  );
  const reducedMotion = useReducedMotion();
  return {
    transition,
    reducedMotion,
    effective: effectiveTransition(transition, reducedMotion),
    choose(value: string) {
      if (!isTransitionMode(value)) return;
      setTransition(value);
      store(TRANSITION_STORAGE_KEY, value);
    },
  };
}

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
}

export function Presenter({
  scene,
  boardId,
  startId,
  startTime,
  onClose,
  onFrameChange,
  onStageChange,
  sharingControls,
  sharing = false,
  onShare,
  canShare = false,
  canCreateGuestLink = false,
  timer,
  timerWritable,
  connected,
  reactionControls,
}: {
  scene: Scene;
  boardId: string;
  startId: string;
  startTime?: string;
  onClose: (
    frameId?: string,
    viewport?: { width: number; height: number },
  ) => void;
  onFrameChange?: (id: string) => void;
  onStageChange?: (share: StageShare) => void;
  sharingControls?: React.ReactNode;
  sharing?: boolean;
  onShare?: (value: boolean) => void;
  canShare?: boolean;
  canCreateGuestLink?: boolean;
  timer: WorkshopTimer;
  timerWritable: boolean;
  connected: boolean;
  reactionControls?: React.ReactNode;
}) {
  const frames = presentationFrames(scene.elements);
  const [active, setActive] = useState(startId),
    [navigatorOpen, setNavigatorOpen] = useState(false),
    [timerOpen, setTimerOpen] = useState(false),
    [inviteOpen, setInviteOpen] = useState(false),
    [full, setFull] = useState(false),
    [error, setError] = useState(""),
    [showProgress, setShowProgress] = useState(
      () => stored(PROGRESS_STORAGE_KEY, isOnOff, "on") === "on",
    ),
    [blank, setBlank] = useState<Blank | null>(null),
    [laserOn, setLaserOn] = useState(false),
    [laserHeld, setLaserHeld] = useState(false),
    [laserPoint, setLaserPoint] = useState<Pointer | null>(null),
    [free, setFree] = useState<Box | null>(null),
    [jump, setJump] = useState(""),
    [stageQr, setStageQr] = useState<string | null>(null),
    [guestLink, setGuestLink] = useState<GuestViewerLink>(),
    [now, setNow] = useState(Date.now());
  const transitions = useTransitionPreference();
  const root = useRef<HTMLDivElement>(null),
    stageBox = useRef<HTMLDivElement>(null),
    stage = useRef<SlideStageHandle>(null),
    exitButton = useRef<HTMLButtonElement>(null),
    closing = useRef(false),
    closeAction = useRef(onClose),
    startedAt = useRef(Date.now()),
    normalViewport = useRef({
      width: window.innerWidth,
      height: window.innerHeight,
    }),
    previous = useRef(0),
    pan = useRef<{ x: number; y: number; id: number } | null>(null);
  closeAction.current = onClose;
  const swipe = useRef<{ x: number; y: number; time: number } | null>(null);
  const index = slideIndex(frames, active, previous.current),
    frame = frames[index],
    nextFrame = frames[index + 1];
  const laserActive = laserOn || laserHeld;
  const target: StageTarget | undefined = free
    ? { kind: "canvas", box: free }
    : frame
      ? { kind: "frame", frame }
      : undefined;
  const timing = frame
    ? agendaSchedule(frames, startTime || "").entries.get(frame.id)
    : undefined;
  const dialogOpen = navigatorOpen || timerOpen || inviteOpen;
  const chrome = useIdle(CHROME_IDLE_MS, !dialogOpen);
  const beamer = useBeamerWindow(uiText("WiBo · Leinwand"), (e) => handleKey(e));
  const presenterView = beamer.isOpen;

  useEffect(() => {
    if (frame) onFrameChange?.(frame.id);
  }, [frame?.id, onFrameChange]);
  useEffect(() => {
    if (index >= 0) {
      previous.current = index;
      if (frame.id !== active) setActive(frame.id);
    }
  }, [index, frame?.id, active]);
  useEffect(() => {
    onStageChange?.({ free, pointer: laserActive ? laserPoint : null, blank });
  }, [free, laserPoint, laserActive, blank, onStageChange]);
  useEffect(() => {
    if (!laserActive) setLaserPoint(null);
  }, [laserActive]);
  useEffect(() => {
    if (!jump) return;
    const t = setTimeout(() => setJump(""), SLIDE_JUMP_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [jump]);
  useEffect(() => {
    if (!presenterView) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [presenterView]);
  useEffect(() => {
    exitButton.current?.focus();
    const change = () => setFull(document.fullscreenElement === root.current);
    const release = (e: KeyboardEvent) => {
      if (e.key === "l" || e.key === "L") setLaserHeld(false);
    };
    document.addEventListener("fullscreenchange", change);
    const blur = () => setLaserHeld(false);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", blur);
    };
  }, []);
  // After a dialog closes the focus can fall back to <body>; keys still work.
  useEffect(() => {
    const orphan = (e: KeyboardEvent) => {
      if (e.target === document.body || e.target === document.documentElement)
        handleKey(e);
    };
    window.addEventListener("keydown", orphan);
    return () => window.removeEventListener("keydown", orphan);
  });
  // Wheel and trackpad pinch zoom into the board ("kurz aufs Board").
  useEffect(() => {
    const node = stageBox.current;
    if (!node) return;
    const wheel = (e: WheelEvent) => {
      if (!frame) return;
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, wheelFactor(e.deltaY, e.deltaMode));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  });

  function baseBox(): Box | null {
    if (free) return free;
    if (!frame) return null;
    const aspect = stage.current?.aspect() ?? 16 / 9;
    return viewBox(
      fitView(targetBox({ kind: "frame", frame }), aspect),
      aspect,
    );
  }
  function zoomAt(clientX: number, clientY: number, factor: number) {
    const base = baseBox(),
      rect = stageBox.current?.getBoundingClientRect();
    if (!base || !rect || !rect.width || !rect.height || factor === 1) return;
    setFree(
      zoomBox(base, factor, {
        x: (clientX - rect.left) / rect.width,
        y: (clientY - rect.top) / rect.height,
      }),
    );
  }
  function zoomCenter(factor: number) {
    const rect = stageBox.current?.getBoundingClientRect();
    if (rect)
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }
  function goTo(id: string) {
    setFree(null);
    setBlank(null);
    setActive(id);
  }
  function navigate(delta: number) {
    if (blank) {
      setBlank(null);
      return;
    }
    const next =
      frames[Math.max(0, Math.min(frames.length - 1, index + delta))];
    if (next) goTo(next.id);
    else setFree(null);
    root.current?.focus({ preventScroll: true });
  }
  function close(frameId?: string) {
    if (closing.current) return;
    closing.current = true;
    beamer.close();
    const viewport =
      document.fullscreenElement === root.current
        ? normalViewport.current
        : undefined;
    const finish = () => closeAction.current(frameId, viewport);
    if (document.fullscreenElement === root.current)
      void document
        .exitFullscreen()
        .catch(() => {})
        .finally(finish);
    else finish();
  }
  async function toggleFull() {
    try {
      if (document.fullscreenElement === root.current)
        await document.exitFullscreen();
      else {
        normalViewport.current = {
          width: window.innerWidth,
          height: window.innerHeight,
        };
        await root.current?.requestFullscreen();
      }
    } catch {
      setError(
        uiText("Vollbild ist in diesem Browser nicht verfügbar. Die Präsentation bleibt im Fenster bedienbar."),
      );
    }
  }
  /** Keys from the presenter window and the projector window. */
  function handleKey(e: KeyboardEvent | React.KeyboardEvent) {
    const element = e.target as HTMLElement | null;
    if (
      dialogOpen ||
      ["SELECT", "INPUT", "TEXTAREA"].includes(element?.tagName ?? "") ||
      element?.closest?.(".frame-agenda-info") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const jumped = slideJump(jump, e.key, frames.length);
    if (jumped.handled) {
      e.preventDefault();
      e.stopPropagation();
      setJump(jumped.buffer);
      if (jumped.index !== undefined) goTo(frames[jumped.index].id);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (free) setFree(null);
      else if (blank) setBlank(null);
      else if (laserOn) setLaserOn(false);
      else close();
      return;
    }
    const blanked = toggleBlank(blank, e.key);
    if (blanked !== undefined) {
      e.preventDefault();
      setBlank(blanked);
      return;
    }
    if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      setLaserHeld(true);
      return;
    }
    if (e.key === "0" && free) {
      e.preventDefault();
      setFree(null);
      return;
    }
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomCenter(1.25);
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      zoomCenter(0.8);
      return;
    }
    if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      void toggleFull();
      return;
    }
    if (
      [
        "ArrowRight",
        "ArrowDown",
        "PageDown",
        " ",
        "ArrowLeft",
        "ArrowUp",
        "PageUp",
        "Home",
        "End",
      ].includes(e.key)
    ) {
      if (e.key === " " && element?.tagName === "BUTTON") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Home" && frames[0]) goTo(frames[0].id);
      else if (e.key === "End" && frames.length) goTo(frames.at(-1)!.id);
      else
        navigate(
          ["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key) ? 1 : -1,
        );
      root.current?.focus({ preventScroll: true });
    }
  }
  function trackLaser(e: React.PointerEvent) {
    if (!laserActive || !target) return;
    setLaserPoint(
      pointerIn(
        targetBox(target),
        stage.current?.toBoard(e.clientX, e.clientY) ?? null,
      ),
    );
  }
  const stageHandlers = {
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      if (!laserActive) chrome.wake();
      if (laserActive) {
        trackLaser(e);
        return;
      }
      if (
        free &&
        e.isPrimary &&
        (e.pointerType !== "mouse" || e.button === 0)
      ) {
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        return;
      }
      if (e.pointerType !== "touch") return;
      if (!e.isPrimary) {
        swipe.current = null;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      swipe.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      if (laserActive) return trackLaser(e);
      if (e.pointerType === "mouse") chrome.wake();
      const p = pan.current,
        rect = e.currentTarget.getBoundingClientRect();
      if (p && p.id === e.pointerId && free && rect.width && rect.height) {
        setFree(
          panBox(
            free,
            (e.clientX - p.x) / rect.width,
            (e.clientY - p.y) / rect.height,
          ),
        );
        pan.current = { ...p, x: e.clientX, y: e.clientY };
      }
    },
    onPointerLeave() {
      if (laserActive) setLaserPoint(null);
    },
    onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
      pan.current = null;
      const start = swipe.current;
      swipe.current = null;
      if (start && !free && !laserActive) {
        const delta = swipeSlide(
          e.clientX - start.x,
          e.clientY - start.y,
          performance.now() - start.time,
        );
        if (delta) navigate(delta);
      }
    },
    onPointerCancel() {
      swipe.current = null;
      pan.current = null;
    },
    onDoubleClick() {
      if (free) setFree(null);
    },
  };
  const progress =
    showProgress && frames.length > 0 ? (
      <div className="stage-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / frames.length) * 100}%` }} />
        <small>
          {Math.max(0, index + 1)} / {frames.length}
        </small>
      </div>
    ) : null;
  const qrOverlay = stageQr ? (
    <div className="stage-qr" aria-label={uiText("QR-Code zum Mitverfolgen")}>
      <Suspense fallback={null}>
        <QrSvg
          text={stageQr}
          label={uiText("QR-Code zum Mitverfolgen der Präsentation")}
        />
      </Suspense>
      <p>{uiText("Scannen und mitverfolgen")}</p>
    </div>
  ) : null;
  const status = (
    <>
      {free && (
        <p className="stage-status" role="status">
          {uiText("Freie Ansicht · Mausrad zoomt, Ziehen verschiebt ·")} <kbd>0</kbd> {uiText("oder")}{" "}
          <kbd>Esc</kbd> {uiText("zurück zur Folie")}
        </p>
      )}
      {jump && (
        <p className="slide-jump" role="status">
          {uiText("Gehe zu Folie")} <strong>{jump}</strong> · Enter
        </p>
      )}
    </>
  );
  const audienceStage = (
    <SlideStage
      ref={presenterView ? undefined : stage}
      scene={scene.elements}
      boardId={boardId}
      target={target}
      transition={transitions.effective}
      pointer={laserActive ? laserPoint : null}
      blank={blank}
      media
      label={
        frame ? uiText("Rahmen {0}: {1}", index + 1, frame.text || uiText("Ohne Titel")) : undefined
      }
      overlay={
        <>
          {progress}
          {qrOverlay}
        </>
      }
      empty={
        <p role="status">
          {uiText("Es sind keine Rahmen mehr vorhanden. Beende die Präsentation, um zum Board zurückzukehren.")}
        </p>
      }
    />
  );
  const header = (
    <header className="presentation-header">
      <div>
        <small>{presenterView ? "REFERENTENANSICHT" : uiText("PRÄSENTATION")}</small>
        <strong>{frame?.text || uiText("Rahmen")}</strong>
      </div>
      <label className="presentation-transition">
        <span>{uiText("Übergang")}</span>
        <select
          value={transitions.transition}
          onChange={(e) => transitions.choose(e.target.value)}
          title={
            transitions.reducedMotion && transitions.transition === "glide"
              ? uiText("Dein System wünscht reduzierte Bewegung – es wird überblendet.")
              : uiText("Wie zwischen den Rahmen gewechselt wird")
          }
        >
          {TRANSITION_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <button
        aria-pressed={laserOn}
        aria-label={uiText("Laserpointer")}
        title={uiText("Laserpointer (Taste L gedrückt halten)")}
        onClick={() => setLaserOn((v) => !v)}
      >
        <PointerIcon size={20} />
      </button>
      <button
        aria-pressed={blank === "black"}
        aria-label={uiText("Bild ausblenden")}
        title={uiText("Leinwand schwarz (B) – weiß mit W")}
        onClick={() => setBlank((b) => (b ? null : "black"))}
      >
        <MonitorOff size={20} />
      </button>
      <button
        aria-pressed={showProgress}
        aria-label={uiText("Fortschritt anzeigen")}
        title={uiText("Foliennummer und Fortschritt auf der Leinwand zeigen")}
        onClick={() =>
          setShowProgress((v) => {
            store(PROGRESS_STORAGE_KEY, v ? "off" : "on");
            return !v;
          })
        }
      >
        <Hash size={20} />
      </button>
      <button
        aria-pressed={presenterView}
        aria-label={
          presenterView
            ? uiText("Leinwand-Fenster schließen")
            : uiText("Auf zweitem Bildschirm zeigen")
        }
        title={
          presenterView
            ? uiText("Leinwand-Fenster schließen")
            : uiText("Öffnet ein Fenster nur mit der Folie für Beamer oder Bildschirmfreigabe")
        }
        onClick={() => (presenterView ? beamer.close() : beamer.open())}
      >
        <Projector size={20} />
      </button>
      <button
        aria-haspopup="dialog"
        aria-label={uiText("Zuschauer einladen")}
        title={uiText("QR-Code und Link zum Mitverfolgen auf eigenen Geräten")}
        onClick={() => setInviteOpen(true)}
      >
        <QrCode size={20} />
      </button>
      <TimerBadge
        timer={timer}
        connected={connected}
        onOpen={() => setTimerOpen(true)}
        expanded={timerOpen}
      />
      <button
        disabled={!frame}
        aria-label={uiText("Aktuellen Rahmen auf dem Board öffnen")}
        title={uiText("Aktuellen Rahmen auf dem Board öffnen und Präsentation beenden")}
        onClick={() => close(frame?.id)}
      >
        <LocateFixed size={20} />
      </button>
      <button
        aria-label={full ? uiText("Vollbild verlassen") : uiText("Vollbild anzeigen")}
        title={full ? uiText("Vollbild verlassen (F)") : uiText("Vollbild anzeigen (F)")}
        onClick={() => void toggleFull()}
      >
        {full ? <Minimize size={20} /> : <Maximize size={20} />}
      </button>
      <button
        ref={exitButton}
        aria-label={uiText("Präsentation beenden")}
        title={uiText("Präsentation beenden (Esc)")}
        onClick={() => close()}
      >
        <X size={22} />
      </button>
    </header>
  );
  const navigation = (
    <footer className="presentation-controls">
      {reactionControls}
      <button
        aria-label={uiText("Vorheriger Rahmen")}
        disabled={index <= 0}
        onClick={() => navigate(-1)}
      >
        <ChevronLeft size={22} />
      </button>
      <div className="presentation-position">
        <span role="status" aria-live="polite">
          {Math.max(0, index + 1)} / {frames.length}
        </span>
        <button
          aria-haspopup="dialog"
          disabled={!frame}
          onClick={() => setNavigatorOpen(true)}
        >
          {uiText("Abschnitte")}
        </button>
      </div>
      <button
        aria-label={uiText("Nächster Rahmen")}
        disabled={index < 0 || index >= frames.length - 1}
        onClick={() => navigate(1)}
      >
        <ChevronRight size={22} />
      </button>
      <small>
        {uiText("Pfeile · Zahl + Enter · B/W Bild aus · L Laser · Mausrad zoomt · Esc")}
      </small>
    </footer>
  );
  const chromeHidden = !presenterView && chrome.idle && !error;
  return (
    <div
      ref={root}
      className={`presentation ${presenterView ? "presenter-view" : "stage-mode"}${chromeHidden ? " chrome-hidden" : ""}${laserActive ? " laser-active" : ""}${free ? " free-view" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={uiText("Rahmenpräsentation")}
      tabIndex={-1}
      onMouseMove={(e) => {
        // Pointing with the laser must not bring the bars back over the slide.
        if (!laserActive || !stageBox.current?.contains(e.target as Node))
          chrome.wake();
      }}
      onFocus={(e) => {
        if (e.target !== root.current) chrome.wake();
      }}
      onKeyDown={(e) => {
        // Keys in the projector window arrive through its own listener.
        if ((e.target as Node).ownerDocument !== document) return;
        if (e.key === "Tab") {
          chrome.wake();
          const controls = Array.from(
            root.current!.querySelectorAll<HTMLElement>(
              "button:not(:disabled), select:not(:disabled), input:not(:disabled), summary, [tabindex='0']",
            ),
          ).filter((element) => element.getClientRects().length > 0);
          const first = controls[0],
            last = controls.at(-1);
          if (
            e.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === root.current)
          ) {
            e.preventDefault();
            last?.focus();
          } else if (
            !e.shiftKey &&
            (document.activeElement === last ||
              document.activeElement === root.current)
          ) {
            e.preventDefault();
            first?.focus();
          }
          return;
        }
        handleKey(e);
      }}
    >
      <div className="presentation-content" inert={dialogOpen}>
        {presenterView ? (
          <>
            {header}
            {sharingControls}
            <div className="presenter-grid">
              <section
                className="presenter-current"
                aria-label={uiText("Aktuelle Folie")}
              >
                <div
                  className="presentation-stage"
                  ref={stageBox}
                  {...stageHandlers}
                >
                  <SlideStage
                    ref={stage}
                    scene={scene.elements}
                    boardId={boardId}
                    target={target}
                    transition="jump"
                    pointer={laserActive ? laserPoint : null}
                    blank={null}
                    media={false}
                    label={
                      frame
                        ? uiText("Aktuelle Folie {0}: {1}", index + 1, frame.text || uiText("Ohne Titel"))
                        : undefined
                    }
                    overlay={
                      blank ? (
                        <p className="presenter-blank-note" role="status">
                          {uiText("Leinwand ist")} {blank === "black" ? uiText("schwarz") : uiText("weiß")}{" "}
                          {uiText("– B/W oder Pfeiltaste zeigt die Folie wieder")}
                        </p>
                      ) : null
                    }
                  />
                  {status}
                </div>
              </section>
              <aside className="presenter-side">
                <div className="presenter-clock">
                  <div>
                    <small>{uiText("Uhrzeit")}</small>
                    <strong>
                      {new Date(now).toLocaleTimeString(uiLocale(), {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </strong>
                  </div>
                  <div>
                    <small>{uiText("Seit Beginn")}</small>
                    <strong>{formatDuration(now - startedAt.current)}</strong>
                  </div>
                  <button
                    className="presenter-fullscreen"
                    onClick={beamer.fullscreen}
                  >
                    {uiText("Leinwand-Vollbild")}
                  </button>
                </div>
                <section className="presenter-next" aria-label={uiText("Nächste Folie")}>
                  <small>{uiText("Als Nächstes")}</small>
                  {nextFrame ? (
                    <SlideStage
                      scene={scene.elements}
                      boardId={boardId}
                      target={{ kind: "frame", frame: nextFrame }}
                      transition="jump"
                      media={false}
                      label={uiText("Nächste Folie: {0}", nextFrame.text || uiText("Ohne Titel"))}
                    />
                  ) : (
                    <p className="presenter-end">{uiText("Ende der Präsentation")}</p>
                  )}
                  {nextFrame && <strong>{nextFrame.text || uiText("Rahmen")}</strong>}
                </section>
                <section className="presenter-notes" aria-label={uiText("Notizen")}>
                  <small>
                    {uiText("Notizen")}
                    {frame?.frameMinutes
                      ? uiText(" · {0} Min. geplant", frame.frameMinutes)
                      : ""}
                    {timing ? ` · ${agendaTimeLabel(timing)}` : ""}
                  </small>
                  <p tabIndex={0}>
                    {frame?.frameDescription ||
                      uiText("Keine Notizen. Notizen kommen aus der Anleitung des Rahmens in der Rahmenübersicht.")}
                  </p>
                </section>
              </aside>
            </div>
            {navigation}
          </>
        ) : (
          <>
            <div
              className="presentation-stage"
              ref={stageBox}
              {...stageHandlers}
            >
              {audienceStage}
              {status}
            </div>
            <div className="stage-chrome stage-chrome-top">
              {header}
              {sharingControls}
              {frame && <FrameAgendaInfo frame={frame} />}
              {timing && (
                <p className="presentation-plan-time">
                  {uiText("Persönlicher Zeitplan:")} {agendaTimeLabel(timing)}
                </p>
              )}
            </div>
            <div className="stage-chrome stage-chrome-bottom">{navigation}</div>
          </>
        )}
        {error || beamer.error ? (
          <p className="presentation-error stage-error" role="alert">
            {error || beamer.error}
          </p>
        ) : null}
      </div>
      {navigatorOpen && (
        <PresentationNavigator
          items={scene.elements}
          activeId={frame?.id}
          startTime={startTime}
          onChoose={(id) => {
            goTo(id);
            setNavigatorOpen(false);
          }}
          onClose={() => setNavigatorOpen(false)}
        />
      )}
      {timerOpen && (
        <PresentationTimer
          timer={timer}
          writable={timerWritable}
          connected={connected}
          frame={frame}
          onClose={() => setTimerOpen(false)}
        />
      )}
      {inviteOpen && (
        <Suspense fallback={null}>
          <ViewerInvite
            boardId={boardId}
            canShare={canShare}
            sharing={sharing}
            onShare={(v) => onShare?.(v)}
            canCreateGuestLink={canCreateGuestLink}
            guestLink={guestLink}
            onGuestLink={setGuestLink}
            showingOnStage={!!stageQr}
            onShowOnStage={setStageQr}
            onClose={() => {
              setInviteOpen(false);
              requestAnimationFrame(() => {
                if (!root.current?.contains(document.activeElement))
                  root.current?.focus({ preventScroll: true });
              });
            }}
          />
        </Suspense>
      )}
      {beamer.portal(
        <BeamerStage onFullscreen={beamer.fullscreen}>
          {audienceStage}
        </BeamerStage>,
      )}
    </div>
  );
}

/** Projector window: only the slide, cursor hides when idle. */
function BeamerStage({
  children,
  onFullscreen,
}: {
  children: React.ReactNode;
  onFullscreen: () => void;
}) {
  const idle = useIdle(CHROME_IDLE_MS);
  return (
    <div
      className={`beamer-stage${idle.idle ? " idle" : ""}`}
      onPointerMove={idle.wake}
      onDoubleClick={onFullscreen}
    >
      {children}
      <p className="beamer-hint" aria-hidden={idle.idle}>
        {uiText("Fenster auf den Beamer ziehen · Doppelklick für Vollbild · Steuerung im Hauptfenster")}
      </p>
    </div>
  );
}
