import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { guestToken } from "./api";
import { boardImages, type BoardImageLease } from "./board-image-pool";
import type { Item } from "./model";
import { imageViewport } from "../shared/image-crop.mjs";
type BoardImageProps = {
  item: Item;
  boardId: string;
  imageBasePath?: string;
  allowRetry?: boolean;
  zoom?: number;
  loadWhenVisible?: boolean;
};

export function BoardImage(props: BoardImageProps) {
  // A changed source starts with its own visibility and retry lifecycle.
  const sourceKey = JSON.stringify([
    props.boardId,
    props.imageBasePath,
    props.item.assetId,
  ]);
  return <DeferredBoardImage key={sourceKey} {...props} />;
}

function DeferredBoardImage({
  loadWhenVisible = true,
  ...props
}: BoardImageProps) {
  const [activated, setActivated] = useState(loadWhenVisible);
  useEffect(() => {
    if (loadWhenVisible) setActivated(true);
  }, [loadWhenVisible]);
  // Keep activated sources mounted during panning: no reloads, lost retry state or URL churn.
  return activated ? (
    <LoadedBoardImage {...props} />
  ) : (
    <rect
      width={props.item.width}
      height={props.item.height}
      fill="var(--surface-soft)"
      pointerEvents="all"
    />
  );
}

function LoadedBoardImage({
  item,
  boardId,
  imageBasePath,
  allowRetry = false,
  zoom = 1,
}: BoardImageProps) {
  const source = `${imageBasePath || `/api/boards/${encodeURIComponent(boardId)}/images`}/${encodeURIComponent(item.assetId!)}`;
  const [attempt, setAttempt] = useState(0);
  const lastRetry = useRef("");
  const previousLease = useRef<
    { source: string; generation: number } | undefined
  >(undefined);
  const activeLease = useRef<
    { source: string; attempt: number; lease: BoardImageLease } | undefined
  >(undefined);
  const [state, setState] = useState<{
    source: string;
    attempt: number;
    src: string;
    status: "loading" | "loaded" | "failed";
  }>({ source, attempt, src: "", status: "loading" });
  const current =
    state.source === source && state.attempt === attempt
      ? state
      : { src: "", status: "loading" };
  const src = current.src,
    failed = current.status === "failed",
    ready = current.status === "loaded";
  useEffect(() => {
    let live = true;
    const lease = boardImages.acquire(source, {
      token: guestToken,
      refreshFrom:
        attempt > 0 && previousLease.current?.source === source
          ? previousLease.current.generation
          : undefined,
    });
    previousLease.current = { source, generation: lease.generation };
    activeLease.current = { source, attempt, lease };
    setState({ source, attempt, src: "", status: "loading" });
    void (async () => {
      try {
        const objectUrl = await lease.result;
        if (!live) return;
        setState({ source, attempt, src: objectUrl, status: "loading" });
      } catch {
        if (live) {
          setState({ source, attempt, src: "", status: "failed" });
        }
      }
    })();
    return () => {
      live = false;
      if (activeLease.current?.lease === lease) activeLease.current = undefined;
      lease.release();
    };
  }, [source, attempt]);
  function decoded(status: "loaded" | "failed") {
    if (
      status === "failed" &&
      activeLease.current?.source === source &&
      activeLease.current.attempt === attempt
    )
      activeLease.current.lease.invalidate();
    setState((previous) =>
      previous.source === source &&
      previous.attempt === attempt &&
      previous.src === src &&
      previous.status === "loading"
        ? { ...previous, status }
        : previous,
    );
  }
  function retry() {
    const key = `${attempt}:${source}`;
    if (!allowRetry || !failed || lastRetry.current === key) return;
    lastRetry.current = key;
    setAttempt((previous) => previous + 1);
  }
  const viewport = imageViewport(item);
  const compactRetry = allowRetry && zoom < 0.75;
  const retryScale = 1 / Math.max(0.05, zoom);
  const placeholderWidth = compactRetry
    ? Math.max(item.width, 44 * retryScale)
    : item.width;
  const placeholderHeight = compactRetry
    ? Math.max(item.height, 44 * retryScale)
    : item.height;
  return (
    <>
      <rect
        width={item.width}
        height={item.height}
        fill={ready ? "transparent" : "var(--surface-soft)"}
        pointerEvents="all"
      />
      {src && !failed && (
        <svg
          width={item.width}
          height={item.height}
          viewBox={viewport.viewBox}
          overflow="hidden"
          aria-label={item.text || uiText("Bild")}
        >
          <image
            key={src}
            href={src}
            width={viewport.width}
            height={viewport.height}
            preserveAspectRatio="xMidYMid meet"
            aria-label={item.text || uiText("Bild")}
            onLoad={() => decoded("loaded")}
            onError={() => decoded("failed")}
          />
        </svg>
      )}
      {!ready && (
        <foreignObject
          x={(item.width - placeholderWidth) / 2}
          y={(item.height - placeholderHeight) / 2}
          width={placeholderWidth}
          height={placeholderHeight}
          pointerEvents="none"
        >
          <div
            className={
              "image-placeholder" +
              (compactRetry ? " image-placeholder-compact" : "")
            }
          >
            {!compactRetry && (
              <span>
                {failed ? uiText("Bild nicht verfügbar.") : uiText("Bild wird geladen …")}
              </span>
            )}
            {allowRetry && (failed || attempt > 0) && (
              <div
                className="image-retry-control"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onPointerCancel={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
                onKeyUp={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={!failed}
                  aria-label={uiText("Bild erneut laden: {0}", item.text || uiText("Bild"))}
                  title={failed ? uiText("Bild erneut laden") : uiText("Bild wird geladen …")}
                  style={
                    compactRetry
                      ? {
                          width: 44 * retryScale,
                          height: 44 * retryScale,
                          minWidth: 0,
                          minHeight: 0,
                          padding: 0,
                        }
                      : undefined
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    (
                      event.currentTarget.closest(
                        "[data-item]",
                      ) as SVGElement | null
                    )?.focus();
                    retry();
                  }}
                >
                  <RefreshCw size={compactRetry ? 20 * retryScale : 16} />
                  {!compactRetry && (failed ? uiText("Erneut laden") : uiText("Lädt …"))}
                </button>
              </div>
            )}
          </div>
        </foreignObject>
      )}
    </>
  );
}
