import { uiText } from "../shared/i18n.mjs";
type Bitmap = { width: number; height: number; close: () => void };
type Size = { width: number; height: number };

/** Source dimensions come from the browser decoder, including image orientation. */
export function localPreviewSize(width: number, height: number): Size {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 20_000_000
  )
    throw new Error(uiText("Vorschau nicht verfügbar."));
  const scale = Math.min(1, 160 / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function encodePreview(bitmap: ImageBitmap, size: Size) {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(uiText("Vorschau nicht verfügbar."));
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) =>
        value ? resolve(value) : reject(new Error(uiText("Vorschau nicht verfügbar."))),
      "image/webp",
      0.7,
    ),
  );
}

/** No network calls or source-file URLs. The decoded original is always released. */
export async function localImagePreview<B extends Bitmap = ImageBitmap>(
  file: Blob,
  signal: AbortSignal,
  runtime: {
    decode: (file: Blob) => Promise<B>;
    encode: (bitmap: B, size: Size) => Promise<Blob>;
  } = {
    decode: (file) => createImageBitmap(file) as unknown as Promise<B>,
    encode: (bitmap, size) =>
      encodePreview(bitmap as unknown as ImageBitmap, size),
  },
) {
  if (signal.aborted || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error(uiText("Vorschau nicht verfügbar."));
  const bitmap = await runtime.decode(file);
  try {
    if (signal.aborted) throw new Error(uiText("Abgebrochen"));
    const size = localPreviewSize(bitmap.width, bitmap.height);
    const blob = await runtime.encode(bitmap, size);
    if (signal.aborted) throw new Error(uiText("Abgebrochen"));
    return blob;
  } finally {
    bitmap.close();
  }
}
