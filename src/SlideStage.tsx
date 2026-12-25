import { uiText } from "../shared/i18n.mjs";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Item } from "./model";
import { Drawing } from "./Drawing";
import { MediaLayer, isMediaItem, useViewBoxLayer } from "./BoardMedia";
import { regionObjects, slideObjects } from "./presentation";
import {
  cameraPath,
  easeInOutCubic,
  fitView,
  flightDuration,
  pathBounds,
  viewBox,
  type Box,
  type CameraPath,
  type CameraView,
  type TransitionMode,
} from "./presentation-camera";
import type { Blank, Pointer } from "./presentation-stage";

export type StageTarget =
  { kind: "frame"; frame: Item } | { kind: "canvas"; box: Box };

export type SlideStageHandle = {
  /** Client (screen) point to board coordinates, null outside the slide. */
  toBoard: (
    clientX: number,
    clientY: number,
  ) => { x: number; y: number } | null;
  /** Width / height of the drawing area. */
  aspect: () => number;
};

type Flight = {
  key: number;
  path: CameraPath;
  duration: number;
  aspect: number;
  bounds: Box;
  items: Item[];
};

export function targetBox(target: StageTarget): Box {
  return target.kind === "frame"
    ? {
        x: target.frame.x,
        y: target.frame.y,
        width: target.frame.width,
        height: target.frame.height,
      }
    : target.box;
}
function targetKey(target: StageTarget | undefined) {
  if (!target) return "";
  if (target.kind === "frame") return "frame:" + target.frame.id;
  const b = target.box;
  return `canvas:${b.x},${b.y},${b.width},${b.height}`;
}

function windowOf(node: Element | null | undefined): Window {
  return node?.ownerDocument?.defaultView ?? window;
}

/** Camera flight over the board, drawn above the resting slide. */
function CameraFlight({
  flight,
  scene,
  boardId,
  onView,
  onDone,
}: {
  flight: Flight;
  scene: Item[];
  boardId: string;
  onView: (view: CameraView | null) => void;
  onDone: () => void;
}) {
  const svg = useRef<SVGSVGElement>(null),
    [ending, setEnding] = useState(false),
    callbacks = useRef({ onView, onDone });
  callbacks.current = { onView, onDone };
  useLayoutEffect(() => {
    // The beamer window has its own animation clock.
    const win = windowOf(svg.current);
    let frameRequest = 0,
      fadeTimer = 0;
    const start = win.performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / flight.duration));
      const view = flight.path.at(easeInOutCubic(t)),
        b = viewBox(view, flight.aspect);
      svg.current?.setAttribute(
        "viewBox",
        `${b.x} ${b.y} ${b.width} ${b.height}`,
      );
      if (t < 1) {
        callbacks.current.onView(view);
        frameRequest = win.requestAnimationFrame(step);
      } else {
        callbacks.current.onView(null);
        setEnding(true);
        fadeTimer = win.setTimeout(() => callbacks.current.onDone(), 200);
      }
    };
    step(start);
    return () => {
      win.cancelAnimationFrame(frameRequest);
      win.clearTimeout(fadeTimer);
    };
  }, [flight]);
  const start = viewBox(flight.path.at(0), flight.aspect);
  return (
    <svg
      ref={svg}
      className={`slide-stage-overlay presentation-flight${ending ? " ending" : ""}`}
      viewBox={`${start.x} ${start.y} ${start.width} ${start.height}`}
      aria-hidden="true"
    >
      <rect
        x={flight.bounds.x}
        y={flight.bounds.y}
        width={flight.bounds.width}
        height={flight.bounds.height}
        fill="white"
      />
      {flight.items.map((i) => (
        <g key={i.id} transform={`translate(${i.x},${i.y})`}>
          <Drawing
            item={i}
            items={scene}
            boardId={boardId}
            arrowMarker="presentation-flight-arrow"
          />
        </g>
      ))}
    </svg>
  );
}

