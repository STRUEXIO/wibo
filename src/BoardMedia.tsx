import { uiText } from "../shared/i18n.mjs";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Film, Music2, Maximize2, Play, RotateCw } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import type { Item } from "./model";

/**
 * Audio/video objects.
 *
 * Inside the SVG canvas a media object is only a static placeholder (also
 * used by previews, versions, templates and exports). The playable player is
 * an HTML card in a separate layer laid over the SVG (`MediaLayer`). Safari
 * draws HTML inside `<foreignObject>` that gets its own layer – every
 * `<video>`, and positioned elements – without the SVG transforms, i.e. at the
 * wrong place or not at all; a plain HTML layer with a CSS transform has no
 * such problem in any browser.
 */
export function BoardMedia({ item }: { item: Item }) {
  const video = item.type === "video";
  return (
    <>
      <rect
        width={item.width}
        height={item.height}
        rx={10}
        fill="#edf2f0"
        stroke="#34564c"
      />
      <text x={16} y={32} fontSize={16} fill="#283e32">
        {video ? "▶ Video" : "♫ Audio"} · {item.text.slice(0, 32)}
      </text>
    </>
  );
}

export const isMediaItem = (item: Item) =>
  item.type === "audio" || item.type === "video";

/** Canvas units → layer pixels: `translate(x, y) scale(z)`. */
export type MediaView = { x: number; y: number; z: number };

/**
 * HTML players for the given media objects, positioned like the SVG content
 * underneath. `items` carry positions in the same coordinates as `view`
 * expects. `interactive` only enables or disables the controls – it flips
 * during every pointer gesture, while dialogs or other tools are active – and
 * never unmounts a player, otherwise playback stops and the file is loaded
 * again. Only the controls take pointer events; the heading and the rest of
 * the card let them through to the canvas (select, drag, double-click).
 */
export function MediaLayer({
  items,
  boardId,
  view,
  interactive,
  selected,
  clip,
  style,
}: {
  items: Item[];
  boardId: string;
  view: MediaView;
  interactive: boolean;
  selected?: readonly string[];
  /** Hide everything outside this box (canvas units), e.g. a frame. */
  clip?: { x: number; y: number; width: number; height: number };
  style?: React.CSSProperties;
}) {
  if (!items.length) return null;
  const cards = items.map((item) => (
    <MediaCard
      key={item.id}
      item={item}
      boardId={boardId}
      interactive={interactive}
      selected={!!selected?.includes(item.id)}
      offset={clip}
    />
  ));
  return (
    <div className="media-layer" style={style}>
      <div
        className="media-layer-view"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
        }}
      >
        {clip ? (
          <div
            className="media-layer-clip"
            style={{
              left: clip.x,
              top: clip.y,
              width: clip.width,
              height: clip.height,
            }}
          >
            {cards}
          </div>
        ) : (
          cards
        )}
      </div>
    </div>
  );
}

/**
 * Where an SVG with a `viewBox` (default `xMidYMid meet`) shows its content,
 * as a `MediaLayer` view plus the SVG's box inside its offset parent.
 */
export function useViewBoxLayer(
  svg: RefObject<SVGSVGElement | null>,
  box: { x: number; y: number; width: number; height: number } | undefined,
) {
  const [layout, setLayout] = useState<{
    view: MediaView;
    style: React.CSSProperties;
  }>();
  const key = box ? `${box.x},${box.y},${box.width},${box.height}` : "";
  useLayoutEffect(() => {
    const node = svg.current;
    if (!node || !box || !box.width || !box.height) return setLayout(undefined);
    const measure = () => {
      const width = node.clientWidth,
        height = node.clientHeight;
      const z = Math.min(width / box.width, height / box.height);
      setLayout({
        view: {
          z,
          x: (width - box.width * z) / 2 - box.x * z,
          y: (height - box.height * z) / 2 - box.y * z,
        },
        style: {
          left: node.getBoundingClientRect().left - parentLeft(node),
          top: node.getBoundingClientRect().top - parentTop(node),
          width,
          height,
          right: "auto",
          bottom: "auto",
        },
      });
    };
    measure();
    // Use the observer of the node's own window (beamer popup).
    const Observer =
      node.ownerDocument.defaultView?.ResizeObserver ?? ResizeObserver;
    const observer = new Observer(measure);
    observer.observe(node);
    if (node.parentElement) observer.observe(node.parentElement);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg, key]);
  return layout;
}
const parentLeft = (node: Element) =>
  (node.parentElement?.getBoundingClientRect().left ?? 0) +
  (node.parentElement?.clientLeft ?? 0);
const parentTop = (node: Element) =>
  (node.parentElement?.getBoundingClientRect().top ?? 0) +
  (node.parentElement?.clientTop ?? 0);

