import { uiText } from "../shared/i18n.mjs";
import type { BoardClipboard } from "./clipboard.ts";
import { requestWithDeadline } from "./save-status.ts";
import { singleImageUpload } from "./single-image-upload.ts";

/** Copy each source once. Scene placement is a separate, all-or-nothing editor command. */
export async function transferClipboardImages(
  payload: BoardClipboard,
  destination: string,
  options: {
    origin: string;
    signal: AbortSignal;
    canTransfer: () => boolean;
    copyMedia?: (
      source: string,
      asset: string,
      signal: AbortSignal,
    ) => Promise<{ id: string }>;
    download: (
      sourceBoard: string,
      assetId: string,
      signal: AbortSignal,
    ) => Promise<Blob>;
    read: (blob: Blob, signal: AbortSignal) => Promise<string>;
    upload: (
      name: string,
      data: string,
      signal: AbortSignal,
    ) => Promise<unknown>;
    progress: (completed: number, total: number) => void;
    downloadTimeoutMs?: number;
    uploadTimeoutMs?: number;
  },
) {
  const assets = new Map<string, string>();
  let copied = 0;
  try {
    options.signal.throwIfAborted();
    const images = payload.scene.elements.filter((item) =>
      ["image", "audio", "video"].includes(item.type),
    );
    if (images.length && payload.origin !== options.origin)
      throw new Error(
        uiText("Dateien können derzeit nur zwischen Boards derselben WiBo-Instanz kopiert werden."),
      );
    if (payload.sourceBoard === destination || !images.length)
      return { ok: true as const, assets, copied };
    const unique = new Map<string, (typeof images)[number]>();
    for (const item of images)
      if (!unique.has(item.assetId!)) unique.set(item.assetId!, item);
    const sources = [...unique.values()];
    for (const item of sources) {
      options.signal.throwIfAborted();
      if (!options.canTransfer())
        throw new Error(
          uiText("Zum Kopieren neuer Dateien brauchst du Datei- und Bearbeitungsrechte im Zielboard."),
        );
      options.progress(copied, sources.length);
      if (item.type !== "image") {
        if (!options.copyMedia)
          throw new Error(uiText("Medien können hier noch nicht kopiert werden."));
        const asset = await requestWithDeadline(
          (signal) =>
            options.copyMedia!(payload.sourceBoard, item.assetId!, signal),
          options.signal,
        );
        assets.set(item.assetId!, asset.id);
        copied++;
        options.progress(copied, sources.length);
        continue;
      }
      const blob = await requestWithDeadline(
        (signal) =>
          options.download(payload.sourceBoard, item.assetId!, signal),
        options.signal,
        options.downloadTimeoutMs ?? 20000,
      );
      options.signal.throwIfAborted();
      const file = {
        name: (item.text || uiText("Kopiertes Bild.webp")).slice(0, 180),
        size: blob.size,
        type: "image/webp",
        blob,
      };
      const result = await singleImageUpload(file, {
        signal: options.signal,
        canUpload: options.canTransfer,
        read: (source, signal) => options.read(source.blob, signal),
        send: (source, data, signal) =>
          options.upload(source.name, data, signal),
        timeoutMs: options.uploadTimeoutMs,
      });
      if (result.state !== "saved")
        return { ok: false as const, copied, ...result };
      assets.set(item.assetId!, result.asset.id);
      copied++;
      options.signal.throwIfAborted();
      options.progress(copied, sources.length);
    }
    return { ok: true as const, assets, copied };
  } catch (error) {
    return {
      ok: false as const,
      state: "failed" as const,
      copied,
      message:
        error instanceof Error
          ? error.message
          : uiText("Die Dateien konnten nicht kopiert werden."),
    };
  }
}
