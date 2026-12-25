import { uiText } from "../shared/i18n.mjs";
import { validateImageBatch } from "./image-import.ts";

type ClipboardFile = { name: string; size: number; type?: string };
type ClipboardEntry<T> = {
  kind: string;
  getAsFile: () => T | null;
  webkitGetAsEntry?: () => { isDirectory?: boolean } | null;
};

/** Snapshot file data during the paste event, without reading the clipboard asynchronously. */
export function clipboardImages<T extends ClipboardFile>(
  transfer: {
    files: ArrayLike<T>;
    items?: ArrayLike<ClipboardEntry<T>>;
  } | null,
) {
  if (!transfer) return [];
  const files = Array.from(transfer.files);
  const entries = Array.from(transfer.items ?? []).filter(
    (item) => item.kind === "file",
  );
  if (!files.length && !entries.length) return [];
  try {
    if (entries.some((item) => item.webkitGetAsEntry?.()?.isDirectory))
      throw new Error(uiText("Bitte einzelne Bilder einfügen, keine Ordner."));
    // Some browsers only expose pasted files through items; never concatenate both lists.
    if (!files.length) {
      for (const item of entries) {
        const file = item.getAsFile();
        if (!file)
          throw new Error(
            uiText("Nicht alle Bilder der Zwischenablage konnten gelesen werden."),
          );
        files.push(file);
      }
    }
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? error.message
        : uiText("Die Bilder der Zwischenablage konnten nicht gelesen werden."),
    );
  }
  if (entries.length && entries.length !== files.length)
    throw new Error(
      uiText("Nicht alle Bilder der Zwischenablage konnten gelesen werden. Bitte die Dateien über „Bild einfügen“ auswählen."),
    );
  validateImageBatch(files);
  return files;
}
