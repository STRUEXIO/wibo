import { uiText } from "../shared/i18n.mjs";
import { newItem, update, type Item } from "./model.ts";
import { makeStroke } from "./geometry.ts";

export const MINDMAP_GAP_X = 72;
export const MINDMAP_GAP_Y = 18;
const nodeTypes = new Set<Item["type"]>([
  "rectangle",
  "box",
  "ellipse",
  "diamond",
  "text",
]);
export const canBeMindmapNode = (item: Item) => nodeTypes.has(item.type);
export const isMindmapNode = (item: Item) =>
  !item.isDeleted && (!!item.mindmapRoot || !!item.mindmapParent);
const palette = ["#c8eadb", "#fff0ab", "#d9ccff", "#ffd6c2", "#cfe3ff"];

type Index = {
  byId: Map<string, Item>;
  children: Map<string, Item[]>;
};
function index(scene: Item[]): Index {
  const byId = new Map<string, Item>();
  const children = new Map<string, Item[]>();
  for (const item of scene) if (!item.isDeleted) byId.set(item.id, item);
  for (const item of byId.values())
    if (item.mindmapParent && byId.has(item.mindmapParent)) {
      const list = children.get(item.mindmapParent) ?? [];
      list.push(item);
      children.set(item.mindmapParent, list);
    }
  // Order by top edge: resizing a topic never reorders its siblings.
  for (const list of children.values())
    list.sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  return { byId, children };
}

/** The root of a node's tree (undefined for detached or cyclic nodes). */
export function mindmapRoot(scene: Item[], id: string, idx = index(scene)) {
  const seen = new Set<string>();
  let node = idx.byId.get(id);
  while (node && !node.mindmapRoot) {
    if (seen.has(node.id) || !node.mindmapParent) return undefined;
    seen.add(node.id);
    node = idx.byId.get(node.mindmapParent);
  }
  return node;
}
/** Node and all descendants. */
export function subtree(scene: Item[], id: string, idx = index(scene)) {
  const result: Item[] = [];
  const stack = [id];
  const seen = new Set<string>();
  while (stack.length) {
    const next = stack.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    const node = idx.byId.get(next);
    if (!node) continue;
    result.push(node);
    for (const child of idx.children.get(next) ?? []) stack.push(child.id);
  }
  return result;
}
/** Lines that connect two nodes of the given set. */
function edgesOf(scene: Item[], ids: Set<string>) {
  return scene.filter(
    (i) =>
      !i.isDeleted &&
      (i.type === "line" || i.type === "arrow") &&
      ((i.startBinding && ids.has(i.startBinding.id)) ||
        (i.endBinding && ids.has(i.endBinding.id))) &&
      i.mindmapEdge,
  );
}

/**
 * Two-sided tree layout: first-level topics on their side of the root,
 * every subtree vertically centered on its parent. Returns moved nodes.
 */
export function layoutMindmap(root: Item, scene: Item[]): Item[] {
  const idx = index(scene);
  const changes: Item[] = [];
  const height = new Map<string, number>();
  // Collapsed topics hide their branch: it takes no room and is not moved.
  const visibleKids = (node: Item) =>
    node.mindmapCollapsed ? [] : (idx.children.get(node.id) ?? []);
  const measure = (node: Item): number => {
    const kids = visibleKids(node);
    const total = kids.reduce(
      (sum, kid, i) => sum + measure(kid) + (i ? MINDMAP_GAP_Y : 0),
      0,
    );
    const h = Math.max(node.height, total);
    height.set(node.id, h);
    return h;
  };
  const place = (
    node: Item,
    side: "left" | "right",
    parentEdge: number,
    centerY: number,
  ) => {
    const x =
      side === "right"
        ? parentEdge + MINDMAP_GAP_X
        : parentEdge - MINDMAP_GAP_X - node.width;
    const y = Math.round(centerY - node.height / 2);
    let current = node;
    if (node.x !== Math.round(x) || node.y !== y || node.mindmapSide !== side) {
      current = update(node, { x: Math.round(x), y, mindmapSide: side });
      changes.push(current);
    }
    layoutChildren(current, side);
  };
  const layoutChildren = (node: Item, side: "left" | "right") => {
    const kids = visibleKids(node);
    if (!kids.length) return;
    const total =
      kids.reduce((sum, kid) => sum + height.get(kid.id)!, 0) +
      MINDMAP_GAP_Y * (kids.length - 1);
    let top = node.y + node.height / 2 - total / 2;
    const edge = side === "right" ? node.x + node.width : node.x;
    for (const kid of kids) {
      const h = height.get(kid.id)!;
      place(kid, side, edge, top + h / 2);
      top += h + MINDMAP_GAP_Y;
    }
  };
  const first = visibleKids(root);
  for (const node of first) measure(node);
  for (const side of ["right", "left"] as const) {
    const kids = first.filter((k) => (k.mindmapSide ?? "right") === side);
    const total =
      kids.reduce((sum, kid) => sum + height.get(kid.id)!, 0) +
      MINDMAP_GAP_Y * Math.max(0, kids.length - 1);
    let top = root.y + root.height / 2 - total / 2;
    const edge = side === "right" ? root.x + root.width : root.x;
    for (const kid of kids) {
      const h = height.get(kid.id)!;
      place(kid, side, edge, top + h / 2);
      top += h + MINDMAP_GAP_Y;
    }
  }
  return changes;
}

