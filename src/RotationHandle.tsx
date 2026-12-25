import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import type { Item } from "./model";
import { centerOf, rotatePoint, normalizeAngle } from "../shared/rotation.mjs";

export function RotationHandle({
  item,
  zoom,
  world,
  onApply,
  onPreview,
}: {
  item: Item;
  zoom: number;
  world: (x: number, y: number) => { x: number; y: number };
  onApply: (original: Item, angle: number) => void;
  onPreview: (item?: Item) => void;
}) {
  const drag = useRef<
    | { original: Item; start: number; angle: number; pointer: number }
    | undefined
  >(undefined);
  const [angle, setAngle] = useState<number>();
  useEffect(
    () => () => {
      onPreview();
    },
    [],
  );
  const current = { ...item, rotation: angle ?? item.rotation };
  const center = centerOf(current),
    p = rotatePoint(
      { x: item.x + item.width / 2, y: item.y - 34 / zoom },
      center,
      current.rotation || 0,
    );
  function cancel() {
    drag.current = undefined;
    setAngle(undefined);
    onPreview();
  }
  return (
    <g
      className="rotation-handle"
      role="button"
      tabIndex={0}
      aria-label={uiText("Drehen: {0} Grad", angle ?? item.rotation ?? 0)}
      transform={`translate(${p.x},${p.y})`}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.button !== 0) return;
        e.currentTarget.focus();
        const at = world(e.clientX, e.clientY);
        drag.current = {
          original: item,
          start: Math.atan2(at.y - center.y, at.x - center.x),
          angle: item.rotation || 0,
          pointer: e.pointerId,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const d = drag.current;
        if (!d || d.pointer !== e.pointerId) return;
        const at = world(e.clientX, e.clientY),
          c = centerOf(d.original);
        let next =
          (d.original.rotation || 0) +
          ((Math.atan2(at.y - c.y, at.x - c.x) - d.start) * 180) / Math.PI;
        if (e.shiftKey) next = Math.round(next / 15) * 15;
        next = normalizeAngle(next);
        d.angle = next;
        setAngle(next);
        onPreview({ ...d.original, rotation: next });
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        const d = drag.current;
        if (!d || d.pointer !== e.pointerId) return;
        cancel();
        onApply(d.original, d.angle);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        cancel();
      }}
      onLostPointerCapture={() => {
        if (drag.current) cancel();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          cancel();
          return;
        }
        if (["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) {
          e.preventDefault();
          onApply(
            item,
            e.key === "Home"
              ? 0
              : (item.rotation || 0) +
                  (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 15 : 1),
          );
        }
      }}
    >
      <title>
        {uiText("Ziehen: drehen · Umschalt: 15°-Schritte · Pfeiltasten: 1°, Umschalt: 15° · Pos1: zurücksetzen")}
      </title>
      <circle r={20 / zoom} fill="transparent" />
      <circle
        r={11 / zoom}
        fill="white"
        stroke="#277260"
        strokeWidth={1.5 / zoom}
      />
      <path
        d={`M ${-5 / zoom} ${2 / zoom} A ${5 / zoom} ${5 / zoom} 0 1 1 ${4 / zoom} ${3 / zoom} M ${-5 / zoom} ${-3 / zoom} V ${2 / zoom} H 0`}
        fill="none"
        stroke="#277260"
        strokeWidth={1.5 / zoom}
      />
    </g>
  );
}
