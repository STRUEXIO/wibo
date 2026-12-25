import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api } from "./api";
import { parsePages, pdfScale } from "./pdf";
import type { ImageAsset } from "./images";
import {
  importPdfPages,
  confirmedPdfPages,
  placeConfirmedPdfPages,
  type PdfImportSession,
} from "./pdf-import-session";
import type { BoardFile } from "./file-library";
import { readImageData } from "./single-image-upload";
GlobalWorkerOptions.workerSrc = workerUrl;
export default function PdfImport({
  file,
  boardId,
  originalId,
  onClose,
  onPlace,
  writable,
  canPlace,
  onBusyChange,
  onReviewFiles,
}: {
  file: File;
  boardId: string;
  originalId?: string;
  onClose: () => void;
  onPlace: (assets: ImageAsset[]) => boolean;
  writable: boolean;
  canPlace: boolean;
  onBusyChange: (busy: boolean) => void;
  onReviewFiles: () => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>(),
    [selection, setSelection] = useState("1"),
    [previewPage, setPreviewPage] = useState(1),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [placingConfirmed, setPlacingConfirmed] = useState(false),
    [status, setStatus] = useState(uiText("PDF wird geöffnet …"));
  const preview = useRef<HTMLCanvasElement>(null),
    dialog = useRef<HTMLElement>(null),
    alive = useRef(true),
    abort = useRef(new AbortController()),
    render = useRef<RenderTask | null>(null),
    session = useRef<PdfImportSession>({ originalId, assets: new Map() }),
    allowed = useRef(writable),
    placementAllowed = useRef(canPlace),
    place = useRef(onPlace);
  allowed.current = writable;
  placementAllowed.current = canPlace;
  place.current = onPlace;
  function close() {
    if (session.current.running) {
      abort.current.abort();
      render.current?.cancel();
    } else onClose();
  }
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector("button")?.focus();
    alive.current = true;
    abort.current = new AbortController();
    let task: ReturnType<typeof getDocument> | undefined;
    let disposed = false;
    const timeout = setTimeout(() => {
      if (!disposed) {
        setError(uiText("PDF konnte nicht rechtzeitig geöffnet werden."));
        setStatus("");
        void task?.destroy();
      }
    }, 30000);
    void (async () => {
      try {
        if (file.size > 5 * 1024 * 1024)
          throw new Error(uiText("Maximal 5 MB pro PDF."));
        const data = new Uint8Array(await file.arrayBuffer());
        if (disposed) return;
        task = getDocument({
          data,
          cMapUrl: "/pdfjs/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/pdfjs/standard_fonts/",
          useWasm: false,
          enableXfa: false,
          stopAtErrors: true,
          verbosity: 0,
        });
        const doc = await task.promise;
        if (disposed) return;
        clearTimeout(timeout);
        if (doc.numPages > 200)
          throw new Error(
            uiText("Maximal 200 Seiten pro PDF; zehn Seiten je Import auswählen."),
          );
        setPdf(doc);
        setSelection(
          doc.numPages <= 3
            ? doc.numPages === 1
              ? "1"
              : `1-${doc.numPages}`
            : "1",
        );
        setStatus("");
      } catch (e) {
        if (!disposed) {
          setError(
            (e as Error).name === "PasswordException"
              ? uiText("Passwortgeschützte PDFs bitte zuerst entsperren und erneut auswählen.")
              : (e as Error).message || uiText("PDF nicht lesbar."),
          );
          setStatus("");
        }
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      disposed = true;
      alive.current = false;
      clearTimeout(timeout);
      abort.current.abort();
      render.current?.cancel();
      void task?.destroy();
      previousFocus?.focus();
    };
  }, [file]);
  useEffect(() => {
    if (!pdf || !preview.current || busy) return;
    let disposed = false,
      rendering: RenderTask | undefined;
    const canvas = preview.current;
    void (async () => {
      try {
        const page = await pdf.getPage(previewPage);
        if (disposed) return;
        const raw = page.getViewport({ scale: 1 }),
          viewport = page.getViewport({
            scale: pdfScale(raw.width, raw.height, 700),
          });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        rendering = page.render({ canvas, viewport });
        await rendering.promise;
      } catch (e) {
        if (!disposed) {
          setError(uiText("Seitenvorschau fehlgeschlagen: ") + (e as Error).message);
        }
      }
    })();
    return () => {
      disposed = true;
      rendering?.cancel();
    };
  }, [pdf, previewPage, busy]);
  let pages: number[] = [],
    selectionError = "";
  try {
    if (pdf) pages = parsePages(selection, pdf.numPages);
  } catch (e) {
    selectionError = (e as Error).message;
  }
  const confirmed = confirmedPdfPages(pages, session.current);
  async function placePrepared() {
    if (
      session.current.running ||
      !confirmed.length ||
      !placementAllowed.current
    )
      return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setPlacingConfirmed(true);
    setError("");
    setStatus(uiText("Bestätigte Seiten werden geprüft …"));
    onBusyChange(true);
    try {
      await placeConfirmedPdfPages(pages, session.current, {
        signal: controller.signal,
        canPlace: () => alive.current && placementAllowed.current,
        load: (signal) =>
          api<BoardFile[]>(`/boards/${boardId}/files`, "GET", undefined, {
            signal,
          }),
        place: (assets) => place.current(assets),
      });
      if (alive.current) onClose();
    } catch (e) {
      if (alive.current)
        setError(
          controller.signal.aborted
            ? uiText("Prüfung angehalten. Es wurden keine Seiten eingefügt.")
            : (e as Error).message,
        );
    } finally {
      onBusyChange(false);
      if (alive.current) {
        setBusy(false);
        setPlacingConfirmed(false);
        setStatus("");
      }
    }
  }
  async function importPages() {
    if (
      !pdf ||
      !pages.length ||
      session.current.running ||
      session.current.uncertain
    )
      return;
    abort.current = new AbortController();
    const controller = abort.current;
    setBusy(true);
    setError("");
    onBusyChange(true);
    try {
      await importPdfPages(pages, session.current, {
        signal: controller.signal,
        canImport: () => alive.current && allowed.current,
        readOriginal: (signal) => readImageData(file, signal),
        sendOriginal: (data, signal) =>
          api(
            "/boards/" + boardId + "/files",
            "POST",
            { name: file.name, data },
            { signal },
          ),
        renderPage: async (n, signal) => {
          const page = await pdf.getPage(n);
          signal.throwIfAborted();
          const raw = page.getViewport({ scale: 1 }),
            viewport = page.getViewport({
              scale: pdfScale(raw.width, raw.height, 2048),
            }),
            canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          const task = page.render({ canvas, viewport });
          render.current = task;
          const cancel = () => task.cancel();
          signal.addEventListener("abort", cancel, { once: true });
          const timeout = setTimeout(cancel, 30000);
          try {
            await task.promise;
            signal.throwIfAborted();
            return canvas.toDataURL("image/webp", 0.95).split(",")[1];
          } finally {
            clearTimeout(timeout);
            signal.removeEventListener("abort", cancel);
            if (render.current === task) render.current = null;
            canvas.width = 0;
            canvas.height = 0;
            page.cleanup();
          }
        },
        sendPage: (n, data, signal) =>
          api(
            "/boards/" + boardId + "/images",
            "POST",
            {
              name:
                file.name.replace(/\.pdf$/i, "").slice(0, 130) +
                uiText(" - Seite ") +
                n +
                ".webp",
              data,
            },
            { signal },
          ),
        place: (assets) => place.current(assets),
        progress: (status) => {
          if (alive.current) setStatus(status);
        },
      });
      if (alive.current) onClose();
    } catch (e) {
      if (alive.current)
        setError(
          session.current.uncertain ??
            (controller.signal.aborted
              ? uiText("Import angehalten. Bestätigte Seiten bleiben vorbereitet; es wurden keine Seiten platziert.")
              : (e as Error).message),
        );
    } finally {
      onBusyChange(false);
      if (alive.current) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  return (
    <div
      className="overlay"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") close();
        if (e.key === "Tab") {
          const focusable = [
            ...(dialog.current?.querySelectorAll<HTMLElement>(
              "button:not(:disabled), input:not(:disabled)",
            ) ?? []),
          ];
          const first = focusable[0],
            last = focusable.at(-1);
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <section
        ref={dialog}
        className="dialog pdf-import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-heading"
      >
        <div className="section-heading">
          <h2 id="pdf-heading">{uiText("PDF-Seiten einfügen")}</h2>
          <button aria-label={uiText("PDF-Import schließen")} onClick={close}>
            ×
          </button>
        </div>
        <div className="pdf-content">
          <p className="pdf-filename">
            {file.name}
            {pdf ? uiText(" · {0} Seiten", pdf.numPages) : ""}
          </p>
          <p>
            {uiText("Wähle bis zu zehn Seiten. Das Original bleibt unter Dateien; die Seiten werden als Bilder eingefügt.")}
          </p>
          {pdf && (
            <>
              <div className="pdf-preview">
                <canvas
                  ref={preview}
                  aria-label={uiText("Vorschau Seite {0}", previewPage)}
                />
              </div>
              <div className="pdf-pager">
                <button
                  disabled={busy || previewPage <= 1}
                  onClick={() => setPreviewPage((p) => p - 1)}
                >
                  {uiText("Zurück")}
                </button>
                <span>
                  {uiText("Seite")} {previewPage} / {pdf.numPages}
                </span>
                <button
                  disabled={busy || previewPage >= pdf.numPages}
                  onClick={() => setPreviewPage((p) => p + 1)}
                >
                  {uiText("Weiter")}
                </button>
              </div>
              <label>
                {uiText("Seiten auswählen")}
                <input
                  autoFocus
                  value={selection}
                  disabled={busy || !!session.current.uncertain}
                  maxLength={80}
                  onChange={(e) => setSelection(e.target.value)}
                  placeholder="1-3, 5"
                  aria-describedby="pdf-selection-hint"
                />
              </label>
              <small id="pdf-selection-hint">
                {selectionError ||
                  uiText("{0} Seiten ausgewählt · z. B. 1-3, 5", pages.length)}
              </small>
            </>
          )}
        </div>
        <div className="pdf-import-feedback">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {status && <p role="status">{status}</p>}
          {!busy &&
            session.current.uncertain &&
            error !== session.current.uncertain && (
              <p>
                {uiText("Weitere Uploads bleiben wegen einer unklaren Speicherbestätigung gesperrt.")}
              </p>
            )}
          {session.current.assets.size > 0 && (
            <p role="status">
              {session.current.assets.size}{" "}
              {session.current.assets.size === 1
                ? uiText("Seite bereits vorbereitet")
                : uiText("Seiten bereits vorbereitet")}
              {uiText(". Bestätigte Seiten werden weiterverwendet.")}
            </p>
          )}
          {!busy && confirmed.length > 0 && (
            <p>
              {uiText("Bestätigte Seiten dieser Auswahl:")} {confirmed.join(", ")}{uiText(". Du kannst nur diese vorhandenen Seiten einfügen. Dabei werden keine weiteren Dateien hochgeladen.")}
            </p>
          )}
        </div>
        <div className="actions">
          <button onClick={close}>
            {busy
              ? placingConfirmed
                ? uiText("Prüfung anhalten")
                : uiText("Import anhalten")
              : uiText("Schließen")}
          </button>
          {!busy &&
            (session.current.originalId || session.current.uncertain) && (
              <button onClick={onReviewFiles}>{uiText("Dateien prüfen")}</button>
            )}
          {!busy && confirmed.length > 0 && (
            <button
              className={session.current.uncertain ? "primary" : undefined}
              disabled={!canPlace}
              onClick={() => void placePrepared()}
            >
              {uiText("Nur")} {confirmed.length} {uiText("bestätigte")}{" "}
              {confirmed.length === 1 ? uiText("Seite") : uiText("Seiten")} {uiText("einfügen")}
            </button>
          )}
          <button
            className="primary"
            disabled={
              !pdf ||
              !!selectionError ||
              busy ||
              !!session.current.uncertain ||
              !writable
            }
            onClick={() => void importPages()}
          >
            {confirmed.length > 0
              ? uiText("Alle ausgewählten Seiten einfügen")
              : uiText("Seiten einfügen")}
          </button>
        </div>
        {busy && (
          <small>
            {placingConfirmed ? (
              uiText("Die vorhandenen Seiten werden nur geprüft. Es werden keine weiteren Dateien hochgeladen.")
            ) : (
              <>
                {uiText("Anhalten beendet diesen Versuch. Bereits gespeicherte Dateien bleiben in der Dateiverwaltung; eine laufende Übertragung kann schon gespeichert sein.")}
              </>
            )}
          </small>
        )}
      </section>
    </div>
  );
}
