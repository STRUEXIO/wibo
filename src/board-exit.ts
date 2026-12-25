import { uiText } from "../shared/i18n.mjs";
export type BoardExitState = {
  files: boolean;
  comments: boolean;
  text: boolean;
  fileDraft?: boolean;
  operation: boolean;
  dirty: boolean;
  saving: boolean;
};
export type BoardExitReason =
  "files" | "comments" | "text" | "fileDraft" | "operation" | "save";

export function pendingTextEdit(
  draft: { text: string; originalText: string } | undefined,
  fitHeight: boolean,
) {
  return !!draft && (draft.text !== draft.originalText || fitHeight);
}

/** Return every blocker so a temporary notice can expire independently. */
export function boardExitBlockers(state: BoardExitState) {
  const blockers: { kind: BoardExitReason; message: string }[] = [];
  if (state.files)
    blockers.push({
      kind: "files",
      message: uiText("Bitte warten, bis der Dateivorgang abgeschlossen ist."),
    });
  if (state.comments)
    blockers.push({
      kind: "comments",
      message: uiText("Bitte Kommentare zuerst senden oder den Entwurf verwerfen."),
    });
  if (state.text)
    blockers.push({
      kind: "text",
      message:
        uiText("Dein Textentwurf ist noch offen. Bitte zuerst übernehmen oder abbrechen."),
    });
  if (state.fileDraft)
    blockers.push({
      kind: "fileDraft",
      message:
        uiText("Ein Dateiname wird noch bearbeitet. Bitte unter „Dateien“ speichern oder die Umbenennung abbrechen."),
    });
  if (state.operation)
    blockers.push({
      kind: "operation",
      message: uiText("Bitte zuerst die laufende Bearbeitung abschließen."),
    });
  if (state.dirty || state.saving)
    blockers.push({
      kind: "save",
      message: uiText("Bitte warten, bis die Änderungen gespeichert sind."),
    });
  return blockers;
}