function edge(parent: Item, child: Item, side: "left" | "right"): Item {
  const start = {
    x: side === "right" ? parent.x + parent.width : parent.x,
    y: parent.y + parent.height / 2,
  };
  const end = {
    x: side === "right" ? child.x : child.x + child.width,
    y: child.y + child.height / 2,
  };
  return {
    ...makeStroke("line", [start, end], []),
    startBinding: { id: parent.id, side },
    endBinding: { id: child.id, side: side === "right" ? "left" : "right" },
    routing: "orthogonal",
    stroke: "#7a9a8d",
    mindmapEdge: true,
    z: Math.min(parent.z ?? 0, child.z ?? 0) - 1,
  };
}

/** A new mindmap: one central topic at a board point. */
export function newMindmap(point: { x: number; y: number }): Item {
  return {
    ...newItem("ellipse", Math.round(point.x - 110), Math.round(point.y - 50)),
    width: 220,
    height: 100,
    text: uiText("Zentrales Thema"),
    color: "#2f7a64",
    textColor: "#ffffff",
    fontWeight: 700,
    textAlign: "center",
    verticalAlign: "middle",
    mindmapRoot: true,
  };
}

/**
 * Add a topic below `parentId` (child) — or next to `siblingOf` (sibling).
 * Returns the new node, its connecting line and the re-laid-out tree.
 */
export function addTopic(
  scene: Item[],
  target: Item,
  mode: "child" | "sibling",
): { node: Item; changes: Item[] } {
  // Adding below a collapsed topic opens it first.
  const opened: Item[] = [];
  if (mode === "child" && target.mindmapCollapsed) {
    const open = update(target, { mindmapCollapsed: undefined });
    opened.push(open);
    scene = scene.map((i) => (i.id === open.id ? open : i));
    target = open;
  }
  const idx = index(scene);
  const parent =
    mode === "child"
      ? target
      : target.mindmapParent
        ? idx.byId.get(target.mindmapParent)
        : undefined;
  if (!parent || !isMindmapNode(parent))
    throw new Error(
      mode === "sibling"
        ? uiText("Das zentrale Thema hat keine Nachbarthemen. Bitte ein Unterthema anlegen.")
        : uiText("Bitte ein Thema der Mindmap auswählen."),
    );
  const root = mindmapRoot(scene, parent.id, idx);
  if (!root) throw new Error(uiText("Dieses Thema gehört zu keiner Mindmap mehr."));
  const kids = idx.children.get(parent.id) ?? [];
  if (kids.length >= 50) throw new Error(uiText("Höchstens 50 Unterthemen je Thema."));
  if (subtree(scene, root.id, idx).length >= 500)
    throw new Error(uiText("Eine Mindmap hat höchstens 500 Themen."));
  let side: "left" | "right";
  if (parent.mindmapRoot) {
    // Balance first-level topics between both sides; siblings stay on theirs.
    if (mode === "sibling") side = target.mindmapSide ?? "right";
    else {
      const count = (s: string) =>
        kids.filter((k) => (k.mindmapSide ?? "right") === s).length;
      side = count("left") < count("right") ? "left" : "right";
    }
  } else side = parent.mindmapSide ?? "right";
  const depth = (() => {
    let d = 0,
      n: Item | undefined = parent;
    while (n && !n.mindmapRoot && d < 100) {
      d++;
      n = n.mindmapParent ? idx.byId.get(n.mindmapParent) : undefined;
    }
    return d;
  })();
  const branch = parent.mindmapRoot
    ? palette[kids.length % palette.length]
    : parent.color;
  // Below the last sibling (or right after the target) so order is kept.
  const after =
    mode === "sibling"
      ? target
      : kids.filter((k) => k.mindmapSide === side).at(-1);
  const node: Item = {
    ...newItem(
      "box",
      parent.x,
      after ? after.y + 0.5 : parent.y + parent.height,
    ),
    width: depth === 0 ? 180 : 160,
    height: depth === 0 ? 64 : 56,
    text: depth === 0 ? uiText("Thema") : uiText("Unterthema"),
    color: branch,
    textAlign: "center",
    verticalAlign: "middle",
    mindmapParent: parent.id,
    mindmapSide: side,
    z: Math.max(parent.z ?? 0, ...kids.map((k) => k.z ?? 0)) + 1,
  };
  const draft = [...scene, node];
  const moved = layoutMindmap(root, draft);
  const placed = moved.find((i) => i.id === node.id);
  const finalNode = placed ? { ...node, x: placed.x, y: placed.y } : node;
  const laidOut = moved.filter((i) => i.id !== node.id);
  const parentNow = laidOut.find((i) => i.id === parent.id) ?? parent;
  return {
    node: finalNode,
    changes: [
      ...opened.filter((o) => !laidOut.some((i) => i.id === o.id)),
      finalNode,
      edge(parentNow, finalNode, side),
      ...laidOut,
    ],
  };
}

