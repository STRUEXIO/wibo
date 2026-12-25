import { uiText } from "../shared/i18n.mjs";
import sharp from "sharp";
export async function prepareImage(input) {
  const invalid = (message, status = 422) =>
    Object.assign(new Error(message), { status });
  if (input.length > 5 * 1024 * 1024)
    throw invalid(uiText("Maximal 5 MB pro Bild."), 413);
  const raster =
    input
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (input[0] === 255 && input[1] === 216 && input[2] === 255) ||
    (input.toString("ascii", 0, 4) === "RIFF" &&
      input.toString("ascii", 8, 12) === "WEBP");
  if (!raster) throw invalid(uiText("Bitte ein PNG-, JPEG- oder WebP-Bild verwenden."));
  try {
    const image = sharp(input, {
      limitInputPixels: 20_000_000,
      failOn: "warning",
    });
    const metadata = await image.metadata();
    if ((metadata.pages ?? 1) > 1) throw new Error("Animation");
    const result = await image
      .rotate()
      .resize({
        width: 4096,
        height: 4096,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
    if (result.data.length > 5 * 1024 * 1024)
      throw new Error("Output too large");
    return {
      data: result.data,
      width: result.info.width,
      height: result.info.height,
    };
  } catch {
    throw invalid(
      uiText("Bild nicht lesbar oder zu groß. Maximal 20 Megapixel; keine Animationen."),
    );
  }
}
