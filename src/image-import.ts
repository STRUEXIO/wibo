import { uiText } from "../shared/i18n.mjs";
import { validateUploadBatch, type UploadRow } from "./file-upload.ts";
import type { ImageAsset } from "./images.ts";

export function validateImageBatch(
  files: { name: string; size: number; type?: string }[],
) {
  validateUploadBatch(files);
  if (
    files.some(
      (file) =>
        !file.size ||
        (!["image/png", "image/jpeg", "image/webp"].includes(file.type ?? "") &&
          !/\.(png|jpe?g|webp)$/i.test(file.name)),
    )
  )
    throw new Error(
      uiText("Bitte nur PNG-, JPEG- oder WebP-Bilder auswählen. Leere Dateien sind keine Bilder."),
    );
}
export function importedImageName(name: string) {
  return name.replace(/\.[^.]+$/, "").slice(0, 175) + ".webp";
}
export function confirmedImage(value: unknown): ImageAsset {
  const a = value as ImageAsset | null;
  if (
    !a ||
    typeof a.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      a.id,
    ) ||
    typeof a.name !== "string" ||
    !a.name.length ||
    a.name.length > 180 ||
    a.media_type !== "image/webp" ||
    !Number.isInteger(a.width) ||
    !Number.isInteger(a.height) ||
    a.width < 1 ||
    a.height < 1 ||
    a.width > 4096 ||
    a.height > 4096
  )
    throw new Error(
      uiText("Die Bestätigung des Bildimports ist unvollständig. Bitte die Dateiliste prüfen."),
    );
  return {
    id: a.id,
    name: a.name,
    width: a.width,
    height: a.height,
    media_type: a.media_type,
  };
}
export function confirmedImages<T>(
  files: T[],
  rows: UploadRow[],
  assets: ReadonlyMap<T, ImageAsset>,
) {
  if (files.length !== rows.length)
    throw new Error(uiText("Die Importliste ist unvollständig."));
  return files.flatMap((file, index) =>
    rows[index].state === "saved" ? [confirmedImage(assets.get(file))] : [],
  );
}