/**
 * Keep mindmaps consistent for a local change: deleting a topic deletes
 * its subtree and lines; added, resized or moved topics re-layout their tree.
 */
export function arrangeMindmaps(scene: Item[], proposed: Item[]): Item[] {
  const before = new Map(scene.map((i) => [i.id, i]));
  if (
    !proposed.some(
      (i) =>
        i.mindmapRoot ||
        i.mindmapParent ||
        before.get(i.id)?.mindmapRoot ||
        before.get(i.id)?.mindmapParent,
    )
  )
    return proposed;
  const result = new Map(proposed.map((i) => [i.id, i]));
  const merged = () => {
    const map = new Map(before);
    for (const [id, item] of result) map.set(id, item);
    return [...map.values()];
  };
  // Cascade deletions to descendants and their lines.
  const deleted = proposed.filter(
    (i) => i.isDeleted && before.get(i.id) && !before.get(i.id)!.isDeleted,
  );
  if (deleted.length) {
    const idx = index(scene);
    const gone = new Set<string>();
    for (const item of deleted)
      for (const node of subtree(scene, item.id, idx)) gone.add(node.id);
    for (const id of gone)
      if (!result.has(id) || !result.get(id)!.isDeleted)
        result.set(id, update(idx.byId.get(id)!, { isDeleted: true }));
    for (const line of edgesOf(scene, gone))
      if (!result.has(line.id))
        result.set(line.id, update(line, { isDeleted: true }));
  }
  // Re-layout every touched tree.
  const now = merged();
  const idx = index(now);
  const roots = new Set<string>();
  for (const item of proposed) {
    const old = before.get(item.id);
    const geometryChanged =
      !old ||
      old.x !== item.x ||
      old.y !== item.y ||
      old.width !== item.width ||
      old.height !== item.height ||
      old.isDeleted !== item.isDeleted ||
      !!old.mindmapCollapsed !== !!item.mindmapCollapsed;
    if (!geometryChanged) continue;
    for (const id of [item.id, item.mindmapParent, old?.mindmapParent]) {
      if (!id) continue;
      const root = mindmapRoot(now, id, idx);
      if (root) roots.add(root.id);
    }
  }
  // First-level topics dropped on the other side of the root switch sides.
  for (const item of proposed) {
    const old = before.get(item.id);
    const parent = item.mindmapParent && idx.byId.get(item.mindmapParent);
    if (!old || item.isDeleted || !parent || !parent.mindmapRoot) continue;
    if (old.x === item.x) continue;
    const side = dropSide(parent, result.get(item.id)!);
    if (side !== (item.mindmapSide ?? "right")) {
      const moved = { ...result.get(item.id)!, mindmapSide: side };
      result.set(item.id, moved);
    }
  }
  for (const id of roots) {
    const root = idx.byId.get(id)!;
    for (const change of layoutMindmap(root, merged())) {
      const base = result.get(change.id);
      result.set(
        change.id,
        base
          ? {
              ...base,
              x: change.x,
              y: change.y,
              mindmapSide: change.mindmapSide,
            }
          : change,
      );
    }
  }
  // Lines attach to the side each topic now sits on.
  if (roots.size) {
    const final = merged();
    const fidx = index(final);
    const inTrees = new Set<string>();
    for (const id of roots)
      for (const node of subtree(final, id, fidx)) inTrees.add(node.id);
    for (const line of edgesOf(final, inTrees)) {
      const child = line.endBinding && fidx.byId.get(line.endBinding.id);
      if (!child || line.isDeleted) continue;
      const side = child.mindmapSide ?? "right";
      const start = side,
        end = side === "right" ? "left" : "right";
      if (line.startBinding?.side !== start || line.endBinding?.side !== end)
        result.set(
          line.id,
          update(result.get(line.id) ?? line, {
            startBinding: { ...line.startBinding!, side: start },
            endBinding: { ...line.endBinding!, side: end },
          }),
        );
    }
  }
  return [...result.values()];
}

