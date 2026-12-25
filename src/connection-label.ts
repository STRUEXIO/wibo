import { uiLocale } from "../shared/i18n.mjs";
import type { Item } from "./model.ts";
type Point = { x: number; y: number };
export const labelFont = '"Segoe UI", Arial, sans-serif';
export const labelSize = 16;
const segmenter = new Intl.Segmenter(uiLocale(), { granularity: "grapheme" });
const chars = (text: string) =>
  [...segmenter.segment(text)].map((part) => part.segment);
export function labelTextWidth(text: string) {
  return chars(text).reduce(
    (width, char) =>
      width +
      labelSize *
        (/[\p{Extended_Pictographic}\u2e80-\uffff]/u.test(char)
          ? 1
          : /[MW@%]/.test(char)
            ? 0.9
            : /[ilI.,!:;'|]/.test(char)
              ? 0.3
              : /\s/.test(char)
                ? 0.32
                : 0.56),
    0,
  );
}
function labelLines(text: string) {
  const lines: string[] = [];
  outer: for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      if (line && labelTextWidth(line + " " + word) <= 224) {
        line += " " + word;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
        if (lines.length > 3) break outer;
      }
      for (const char of chars(word)) {
        if (line && labelTextWidth(line + char) > 224) {
          lines.push(line);
          line = "";
          if (lines.length > 3) break outer;
        }
        line += char;
      }
    }
    lines.push(line);
    if (lines.length > 3) break;
  }
  const truncated = lines.length > 3;
  const visible = lines.slice(0, 3);
  if (truncated) {
    const last = chars(visible[2].trimEnd());
    while (last.length && labelTextWidth(last.join("") + "…") > 224) last.pop();
    visible[2] = last.join("") + "…";
  }
  return { lines: visible, truncated };
}
export function pathMidpoint(path: Point[]): Point {
  if (!path.length) return { x: 0, y: 0 };
  const lengths = path
    .slice(1)
    .map((point, n) => Math.hypot(point.x - path[n].x, point.y - path[n].y));
  let remaining = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let n = 0; n < lengths.length; n++) {
    if (lengths[n] && remaining <= lengths[n]) {
      const t = remaining / lengths[n];
      return {
        x: path[n].x + (path[n + 1].x - path[n].x) * t,
        y: path[n].y + (path[n + 1].y - path[n].y) * t,
      };
    }
    remaining -= lengths[n];
  }
  return { ...path[0] };
}
export function connectionLabel(item: Pick<Item, "text">, path: Point[]) {
  const text = item.text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .trim();
  if (!text || !path.length) return undefined;
  const content = labelLines(text),
    center = pathMidpoint(path);
  const widths = content.lines.map(labelTextWidth);
  const width = Math.max(44, ...widths.map((value) => value + 20));
  const height = content.lines.length * 20 + 16;
  return {
    ...content,
    widths,
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
    center,
  };
}
