import { uiText } from "../shared/i18n.mjs";
import { newItem, type Item } from "./model.ts";
import { connectionLabel } from "./connection-label.ts";
import { centerOf, rotatePoint, visualBox } from "../shared/rotation.mjs";
export type Point = { x: number; y: number };
export const labels: Record<Item["type"], string> = {
  get rectangle() { return uiText("Notizzettel"); },
  get ellipse() { return uiText("Ellipse"); },
  get text() { return uiText("Text"); },
  get arrow() { return uiText("Pfeil"); },
  get box() { return uiText("Rechteck"); },
  get diamond() { return uiText("Raute"); },
  get pen() { return uiText("Freihand"); },
  get line() { return uiText("Linie"); },
  get frame() { return uiText("Rahmen"); },
  get image() { return uiText("Bild"); },
  get audio() { return uiText("Audio"); },
  video: "Video",
  get table() { return uiText("Tabelle"); },
};
export const isConnector = (item: Item) =>
  item.type === "arrow" || item.type === "line";
export const canBind = (item: Item) =>
  !item.isDeleted &&
  !isConnector(item) &&
  item.type !== "pen" &&
  item.type !== "frame";
export function anchor(
  item: Item,
  side: NonNullable<Item["startBinding"]>["side"],
): Point {
  return rotatePoint(
    {
      top: { x: item.x + item.width / 2, y: item.y },
      right: { x: item.x + item.width, y: item.y + item.height / 2 },
      bottom: { x: item.x + item.width / 2, y: item.y + item.height },
      left: { x: item.x, y: item.y + item.height / 2 },
    }[side],
    centerOf(item),
    item.rotation || 0,
  );
}
export function findBinding(items: Item[], point: Point): Item["startBinding"] {
  const item = [...items].reverse().find((i) => {
    const p = rotatePoint(point, centerOf(i), -(i.rotation || 0));
    return (
      canBind(i) &&
      p.x >= i.x - 12 &&
      p.x <= i.x + i.width + 12 &&
      p.y >= i.y - 12 &&
      p.y <= i.y + i.height + 12
    );
  });
  if (!item) return null;
  const sides = ["top", "right", "bottom", "left"] as const;
  const side = [...sides].sort((a, b) => {
    const p = anchor(item, a),
      q = anchor(item, b);
    return (
      Math.hypot(p.x - point.x, p.y - point.y) -
      Math.hypot(q.x - point.x, q.y - point.y)
    );
  })[0];
  return { id: item.id, side };
}
export function endpoints(item: Item, items: Item[]): [Point, Point] {
  const points = item.points ?? [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];
  const resolve = (binding: Item["startBinding"], p: Point) => {
    const target =
      binding &&
      items.find(
        (i) => i.id === binding.id && !isConnector(i) && i.type !== "pen",
      );
    return target && binding
      ? anchor(target, binding.side)
      : { x: item.x + p.x * item.width, y: item.y + p.y * item.height };
  };
  return [
    resolve(item.startBinding, points[0]),
    resolve(item.endBinding, points.at(-1)!),
  ];
}
export function makeStroke(
  type: "pen" | "arrow" | "line",
  points: Point[],
  items: Item[],
  stroke = "#34564c",
): Item {
  const x = Math.min(...points.map((p) => p.x)),
    y = Math.min(...points.map((p) => p.y)),
    width = Math.max(1, Math.max(...points.map((p) => p.x)) - x),
    height = Math.max(1, Math.max(...points.map((p) => p.y)) - y);
  return {
    ...newItem(type, x, y),
    width,
    height,
    stroke,
    points: points.map((p) => ({
      x: (p.x - x) / width,
      y: (p.y - y) / height,
    })),
    startBinding: type === "pen" ? null : findBinding(items, points[0]),
    endBinding: type === "pen" ? null : findBinding(items, points.at(-1)!),
  };
}
export function renderBox(item: Item, items: Item[]) {
  if (!isConnector(item)) return item;
  const path = connectorPath(item, items),
    label = connectionLabel(item, path),
    points = label
      ? [
          ...path,
          { x: label.x, y: label.y },
          { x: label.x + label.width, y: label.y + label.height },
        ]
      : path,
    x = Math.min(...points.map((p) => p.x)),
    y = Math.min(...points.map((p) => p.y));
  return {
    ...item,
    x,
    y,
    width: Math.max(1, Math.max(...points.map((p) => p.x)) - x),
    height: Math.max(1, Math.max(...points.map((p) => p.y)) - y),
  };
}

/** Change one endpoint, preserving the other endpoint's binding and current position. */
export function rewireEndpoint(
  item: Item,
  items: Item[],
  end: 0 | 1,
  point: Point,
  snap = true,
): Partial<Item> {
  const points = endpoints(item, items);
  points[end] = point;
  const normalized = makeStroke(item.type as "arrow" | "line", points, []);
  return {
    x: normalized.x,
    y: normalized.y,
    width: normalized.width,
    height: normalized.height,
    points: normalized.points,
    startBinding:
      end === 0 ? (snap ? findBinding(items, point) : null) : item.startBinding,
    endBinding:
      end === 1 ? (snap ? findBinding(items, point) : null) : item.endBinding,
  };
}