function MediaCard({
  item,
  boardId,
  interactive,
  selected,
  offset,
}: {
  item: Item;
  boardId: string;
  interactive: boolean;
  selected: boolean;
  offset?: { x: number; y: number };
}) {
  const [loaded, setLoaded] = useState(false),
    [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const player = useRef<HTMLMediaElement | null>(null);
  const mode = item.playerMode || "window",
    video = item.type === "video";
  const path = `/boards/${encodeURIComponent(boardId)}/media`;
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  useEffect(() => {
    setLoaded(false);
    setModal(false);
    setError("");
    setBusy(false);
    controller.current?.abort();
  }, [boardId, item.assetId]);
  useEffect(() => {
    if (!loaded) return;
    const refresh = setInterval(() => {
      void api(
        `${path}/session`,
        "POST",
        {},
        { signal: AbortSignal.timeout(15000) },
      ).catch(() => {
        player.current?.pause();
        setError(uiText("Medienzugang abgelaufen. Bitte erneut laden."));
        setLoaded(false);
      });
    }, 30 * 60000);
    return () => clearInterval(refresh);
  }, [loaded, path]);
  async function activate(expand = false) {
    if (busy) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    try {
      await api(
        `${path}/session`,
        "POST",
        {},
        { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]) },
      );
      if (abort.signal.aborted) return;
      setLoaded(true);
      setModal(expand || mode === "modal");
    } catch {
      if (!abort.signal.aborted)
        setError(uiText("Medienzugang nicht verfügbar. Bitte erneut laden."));
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }
  const src = `/api${path}/${encodeURIComponent(item.assetId!)}`;
  const failure = () =>
    setError(
      uiText("Wiedergabe nicht möglich. Der Browser unterstützt das Format möglicherweise nicht, oder der Zugriff ist abgelaufen."),
    );
  const controls = (large: boolean) =>
    video && large ? (
      <video
        key={src}
        ref={(node) => {
          player.current = node;
        }}
        src={src}
        controls
        playsInline
        preload="metadata"
        aria-label={item.text || "Video"}
        onError={failure}
      />
    ) : (
      <audio
        key={src}
        ref={(node) => {
          player.current = node;
        }}
        src={src}
        controls
        preload="metadata"
        aria-label={item.text || uiText("Audio")}
        onError={failure}
      />
    );
  const stop = (event: { stopPropagation: () => void }) =>
    event.stopPropagation();
  const content = (large: boolean) => (
    <>
      {large && !video && (
        <Music2 className="media-art" size={64} aria-hidden="true" />
      )}
      {loaded && !error ? (
        controls(large)
      ) : (
        <button
          className="media-load"
          disabled={busy || !interactive}
          onClick={() => void activate(large && mode === "modal")}
        >
          <Play size={24} />
          {busy ? uiText("Wird geladen …") : uiText("Player laden")}
        </button>
      )}
      {!!error && (
        <div className="media-error" role="alert">
          <p>{error}</p>
          <button disabled={!interactive} onClick={() => void activate(modal)}>
            <RotateCw size={16} /> {uiText("Erneut laden")}
          </button>{" "}
          <a href={src + "?download=1"} download={item.text}>
            {uiText("Herunterladen")}
          </a>
        </div>
      )}
    </>
  );
  return (
    <div
      className={`board-media media-${mode}${selected ? " selected" : ""}`}
      data-media-player="true"
      style={{
        left: item.x - (offset?.x ?? 0),
        top: item.y - (offset?.y ?? 0),
        width: item.width,
        height: item.height,
      }}
    >
      {/* Heading and card body pass pointer events to the canvas (select/drag). */}
      <div className="media-heading">
        {video ? <Film size={18} /> : <Music2 size={18} />}
        <span title={item.text}>
          {item.text || (video ? "Video" : uiText("Audio"))}
        </span>
      </div>
      <div
        className={"media-controls" + (interactive ? " active" : "")}
        onPointerDown={stop}
        onPointerUp={stop}
        onPointerMove={stop}
        onClick={stop}
        onDoubleClick={stop}
        onKeyDown={stop}
        onKeyUp={stop}
        onWheel={stop}
        onCopy={stop}
        onCut={stop}
        onPaste={stop}
      >
        {mode === "modal" ? (
          <button
            disabled={busy || !interactive}
            onClick={() => void activate(true)}
          >
            <Play size={20} /> {busy ? uiText("Wird geladen …") : uiText("Player öffnen")}
          </button>
        ) : (
          !modal && content(mode === "window")
        )}
        {mode === "modal" && !modal && error && (
          <p className="media-error" role="alert">
            {error}
          </p>
        )}
        {mode !== "modal" && (
          <button
            className="media-expand"
            title={uiText("Großen Player öffnen")}
            aria-label={uiText("Großen Player öffnen")}
            disabled={busy || !interactive}
            onClick={() => {
              player.current?.pause();
              void activate(true);
            }}
          >
            <Maximize2 size={16} />
          </button>
        )}
      </div>
      {modal &&
        createPortal(
          <div
            data-media-player="true"
            className="media-modal"
            onPointerDown={stop}
            onPointerUp={stop}
            onClick={stop}
            onDoubleClick={stop}
            onKeyDown={stop}
            onKeyUp={stop}
            onCopy={stop}
            onCut={stop}
            onPaste={stop}
          >
            <Dialog
              title={item.text || "Mediaplayer"}
              busy={false}
              onClose={() => {
                player.current?.pause();
                setModal(false);
              }}
            >
              {content(true)}
              <p className="hint">{uiText("Die Wiedergabe läuft nur bei dir.")}</p>
            </Dialog>
          </div>,
          document.body,
        )}
    </div>
  );
}
