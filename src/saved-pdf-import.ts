import { uiText } from "../shared/i18n.mjs";
import type { BoardFile } from "./file-library.ts";
import { fileKind } from "./file-library.ts";
import { requestWithDeadline } from "./save-status.ts";

/** Read an existing PDF; opening the chooser must never create another original. */
export async function openSavedPdf(
  id: string,
  options: {
    signal: AbortSignal;
    canOpen: () => boolean;
    list: (signal: AbortSignal) => Promise<BoardFile[]>;
    load: (id: string, signal: AbortSignal) => Promise<Blob>;
    open: (file: File, originalId: string) => boolean;
    listTimeoutMs?: number;
    fileTimeoutMs?: number;
  },
) {
  const check = () => {
    options.signal.throwIfAborted();
    if (!options.canOpen())
      throw new Error(
        uiText("PDF-Seiten können derzeit nicht eingefügt werden. Bitte Berechtigungen und laufende Bearbeitungen prüfen."),
      );
  };
  check();
  if (!id) throw new Error(uiText("Bitte eine vorhandene PDF-Datei auswählen."));
  const files = await requestWithDeadline(
    options.list,
    options.signal,
    options.listTimeoutMs,
  );
  check();
  if (!Array.isArray(files))
    throw new Error(uiText("Die Dateiliste konnte nicht geprüft werden."));
  const matches = files.filter((file) => file?.id === id);
  if (!matches.length)
    throw new Error(
      uiText("Die PDF-Datei ist nicht mehr vorhanden. Bitte die Dateiliste aktualisieren."),
    );
  const file = matches[0];
  if (
    matches.length !== 1 ||
    typeof file.name !== "string" ||
    fileKind(file) !== "pdf" ||
    !Number.isSafeInteger(Number(file.size)) ||
    Number(file.size) <= 0 ||
    Number(file.size) > 5 * 1024 * 1024
  )
    throw new Error(
      uiText("Bitte eine gültige PDF-Datei mit höchstens 5 MB auswählen."),
    );
  const name = file.name,
    size = Number(file.size);
  const blob = await requestWithDeadline(
    (signal) => options.load(id, signal),
    options.signal,
    options.fileTimeoutMs ?? 60000,
  );
  check();
  if (blob.size !== size)
    throw new Error(
      uiText("Die PDF-Datei wurde nicht vollständig geladen. Bitte die Dateiliste aktualisieren und erneut versuchen."),
    );
  if (!options.open(new File([blob], name, { type: "application/pdf" }), id))
    throw new Error(
      uiText("Die PDF-Seitenauswahl konnte noch nicht geöffnet werden. Bitte die laufende Bearbeitung abschließen und erneut versuchen."),
    );
}
