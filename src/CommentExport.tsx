import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "./Dialog";
import { saveBlob } from "./api";
import {
  discussionExport,
  type DiscussionSnapshot,
  type DiscussionExportScope,
  type DiscussionExportFormat,
} from "./comment-export";

export function CommentExport({
  initial,
  revision,
  connected,
  capture,
  onClose,
}: {
  initial: DiscussionSnapshot;
  revision: number;
  connected: boolean;
  capture: () => DiscussionSnapshot;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const [scope, setScope] = useState<DiscussionExportScope>(
    initial.currentId ? "current" : "filtered",
  );
  const [format, setFormat] = useState<DiscussionExportFormat>("markdown");
  const [notice, setNotice] = useState("");
  const result = useMemo(
    () => discussionExport(snapshot, scope, format),
    [snapshot, scope, format],
  );
  const previewLimit = 12000;
  return createPortal(
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title="Diskussionen exportieren" busy={false} onClose={onClose}>
        <div className="comment-export">
          <p>
            Gespeicherte Beiträge mit allen Antworten, Status und Objektbezug.
            Ungesendete Entwürfe sind nicht enthalten.
          </p>
          <label>
            Exportumfang
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as DiscussionExportScope);
                setNotice("");
              }}
            >
              <option value="filtered">
                Aktuelle Suchtreffer ({snapshot.filteredIds.length})
              </option>
              <option value="all">
                Alle Diskussionen ({snapshot.entries.length})
              </option>
              <option value="current" disabled={!snapshot.currentId}>
                Geöffnete Diskussion
              </option>
            </select>
          </label>
          {scope === "filtered" && (
            <small>
              Filter beim Öffnen: {snapshot.filterDescription}. Enthält auch
              Treffer außerhalb der ersten Listenseite.
            </small>
          )}
          <label>
            Exportformat
            <select
              value={format}
              onChange={(e) => {
                setFormat(e.target.value as DiscussionExportFormat);
                setNotice("");
              }}
            >
              <option value="markdown">Markdown-Protokoll (.md)</option>
              <option value="csv">CSV-Tabelle (.csv)</option>
            </select>
          </label>
          <small>
            {format === "csv"
              ? "Eine Zeile je Beitrag, UTF-8, Semikolon als Trennzeichen. Formelähnliche Zellwerte erhalten ein führendes Apostroph als Textschutz."
              : "Beitragstexte bleiben wörtlich in Codeblöcken erhalten; enthaltenes HTML und Markdown werden nicht ausgeführt."}
          </small>
          <p role="status">
            {result.discussions} Diskussionen · {result.messages} Beiträge ·
            Stand: {new Date(snapshot.capturedAt).toLocaleString("de-DE")}
          </p>
          {!connected && (
            <p role="status">
              Offline: Exportiert wird der zuletzt geladene Stand.
            </p>
          )}
          {revision !== snapshot.revision && (
            <p role="status" className="library-conflict">
              Neue Kommentare oder Statusänderungen liegen vor. Die Vorschau
              bleibt unverändert, bis du den aktuellen Stand übernimmst.
            </p>
          )}
          <button
            onClick={() => {
              setSnapshot(capture());
              setNotice("");
            }}
          >
            Aktuellen geladenen Stand übernehmen
          </button>
          <label>
            Dateivorschau
            <textarea
              className="comment-export-preview"
              aria-label="Dateivorschau"
              readOnly
              rows={9}
              value={result.text.slice(0, previewLimit)}
            />
          </label>
          {result.text.length > previewLimit && (
            <small>
              Vorschau auf 12.000 Zeichen begrenzt. Der Download enthält den
              vollständigen gewählten Umfang.
            </small>
          )}
          {!result.discussions && (
            <p>
              Keine Diskussionen in diesem Umfang. Bitte einen anderen Umfang
              wählen.
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <div className="comment-export-actions">
            <button
              className="primary"
              disabled={!result.discussions}
              onClick={() => {
                try {
                  saveBlob(
                    new Blob([result.text], { type: result.mime }),
                    result.name,
                  );
                  setNotice(`Download gestartet: ${result.name}`);
                } catch {
                  setNotice(
                    "Download konnte nicht gestartet werden. Bitte erneut versuchen.",
                  );
                }
              }}
            >
              Datei herunterladen
            </button>
            <button onClick={onClose}>Export schließen</button>
          </div>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
