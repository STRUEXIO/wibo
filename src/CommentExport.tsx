import { uiText, uiLocale } from "../shared/i18n.mjs";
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
      <Dialog title={uiText("Diskussionen exportieren")} busy={false} onClose={onClose}>
        <div className="comment-export">
          <p>
            {uiText("Gespeicherte Beiträge mit allen Antworten, Status und Objektbezug. Ungesendete Entwürfe sind nicht enthalten.")}
          </p>
          <label>
            {uiText("Exportumfang")}
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as DiscussionExportScope);
                setNotice("");
              }}
            >
              <option value="filtered">
                {uiText("Aktuelle Suchtreffer (")}{snapshot.filteredIds.length})
              </option>
              <option value="all">
                {uiText("Alle Diskussionen (")}{snapshot.entries.length})
              </option>
              <option value="current" disabled={!snapshot.currentId}>
                {uiText("Geöffnete Diskussion")}
              </option>
            </select>
          </label>
          {scope === "filtered" && (
            <small>
              {uiText("Filter beim Öffnen:")} {snapshot.filterDescription}{uiText(". Enthält auch Treffer außerhalb der ersten Listenseite.")}
            </small>
          )}
          <label>
            {uiText("Exportformat")}
            <select
              value={format}
              onChange={(e) => {
                setFormat(e.target.value as DiscussionExportFormat);
                setNotice("");
              }}
            >
              <option value="markdown">{uiText("Markdown-Protokoll (.md)")}</option>
              <option value="csv">{uiText("CSV-Tabelle (.csv)")}</option>
            </select>
          </label>
          <small>
            {format === "csv"
              ? uiText("Eine Zeile je Beitrag, UTF-8, Semikolon als Trennzeichen. Formelähnliche Zellwerte erhalten ein führendes Apostroph als Textschutz.")
              : uiText("Beitragstexte bleiben wörtlich in Codeblöcken erhalten; enthaltenes HTML und Markdown werden nicht ausgeführt.")}
          </small>
          <p role="status">
            {result.discussions} {uiText("Diskussionen ·")} {result.messages} {uiText("Beiträge · Stand:")} {new Date(snapshot.capturedAt).toLocaleString(uiLocale())}
          </p>
          {!connected && (
            <p role="status">
              {uiText("Offline: Exportiert wird der zuletzt geladene Stand.")}
            </p>
          )}
          {revision !== snapshot.revision && (
            <p role="status" className="library-conflict">
              {uiText("Neue Kommentare oder Statusänderungen liegen vor. Die Vorschau bleibt unverändert, bis du den aktuellen Stand übernimmst.")}
            </p>
          )}
          <button
            onClick={() => {
              setSnapshot(capture());
              setNotice("");
            }}
          >
            {uiText("Aktuellen geladenen Stand übernehmen")}
          </button>
          <label>
            {uiText("Dateivorschau")}
            <textarea
              className="comment-export-preview"
              aria-label={uiText("Dateivorschau")}
              readOnly
              rows={9}
              value={result.text.slice(0, previewLimit)}
            />
          </label>
          {result.text.length > previewLimit && (
            <small>
              {uiText("Vorschau auf 12.000 Zeichen begrenzt. Der Download enthält den vollständigen gewählten Umfang.")}
            </small>
          )}
          {!result.discussions && (
            <p>
              {uiText("Keine Diskussionen in diesem Umfang. Bitte einen anderen Umfang wählen.")}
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
                  setNotice(uiText("Download gestartet: {0}", result.name));
                } catch {
                  setNotice(
                    uiText("Download konnte nicht gestartet werden. Bitte erneut versuchen."),
                  );
                }
              }}
            >
              {uiText("Datei herunterladen")}
            </button>
            <button onClick={onClose}>{uiText("Export schließen")}</button>
          </div>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
