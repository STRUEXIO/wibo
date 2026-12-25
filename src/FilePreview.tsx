import { uiText } from "../shared/i18n.mjs";
import { Suspense, useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { loadBlob } from "./api";
import type { BoardFile } from "./file-library";
import { decodeTextPreview, previewKind } from "./file-preview";
import { recoverableLazy } from "./RecoverableFeature";
const PdfPreview = recoverableLazy(
  () => import("./PdfPreview"),
  "PdfPreview",
  () => uiText("PDF-Vorschau"),
  true,
);

function PreviewContent({
  boardId,
  file,
  onClose,
}: {
  boardId: string;
  file: BoardFile;
  onClose: () => void;
}) {
  const [blob, setBlob] = useState<Blob>(),
    [url, setUrl] = useState(""),
    [text, setText] = useState<{ text: string; truncated: boolean }>(),
    [error, setError] = useState("");
  const kind = previewKind(file);
  useEffect(() => {
    let disposed = false,
      objectUrl = "",
      timedOut = false;
    const abort = new AbortController();
    const timeout = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, 30000);
    void (async () => {
      try {
        if (Number(file.size) > 5 * 1024 * 1024)
          throw new Error(uiText("Maximal 5 MB pro Vorschau."));
        const loaded = await loadBlob(
          `/boards/${boardId}/files/${file.id}`,
          abort.signal,
        );
        if (disposed) return;
        if (loaded.size > 5 * 1024 * 1024)
          throw new Error(uiText("Maximal 5 MB pro Vorschau."));
        if (kind === "text") {
          const decoded = decodeTextPreview(
            new Uint8Array(await loaded.arrayBuffer()),
          );
          if (!disposed) setText(decoded);
        } else if (kind === "image") {
          objectUrl = URL.createObjectURL(
            new Blob([loaded], { type: "image/webp" }),
          );
          setUrl(objectUrl);
        }
        if (!disposed) setBlob(loaded);
      } catch (e) {
        if (!disposed)
          setError(
            timedOut
              ? uiText("Die Vorschau konnte nicht rechtzeitig geladen werden.")
              : (e as Error).message,
          );
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [boardId, file.id, kind]);
  if (error)
    return (
      <p role="alert" className="error">
        {error}
      </p>
    );
  if (!blob) return <p role="status">{uiText("Dateivorschau wird geladen …")}</p>;
  if (kind === "pdf")
    return (
      <Suspense fallback={<p role="status">{uiText("PDF-Vorschau wird geladen …")}</p>}>
        <PdfPreview blob={blob} onClose={onClose} />
      </Suspense>
    );
  if (kind === "image")
    return (
      <div
        className="file-preview-surface"
        role="region"
        aria-label={uiText("Bildvorschau")}
        tabIndex={0}
      >
        <img
          src={url}
          alt={file.name}
          onError={() =>
            setError(uiText("Das Boardbild konnte nicht angezeigt werden."))
          }
        />
      </div>
    );
  if (kind === "text" && text)
    return (
      <>
        <small>
          {uiText("Textvorschau (UTF-8). Formatierungen und Links werden als Text angezeigt.")}
        </small>
        {text.truncated && (
          <p role="status">
            {uiText("Gekürzte Vorschau: höchstens 100 KB und 1.000 Zeilen. Die vollständige Datei steht als Download bereit.")}
          </p>
        )}
        <pre
          className="file-preview-text"
          tabIndex={0}
          aria-label={uiText("Dateiinhalt")}
        >
          {text.text || uiText("(Leere Datei)")}
        </pre>
      </>
    );
  return <p>{uiText("Für diesen Dateityp ist keine Vorschau verfügbar.")}</p>;
}

export default function FilePreview({
  boardId,
  file,
  name,
  onClose,
  onDownload,
}: {
  boardId: string;
  file?: BoardFile;
  name: string;
  onClose: () => void;
  onDownload: (signal: AbortSignal) => Promise<void>;
}) {
  const [attempt, setAttempt] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const [downloading, setDownloading] = useState(false),
    [downloadError, setDownloadError] = useState(""),
    [downloadNotice, setDownloadNotice] = useState("");
  const active = useRef(true),
    pending = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      pending.current?.abort();
    };
  }, []);
  async function save() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setDownloading(true);
    setDownloadError("");
    setDownloadNotice("");
    try {
      await onDownload(controller.signal);
      if (active.current) setDownloadNotice(uiText("Download gestartet."));
    } catch (e) {
      if (active.current) {
        if (controller.signal.aborted)
          setDownloadNotice(
            uiText("Download abgebrochen. Es wurde keine Datei heruntergeladen."),
          );
        else setDownloadError((e as Error).message);
      }
    } finally {
      pending.current = null;
      if (active.current) setDownloading(false);
    }
  }
  return (
    <div className={`file-preview-modal${enlarged ? " is-enlarged" : ""}`}>
      <Dialog title={uiText("Dateivorschau")} busy={false} onClose={onClose}>
        <p className="file-preview-name">{file?.name ?? name}</p>
        {file && ["image", "pdf"].includes(previewKind(file) || "") && (
          <button
            aria-pressed={enlarged}
            onClick={() => setEnlarged((value) => !value)}
          >
            {enlarged ? uiText("Ganze Seite einpassen") : uiText("Größere Ansicht")}
          </button>
        )}
        {!file ? (
          <p role="alert">
            {uiText("Die Datei ist nicht mehr in der aktuellen Dateiliste verfügbar.")}
          </p>
        ) : (
          <PreviewContent
            key={`${file.id}:${attempt}`}
            boardId={boardId}
            file={file}
            onClose={onClose}
          />
        )}
        {downloadError && (
          <p role="alert" className="error">
            {downloadError}
          </p>
        )}
        {downloadNotice && <p role="status">{downloadNotice}</p>}
        <div className="file-preview-actions">
          <button disabled={!file} onClick={() => setAttempt((n) => n + 1)}>
            {uiText("Vorschau neu laden")}
          </button>
          <button disabled={!file || downloading} onClick={() => void save()}>
            {downloading
              ? uiText("Download wird vorbereitet …")
              : uiText("Datei herunterladen")}
          </button>
          {downloading && (
            <button onClick={() => pending.current?.abort()}>
              {uiText("Download abbrechen")}
            </button>
          )}
          <button onClick={onClose}>{uiText("Vorschau schließen")}</button>
        </div>
        <small>{uiText("Die Vorschau verändert weder Datei noch Board.")}</small>
      </Dialog>
    </div>
  );
}