/** A slide or board area in board coordinates, clipped to its box. */
function RestSvg({
  target,
  scene,
  boardId,
  bare,
  label,
  clipId,
  svgRef,
  className,
  onAnimationEnd,
}: {
  target: StageTarget;
  scene: Item[];
  boardId: string;
  bare: boolean;
  label?: string;
  clipId: string;
  svgRef?: React.Ref<SVGSVGElement>;
  className?: string;
  onAnimationEnd?: () => void;
}) {
  const box = targetBox(target),
    frameId = target.kind === "frame" ? target.frame.id : undefined,
    items =
      target.kind === "frame"
        ? slideObjects(target.frame, scene)
        : regionObjects(box, scene);
  return (
    <svg
      ref={svgRef}
      className={className}
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onAnimationEnd={onAnimationEnd}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={box.x} y={box.y} width={box.width} height={box.height} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill="white"
        />
        {items.map((i) => (
          <g key={i.id} transform={`translate(${i.x},${i.y})`}>
            <Drawing
              item={i}
              items={scene}
              allowImageRetry
              boardId={boardId}
              arrowMarker="presentation-arrow"
              bareFrame={bare && i.id === frameId}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

let stageCount = 0;

/**
 * Shared slide renderer for presenter, beamer window and audience.
 * Animates camera flights between frames, shows the laser pointer and blanks.
 */
export const SlideStage = forwardRef<
  SlideStageHandle,
  {
    scene: Item[];
    boardId: string;
    target?: StageTarget;
    transition: TransitionMode;
    pointer?: Pointer | null;
    blank?: Blank | null;
    bare?: boolean;
    media?: boolean;
    label?: string;
    className?: string;
    overlay?: React.ReactNode;
    empty?: React.ReactNode;
  } & Omit<React.HTMLAttributes<HTMLDivElement>, "className">
>(function SlideStage(
  {
    scene,
    boardId,
    target,
    transition,
    pointer,
    blank,
    bare = true,
    media = true,
    label,
    className,
    overlay,
    empty,
    ...rest
  },
  ref,
) {
  const [id] = useState(() => ++stageCount);
  const restSvg = useRef<SVGSVGElement>(null),
    [flight, setFlight] = useState<Flight | null>(null),
    [fadeFrom, setFadeFrom] = useState<{
      key: number;
      target: StageTarget;
    } | null>(null),
    shown = useRef<StageTarget | undefined>(undefined),
    camera = useRef<CameraView | null>(null),
    count = useRef(0),
    latest = useRef({ transition, scene });
  latest.current = { transition, scene };
  const box = target ? targetBox(target) : undefined;
  const layer = useViewBoxLayer(restSvg, box);
  const key = targetKey(target);

  useImperativeHandle(ref, () => ({
    toBoard(clientX, clientY) {
      const node = restSvg.current,
        matrix = node?.getScreenCTM();
      if (!node || !matrix || !box) return null;
      const p = new DOMPoint(clientX, clientY).matrixTransform(
        matrix.inverse(),
      );
      return p.x >= box.x &&
        p.x <= box.x + box.width &&
        p.y >= box.y &&
        p.y <= box.y + box.height
        ? { x: p.x, y: p.y }
        : null;
    },
    aspect() {
      const node = restSvg.current;
      return node && node.clientWidth > 0 && node.clientHeight > 0
        ? node.clientWidth / node.clientHeight
        : 16 / 9;
    },
  }));

  // Start the transition before the new target is painted.
  useLayoutEffect(() => {
    const previous = shown.current;
    shown.current = target;
    if (!previous || !target || targetKey(previous) === key) return;
    const { transition, scene } = latest.current;
    // Only arrivals on a frame animate; free board views follow directly.
    const previousFrame =
      previous.kind === "frame"
        ? scene.find((i) => i.id === previous.frame.id && !i.isDeleted)
        : undefined;
    const hasPrevious = previous.kind === "canvas" || !!previousFrame;
    if (target.kind !== "frame" || !hasPrevious || transition === "jump") {
      camera.current = null;
      setFlight(null);
      setFadeFrom(null);
      return;
    }
    const next = ++count.current;
    if (transition === "fade") {
      camera.current = null;
      setFlight(null);
      setFadeFrom({
        key: next,
        target: previousFrame
          ? { kind: "frame", frame: previousFrame }
          : previous,
      });
      return;
    }
    const node = restSvg.current,
      aspect =
        node && node.clientWidth > 0 && node.clientHeight > 0
          ? node.clientWidth / node.clientHeight
          : 16 / 9;
    const from =
        camera.current ??
        fitView(
          previousFrame
            ? targetBox({ kind: "frame", frame: previousFrame })
            : targetBox(previous),
          aspect,
        ),
      path = cameraPath(from, fitView(targetBox(target), aspect)),
      duration = flightDuration(path.length);
    setFadeFrom(null);
    if (!duration) {
      setFlight(null);
      return;
    }
    const bounds = pathBounds(path, aspect);
    setFlight({
      key: next,
      path,
      duration,
      aspect,
      bounds,
      items: regionObjects(bounds, scene),
    });
  }, [key]);

  const moving = !!flight || !!fadeFrom;
  return (
    <div className={`slide-stage${className ? " " + className : ""}`} {...rest}>
      {target ? (
        <>
          <RestSvg
            svgRef={restSvg}
            target={target}
            scene={scene}
            boardId={boardId}
            bare={bare}
            label={label}
            clipId={`slide-stage-crop-${id}`}
          />
          {fadeFrom && (
            <RestSvg
              key={fadeFrom.key}
              className="slide-stage-overlay presentation-fade-out"
              target={fadeFrom.target}
              scene={scene}
              boardId={boardId}
              bare={bare}
              clipId={`slide-stage-fade-${id}-${fadeFrom.key}`}
              onAnimationEnd={() =>
                setFadeFrom((f) => (f?.key === fadeFrom.key ? null : f))
              }
            />
          )}
          {flight && (
            <CameraFlight
              key={flight.key}
              flight={flight}
              scene={scene}
              boardId={boardId}
              onView={(view) => {
                camera.current = view;
              }}
              onDone={() =>
                setFlight((f) => (f?.key === flight.key ? null : f))
              }
            />
          )}
          {layer && box && media && !moving && (
            <MediaLayer
              items={(target.kind === "frame"
                ? slideObjects(target.frame, scene)
                : regionObjects(box, scene)
              ).filter(isMediaItem)}
              boardId={boardId}
              view={layer.view}
              style={layer.style}
              clip={box}
              interactive
            />
          )}
          {layer && box && pointer && !moving && (
            <div className="laser-layer" style={layer.style} aria-hidden="true">
              <span
                className="laser-dot"
                style={{
                  left:
                    layer.view.x +
                    (box.x + pointer.x * box.width) * layer.view.z,
                  top:
                    layer.view.y +
                    (box.y + pointer.y * box.height) * layer.view.z,
                }}
              />
            </div>
          )}
        </>
      ) : (
        empty
      )}
      {overlay}
      {blank && (
        <div
          className={`stage-blank ${blank}`}
          role="status"
          aria-label={
            blank === "black" ? uiText("Bildschirm schwarz") : uiText("Bildschirm weiß")
          }
        />
      )}
    </div>
  );
});

/** Hide pointer and chrome after a moment without movement. */
export function useIdle(ms: number, enabled = true) {
  const [idle, setIdle] = useState(false),
    timer = useRef(0);
  const wake = () => {
    setIdle(false);
    clearTimeout(timer.current);
    if (enabled) timer.current = window.setTimeout(() => setIdle(true), ms);
  };
  useEffect(() => {
    wake();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ms]);
  return { idle: enabled && idle, wake };
}
