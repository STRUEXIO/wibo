import { uiText } from "../shared/i18n.mjs";
export function imagePreviewSize(width: number | null, height: number | null) {
  if (
    !width ||
    !height ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096
  )
    throw new Error(uiText("Ungültige Bildabmessungen."));
  const scale = Math.min(1, 160 / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A few bounded decodes at a time; failures do not block the remaining previews. */
export async function imagePreviewQueue<T, R>(
  entries: T[],
  options: {
    signal: AbortSignal;
    load: (entry: T, signal: AbortSignal) => Promise<R>;
    result: (entry: T, value: R | undefined) => void;
    concurrency?: 1 | 2 | 3;
  },
) {
  let next = 0;
  await Promise.all(
    Array.from(
      { length: Math.min(options.concurrency ?? 3, entries.length) },
      async () => {
        while (!options.signal.aborted && next < entries.length) {
          const entry = entries[next++];
          let value: R | undefined;
          try {
            value = await options.load(entry, options.signal);
          } catch {
            /* Show a placeholder for this image. */
          }
          if (!options.signal.aborted) options.result(entry, value);
        }
      },
    ),
  );
}
