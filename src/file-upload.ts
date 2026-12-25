import { uiText } from "../shared/i18n.mjs";
export type UploadState =
  "pending" | "uploading" | "saved" | "failed" | "unknown" | "excluded";
export type UploadRow = {
  state: UploadState;
  message?: string;
  excludedFrom?: "pending" | "failed";
};

/** Only unsent/definitively failed entries may be toggled; retry remains explicit. */
export function selectUploadRows(
  rows: UploadRow[],
  indices: number[],
  included: boolean,
) {
  if (rows.some((row) => row.state === "uploading")) return rows;
  const selected = new Set(indices);
  return rows.map((row, index) => {
    if (!selected.has(index)) return row;
    if (included && row.state === "excluded")
      return { state: row.excludedFrom ?? "pending", message: row.message };
    if (!included && (row.state === "pending" || row.state === "failed"))
      return {
        state: "excluded" as const,
        excludedFrom: row.state,
        message: row.message,
      };
    return row;
  });
}

export function uploadNameWarnings(
  files: { name: string }[],
  rows: UploadRow[],
  existingNames: string[],
) {
  const existing = new Set(existingNames.map((name) => name.normalize("NFC")));
  const counts = new Map<string, number>();
  files.forEach((file, index) => {
    if (rows[index]?.state !== "excluded") {
      const name = file.name.normalize("NFC");
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  });
  return files.map((file, index) => {
    const active =
      rows[index]?.state === "pending" || rows[index]?.state === "failed";
    const name = file.name.normalize("NFC");
    return {
      onBoard: active && existing.has(name),
      inBatch: active && (counts.get(name) ?? 0) > 1,
    };
  });
}
export function validateUploadBatch(files: { name: string; size: number }[]) {
  if (!files.length || files.length > 20)
    throw new Error(uiText("Bitte 1 bis 20 Dateien auswählen."));
  for (const file of files) {
    if (!file.name || file.name.length > 180)
      throw new Error(uiText("Dateinamen dürfen höchstens 180 Zeichen enthalten."));
    if (
      !Number.isSafeInteger(file.size) ||
      file.size < 0 ||
      file.size > 5 * 1024 * 1024
    )
      throw new Error(uiText("„{0}“ ist zu groß. Maximal 5 MB pro Datei.", file.name));
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > 50 * 1024 * 1024)
    throw new Error(uiText("Bitte höchstens 50 MB auf einmal auswählen."));
}
export function uploadFailure(error: unknown, sent: boolean) {
  const status = (error as { status?: number } | null)?.status;
  const rejected =
    status !== undefined &&
    [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(status);
  return {
    state: !sent || rejected ? ("failed" as const) : ("unknown" as const),
    message: error instanceof Error ? error.message : uiText("Upload fehlgeschlagen."),
  };
}

/** Sequential writes; uncertain acknowledgements are never retried implicitly. */
export async function uploadBatch<T>(
  files: T[],
  states: UploadRow[],
  options: {
    read: (file: T) => Promise<string>;
    send: (file: T, data: string) => Promise<void>;
    shouldStop: () => boolean;
    onRow: (index: number, row: UploadRow) => void;
  },
) {
  if (files.length !== states.length)
    throw new Error(uiText("Die Uploadliste ist unvollständig."));
  const rows = states.map((row) => ({ ...row }));
  const change = (index: number, row: UploadRow) => {
    rows[index] = row;
    options.onRow(index, row);
  };
  for (let index = 0; index < files.length; index++) {
    if (options.shouldStop()) break;
    if (rows[index].state !== "pending") continue;
    let sent = false;
    change(index, { state: "uploading" });
    try {
      const data = await options.read(files[index]);
      if (options.shouldStop()) {
        change(index, { state: "pending" });
        break;
      }
      sent = true;
      await options.send(files[index], data);
      change(index, { state: "saved" });
    } catch (error) {
      change(index, uploadFailure(error, sent));
      break;
    }
  }
  return rows;
}