const directions = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};
/** Manhattan routing around the two endpoint shapes; unrelated shapes are not obstacles. */
export function connectorPath(item: Item, items: Item[]): Point[] {
  const [a, b] = endpoints(item, items);
  if (item.routing !== "orthogonal") return [a, b];
  const targets = [item.startBinding, item.endBinding].map((binding) =>
    binding
      ? items.find(
          (i) => i.id === binding.id && !isConnector(i) && i.type !== "pen",
        )
      : undefined,
  );
  const lead = (
    p: Point,
    binding: Item["startBinding"],
    target: Item | undefined,
  ) => {
    let d = binding && target ? directions[binding.side] : { x: 0, y: 0 };
    if (target?.rotation) {
      const v = rotatePoint(d, { x: 0, y: 0 }, target.rotation);
      d =
        Math.abs(v.x) > Math.abs(v.y)
          ? { x: Math.sign(v.x), y: 0 }
          : { x: 0, y: Math.sign(v.y) };
      const b = visualBox(target);
      return {
        x: d.x ? (d.x > 0 ? b.x + b.width + 24 : b.x - 24) : p.x,
        y: d.y ? (d.y > 0 ? b.y + b.height + 24 : b.y - 24) : p.y,
      };
    }
    return { x: p.x + d.x * 24, y: p.y + d.y * 24 };
  };
  const start = lead(a, item.startBinding, targets[0]),
    finish = lead(b, item.endBinding, targets[1]);
  const obstacles = targets.filter((i): i is Item => !!i).map(visualBox);
  const xs = [
    ...new Set([
      start.x,
      finish.x,
      (start.x + finish.x) / 2,
      ...obstacles.flatMap((i) => [i.x - 24, i.x + i.width + 24]),
    ]),
  ].sort((a, b) => a - b);
  const ys = [
    ...new Set([
      start.y,
      finish.y,
      (start.y + finish.y) / 2,
      ...obstacles.flatMap((i) => [i.y - 24, i.y + i.height + 24]),
    ]),
  ].sort((a, b) => a - b);
  const clear = (p: Point, q: Point) =>
    !obstacles.some((i) =>
      p.x === q.x
        ? p.x > i.x &&
          p.x < i.x + i.width &&
          Math.max(p.y, q.y) > i.y &&
          Math.min(p.y, q.y) < i.y + i.height
        : p.y > i.y &&
          p.y < i.y + i.height &&
          Math.max(p.x, q.x) > i.x &&
          Math.min(p.x, q.x) < i.x + i.width,
    );
  type Step = {
    x: number;
    y: number;
    axis: number;
    cost: number;
    path: Point[];
  };
  const queue: Step[] = [
    {
      x: xs.indexOf(start.x),
      y: ys.indexOf(start.y),
      axis: a.x === start.x && a.y !== start.y ? 2 : a.x !== start.x ? 1 : 0,
      cost: 0,
      path: [start],
    },
  ];
  const visited = new Set<string>();
  let route: Point[] | undefined;
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const s = queue.shift()!,
      key = `${s.x}:${s.y}:${s.axis}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const p = { x: xs[s.x], y: ys[s.y] };
    if (p.x === finish.x && p.y === finish.y) {
      route = s.path;
      break;
    }
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const x = s.x + dx,
        y = s.y + dy;
      if (x < 0 || x >= xs.length || y < 0 || y >= ys.length) continue;
      const q = { x: xs[x], y: ys[y] },
        axis = dx ? 1 : 2;
      if (!clear(p, q)) continue;
      queue.push({
        x,
        y,
        axis,
        cost:
          s.cost +
          Math.abs(p.x - q.x) +
          Math.abs(p.y - q.y) +
          (s.axis && s.axis !== axis ? 20 : 0),
        path: [...s.path, q],
      });
    }
  }
  // Overlapping targets may make a clear route impossible; keep the connection visible.
  const path = [
    a,
    ...(route ?? [start, { x: finish.x, y: start.y }, finish]),
    b,
  ];
  const compact: Point[] = [];
  for (const p of path) {
    const last = compact.at(-1),
      previous = compact.at(-2);
    if (last && last.x === p.x && last.y === p.y) continue;
    if (
      previous &&
      last &&
      ((previous.x === last.x &&
        last.x === p.x &&
        (last.y - previous.y) * (p.y - last.y) >= 0) ||
        (previous.y === last.y &&
          last.y === p.y &&
          (last.x - previous.x) * (p.x - last.x) >= 0))
    )
      compact.pop();
    compact.push(p);
  }
  return compact.length === 1 ? [compact[0], compact[0]] : compact;
}
