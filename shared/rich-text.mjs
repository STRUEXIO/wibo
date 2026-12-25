import { z } from "zod";

export const richTextSchema = z
  .array(
    z
      .object({
        text: z.string().min(1).max(5000),
        bold: z.boolean().optional(),
        italic: z.boolean().optional(),
        underline: z.boolean().optional(),
        color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
      })
      .strict(),
  )
  .max(5000)
  .refine((runs) => runs.reduce((n, r) => n + r.text.length, 0) <= 5000);
export const canRichText = (item) =>
  ["text", "rectangle", "box", "ellipse", "diamond"].includes(item.type);
export const plainText = (runs) => runs.map((r) => r.text).join("");
export function normalizeRuns(runs) {
  const result = [];
  for (const run of runs) {
    if (!run.text) continue;
    const { text, ...style } = run;
    const last = result.at(-1);
    if (
      last &&
      ["bold", "italic", "underline", "color"].every(
        (k) => last[k] === style[k],
      )
    )
      last.text += text;
    else result.push({ text, ...style });
  }
  return result;
}
export function textRuns(item) {
  return item.richText && plainText(item.richText) === item.text
    ? item.richText
    : item.text
      ? [{ text: item.text }]
      : [];
}
export function sliceRuns(runs, start, end = Infinity) {
  let at = 0;
  return normalizeRuns(
    runs.flatMap((r) => {
      const a = Math.max(0, start - at),
        b = Math.min(r.text.length, end - at);
      at += r.text.length;
      return b > a ? [{ ...r, text: r.text.slice(a, b) }] : [];
    }),
  );
}
export function styleRange(runs, start, end, patch) {
  return normalizeRuns([
    ...sliceRuns(runs, 0, start),
    ...sliceRuns(runs, start, end).map((r) => ({ ...r, ...patch })),
    ...sliceRuns(runs, end),
  ]);
}
export function insertRuns(runs, start, end, inserted) {
  return normalizeRuns([
    ...sliceRuns(runs, 0, start),
    ...inserted,
    ...sliceRuns(runs, end),
  ]);
}
/** Preserve formatting outside the edited region for plain-text editing tools. */
export function reconcileText(item, text) {
  if (!item.richText || text === item.text) return item.richText;
  let start = 0,
    suffix = 0;
  while (
    start < Math.min(text.length, item.text.length) &&
    text[start] === item.text[start]
  )
    start++;
  while (
    suffix < Math.min(text.length, item.text.length) - start &&
    text[text.length - suffix - 1] === item.text[item.text.length - suffix - 1]
  )
    suffix++;
  const inherit = sliceRuns(textRuns(item), start, start + 1)[0] || {};
  return insertRuns(textRuns(item), start, item.text.length - suffix, [
    { ...inherit, text: text.slice(start, text.length - suffix) },
  ]);
}
/** List markers are plain text so clipboard, search and exports retain them. */
export function listRange(runs, start, end, kind) {
  const text = plainText(runs);
  const first = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const last = text.indexOf("\n", Math.max(start, end - 1));
  const limit = last < 0 ? text.length : last;
  const lines = text.slice(first, limit).split("\n");
  const strip = /^(?:• |\d+\. )/;
  const remove = lines.every((t) =>
    kind === "bullet" ? t.startsWith("• ") : /^\d+\. /.test(t),
  );
  let offset = first,
    result = runs,
    delta = 0;
  lines.forEach((line, n) => {
    const old = line.match(strip)?.[0].length || 0;
    const prefix = remove ? "" : kind === "bullet" ? "• " : `${n + 1}. `;
    result = insertRuns(result, offset + delta, offset + delta + old, [
      { text: prefix },
    ]);
    delta += prefix.length - old;
    offset += line.length + 1;
  });
  return { runs: result, start: first, end: limit + delta };
}
