import type { Item } from "./model.ts";
import type { Box, Point } from "./editor.ts";
import { isConnector } from "./geometry.ts";

export type SnapTarget = Box & { id: string };
export type SnapGuide = {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
};

/** Lines and strokes are intentionally not alignment references. Moving frame
 * contents must be excluded too, otherwise a selection can snap to itself. */
export function snapTargets(
  scene: Item[],
  movingIds: Set<string>,
): SnapTarget[] {
  return scene.filter(
    (i) =>
      !i.isDeleted &&
      !movingIds.has(i.id) &&
      !isConnector(i) &&
      i.type !== "pen",
  );
}

/** All distances are measured in screen pixels, independently of board zoom. */
export function snapMove(
  original: Box,
  targets: SnapTarget[],
  delta: Point,
  zoom: number,
): { delta: Point; guides: SnapGuide[] } {
  if (!Number.isFinite(zoom) || zoom <= 0) return { delta, guides: [] };
  const box = { ...original, x: original.x + delta.x, y: original.y + delta.y };
  const result = { ...delta };
  const matches: { axis: "x" | "y"; at: number; target: SnapTarget }[] = [];
  for (const axis of ["x", "y"] as const) {
    const size = axis === "x" ? "width" : "height";
    const cross = axis === "x" ? "y" : "x";
    const crossSize = axis === "x" ? "height" : "width";
    let best:
      { correction: number; at: number; target: SnapTarget } | undefined;
    for (const target of targets) {
      const gap = Math.max(
        0,
        target[cross] - box[cross] - box[crossSize],
        box[cross] - target[cross] - target[crossSize],
      );
      if (gap * zoom > 240) continue;
      for (const edge of [0, 0.5, 1]) {
        const at = target[axis] + target[size] * edge;
        for (const ownEdge of [0, 0.5, 1]) {
          const correction = at - box[axis] - box[size] * ownEdge;
          if (Math.abs(correction) * zoom > 6) continue;
          if (
            !best ||
            Math.abs(correction) < Math.abs(best.correction) ||
            (Math.abs(correction) === Math.abs(best.correction) &&
              (at < best.at || (at === best.at && target.id < best.target.id)))
          )
            best = { correction, at, target };
        }
      }
    }
    if (best) {
      result[axis] += best.correction;
      matches.push({ axis, at: best.at, target: best.target });
    }
  }
  const moved = {
    ...original,
    x: original.x + result.x,
    y: original.y + result.y,
  };
  return {
    delta: result,
    guides: matches.map(({ axis, at, target }) => {
      const cross = axis === "x" ? "y" : "x";
      const size = axis === "x" ? "height" : "width";
      return {
        axis,
        at,
        from: Math.min(moved[cross], target[cross]) - 8 / zoom,
        to:
          Math.max(moved[cross] + moved[size], target[cross] + target[size]) +
          8 / zoom,
      };
    }),
  };
}
