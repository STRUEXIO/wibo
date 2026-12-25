import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { pdfScale } from "./pdf";
import { pdfTextPreview } from "./file-preview";
GlobalWorkerOptions.workerSrc = workerUrl;

export default function PdfPreview({
  blob,
}: {
  blob: Blob;
  onClose: () => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>(),
    [pageNumber, setPageNumber] = useState(1),
    [error, setError] = useState(""),
    [rendering, setRendering] = useState(true),
    [pageText, setPageText] = useState(""),
    [showText, setShowText] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let disposed = false,
      task: ReturnType<typeof getDocument> | undefined,
      timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      void task?.destroy();
      if (!disposed) setError(uiText("PDF konnte nicht rechtzeitig geöffnet werden."));
    }, 30000);
    void (async () => {
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        if (disposed || timedOut) return;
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
        if (disposed || timedOut) return;
        if (doc.numPages > 200) {
          setError(
            uiText("Die Vorschau unterstützt höchstens 200 PDF-Seiten. Bitte die Datei herunterladen."),
          );
          void task.destroy();
          return;
        }
        setPdf(doc);
      } catch (e) {
        if (!disposed && !timedOut)
          setError(
            (e as Error).name === "PasswordException"
              ? uiText("Passwortgeschützte PDFs können hier nicht angezeigt werden. Bitte herunterladen und lokal öffnen.")
              : uiText("PDF konnte nicht gelesen werden. Bitte die Datei prüfen oder herunterladen."),
          );
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      void task?.destroy();
    };
  }, [blob]);
  useEffect(() => {
    if (!pdf || !canvas.current) return;
    let disposed = false,
      timedOut = false,
      render: RenderTask | undefined;
    const target = canvas.current;
    setRendering(true);
    setPageText("");
    setError("");
    const timeout = setTimeout(() => {
      timedOut = true;
      render?.cancel();
      if (!disposed) {
        setError(uiText("Diese PDF-Seite konnte nicht rechtzeitig angezeigt werden."));
        setRendering(false);
      }
    }, 30000);
    void (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (disposed || timedOut) return;
        const raw = page.getViewport({ scale: 1 }),
          viewport = page.getViewport({
            scale: pdfScale(raw.width, raw.height, 1600),
          });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        render = page.render({ canvas: target, viewport });
        await render.promise;
        const content = await page.getTextContent();
        if (disposed || timedOut) return;
        setPageText(
          pdfTextPreview(content.items.filter((item) => "str" in item)),
        );
        setRendering(false);
      } catch (e) {
        if (!disposed && !timedOut) {
          setError(uiText("Diese PDF-Seite konnte nicht angezeigt werden."));
          setRendering(false);
        }
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      render?.cancel();
    };
  }, [pdf, pageNumber]);
  return (
    <div className="pdf-preview-reader">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!pdf && !error && <p role="status">{uiText("PDF wird geöffnet …")}</p>}
      {pdf && (
        <>
          <div className="pdf-preview-controls">
            <button
              disabled={pageNumber === 1}
              onClick={() => setPageNumber((n) => n - 1)}
            >
              {uiText("Vorherige Seite")}
            </button>
            <label>
              {uiText("PDF-Seite")}
              <select
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value))}
              >
                {Array.from({ length: pdf.numPages }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {index + 1} / {pdf.numPages}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={pageNumber === pdf.numPages}
              onClick={() => setPageNumber((n) => n + 1)}
            >
              {uiText("Nächste Seite")}
            </button>
          </div>
          <p role="status">
            {uiText("Seite")} {pageNumber} {uiText("von")} {pdf.numPages}
            {rendering ? uiText(" wird angezeigt …") : ""}
          </p>
          <button
            aria-expanded={showText}
            onClick={() => setShowText((value) => !value)}
          >
            {showText ? uiText("Seitentext ausblenden") : uiText("Seitentext anzeigen")}
          </button>
        </>
      )}
      <div
        className="file-preview-surface"
        role="region"
        aria-label={uiText("PDF-Vorschaufläche")}
        tabIndex={0}
        hidden={!pdf || !!error || rendering}
      >
        <canvas
          ref={canvas}
          role="img"
          aria-label={uiText("PDF-Vorschau Seite {0}", pageNumber)}
        />
      </div>
      {pdf && showText && !rendering && !error && (
        <>
          <small>
            {uiText("Ausgelesener Seitentext, bis 100.000 Zeichen. Die Lesereihenfolge kann vom Layout abweichen; gescannte Seiten enthalten möglicherweise keinen Text.")}
          </small>
          <pre
            className="file-preview-text"
            tabIndex={0}
            aria-label={uiText("Text der PDF-Seite {0}", pageNumber)}
          >
            {pageText || uiText("Kein auslesbarer Text auf dieser Seite.")}
          </pre>
        </>
      )}
    </div>
  );
}
