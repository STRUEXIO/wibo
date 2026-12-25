import type { CSSProperties } from "react";
import type { TextRun } from "../shared/rich-text.mjs";
export function runCss(run: TextRun): CSSProperties {
  return {
    fontWeight: run.bold === undefined ? undefined : run.bold ? 700 : 400,
    fontStyle:
      run.italic === undefined ? undefined : run.italic ? "italic" : "normal",
    textDecoration: run.underline ? "underline" : undefined,
    color: run.color,
  };
}
export function writeRuns(node: HTMLElement, runs: TextRun[]) {
  node.replaceChildren(
    ...runs.map((run) => {
      const span = document.createElement("span");
      Object.assign(span.style, runCss(run));
      span.append(document.createTextNode(run.text));
      return span;
    }),
  );
}
