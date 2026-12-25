import type { TextRun } from "../shared/rich-text.mjs";
import { textRuns, normalizeRuns } from "../shared/rich-text.mjs";
import type { Item } from "./model.ts";
import { textFormat } from "./text-format.ts";
type Measure = (
  text: string,
  size: number,
  weight: number,
  italic: boolean,
) => number;

/** Wrap styled tokens without losing their marks; split oversized words by code point. */
export function richLines(
  item: Item,
  width: number,
  maxLines: number,
  measure: Measure,
): TextRun[][] {
  const base = textFormat(item),
    lines: TextRun[][] = [];
  let line: TextRun[] = [];
  const size = (runs: TextRun[]) =>
    normalizeRuns(runs).reduce(
      (sum, r) =>
        sum +
        measure(
          r.text,
          base.fontSize,
          r.bold === undefined ? base.fontWeight : r.bold ? 700 : 400,
          r.italic ?? base.fontStyle === "italic",
        ),
      0,
    );
  const finish = () => {
    lines.push(normalizeRuns(line));
    line = [];
  };
  for (const run of textRuns(item)) {
    for (const token of run.text
      .replace(/\r\n?/g, "\n")
      .split(/(\n|[^\S\n]+)/)
      .filter(Boolean)) {
      if (token === "\n") {
        finish();
        if (lines.length >= maxLines) return lines;
        continue;
      }
      if (line.length && size([...line, { ...run, text: token }]) > width)
        finish();
      if (lines.length >= maxLines) return lines;
      if (!line.length && /^\s+$/.test(token)) continue;
      for (const char of token) {
        const next = { ...run, text: char };
        if (line.length && size([...line, next]) > width) finish();
        if (lines.length >= maxLines) return lines;
        line.push(next);
      }
    }
  }
  if (lines.length < maxLines) finish();
  return lines;
}
