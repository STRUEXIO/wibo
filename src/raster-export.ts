import { uiText } from "../shared/i18n.mjs";
import { rasterSize } from "./export";
import type { Box } from "./editor";

/** Release each canvas before rendering the next page. */
export async function rasterExport(
  svg: string,
  box: Box,
  scale: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const size = rasterSize(box, scale);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error(uiText("Der Browser unterstützt den Bildexport nicht."));
  const raster = svg.replace(
    /^<svg[^>]*>/,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}">`,
  );
  const url = URL.createObjectURL(
    new Blob([raster], { type: "image/svg+xml" }),
  );
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const clean = () => signal.removeEventListener("abort", fail);
      const fail = () => {
        clean();
        image.src = "";
        reject(new Error(uiText("Export abgebrochen oder Zeitlimit erreicht.")));
      };
      signal.addEventListener("abort", fail, { once: true });
      image.onload = () => {
        clean();
        resolve();
      };
      image.onerror = () => {
        clean();
        reject(new Error(uiText("Die Exportgrafik konnte nicht gerendert werden.")));
      };
      image.src = url;
    });
    signal.throwIfAborted();
    context.drawImage(image, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value
            ? resolve(value)
            : reject(new Error(uiText("PNG konnte nicht erstellt werden."))),
        "image/png",
      ),
    );
    signal.throwIfAborted();
    return { blob, ...size };
  } finally {
    image.onload = image.onerror = null;
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 1;
  }
}
