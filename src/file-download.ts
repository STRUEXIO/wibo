import { uiText } from "../shared/i18n.mjs";
import type { BoardFile } from "./file-library.ts";

export function validateFileDownload(files: Pick<BoardFile, "id" | "size">[]) {
  if (!files.length || files.length > 20)
    throw new Error(uiText("Bitte 1 bis 20 Dateien auswählen."));
  if (new Set(files.map((f) => f.id)).size !== files.length)
    throw new Error(uiText("Die Auswahl enthält doppelte Einträge."));
  if (
    files.some(
      (f) => !Number.isSafeInteger(Number(f.size)) || Number(f.size) < 0,
    ) ||
    files.reduce((n, f) => n + Number(f.size), 0) > 50 * 1024 * 1024
  )
    throw new Error(uiText("Bitte höchstens 50 MB auswählen."));
}

/** Flat, portable names; never create paths or overwrite case-insensitive siblings. */
export function archiveNames(names: string[]) {
  const used = new Set<string>();
  return names.map((raw) => {
    let name =
      raw
        .normalize("NFC")
        .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "_")
        .replace(/^[. ]+|[. ]+$/g, "")
        .slice(0, 180)
        .replace(/[. ]+$/g, "") || uiText("Datei");
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))
      name = "_" + name;
    const dot = name.lastIndexOf("."),
      stem = dot > 0 ? name.slice(0, dot) : name,
      ext = dot > 0 ? name.slice(dot) : "";
    let unique = name,
      suffix = 2;
    while (used.has(unique.toLowerCase()))
      unique = `${stem} (${suffix++})${ext}`;
    used.add(unique.toLowerCase());
    return unique;
  });
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** ZIP STORE, UTF-8 names, no encryption or ZIP64. PKWARE APPNOTE 4.3. */
export async function downloadArchive(
  files: BoardFile[],
  load: (file: BoardFile, signal: AbortSignal) => Promise<Blob>,
  signal: AbortSignal,
  progress: (completed: number) => void,
) {
  validateFileDownload(files);
  const names = archiveNames(files.map((f) => f.name));
  const parts: BlobPart[] = [],
    directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0,
    total = 0;
  for (let index = 0; index < files.length; index++) {
    signal.throwIfAborted();
    const file = files[index],
      blob = await load(file, signal);
    signal.throwIfAborted();
    total += blob.size;
    if (total > 50 * 1024 * 1024 || blob.size !== Number(file.size))
      throw new Error(
        uiText("Die Dateigröße hat sich geändert. Bitte die Dateiliste aktualisieren."),
      );
    const data = new Uint8Array(await blob.arrayBuffer());
    signal.throwIfAborted();
    const name = new TextEncoder().encode(names[index]),
      crc = crc32(data);
    const date = new Date(Number(file.created));
    const validDate =
      Number.isFinite(date.getTime()) &&
      date.getUTCFullYear() >= 1980 &&
      date.getUTCFullYear() <= 2107;
    const dosDate = validDate
      ? ((date.getUTCFullYear() - 1980) << 9) |
        ((date.getUTCMonth() + 1) << 5) |
        date.getUTCDate()
      : 33;
    const dosTime = validDate
      ? (date.getUTCHours() << 11) |
        (date.getUTCMinutes() << 5) |
        (date.getUTCSeconds() >> 1)
      : 0;
    const local = new Uint8Array(30 + name.length),
      l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x800, true);
    l.setUint16(10, dosTime, true);
    l.setUint16(12, dosDate, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, data.length, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length),
      c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(12, dosTime, true);
    c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.set(name, 46);
    parts.push(local, data);
    directory.push(central);
    offset += local.length + data.length;
    progress(index + 1);
  }
  signal.throwIfAborted();
  const end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(
    12,
    directory.reduce((n, d) => n + d.length, 0),
    true,
  );
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: "application/zip" });
}
