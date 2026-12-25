import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { loadBlob, saveBlob } from "./api";
import { requestWithDeadline } from "./save-status";
import { fileSize, type BoardFile } from "./file-library";
import {
  archiveNames,
  downloadArchive,
  validateFileDownload,
} from "./file-download";

export function FileDownload({
  files,
  boardId,
  onClose,
  onBusyChange,
}: {
  files: BoardFile[];
  boardId: string;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [limit, setLimit] = useState(20),
    [busy, setBusy] = useState(false),
    [completed, setCompleted] = useState(0),
    [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  const chosen = files.filter((file) => selected.includes(file.id));
  const names = archiveNames(chosen.map((file) => file.name));
  let issue = "";
  try {
    validateFileDownload(chosen);
  } catch (error) {
    issue = (error as Error).message;
  }
  async function start() {
    if (controller.current || issue) return;
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setNotice("");
    setCompleted(0);
    onBusyChange(true);
    try {
      const blob = await downloadArchive(
        chosen,
        (file, signal) =>
          requestWithDeadline(
            (s) => loadBlob(`/boards/${boardId}/files/${file.id}`, s),
            signal,
            60000,
          ),
        current.signal,
        (n) => {
          if (alive.current) setCompleted(n);
        },
      );
      current.signal.throwIfAborted();
      if (alive.current) {
        saveBlob(blob, "WiBo-Dateien.zip");
        setNotice(uiText("ZIP-Download gestartet."));
      }
    } catch (error) {
      if (alive.current)
        setNotice(
          current.signal.aborted
            ? uiText("Download abgebrochen. Es wurde kein Archiv heruntergeladen.")
            : uiText("{0} Es wurde kein Archiv heruntergeladen.", (error as Error).message),
        );
    } finally {
      controller.current = null;
      onBusyChange(false);
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Dateien herunterladen")} busy={busy} onClose={onClose}>
        <div className="batch-upload">
          <p>
            {uiText("Bis zu 20 Dateien und 50 MB als ZIP. Die aktuellen Dateifilter gelten auch hier.")}
          </p>
          <div className="batch-upload-actions">
            <button
              disabled={busy}
              onClick={() => {
                setSelected(
                  files
                    .slice(0, limit)
                    .slice(0, 20)
                    .map((f) => f.id),
                );
                setNotice("");
              }}
            >
              {uiText("Erste")} {Math.min(20, limit, files.length)} {uiText("auswählen")}
            </button>
            <button
              disabled={busy || !selected.length}
              onClick={() => {
                setSelected([]);
                setNotice("");
              }}
            >
              {uiText("Auswahl aufheben")}
            </button>
          </div>
          <ul className="file-download-list">
            {files.slice(0, limit).map((file) => (
              <li key={file.id}>
                <label>
                  <input
                    type="checkbox"
                    disabled={
                      busy ||
                      (!selected.includes(file.id) && selected.length >= 20)
                    }
                    checked={selected.includes(file.id)}
                    onChange={(e) => {
                      setSelected((previous) =>
                        e.target.checked
                          ? [...previous, file.id]
                          : previous.filter((id) => id !== file.id),
                      );
                      setNotice("");
                    }}
                  />
                  <span>
                    <strong>{file.name}</strong>
                    <small>{fileSize(Number(file.size))}</small>
                    {selected.includes(file.id) &&
                      names[chosen.indexOf(file)] !== file.name && (
                        <small>{uiText("Im ZIP:")} {names[chosen.indexOf(file)]}</small>
                      )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {files.length > limit && (
            <button disabled={busy} onClick={() => setLimit((n) => n + 20)}>
              {uiText("Weitere Dateien anzeigen")}
            </button>
          )}
          <p role="status">
            {chosen.length} {uiText("ausgewählt ·")}{" "}
            {fileSize(chosen.reduce((n, f) => n + Number(f.size), 0))}
            {busy ? uiText(" · {0} / {1} geladen", completed, chosen.length) : ""}
          </p>
          {issue && chosen.length > 0 && (
            <p role="alert" className="error">
              {issue}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <div className="batch-upload-actions">
            {busy ? (
              <button onClick={() => controller.current?.abort()}>
                {uiText("Download abbrechen")}
              </button>
            ) : (
              <button
                className="primary"
                disabled={!!issue}
                onClick={() => void start()}
              >
                {uiText("ZIP herunterladen")}
              </button>
            )}
            <button disabled={busy} onClick={onClose}>
              {uiText("Schließen")}
            </button>
          </div>
          <details>
            <summary>{uiText("Hinweise zum ZIP")}</summary>
            <small>
              {uiText("Gleichnamige Dateien erhalten im ZIP einen Namenszusatz. Bei fehlenden Dateien oder entzogenem Zugriff wird der gesamte Download abgebrochen. Namen entsprechen der Liste beim Öffnen dieses Dialogs. Die Dateien werden ohne Komprimierung gebündelt.")}
            </small>
          </details>
        </div>
      </Dialog>
    </div>
  );
}
