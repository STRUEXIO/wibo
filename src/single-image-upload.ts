import { uiText } from "../shared/i18n.mjs";
import { confirmedImage, validateImageBatch } from "./image-import.ts";
import { uploadFailure } from "./file-upload.ts";
import { requestWithDeadline } from "./save-status.ts";

export async function singleImageUpload<
  T extends { name: string; size: number; type?: string },
>(
  file: T,
  options: {
    signal: AbortSignal;
    canUpload: () => boolean;
    read: (file: T, signal: AbortSignal) => Promise<string>;
    send: (file: T, data: string, signal: AbortSignal) => Promise<unknown>;
    timeoutMs?: number;
  },
) {
  let sent = false;
  try {
    validateImageBatch([file]);
    const asset = await requestWithDeadline(
      async (signal) => {
        if (!options.canUpload())
          throw new Error(uiText("Die Rechte zum Bildimport fehlen."));
        const data = await options.read(file, signal);
        signal.throwIfAborted();
        if (!options.canUpload())
          throw new Error(uiText("Die Rechte zum Bildimport haben sich geändert."));
        sent = true;
        return confirmedImage(await options.send(file, data, signal));
      },
      options.signal,
      options.timeoutMs ?? 60000,
    );
    return { state: "saved" as const, asset };
  } catch (error) {
    return uploadFailure(error, sent);
  }
}

/** A closing board or deadline also stops FileReader, before any POST is started. */
export function readImageData(
  file: Blob,
  signal: AbortSignal,
  createReader = () => new FileReader(),
) {
  return new Promise<string>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const reader = createReader();
    const cleanup = () => {
      signal.removeEventListener("abort", cancel);
      reader.onload = reader.onerror = reader.onabort = null;
    };
    const cancel = () => {
      cleanup();
      if (reader.readyState === 1) reader.abort();
      reject(signal.reason);
    };
    reader.onload = () => {
      const result = reader.result;
      cleanup();
      if (
        typeof result !== "string" ||
        !result.startsWith("data:") ||
        !result.includes(",")
      )
        reject(new Error(uiText("Datei konnte nicht gelesen werden.")));
      else resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = reader.onabort = () => {
      cleanup();
      reject(new Error(uiText("Datei konnte nicht gelesen werden.")));
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      reader.readAsDataURL(file);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}
