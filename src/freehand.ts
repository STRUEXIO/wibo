import { uiText } from "../shared/i18n.mjs";
import { rotatePoint, centerOf, visualBox } from "../shared/rotation.mjs";
import { update, type Item } from "./model.ts";
import { editable, type Point } from "./editor.ts";
import { strokePaint } from "../shared/stroke-style.mjs";

/** Bounded live sampling; compact older samples instead of dropping the tail. */
export function appendPenPoints(
  points: Point[],
  samples: Point[],
  zoom: number,
  finish = false,
): Point[] {
  if (!Number.isFinite(zoom) || zoom <= 0) return points;
  let result = [...points];
  for (const [n, sample] of samples.entries()) {
    if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) continue;
    const last = result.at(-1),
      distance = last
        ? Math.hypot(last.x - sample.x, last.y - sample.y)
        : Infinity;
    if (
      !distance ||
      (distance * zoom < 1.5 && !(finish && n === samples.length - 1))
    )
      continue;
    while (result.length >= 2048)
      result = result.filter(
        (_, index) => index % 2 === 0 || index === result.length - 1,
      );
    result.push({ ...sample });
  }
  return result;
}

/** One bounded averaging pass. Endpoints remain exact; existing strokes stay untouched. */
export function smoothPenPoints(points: Point[]): Point[] {
  return points.map((point, n) =>
    n === 0 || n === points.length - 1
      ? { ...point }
      : {
          x: (points[n - 1].x + 2 * point.x + points[n + 1].x) / 4,
          y: (points[n - 1].y + 2 * point.y + points[n + 1].y) / 4,
        },
  );
}

function pointDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  // Strict crossing; endpoint/collinear/degenerate cases use point distances below.
  if (
    cross(a, b, c) * cross(a, b, d) < 0 &&
    cross(c, d, a) * cross(c, d, b) < 0
  )
    return 0;
  return Math.min(
    pointDistance(a, c, d),
    pointDistance(b, c, d),
    pointDistance(c, a, b),
    pointDistance(d, a, b),
  );
}
export function eraserHits(
  scene: Item[],
  from: Point,
  to: Point,
  zoom: number,
): Item[] {
  if (![from.x, from.y, to.x, to.y, zoom].every(Number.isFinite) || zoom <= 0)
    return [];
  return scene.filter((item) => {
    const radius = 12 / zoom + strokePaint(item).dotRadius;
    if (
      item.isDeleted ||
      item.type !== "pen" ||
      !editable(item) ||
      !item.points?.length
    )
      return false;
    const box = visualBox(item);
    if (
      box.x > Math.max(from.x, to.x) + radius ||
      box.x + box.width < Math.min(from.x, to.x) - radius ||
      box.y > Math.max(from.y, to.y) + radius ||
      box.y + box.height < Math.min(from.y, to.y) - radius
    )
      return false;
    const points = item.points.map((p) =>
      rotatePoint(
        {
          x: item.x + p.x * item.width,
          y: item.y + p.y * item.height,
        },
        centerOf(item),
        item.rotation || 0,
      ),
    );
    return points.length === 1
      ? pointDistance(points[0], from, to) <= radius
      : points
          .slice(1)
          .some((p, n) => segmentDistance(from, to, points[n], p) <= radius);
  });
}
export function erasePenItems(scene: Item[], originals: Item[]): Item[] {
  if (originals.length > 200)
    throw new Error(
      uiText("Bitte höchstens 200 Freihandstriche mit einer Geste radieren."),
    );
  const current = new Map(scene.map((item) => [item.id, item]));
  return [
    ...new Map(originals.map((item) => [item.id, item])).values(),
  ].flatMap((original) => {
    const item = current.get(original.id);
    if (!item || item.isDeleted) return [];
    if (
      item.type !== "pen" ||
      !editable(item) ||
      item.version !== original.version ||
      item.versionNonce !== original.versionNonce
    )
      throw new Error(
        uiText("Ein getroffener Strich wurde inzwischen geändert oder gesperrt. Bitte erneut radieren."),
      );
    return [update(item, { isDeleted: true })];
  });
}
