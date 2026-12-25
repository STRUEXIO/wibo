import { uiText } from "../shared/i18n.mjs";
import { reconcileText, type TextRun } from "../shared/rich-text.mjs";
export type Item = {
  richText?: TextRun[];
  rotation?: number;
  id: string;
  type:
    | "rectangle"
    | "ellipse"
    | "text"
    | "arrow"
    | "box"
    | "diamond"
    | "pen"
    | "line"
    | "frame"
    | "image"
    | "audio"
    | "video"
    | "table";
  assetId?: string;
  playerMode?: "bar" | "window" | "modal";
  crop?: { x: number; y: number; width: number; height: number };
  link?: string;
  points?: { x: number; y: number }[];
  startBinding?: {
    id: string;
    side: "top" | "right" | "bottom" | "left";
  } | null;
  endBinding?: { id: string; side: "top" | "right" | "bottom" | "left" } | null;
  stroke?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed" | "dotted";
  fillStyle?: "solid" | "none";
  startMarker?: "auto" | "none" | "arrow" | "circle" | "diamond";
  endMarker?: "auto" | "none" | "arrow" | "circle" | "diamond";
  routing?: "straight" | "orthogonal";
  frameOrder?: number;
  frameMinutes?: number;
  frameDescription?: string;
  tableCells?: string[][];
  tableHeader?: boolean;
  tableColumnWidths?: number[];
  tableCellColors?: string[][];
  mindmapRoot?: true;
  mindmapParent?: string;
  mindmapSide?: "left" | "right";
  mindmapEdge?: true;
  mindmapCollapsed?: true;
  kanbanColumns?: { id: string; title: string; limit?: number }[];
  timeline?: {
    start: string;
    unit: "day" | "week" | "month";
    count: number;
  };
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize?: number;
  fontWeight?: 400 | 700;
  fontStyle?: "normal" | "italic";
  textAlign?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  textColor?: string;
  color: string;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  index: string;
  z?: number;
  groupPath?: string[];
  lock?: "none" | "all" | "position";
};
export type Scene = { elements: Item[]; files: Record<string, never> };
export const emptyScene: Scene = { elements: [], files: {} };
export function merge(a: Scene, b: Scene): Scene {
  const map = new Map(a.elements.map((e) => [e.id, e]));
  for (const e of b.elements) {
    const old = map.get(e.id);
    if (
      !old ||
      e.version > old.version ||
      (e.version === old.version && e.versionNonce < old.versionNonce)
    )
      map.set(e.id, e);
  }
  return {
    elements: [...map.values()].sort(
      (a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index),
    ),
    files: {},
  };
}
export function update(item: Item, patch: Partial<Item>): Item {
  return {
    ...item,
    ...(item.richText !== undefined &&
    patch.text !== undefined &&
    !("richText" in patch)
      ? { richText: reconcileText(item, patch.text) }
      : {}),
    ...patch,
    version: item.version + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
  };
}
export function newItem(
  type: Item["type"],
  x: number,
  y: number,
  color = "#fff0ab",
): Item {
  return {
    id: crypto.randomUUID(),
    type,
    x,
    y,
    width: type === "frame" ? 640 : type === "text" ? 240 : 200,
    height:
      type === "frame"
        ? 400
        : type === "arrow"
          ? 100
          : type === "text"
            ? 80
            : 160,
    text:
      type === "rectangle"
        ? uiText("Deine Idee")
        : type === "text"
          ? uiText("Text eingeben")
          : type === "frame"
            ? uiText("Rahmen")
            : "",
    color,
    version: 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    isDeleted: false,
    index: Date.now().toString() + Math.random().toString().slice(2),
  };
}
