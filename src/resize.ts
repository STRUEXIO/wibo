import { uiText } from "../shared/i18n.mjs";
import { isMedia } from "../shared/media.mjs";
import { type Item, update } from "./model.ts";
import { type Box, type Point, allowedChange } from "./editor.ts";
import { carryFrameContents } from "./frames.ts";
import { isConnector } from "./geometry.ts";
import { type SnapGuide, type SnapTarget } from "./snapping.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import {
  canRotate,
  normalizeAngle,
  rotatePoint,
  centerOf,
} from "../shared/rotation.mjs";

export const corners = ["nw", "ne", "sw", "se"] as const;
export type Corner = (typeof corners)[number];
export const cornerLabels = {
  get nw() { return uiText("oben links"); },
  get ne() { return uiText("oben rechts"); },
  get sw() { return uiText("unten links"); },
  get se() { return uiText("unten rechts"); },
};
export const boxKeys = ["x", "y", "width", "height"] as const;
export function resizeCorner(
  box: Box & { rotation?: number },
  corner: Corner,
): Point {
  return rotatePoint(
    {
      x: box.x + (corner.endsWith("e") ? box.width : 0),
      y: box.y + (corner.startsWith("s") ? box.height : 0),
    },
    centerOf(box),
    box.rotation || 0,
  );
}
export function resizeBox(
  item: Item,
  corner: Corner,
  delta: Point,
  proportional = false,
): Box {
  if (item.rotation) {
    const local = rotatePoint(delta, { x: 0, y: 0 }, -item.rotation);
    const result = resizeBox(
      { ...item, rotation: undefined },
      corner,
      local,
      proportional,
    );
    const center = rotatePoint(centerOf(result), centerOf(item), item.rotation);
    return {
      ...result,
      x: center.x - result.width / 2,
      y: center.y - result.height / 2,
    };
  }
  const original = {
    x: item.x,
    y: item.y,
    width: item.width,
    height: item.height,
  };
  if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) return original;
  const west = corner.endsWith("w"),
    north = corner.startsWith("n");
  const anchorX = item.x + (west ? item.width : 0),
    anchorY = item.y + (north ? item.height : 0);
  const minW = Math.max(
    west ? anchorX - 1000000 : 1,
    Math.min(
      item.width,
      isMedia(item)
        ? 280
        : item.type === "image"
          ? 1
          : item.type === "frame"
            ? 120
            : 60,
    ),
  );
  const minH = Math.max(
    north ? anchorY - 1000000 : 1,
    Math.min(
      item.height,
      isMedia(item)
        ? item.playerMode === "window"
          ? 180
          : 100
        : item.type === "image"
          ? 1
          : item.type === "frame"
            ? 80
            : 40,
    ),
  );
  const maxW = Math.min(10000, west ? anchorX + 1000000 : 10000),
    maxH = Math.min(10000, north ? anchorY + 1000000 : 10000);
  let width = item.width + delta.x * (west ? -1 : 1),
    height = item.height + delta.y * (north ? -1 : 1);
  if (proportional || item.type === "image") {
    const dw = width / item.width - 1,
      dh = height / item.height - 1;
    const scale = Math.max(
      Math.max(minW / item.width, minH / item.height),
      Math.min(
        Math.min(maxW / item.width, maxH / item.height),
        1 + (Math.abs(dw) > Math.abs(dh) ? dw : dh),
      ),
    );
    width = item.width * scale;
    height = item.height * scale;
  } else {
    width = Math.max(minW, Math.min(maxW, width));
    height = Math.max(minH, Math.min(maxH, height));
  }
  return {
    x: west ? anchorX - width : item.x,
    y: north ? anchorY - height : item.y,
    width,
    height,
  };
}

