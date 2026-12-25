import { z } from "zod";
import { strokeSchema, strokePaint } from "./stroke-style.mjs";

export const connectionStyleDefaults = {
  strokeWidth: 2.5,
  strokeStyle: "solid",
  startMarker: "auto",
  endMarker: "auto",
};
const marker = z.enum(["auto", "none", "arrow", "circle", "diamond"]);
export const connectionStyleSchema = z
  .object({
    ...strokeSchema.shape,
    startMarker: marker.optional(),
    endMarker: marker.optional(),
  })
  .strict();
export function canStyleConnection(item) {
  return item.type === "line" || item.type === "arrow";
}
export function connectionStyle(item) {
  return Object.fromEntries(
    Object.entries(connectionStyleDefaults).map(([key, value]) => [
      key,
      item[key] ?? value,
    ]),
  );
}
export function connectionPaint(item) {
  const style = connectionStyle(item);
  return {
    ...style,
    dash: strokePaint(item).dash,
    start:
      style.startMarker === "auto"
        ? item.startBinding
          ? "circle"
          : "none"
        : style.startMarker,
    end:
      style.endMarker === "auto"
        ? item.type === "arrow"
          ? "arrow"
          : "none"
        : style.endMarker,
  };
}
// Fixed board-unit symbols keep even thick strokes within the export padding.
export const markerShapes = {
  arrow: { path: "M-20,-7.5 L-20,7.5 L2.5,0 Z", fill: "stroke" },
  circle: { path: "M4,0 A4,4 0 1,0 -4,0 A4,4 0 1,0 4,0 Z", fill: "white" },
  diamond: { path: "M0,0 L-10,-6 L-20,0 L-10,6 Z", fill: "white" },
};
