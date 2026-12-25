import { uiText } from "../shared/i18n.mjs";
import { textBox, textFormat } from "./text-format";
import { exportFont, wrapText } from "./export";
import type { TextHeightMeasure } from "./text-fit";
import { textRuns } from "../shared/rich-text.mjs";
import { writeRuns } from "./rich-text";

/** Native HTML layout plus the SVG export's wrapping, in unscaled board units. */
export function withTextHeightMeasure<T>(
  operation: (measure: TextHeightMeasure) => T,
): T {
  const context = document.createElement("canvas").getContext("2d");
  if (!context)
    throw new Error(uiText("Der Browser unterstützt die Textmessung nicht."));
  const node = document.createElement("div");
  node.className = "note-text";
  node.setAttribute("aria-hidden", "true");
  Object.assign(node.style, {
    position: "fixed",
    left: "-100000px",
    top: "0",
    visibility: "hidden",
    pointerEvents: "none",
    margin: "0",
    padding: "0",
    border: "0",
    height: "auto",
  });
  document.body.append(node);
  try {
    return operation((item) => {
      const style = textFormat(item),
        width = textBox(item).width;
      node.style.width = `${width}px`;
      node.style.fontSize = `${style.fontSize}px`;
      node.style.fontWeight = String(style.fontWeight);
      node.style.fontStyle = style.fontStyle;
      node.style.textAlign = style.textAlign;
      // Keep blank text and trailing empty paragraphs measurable as lines.
      writeRuns(node, [...textRuns(item), { text: "\u200b" }]);
      const htmlHeight = node.getBoundingClientRect().height;
      context.font = `${style.fontStyle === "italic" ? "italic " : ""}${style.fontWeight} ${style.fontSize}px ${exportFont}`;
      const lines = wrapText(
        item.text,
        width,
        5001,
        (value) => context.measureText(value).width,
      );
      return Math.max(
        htmlHeight,
        Math.max(1, lines.length) * style.fontSize * 1.4,
      );
    });
  } finally {
    node.remove();
  }
}