export function snapResize(
  item: Item,
  corner: Corner,
  delta: Point,
  targets: SnapTarget[],
  zoom: number,
  proportional = false,
): { box: Box; guides: SnapGuide[] } {
  let box = resizeBox(item, corner, delta, proportional);
  if (item.rotation) return { box, guides: [] };
  if (!Number.isFinite(zoom) || zoom <= 0) return { box, guides: [] };
  const point = resizeCorner(box, corner),
    originalPoint = resizeCorner(item, corner);
  const ratio = proportional || item.type === "image";
  const candidates: {
    axis: "x" | "y";
    at: number;
    distance: number;
    target: SnapTarget;
  }[] = [];
  for (const axis of ["x", "y"] as const) {
    const cross = axis === "x" ? "y" : "x",
      size = axis === "x" ? "width" : "height",
      crossSize = axis === "x" ? "height" : "width";
    for (const target of targets) {
      const gap = Math.max(
        0,
        target[cross] - box[cross] - box[crossSize],
        box[cross] - target[cross] - target[crossSize],
      );
      if (gap * zoom > 240) continue;
      for (const fraction of [0, 0.5, 1]) {
        const at = target[axis] + target[size] * fraction,
          distance = Math.abs(at - point[axis]);
        if (distance * zoom <= 6)
          candidates.push({ axis, at, distance, target });
      }
    }
  }
  candidates.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.axis.localeCompare(b.axis) ||
      a.at - b.at ||
      a.target.id.localeCompare(b.target.id),
  );
  const used = new Set<string>();
  for (const candidate of candidates) {
    if (used.has(candidate.axis)) continue;
    const p = resizeCorner(box, corner),
      next = {
        x: p.x - originalPoint.x,
        y: p.y - originalPoint.y,
        [candidate.axis]: candidate.at - originalPoint[candidate.axis],
      };
    if (ratio) {
      const factor =
        candidate.axis === "x"
          ? (next.x * (corner.endsWith("w") ? -1 : 1)) / item.width
          : (next.y * (corner.startsWith("n") ? -1 : 1)) / item.height;
      next.x = item.width * factor * (corner.endsWith("w") ? -1 : 1);
      next.y = item.height * factor * (corner.startsWith("n") ? -1 : 1);
    }
    const proposed = resizeBox(item, corner, next, ratio);
    if (
      Math.abs(resizeCorner(proposed, corner)[candidate.axis] - candidate.at) >
      0.00001
    )
      continue;
    box = proposed;
    used.add(candidate.axis);
    if (ratio) break;
  }
  const finalPoint = resizeCorner(box, corner),
    guides: SnapGuide[] = [];
  for (const axis of ["x", "y"] as const) {
    const match = candidates.find(
      (c) => c.axis === axis && Math.abs(finalPoint[axis] - c.at) < 0.00001,
    );
    if (!match) continue;
    const cross = axis === "x" ? "y" : "x",
      size = axis === "x" ? "height" : "width";
    guides.push({
      axis,
      at: match.at,
      from: Math.min(box[cross], match.target[cross]) - 8 / zoom,
      to:
        Math.max(
          box[cross] + box[size],
          match.target[cross] + match.target[size],
        ) +
        8 / zoom,
    });
  }
  return { box, guides };
}

export function geometryChanges(
  scene: Item[],
  original: Item,
  patch: Partial<Box> & { rotation?: number },
) {
  const current = scene.find((i) => i.id === original.id);
  if (
    !current ||
    current.isDeleted ||
    isConnector(current) ||
    current.type !== original.type
  )
    throw new Error(
      uiText("Das Element ist nicht mehr verfügbar. Bitte die Auswahl erneut öffnen."),
    );
  const keys = Object.keys(patch) as (keyof (Box & { rotation?: number }))[];
  const geometryKeys = [...boxKeys, "rotation"] as const;
  if (
    patch.rotation !== undefined &&
    (!canRotate(current) || !Number.isFinite(patch.rotation))
  )
    throw new Error(uiText("Dieses Element kann nicht gedreht werden."));
  if (!keys.length) return [];
  if (
    keys.some(
      (key) => !geometryKeys.includes(key) || current[key] !== original[key],
    )
  )
    throw new Error(
      uiText("Position oder Größe wurden inzwischen geändert. Bitte den Dialog mit dem aktuellen Stand erneut öffnen."),
    );
  const changed = update(current, {
    ...patch,
    ...(patch.rotation === undefined
      ? {}
      : { rotation: normalizeAngle(patch.rotation) }),
  });
  if (!allowedChange(current, changed))
    throw new Error(
      uiText("Das Element ist gesperrt. „Nur verschieben“ erlaubt ausschließlich Änderungen an X und Y."),
    );
  if (
    current.type === "image" &&
    Math.abs(changed.width / changed.height - current.width / current.height) >
      0.00001
  )
    throw new Error(uiText("Das Seitenverhältnis von Bildern muss erhalten bleiben."));
  const result = carryFrameContents(scene, [changed]);
  if (!sceneSchema.safeParse({ elements: result, files: {} }).success)
    throw new Error(
      uiText("Bitte gültige Maße von 1 bis 10.000 und Positionen zwischen −1.000.000 und 1.000.000 eingeben."),
    );
  return geometryKeys.every((key) => current[key] === changed[key])
    ? []
    : result;
}
