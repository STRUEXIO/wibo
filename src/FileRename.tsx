import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { fileNameParts, renamedFileName } from "../shared/file-names.mjs";
import type { BoardFile } from "./file-library";

export function FileRename({
  file,
  stem,
  onStemChange,
  error,
  uncertain,
  onCheck,
  loaded,
  current,
  busy,
  writable,
  onSave,
  onCancel,
  onReload,
}: {
  file: BoardFile;
  stem: string;
  onStemChange: (stem: string) => void;
  error: string;
  uncertain: boolean;
  onCheck: () => void;
  loaded: boolean;
  current?: BoardFile;
  busy: boolean;
  writable: boolean;
  onSave: (stem: string) => void;
  onCancel: () => void;
  onReload: (file: BoardFile) => void;
}) {
  const parts = fileNameParts(file.name);
  const [discard, setDiscard] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const dirty = stem !== parts.stem;
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    input.current?.scrollIntoView({ block: "nearest" });
  }, []);
  useEffect(() => {
    if (discard) keep.current?.focus();
    else input.current?.focus();
  }, [discard]);
  function cancel() {
    if (busy) return;
    if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else onCancel();
  }
  let name = "";
  try {
    name = renamedFileName(file.name, stem);
  } catch {
    /* Validation feedback below. */
  }
  const stale = loaded && (!current || current.revision !== file.revision);
  const valid =
    loaded &&
    !!name &&
    name !== file.name &&
    !stale &&
    !busy &&
    !uncertain &&
    writable;
  return (
    <form
      className="file-rename"
      aria-label={uiText("Datei umbenennen")}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !discard) onSave(stem);
      }}
    >
      {discard ? (
        <>
          <h3>{uiText("Umbenennung verwerfen?")}</h3>
          <p>
            {uncertain
              ? uiText("Ob der neue Name gespeichert wurde, ist noch unklar. Verwerfen schließt nur diesen Entwurf und macht keine Umbenennung rückgängig.")
              : uiText("Dein neuer Dateiname wurde noch nicht gespeichert.")}
          </p>
          <div className="file-actions">
            <button type="button" ref={keep} onClick={() => setDiscard(false)}>
              {uiText("Weiter bearbeiten")}
            </button>
            <button type="button" onClick={onCancel}>
              {uiText("Namensentwurf verwerfen")}
            </button>
          </div>
        </>
      ) : (
        <>
          <h3>{uiText("Datei umbenennen")}</h3>
          <p>
            {uncertain ? uiText("Zuletzt geladener Name:") : uiText("Aktueller Name:")}{" "}
            <strong>{current?.name ?? file.name}</strong>
          </p>
          <label>
            {uiText("Name ohne Dateiendung")}
            <input
              ref={input}
              value={stem}
              maxLength={180 - parts.extension.length}
              disabled={busy || uncertain}
              aria-describedby="file-rename-help"
              onChange={(e) => onStemChange(e.target.value)}
            />
          </label>
          <p id="file-rename-help">
            {parts.extension
              ? uiText("Die Endung {0} bleibt erhalten.", parts.extension)
              : uiText("Diese Datei hat keine Endung. Sie bleibt ohne Endung.")}{" "}
            {uiText("Maximal 180 Zeichen insgesamt; keine Pfad- oder Steuerzeichen.")}
          </p>
          {!loaded && <p role="status">{uiText("Aktueller Dateistand wird geladen …")}</p>}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {uncertain && (
            <div role="status">
              <p>
                {uiText("Die Umbenennung kann bereits gespeichert sein. Prüfe zuerst den aktuellen Namen.")}
              </p>
              <button type="button" disabled={busy} onClick={onCheck}>
                {uiText("Gespeicherten Namen prüfen")}
              </button>
            </div>
          )}
          {name ? (
            <p>
              {uiText("Neuer Dateiname:")} <strong>{name}</strong>
            </p>
          ) : (
            <p role="alert" className="error">
              {uiText("Bitte einen gültigen Namen ohne Pfad-, Sonder- oder Steuerzeichen eingeben.")}
            </p>
          )}
          {stale && !uncertain && (
            <div role="alert">
              <p>
                {current
                  ? uiText("Der Name wurde inzwischen geändert. Dein Entwurf bleibt hier erhalten. Lade den aktuellen Namen, bevor du weiterbearbeitest.")
                  : uiText("Die Datei ist nicht mehr vorhanden. Sie kann nicht umbenannt werden.")}
              </p>
              {current && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReload(current)}
                >
                  {uiText("Aktuellen Namen laden")}
                </button>
              )}
            </div>
          )}
          <div className="file-actions">
            <button type="button" disabled={busy} onClick={cancel}>
              {uiText("Umbenennen abbrechen")}
            </button>
            <button type="submit" className="primary" disabled={!valid}>
              {uiText("Namen speichern")}
            </button>
          </div>
          <small>
            {uiText("Ändert den Dateinamen für alle im Board. Inhalt und vorhandene Verwendungen bleiben erhalten.")}
          </small>
        </>
      )}
    </form>
  );
}
