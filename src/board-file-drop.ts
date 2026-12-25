import { validateImageBatch } from "./image-import.ts";
import { validateUploadBatch } from "./file-upload.ts";
type DropFile = { name: string; size: number; type?: string };
type DropEntry = {
  kind: string;
  webkitGetAsEntry?: () => { isDirectory?: boolean } | null;
};
/** Read synchronously during drop; reject folders/mixed selections without partial imports. */
export function boardFileDrop<T extends DropFile>(transfer: {
  files: ArrayLike<T>;
  items?: ArrayLike<DropEntry>;
}) {
  const files = Array.from(transfer.files),
    entries = Array.from(transfer.items ?? []).filter(
      (item) => item.kind === "file",
    );
  for (const item of entries) {
    let entry;
    try {
      entry = item.webkitGetAsEntry?.();
    } catch {
      throw new Error(
        "Die Dateiauswahl konnte nicht gelesen werden. Bitte „Bild einfügen“ verwenden.",
      );
    }
    if (entry?.isDirectory)
      throw new Error("Bitte einzelne Dateien ziehen, keine Ordner.");
  }
  if (entries.length && entries.length !== files.length)
    throw new Error(
      "Nicht alle Dateien konnten gelesen werden. Bitte die Auswahl erneut über „Bild einfügen“ öffnen.",
    );
  validateUploadBatch(files);
  const pdf = files.filter(
    (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name),
  );
  if (pdf.length) {
    if (files.length !== 1)
      throw new Error(
        "Eine PDF bitte einzeln ziehen. Mehrere Bilder können gemeinsam importiert werden.",
      );
    if (!files[0].size) throw new Error("Die PDF-Datei ist leer.");
    return { kind: "pdf" as const, file: files[0] };
  }
  validateImageBatch(files);
  return { kind: "images" as const, files };
}
