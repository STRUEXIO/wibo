import { update, type Item } from "./model.ts";
import { endpoints, isConnector, makeStroke } from "./geometry.ts";
import { appendFrameOrders } from "./frame-order.ts";
import { textStyleDefaults } from "../shared/text-style.mjs";
import { connectionStyleDefaults } from "../shared/connection-style.mjs";
import { defaultStrokeWidth } from "../shared/stroke-style.mjs";
import { visualBox } from "../shared/rotation.mjs";
export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
const fields = [
  "richText",
  "rotation",
  "type",
  "x",
  "y",
  "width",
  "height",
  "text",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "textAlign",
  "verticalAlign",
  "textColor",
  "color",
  "isDeleted",
  "index",
  "groupPath",
  "lock",
  "z",
  "points",
  "startBinding",
  "endBinding",
  "stroke",
  "strokeWidth",
  "strokeStyle",
  "fillStyle",
  "startMarker",
  "endMarker",
  "routing",
  "assetId",
  "playerMode",
  "crop",
  "link",
  "frameOrder",
  "frameMinutes",
  "frameDescription",
  "kanbanColumns",
  "timeline",
  "tableCells",
  "tableHeader",
  "tableColumnWidths",
  "tableCellColors",
  "mindmapRoot",
  "mindmapParent",
  "mindmapSide",
  "mindmapEdge",
  "mindmapCollapsed",
] as const;
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const value = (item: Item, key: (typeof fields)[number]) =>
  item[key] ??
  (key === "strokeWidth"
    ? defaultStrokeWidth(item)
    : key === "fillStyle"
      ? "solid"
      : undefined) ??
  textStyleDefaults[key as keyof typeof textStyleDefaults] ??
  connectionStyleDefaults[key as keyof typeof connectionStyleDefaults] ??
  (key === "groupPath"
    ? []
    : key === "lock"
      ? "none"
      : key === "z"
        ? 0
        : undefined);
