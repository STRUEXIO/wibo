import { uiText } from "../shared/i18n.mjs";
import type { BoardFile } from "./file-library.ts";
import { requestWithDeadline } from "./save-status.ts";

/** Capture the chosen name; a cancelled or incomplete read must never start a save. */
export async function downloadSingleFile(
  file: Pick<BoardFile, "id" | "name" | "size">,
  options: {
    signal: AbortSignal;
    load: (id: string, signal: AbortSignal) => Promise<Blob>;
    save: (blob: Blob, name: string) => void;
    timeoutMs?: number;
  },
) {
  const { id, name } = file,
    size = Number(file.size);
  options.signal.throwIfAborted();
  if (
    !id ||
    !name ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > 5 * 1024 * 1024
  )
    throw new Error(
      uiText("Die Dateiangaben sind ungültig. Bitte die Dateiliste aktualisieren."),
    );
  const blob = await requestWithDeadline(
    (signal) => options.load(id, signal),
    options.signal,
    options.timeoutMs ?? 60000,
  );
  options.signal.throwIfAborted();
  if (blob.size !== size)
    throw new Error(
      uiText("Die Datei wurde nicht vollständig geladen. Bitte die Dateiliste aktualisieren und erneut versuchen."),
    );
  options.save(blob, name);
}
