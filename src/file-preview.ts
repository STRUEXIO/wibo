import { uiText } from "../shared/i18n.mjs";
import type { BoardFile } from "./file-library.ts";

export function previewKind(file: Pick<BoardFile, "name" | "media_type">) {
  if (file.media_type === "image/webp") return "image";
  if (/\.pdf$/i.test(file.name)) return "pdf";
  if (/\.(txt|md|csv|tsv|json|log|yaml|yml)$/i.test(file.name)) return "text";
  return null;
}
export const previewByteLimit = 100_000;
export const previewLineLimit = 1000;
export function pdfTextPreview(
  items: Array<{ str?: string; hasEOL?: boolean }>,
) {
  let text = "";
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const remaining = previewByteLimit - text.length;
    if (remaining <= 0) break;
    text += (item.str + (item.hasEOL ? "\n" : " ")).slice(0, remaining);
  }
  return text;
}
export function decodeTextPreview(bytes: Uint8Array) {
  const clipped = bytes.length > previewByteLimit;
  const part = bytes.subarray(0, previewByteLimit);
  let text: string;
  try {
    // Streaming discards a partial final UTF-8 code point at the byte boundary.
    text = new TextDecoder("utf-8", { fatal: true }).decode(part, {
      stream: clipped,
    });
  } catch {
    throw new Error(
      uiText("Die Textvorschau unterstützt UTF-8. Bitte die Datei herunterladen."),
    );
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))
    throw new Error(
      uiText("Diese Datei enthält Binärdaten und kann nicht als Text angezeigt werden."),
    );
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return {
    text: lines.slice(0, previewLineLimit).join("\n"),
    truncated: clipped || lines.length > previewLineLimit,
  };
}
