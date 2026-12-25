import { uiText } from "../shared/i18n.mjs";
import type { ImageAsset } from "./images.ts";
import { confirmedImage } from "./image-import.ts";
import { uploadFailure } from "./file-upload.ts";
import { requestWithDeadline } from "./save-status.ts";
import { placeSavedImages } from "./saved-image-placement.ts";

export type PdfImportSession = {
  originalId?: string;
  assets: Map<number, ImageAsset>;
  uncertain?: string;
  running?: boolean;
};

/** Only acknowledged pages in the current choice, in PDF page order. */
export function confirmedPdfPages(pages: number[], session: PdfImportSession) {
  if (
    pages.length > 10 ||
    new Set(pages).size !== pages.length ||
    pages.some((n) => !Number.isInteger(n) || n < 1 || n > 200)
  )
    throw new Error(uiText("Bitte bis zu zehn verschiedene PDF-Seiten auswählen."));
  return [...pages]
    .sort((a, b) => a - b)
    .filter((page) => session.assets.has(page));
}

/** Explicit recovery reads current files and never resumes an uncertain upload. */
export async function placeConfirmedPdfPages(
  pages: number[],
  session: PdfImportSession,
  options: Parameters<typeof placeSavedImages>[1],
) {
  if (session.running) throw new Error(uiText("Der PDF-Import läuft bereits."));
  const selected = confirmedPdfPages(pages, session);
  if (!selected.length)
    throw new Error(uiText("In dieser Auswahl ist noch keine Seite bestätigt."));
  const ids = selected.map(
    (page) => confirmedImage(session.assets.get(page)).id,
  );
  session.running = true;
  try {
    await placeSavedImages(ids, options);
  } finally {
    session.running = false;
  }
}
export async function importPdfPages(
  pages: number[],
  session: PdfImportSession,
  options: {
    signal: AbortSignal;
    canImport: () => boolean;
    readOriginal: (signal: AbortSignal) => Promise<string>;
    sendOriginal: (data: string, signal: AbortSignal) => Promise<unknown>;
    renderPage: (page: number, signal: AbortSignal) => Promise<string>;
    sendPage: (
      page: number,
      data: string,
      signal: AbortSignal,
    ) => Promise<unknown>;
    place: (assets: ImageAsset[]) => boolean;
    progress: (stage: string) => void;
    timeoutMs?: number;
  },
) {
  if (session.running) throw new Error(uiText("Der PDF-Import läuft bereits."));
  if (session.uncertain) throw new Error(session.uncertain);
  const selected = [...pages];
  if (
    !selected.length ||
    selected.length > 10 ||
    new Set(selected).size !== selected.length ||
    selected.some((n) => !Number.isInteger(n) || n < 1 || n > 200)
  )
    throw new Error(uiText("Bitte 1 bis 10 verschiedene PDF-Seiten auswählen."));
  const check = (signal = options.signal) => {
    signal.throwIfAborted();
    if (!options.canImport())
      throw new Error(
        uiText("Die Rechte zum PDF-Import fehlen oder haben sich geändert."),
      );
  };
  async function transfer<T>(
    label: string,
    read: (signal: AbortSignal) => Promise<string>,
    send: (data: string, signal: AbortSignal) => Promise<unknown>,
    confirm: (value: unknown) => T,
  ) {
    let sent = false;
    options.progress(label);
    try {
      return await requestWithDeadline(
        async (signal) => {
          check(signal);
          const data = await read(signal);
          check(signal);
          sent = true;
          const value = await send(data, signal);
          signal.throwIfAborted();
          return confirm(value);
        },
        options.signal,
        options.timeoutMs ?? 60000,
      );
    } catch (error) {
      if (uploadFailure(error, sent).state === "unknown")
        session.uncertain = uiText("Die Speicherbestätigung {0} ist unklar. Bitte zuerst die Dateien prüfen; dieser Import wird nicht erneut gesendet.", label.startsWith("Original") ? uiText("der Originaldatei") : uiText("für ") + label.split(" wird")[0]);
      throw error;
    }
  }
  session.running = true;
  try {
    check();
    if (!session.originalId)
      session.originalId = await transfer(
        uiText("Originaldatei wird gespeichert …"),
        options.readOriginal,
        options.sendOriginal,
        (value) => {
          const id = (value as { id?: unknown } | null)?.id;
          if (
            typeof id !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              id,
            )
          )
            throw new Error(
              uiText("Die Bestätigung der Originaldatei ist unvollständig."),
            );
          return id;
        },
      );
    for (const [index, page] of selected.entries()) {
      check();
      if (!session.assets.has(page))
        session.assets.set(
          page,
          await transfer(
            uiText("Seite {0} wird vorbereitet ({1}/{2}) …", page, index + 1, selected.length),
            (signal) => options.renderPage(page, signal),
            (data, signal) => options.sendPage(page, data, signal),
            confirmedImage,
          ),
        );
    }
    check();
    if (
      !options.place(
        selected.map((page) => confirmedImage(session.assets.get(page))),
      )
    )
      throw new Error(
        uiText("Platzieren derzeit nicht möglich. Bitte erneut versuchen; vorbereitete Seiten bleiben erhalten."),
      );
  } finally {
    session.running = false;
  }
}