/** Descendants that move along when topics are dragged. */
export function withMindmapSubtrees(scene: Item[], items: Item[]) {
  const ids = new Set(items.map((i) => i.id));
  const idx = index(scene);
  const extra: Item[] = [];
  for (const item of items)
    if (isMindmapNode(item))
      for (const node of subtree(scene, item.id, idx))
        if (!ids.has(node.id)) {
          ids.add(node.id);
          extra.push(node);
        }
  return extra.length ? [...items, ...extra] : items;
}

/**
 * After dragging a topic: first-level topics switch side by where they were
 * dropped relative to the root, siblings reorder by height. The root keeps
 * its new place and takes the tree along.
 */
export function dropSide(root: Item, node: Item): "left" | "right" {
  return node.x + node.width / 2 < root.x + root.width / 2 ? "left" : "right";
}

/** Topics and lines inside collapsed branches (not drawn, not selectable). */
export function hiddenMindmapIds(scene: Item[]): Set<string> {
  const hidden = new Set<string>();
  if (!scene.some((i) => i.mindmapCollapsed && !i.isDeleted)) return hidden;
  const idx = index(scene);
  for (const node of idx.byId.values())
    if (node.mindmapCollapsed)
      for (const child of subtree(scene, node.id, idx))
        if (child.id !== node.id) hidden.add(child.id);
  for (const line of edgesOf(scene, hidden))
    if (line.endBinding && hidden.has(line.endBinding.id)) hidden.add(line.id);
  return hidden;
}
/** Number of hidden topics below a collapsed topic. */
export function collapsedCount(scene: Item[], id: string) {
  return subtree(scene, id).length - 1;
}

/** Indented outline (two spaces per level) of a topic and its branch. */
export function mindmapOutline(scene: Item[], id: string) {
  const idx = index(scene);
  const lines: string[] = [];
  const walk = (node: Item, depth: number) => {
    if (depth > 50) return;
    lines.push(
      "  ".repeat(depth) + (node.text.replace(/\s*\n\s*/g, " ").trim() || "…"),
    );
    const kids = [...(idx.children.get(node.id) ?? [])].sort(
      (a, b) =>
        (a.mindmapSide === "left" ? 1 : 0) -
          (b.mindmapSide === "left" ? 1 : 0) || a.y - b.y,
    );
    for (const kid of kids) walk(kid, depth + 1);
  };
  const start = idx.byId.get(id);
  if (start) walk(start, 0);
  return lines.join("\n");
}

/**
 * Build a mindmap from an indented outline (spaces, tabs, "-", "*", "•" or
 * "1." markers). The first line is the central topic.
 */
export function mindmapFromOutline(
  text: string,
  point: { x: number; y: number },
): Item[] {
  const rows = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const indent = line.match(/^[ \t]*/)![0].replace(/\t/g, "  ").length;
      const label = line
        .trim()
        .replace(/^([-*•+]|\d+[.)])\s+/, "")
        .trim();
      return { indent, label };
    })
    .filter((row) => row.label);
  if (!rows.length) throw new Error(uiText("Bitte mindestens eine Zeile eingeben."));
  if (rows.length > 500) throw new Error(uiText("Höchstens 500 Themen je Mindmap."));
  if (rows.some((row) => row.label.length > 5000))
    throw new Error(uiText("Eine Zeile ist zu lang (höchstens 5.000 Zeichen)."));
  const root = { ...newMindmap(point), text: rows[0].label };
  let scene: Item[] = [root];
  const stack: { indent: number; id: string }[] = [{ indent: -1, id: root.id }];
  for (const row of rows.slice(1)) {
    while (stack.length > 1 && stack.at(-1)!.indent >= row.indent) stack.pop();
    const parent = scene.find((i) => i.id === stack.at(-1)!.id)!;
    const { node, changes } = addTopic(scene, parent, "child");
    const named = { ...node, text: row.label };
    const map = new Map(scene.map((i) => [i.id, i]));
    for (const change of changes)
      map.set(change.id, change.id === node.id ? named : change);
    scene = [...map.values()];
    stack.push({ indent: row.indent, id: node.id });
  }
  return scene;
}
