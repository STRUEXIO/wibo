import { uiText } from "../shared/i18n.mjs";
import { fileNameParts, renamedFileName } from "../shared/file-names.mjs";
import type { BoardFile } from "./file-library.ts";

export type FileRenameDraft = {
  file: BoardFile;
  stem: string;
  pending: boolean;
  error: string;
  uncertain: boolean;
  checking?: boolean;
};
export function newFileRenameDraft(file: BoardFile): FileRenameDraft {
  return {
    file: { ...file },
    stem: fileNameParts(file.name).stem,
    pending: false,
    error: "",
    uncertain: false,
  };
}
export function fileRenameDirty(draft?: FileRenameDraft) {
  return !!draft && draft.stem !== fileNameParts(draft.file.name).stem;
}
/** Ignore an old completion if a different draft has since replaced it. */
export function finishFileRename(
  current: FileRenameDraft | undefined,
  submitted: FileRenameDraft,
  error?: string,
  uncertain = false,
): FileRenameDraft | undefined {
  if (current !== submitted) return current;
  return error === undefined
    ? undefined
    : { ...submitted, pending: false, checking: false, error, uncertain };
}

export function confirmedFileRename(draft: FileRenameDraft, value: unknown) {
  const result = value as {
    id?: unknown;
    name?: unknown;
    revision?: unknown;
  } | null;
  const name = renamedFileName(draft.file.name, draft.stem);
  const revision = draft.file.revision + (name === draft.file.name ? 0 : 1);
  if (
    !result ||
    result.id !== draft.file.id ||
    result.name !== name ||
    result.revision !== revision
  )
    throw new Error(uiText("Die Bestätigung der Umbenennung ist unvollständig."));
  return { id: draft.file.id, name, revision };
}

/** A fresh read reports the current name, not which request or person set it. */
export function checkedFileRename(draft: FileRenameDraft, value: unknown) {
  if (!Array.isArray(value))
    throw new Error(uiText("Der aktuelle Dateistand konnte nicht geprüft werden."));
  const matches = value.filter((file) => file?.id === draft.file.id);
  if (!matches.length) return "missing";
  const file = matches[0];
  if (
    matches.length !== 1 ||
    typeof file.name !== "string" ||
    !file.name.length ||
    !Number.isInteger(file.revision) ||
    file.revision < draft.file.revision ||
    file.revision > 2147483647 ||
    (file.revision === draft.file.revision && file.name !== draft.file.name)
  )
    throw new Error(
      uiText("Der aktuelle Dateistand konnte nicht sicher bestätigt werden. Bitte erneut prüfen."),
    );
  if (file.name === renamedFileName(draft.file.name, draft.stem))
    return "saved";
  return file.revision === draft.file.revision ? "unchanged" : "changed";
}
