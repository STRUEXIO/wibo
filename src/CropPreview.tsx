import { uiText } from "../shared/i18n.mjs";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { BoardImage } from "./BoardImage";
import type { Item } from "./model";
import type { ImageCrop } from "./image-crop";
import { moveCrop, resizeCrop, type CropCorner } from "./crop-controls";

const corners = () => [
  ["nw", uiText("oben links")],
  ["ne", uiText("oben rechts")],
  ["sw", uiText("unten links")],
  ["se", uiText("unten rechts")],
] as const;
type Drag = {
  id: number;
  crop: ImageCrop;
  kind: CropCorner | "move";
  x: number;
  y: number;
  rect: DOMRect;
  target: HTMLElement;
};
export function CropPreview({
  item,
  boardId,
  crop,
  ratio,
  onChange,
  onBusy,
}: {
  item: Item;
  boardId: string;
  crop: ImageCrop;
  ratio?: number;
  onChange: (crop: ImageCrop) => void;
  onBusy: (busy: boolean) => void;
}) {
  const stage = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null),
    drag = useRef<Drag | undefined>(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const callbacks = useRef({ onChange, onBusy });
  callbacks.current = { onChange, onBusy };
  function cancel() {
    const current = drag.current;
    if (!current) return;
    drag.current = undefined;
    callbacks.current.onChange(current.crop);
    callbacks.current.onBusy(false);
    if (current.target.hasPointerCapture(current.id))
      current.target.releasePointerCapture(current.id);
  }
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      cancel();
      const rect = entries[0].contentRect;
      setSize({ width: rect.width, height: rect.height });
    });
    if (stage.current) observer.observe(stage.current);
    const hidden = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
      drag.current = undefined;
    };
  }, []);
  const scale = Math.max(
    0,
    Math.min((size.width - 36) / item.width, (size.height - 36) / item.height),
  );
  function start(event: PointerEvent<HTMLElement>, kind: Drag["kind"]) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      drag.current ||
      !surface.current
    )
      return;
    const rect = surface.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    event.currentTarget.focus();
    drag.current = {
      id: event.pointerId,
      crop: { ...crop },
      kind,
      x: event.clientX,
      y: event.clientY,
      rect,
      target: event.currentTarget,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    onBusy(true);
  }
  function update(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const rect = surface.current?.getBoundingClientRect();
    if (
      !rect ||
      ["x", "y", "width", "height"].some(
        (key) =>
          Math.abs(
            (rect[key as keyof DOMRect] as number) -
              (current.rect[key as keyof DOMRect] as number),
          ) > 0.5,
      )
    ) {
      cancel();
      return;
    }
    event.preventDefault();
    const dx = (event.clientX - current.x) / rect.width,
      dy = (event.clientY - current.y) / rect.height;
    if (current.kind === "move") onChange(moveCrop(current.crop, dx, dy));
    else {
      const left = current.kind.includes("w"),
        top = current.kind.includes("n");
      onChange(
        resizeCrop(
          current.crop,
          current.kind,
          current.crop.x + (left ? 0 : current.crop.width) + dx,
          current.crop.y + (top ? 0 : current.crop.height) + dy,
          item.width,
          item.height,
          ratio,
        ),
      );
    }
  }
  function end(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId) return;
    update(event);
    drag.current = undefined;
    onBusy(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function key(event: KeyboardEvent<HTMLElement>, kind: Drag["kind"]) {
    if (
      drag.current ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 0.1 : 0.01;
    const dx =
        event.key === "ArrowLeft"
          ? -step
          : event.key === "ArrowRight"
            ? step
            : 0,
      dy =
        event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    onChange(
      kind === "move"
        ? moveCrop(crop, dx, dy)
        : resizeCrop(
            crop,
            kind,
            crop.x + (kind.includes("w") ? 0 : crop.width) + dx,
            crop.y + (kind.includes("n") ? 0 : crop.height) + dy,
            item.width,
            item.height,
            ratio,
          ),
    );
  }
  const pointer = {
    onPointerMove: update,
    onPointerUp: end,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  };
  const { x, y, width: w, height: h } = crop;
  return (
    <div
      ref={stage}
      className="image-crop-stage"
      onKeyDownCapture={(event) => {
        if (event.key === "Escape" && drag.current) {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div
        ref={surface}
        className="image-crop-surface"
        style={{ width: item.width * scale, height: item.height * scale }}
      >
        <svg
          viewBox={`0 0 ${item.width} ${item.height}`}
          role="img"
          aria-label={uiText("Vorschau: Abgedunkelte Bildbereiche werden ausgeblendet")}
        >
          <BoardImage item={item} boardId={boardId} />
          <g
            transform={`scale(${item.width} ${item.height})`}
            fill="#000"
            opacity=".55"
            pointerEvents="none"
          >
            <rect width="1" height={y} />
            <rect y={y + h} width="1" height={Math.max(0, 1 - y - h)} />
            <rect y={y} width={x} height={h} />
            <rect x={x + w} y={y} width={Math.max(0, 1 - x - w)} height={h} />
          </g>
        </svg>
        <button
          type="button"
          className="image-crop-move"
          aria-label={uiText("Bildausschnitt verschieben")}
          title={uiText("Ziehen oder Pfeiltasten: Ausschnitt verschieben")}
          style={{
            left: `${x * 100}%`,
            top: `${y * 100}%`,
            width: `${w * 100}%`,
            height: `${h * 100}%`,
          }}
          {...pointer}
          onPointerDown={(e) => start(e, "move")}
          onKeyDown={(e) => key(e, "move")}
        />
        {corners().map(([corner, label]) => (
          <button
            key={corner}
            type="button"
            className={`image-crop-handle ${corner}`}
            aria-label={uiText("Zuschnitt {0}", label)}
            title={uiText("Ziehen oder Pfeiltasten: Ausschnitt ändern")}
            style={{
              left: `${(x + (corner.includes("w") ? 0 : w)) * 100}%`,
              top: `${(y + (corner.includes("n") ? 0 : h)) * 100}%`,
            }}
            {...pointer}
            onPointerDown={(e) => start(e, corner)}
            onKeyDown={(e) => key(e, corner)}
          />
        ))}
      </div>
    </div>
  );
}
