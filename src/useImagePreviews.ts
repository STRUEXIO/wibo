import { uiText } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { loadBlob } from "./api";
import { requestWithDeadline } from "./save-status";
import { imagePreviewQueue, imagePreviewSize } from "./image-preview-queue";
import type { BoardFile } from "./file-library";

/** Dialog-local, bounded thumbnails; guest authorization stays in request headers. */
export function useImagePreviews(
  boardId: string,
  files: BoardFile[],
  revision = 0,
) {
  const key = JSON.stringify(
    files
      .map(({ id, width, height }) => ({ id, width, height }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
  const [state, setState] = useState<{
    key: string;
    urls: Record<string, string | null>;
  }>({ key: "", urls: {} });
  const scope = boardId + ":" + revision + key;
  useEffect(() => {
    const controller = new AbortController(),
      urls: string[] = [];
    setState({ key: scope, urls: {} });
    void imagePreviewQueue<Pick<BoardFile, "id" | "width" | "height">, Blob>(
      JSON.parse(key),
      {
        signal: controller.signal,
        load: async ({ id, width, height }, signal) => {
          const size = imagePreviewSize(width, height);
          const blob = await requestWithDeadline(
            (s) =>
              loadBlob(
                `/boards/${encodeURIComponent(boardId)}/images/${encodeURIComponent(id)}`,
                s,
              ),
            signal,
          );
          if (signal.aborted) throw new Error(uiText("Abgebrochen"));
          // Resize during decoding to avoid holding full-sized board images for a tiny preview.
          const bitmap = await createImageBitmap(blob, {
            resizeWidth: size.width,
            resizeHeight: size.height,
            resizeQuality: "low",
          });
          try {
            if (signal.aborted) throw new Error(uiText("Abgebrochen"));
            const scale = Math.min(1, 160 / bitmap.height),
              canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const context = canvas.getContext("2d");
            if (!context) throw new Error(uiText("Vorschau nicht verfügbar"));
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            return await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob(
                (value) =>
                  value
                    ? resolve(value)
                    : reject(new Error(uiText("Vorschau nicht verfügbar"))),
                "image/webp",
                0.7,
              ),
            );
          } finally {
            bitmap.close();
          }
        },
        result: ({ id }, blob) => {
          const url = blob ? URL.createObjectURL(blob) : null;
          if (url) urls.push(url);
          setState((previous) => ({
            key: scope,
            urls: { ...previous.urls, [id]: url },
          }));
        },
      },
    );
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [boardId, key, scope]);
  return state.key === scope ? state.urls : {};
}
