import { uiText } from "../shared/i18n.mjs";
import { newItem, type Item } from "./model.ts";
import { type Point } from "./editor.ts";
import { makeStroke } from "./geometry.ts";
import { resizeBox, resizeCorner, snapResize, type Corner } from "./resize.ts";
import { snapMove, snapTargets, type SnapGuide } from "./snapping.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { smoothPenPoints } from "./freehand.ts";

export const shapeTools = ["box", "diamond", "shape", "frame"];
export const constrainedTools = [...shapeTools, "arrow", "line"];
export type Creation = {
  base: Item;
  start: Point;
  tool: string;
  points: Point[];
};
export type DrawOptions = {
  zoom: number;
  snapping: boolean;
  free: boolean;
  proportional: boolean;
  smooth?: boolean;
};

export function beginCreation(
  tool: string,
  start: Point,
  penStyle?: Pick<Item, "stroke" | "strokeWidth" | "strokeStyle">,
): Creation {
  const type =
    tool === "note" ? "rectangle" : tool === "shape" ? "ellipse" : tool;
  if (
    ![
      "rectangle",
      "text",
      "box",
      "ellipse",
      "diamond",
      "frame",
      "line",
      "arrow",
      "pen",
    ].includes(type)
  )
    throw new Error(uiText("Bitte ein Zeichenwerkzeug auswählen."));
  const base = newItem(type as Item["type"], start.x, start.y);
  if (type === "pen" && penStyle) Object.assign(base, penStyle);
  if (shapeTools.includes(tool))
    base.color = tool === "frame" ? "#ffffff" : "#c8eadb";
  return { base, start: { ...start }, tool, points: [{ ...start }] };
}

/** Keep a line's angle while bounding its extent. Shift constrains to multiples of 45°. */
export function lineEnd(
  start: Point,
  end: Point,
  proportional: boolean,
): Point {
  let dx = end.x - start.x,
    dy = end.y - start.y;
  if (proportional) {
    const angle =
      (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4;
    const length = Math.hypot(dx, dy);
    dx = Math.cos(angle) * length;
    dy = Math.sin(angle) * length;
    if (Math.abs(dx) < 1e-8) dx = 0;
    if (Math.abs(dy) < 1e-8) dy = 0;
  }
  const factor = Math.min(1, 10000 / Math.max(Math.abs(dx), Math.abs(dy)));
  return { x: start.x + dx * factor, y: start.y + dy * factor };
}

/** Shared by pointer preview and release: same identity, geometry, thresholds and modifiers. */
export function creationPreview(
  draft: Creation,
  end: Point,
  scene: Item[],
  options: DrawOptions,
): { item: Item; guides: SnapGuide[] } {
  if (
    ![draft.start.x, draft.start.y, end.x, end.y, options.zoom].every(
      Number.isFinite,
    ) ||
    options.zoom <= 0
  )
    throw new Error(uiText("Die Zeichenposition ist ungültig. Bitte erneut beginnen."));
  const { base, tool } = draft;
  const distance =
    Math.hypot(end.x - draft.start.x, end.y - draft.start.y) * options.zoom;
  const magnetic = options.snapping && !options.free;
  if (tool === "pen" || tool === "arrow" || tool === "line") {
    const points =
      tool === "pen"
        ? options.smooth
          ? smoothPenPoints(draft.points)
          : draft.points
        : [
            draft.start,
            lineEnd(
              draft.start,
              distance > 3
                ? end
                : { x: draft.start.x + 200, y: draft.start.y + 100 },
              options.proportional,
            ),
          ];
    const stroke = makeStroke(
      tool,
      points,
      magnetic && !options.proportional ? scene : [],
      base.stroke,
    );
    return {
      item: {
        ...base,
        x: stroke.x,
        y: stroke.y,
        width: stroke.width,
        height: stroke.height,
        points: stroke.points,
        startBinding: stroke.startBinding,
        endBinding: stroke.endBinding,
        stroke: stroke.stroke,
      },
      guides: [],
    };
  }
  if (!shapeTools.includes(tool)) return { item: base, guides: [] };
  const targets = snapTargets(scene, new Set());
  let start = draft.start,
    guides: SnapGuide[] = [];
  if (magnetic) {
    const snap = snapMove(
      { ...start, width: 0, height: 0 },
      targets,
      { x: 0, y: 0 },
      options.zoom,
    );
    start = { x: start.x + snap.delta.x, y: start.y + snap.delta.y };
    guides = snap.guides;
  }
  if (distance <= 8) {
    const size = options.proportional
      ? Math.max(base.width, base.height)
      : undefined;
    return {
      item: {
        ...base,
        ...start,
        ...(size ? { width: size, height: size } : {}),
      },
      guides,
    };
  }
  const west = end.x < start.x,
    north = end.y < start.y;
  const corner = `${north ? "n" : "s"}${west ? "w" : "e"}` as Corner;
  const minW = tool === "frame" ? 120 : 20,
    minH = options.proportional ? minW : tool === "frame" ? 80 : 20;
  const seed = {
    ...base,
    x: start.x - (west ? minW : 0),
    y: start.y - (north ? minH : 0),
    width: minW,
    height: minH,
  };
  const moving = resizeCorner(seed, corner),
    delta = { x: end.x - moving.x, y: end.y - moving.y };
  const result = magnetic
    ? snapResize(
        seed,
        corner,
        delta,
        targets,
        options.zoom,
        options.proportional,
      )
    : { box: resizeBox(seed, corner, delta, options.proportional), guides: [] };
  return {
    item: { ...base, ...result.box },
    guides: [...guides, ...result.guides],
  };
}

/** Validate before the single history/persistence commit, including deleted-object capacity. */
export function prepareCreatedItem(scene: Item[], item: Item): Item {
  if (scene.length >= 10000)
    throw new Error(
      uiText("Das Board hat sein Limit von 10.000 Elementen erreicht, einschließlich gelöschter Elemente im Verlauf."),
    );
  if (scene.some((i) => i.id === item.id))
    throw new Error(uiText("Das Element existiert bereits. Bitte erneut zeichnen."));
  const visible = scene.filter((i) => !i.isDeleted);
  const z =
    item.type === "frame"
      ? Math.min(0, ...visible.map((i) => i.z ?? 0)) - 1
      : Math.max(0, ...visible.map((i) => i.z ?? 0)) + 1;
  const result = { ...item, z };
  if (!sceneSchema.safeParse({ elements: [result], files: {} }).success)
    throw new Error(
      uiText("Die Zeichnung überschreitet die zulässigen Maße oder Positionen. Bitte näher am Boardinhalt oder kleiner zeichnen."),
    );
  return result;
}