export function editable(item: Item) {
  return !item.lock || item.lock === "none";
}
export function movable(item: Item) {
  return item.lock !== "all";
}
export function expandGroups(items: Item[], ids: string[]) {
  const roots = new Set(
    items
      .filter((i) => ids.includes(i.id))
      .map((i) => i.groupPath?.[0])
      .filter(Boolean),
  );
  return items.filter(
    (i) =>
      !i.isDeleted &&
      (ids.includes(i.id) || (i.groupPath?.[0] && roots.has(i.groupPath[0]))),
  );
}
export function group(items: Item[]) {
  const id = crypto.randomUUID();
  return items.map((i) =>
    update(i, { groupPath: [id, ...(i.groupPath ?? [])] }),
  );
}
export function ungroup(items: Item[]) {
  return items
    .filter((i) => i.groupPath?.length)
    .map((i) => update(i, { groupPath: i.groupPath!.slice(1) }));
}
export function allowedChange(before: Item, after: Item) {
  const changed = fields.filter(
    (k) => !equal(value(before, k), value(after, k)),
  );
  return (
    editable(before) ||
    changed.every((k) => k === "lock") ||
    (before.lock === "position" && changed.every((k) => k === "x" || k === "y"))
  );
}
type Change = { before: Item; after: Item };
export function bounds(items: Box[]): Box {
  items = items.map(visualBox);
  const x = Math.min(...items.map((i) => i.x)),
    y = Math.min(...items.map((i) => i.y));
  return {
    x,
    y,
    width: Math.max(...items.map((i) => i.x + i.width)) - x,
    height: Math.max(...items.map((i) => i.y + i.height)) - y,
  };
}
export function selectionBox(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
export function inBox(item: Item, box: Box) {
  item = { ...item, ...visualBox(item) };
  return (
    !item.isDeleted &&
    item.x <= box.x + box.width &&
    item.x + item.width >= box.x &&
    item.y <= box.y + box.height &&
    item.y + item.height >= box.y
  );
}
export function align(
  items: Item[],
  direction: "left" | "center" | "top" | "middle",
): Item[] {
  if (items.length < 2) return [];
  const box = bounds(items);
  return items.map((i) =>
    update(
      i,
      direction === "left"
        ? { x: box.x }
        : direction === "center"
          ? { x: box.x + (box.width - i.width) / 2 }
          : direction === "top"
            ? { y: box.y }
            : { y: box.y + (box.height - i.height) / 2 },
    ),
  );
}
/** Copies keep their mindmap structure; a copied branch becomes its own map. */
export function remapMindmap(
  item: Item,
  ids: Map<string, string>,
): Partial<Item> {
  if (item.mindmapEdge)
    return item.startBinding &&
      item.endBinding &&
      ids.has(item.startBinding.id) &&
      ids.has(item.endBinding.id)
      ? {}
      : { mindmapEdge: undefined };
  if (!item.mindmapParent) return {};
  return ids.has(item.mindmapParent)
    ? { mindmapParent: ids.get(item.mindmapParent) }
    : { mindmapParent: undefined, mindmapSide: undefined, mindmapRoot: true };
}
export function duplicate(items: Item[], scene: Item[] = items): Item[] {
  const ids = new Map(items.map((i) => [i.id, crypto.randomUUID()]));
  return appendFrameOrders(
    items.map((item, n) => ({
      ...item,
      id: ids.get(item.id)!,
      x: item.x + 30,
      y: item.y + 30,
      version: 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      index: Date.now().toString() + n.toString().padStart(6, "0"),
      ...remapMindmap(item, ids),
      ...(isConnector(item)
        ? (() => {
            const points = endpoints(item, scene).map((p) => ({
              x: p.x + 30,
              y: p.y + 30,
            }));
            const copy = makeStroke(
              item.type as "arrow" | "line",
              points,
              [],
              item.stroke,
            );
            return {
              x: copy.x,
              y: copy.y,
              width: copy.width,
              height: copy.height,
              points: copy.points,
              startBinding:
                item.startBinding && ids.has(item.startBinding.id)
                  ? { ...item.startBinding, id: ids.get(item.startBinding.id)! }
                  : null,
              endBinding:
                item.endBinding && ids.has(item.endBinding.id)
                  ? { ...item.endBinding, id: ids.get(item.endBinding.id)! }
                  : null,
            };
          })()
        : {}),
    })),
    items,
    scene,
  );
}
/** History stores local commands, never whole scenes. Remote unrelated fields survive undo. */
export class EditorHistory {
  undoStack: Change[][] = [];
  redoStack: Change[][] = [];
  record(before: Item[], after: Item[]) {
    const map = new Map(before.map((i) => [i.id, i]));
    const command = after
      .map((item) => ({
        before: map.get(item.id) ?? { ...item, isDeleted: true },
        after: item,
      }))
      .filter((c) =>
        fields.some((k) => !equal(value(c.before, k), value(c.after, k))),
      );
    if (command.length) {
      this.undoStack.push(command);
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
    }
  }
  step(items: Item[], redo = false) {
    const from = redo ? this.redoStack : this.undoStack,
      to = redo ? this.undoStack : this.redoStack,
      command = from.pop();
    if (!command) return { items: [], conflicts: 0 };
    const map = new Map(items.map((i) => [i.id, i])),
      result: Item[] = [],
      inverse: Change[] = [];
    let conflicts = 0;
    for (const change of command) {
      const current = map.get(change.after.id);
      if (!current) {
        conflicts++;
        continue;
      }
      const patch: Partial<Item> = {};
      // Undo creation/deletion only if nobody changed this object in the meantime.
      if (
        change.before.isDeleted !== change.after.isDeleted &&
        fields.some((k) => !equal(value(current, k), value(change.after, k)))
      ) {
        conflicts++;
        continue;
      }
      if (current.isDeleted !== change.after.isDeleted) {
        conflicts++;
        continue;
      }
      // Type and shape-only paint form one change. Raw optional values matter:
      // default paint on a text/sticky object would fail scene validation.
      const typeKeys = [
        "type",
        "strokeWidth",
        "strokeStyle",
        "fillStyle",
      ] as const;
      const typeChanged = change.before.type !== change.after.type;
      if (typeChanged) {
        if (typeKeys.some((key) => !equal(current[key], change.after[key]))) {
          conflicts++;
          continue;
        }
        for (const key of typeKeys)
          Object.assign(patch, { [key]: change.before[key] });
      }
      const textChanged =
        change.before.text !== change.after.text ||
        !equal(change.before.richText, change.after.richText);
      if (textChanged) {
        if (
          current.text !== change.after.text ||
          !equal(current.richText, change.after.richText)
        )
          conflicts++;
        else
          Object.assign(patch, {
            text: change.before.text,
            richText: change.before.richText,
          });
      }
      for (const key of fields) {
        if (textChanged && (key === "text" || key === "richText")) continue;
        if (typeChanged && (typeKeys as readonly string[]).includes(key))
          continue;
        if (equal(value(change.before, key), value(change.after, key)))
          continue;
        if (equal(value(current, key), value(change.after, key)))
          Object.assign(patch, { [key]: value(change.before, key) });
        else conflicts++;
      }
      if (Object.keys(patch).length) {
        const next = update(current, patch);
        if (!allowedChange(current, next)) {
          conflicts++;
          continue;
        }
        result.push(next);
        inverse.push({ before: current, after: next });
      }
    }
    if (inverse.length) to.push(inverse);
    return { items: result, conflicts };
  }
}
