import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import type { Scene } from "./model";
import { exportFont, exportItems, exportTextRuns, renderSvg } from "./export";
import { loadBlob, saveBlob } from "./api";
import { ContentExport } from "./ContentExport";
import { exportFrames, frameExportPages } from "./frame-export";
import { rasterExport } from "./raster-export";
import type { PdfPaper, PdfOrientation } from "./pdf-export";

export function BoardExport({
  scene,
  selected,
  boardId,
  title,
  connected,
  canArchive = false,
}: {
  scene: Scene;
  selected: string[];
  boardId: string;
  title: string;
  connected: boolean;
  canArchive?: boolean;
}) {
  const [contentMode, setContentMode] = useState(false);
  const contentTrigger = useRef<HTMLButtonElement>(null);
  const [scope, setScope] = useState("board"),
    [format, setFormat] = useState("png"),
    [pageMode, setPageMode] = useState("single"),
    [paper, setPaper] = useState<PdfPaper>("a4"),
    [orientation, setOrientation] = useState<PdfOrientation>("auto"),
    [white, setWhite] = useState(true),
    [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [preview, setPreview] = useState("");
  const controller = useRef<AbortController>(undefined),
    previewUrl = useRef(""),
    running = useRef(false);
  useEffect(
    () => () => {
      controller.current?.abort();
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  const frameMode = format === "pdf" && pageMode === "frames";
  const frames = exportFrames(
    scene.elements,
    scope === "selection" ? selected : undefined,
  );
  async function exportBoard() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setResult("");
    const abort = new AbortController();
    controller.current = abort;
    const timeout = setTimeout(() => abort.abort(), 60000);
    try {
      const snapshot = structuredClone(scene);
      const pages = frameMode
        ? frameExportPages(
            snapshot.elements,
            scope === "selection" ? selected : undefined,
          )
        : undefined;
      const items = pages
        ? [
            ...new Map(
              pages
                .flatMap((page) => page.items)
                .map((item) => [item.id, item]),
            ).values(),
          ]
        : exportItems(
            snapshot.elements,
            scope === "selection" ? selected : undefined,
          );
      const images = new Map<string, string>();
      let imageBytes = 0;
      for (const item of items.filter((i) => i.type === "image")) {
        if (images.has(item.assetId!)) continue;
        const blob = await loadBlob(
          `/boards/${boardId}/images/${item.assetId}`,
          abort.signal,
        );
        imageBytes += blob.size;
        if (imageBytes > 20 * 1024 * 1024)
          throw new Error(
            uiText("Die Bilder sind zusammen zu groß (maximal 20 MB). Bitte eine kleinere Auswahl exportieren."),
          );
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(uiText("Bild nicht lesbar.")));
          reader.readAsDataURL(blob);
        });
        abort.signal.throwIfAborted();
        images.set(item.assetId!, data);
      }
      const canvas = document.createElement("canvas"),
        context = canvas.getContext("2d");
      if (!context)
        throw new Error(uiText("Der Browser unterstützt den Bildexport nicht."));
      const measure = (
        text: string,
        size: number,
        weight: number,
        italic: boolean,
      ) => {
        context.font = `${italic ? "italic " : ""}${weight} ${size}px ${exportFont}`;
        return context.measureText(text).width;
      };
      let blob: Blob, previewBlob: Blob;
      let dimensions: string;
      if (pages) {
        let first: Blob | undefined;
        async function* renderPages() {
          for (const [index, page] of pages!.entries()) {
            abort.signal.throwIfAborted();
            setResult(
              uiText("Seite {0} von {1} wird erstellt …", index + 1, pages!.length),
            );
            // Allow cancellation and progress painting between pages.
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            abort.signal.throwIfAborted();
            const output = renderSvg(
              snapshot,
              page.items,
              images,
              measure,
              true,
              page.box,
            );
            const raster = await rasterExport(
              output.svg,
              output.box,
              scale,
              abort.signal,
            );
            first ??= raster.blob;
            yield {
              png: new Uint8Array(await raster.blob.arrayBuffer()),
              box: output.box,
              texts: exportTextRuns(snapshot, page.items),
            };
          }
        }
        const { createPdfPages } = await import("./pdf-export");
        const pdf = await createPdfPages(
          renderPages(),
          title,
          paper,
          orientation,
          abort.signal,
        );
        blob = new Blob([new Uint8Array(pdf.bytes)], {
          type: "application/pdf",
        });
        previewBlob = first!;
        const mixed = new Set(pdf.orientations).size > 1;
        dimensions = `${pages.length} ${pages.length === 1 ? uiText("Seite") : uiText("Seiten")} · ${paper.toUpperCase()} · ${mixed ? uiText("Gemischte Ausrichtung") : pdf.orientations[0] ? uiText("Querformat") : uiText("Hochformat")}`;
      } else {
        const { svg, box } = renderSvg(
          snapshot,
          items,
          images,
          measure,
          format === "pdf" || white,
        );
        blob = new Blob([svg], { type: "image/svg+xml" });
        previewBlob = blob;
        dimensions = uiText("{0} × {1} Boardpunkte", Math.round(box.width), Math.round(box.height));
        if (format === "png" || format === "pdf") {
          const raster = await rasterExport(svg, box, scale, abort.signal);
          blob = previewBlob = raster.blob;
          dimensions = uiText("{0} × {1} Pixel", raster.width, raster.height);
          if (format === "pdf") {
            const { createBoardPdf } = await import("./pdf-export");
            const pdf = await createBoardPdf(
              {
                png: new Uint8Array(await blob.arrayBuffer()),
                box,
                texts: exportTextRuns(snapshot, items),
              },
              title,
              paper,
              orientation,
              abort.signal,
            );
            blob = new Blob([new Uint8Array(pdf.bytes)], {
              type: "application/pdf",
            });
            dimensions = uiText("1 Seite · {0} {1} · {2}", paper.toUpperCase(), pdf.landscape ? uiText("Querformat") : uiText("Hochformat"), dimensions);
          }
        }
      }
      abort.signal.throwIfAborted();
      const name =
        (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120) ||
          "Board") +
        (scope === "selection" ? uiText(" - Auswahl") : "") +
        (frameMode ? uiText(" - Rahmen") : "") +
        "." +
        format;
      saveBlob(blob, name);
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = URL.createObjectURL(previewBlob);
      setPreview(previewUrl.current);
      setResult(
        uiText("{0} {1} · {2} · Download erstellt.", items.length, items.length === 1 ? uiText("Objekt") : uiText("Objekte"), dimensions),
      );
    } catch (e) {
      setResult("");
      if (controller.current === abort)
        setError(
          abort.signal.aborted
            ? uiText("Export abgebrochen oder Zeitlimit erreicht.")
            : (e as Error).message,
        );
    } finally {
      clearTimeout(timeout);
      running.current = false;
      if (controller.current === abort) setBusy(false);
    }
  }
  if (contentMode)
    return (
      <ContentExport
        scene={scene}
        selected={selected}
        title={title}
        connected={connected}
        onBack={() => {
          setContentMode(false);
          requestAnimationFrame(() => contentTrigger.current?.focus());
        }}
      />
    );
  return (
    <div className="export-options">
      <button
        ref={contentTrigger}
        disabled={busy}
        onClick={() => setContentMode(true)}
      >
        {uiText("Texte und CSV exportieren")}
      </button>
      <p>
        {uiText("Board oder Auswahl als Bilddatei oder PDF herunterladen. Gruppen und Rahmeninhalte bleiben zusammen.")}
      </p>
      <label>
        {uiText("Bereich")}
        <select
          value={scope}
          disabled={busy}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="board">{uiText("Gesamtes Board")}</option>
          <option value="selection" disabled={!selected.length}>
            {uiText("Aktuelle Auswahl")}
          </option>
        </select>
      </label>
      <label>
        Format
        <select
          value={format}
          disabled={busy}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="png">{uiText("PNG · Bild")}</option>
          <option value="svg">{uiText("SVG · Vektorgrafik")}</option>
          <option value="pdf">{uiText("PDF · Dokument")}</option>
        </select>
      </label>
      {format === "pdf" && (
        <>
          <label>
            {uiText("Seiten")}
            <select
              value={pageMode}
              disabled={busy}
              onChange={(e) => setPageMode(e.target.value)}
            >
              <option value="single">{uiText("Eine Seite")}</option>
              <option value="frames">{uiText("Eine Seite je Rahmen")}</option>
            </select>
          </label>
          {frameMode && (
            <div>
              <p>
                {frames.length} {uiText("Rahmen · Reihenfolge wie in der Rahmenübersicht. Bei „Aktuelle Auswahl“ zählen nur ausdrücklich ausgewählte Rahmen. Inhalte werden an den Rahmengrenzen zugeschnitten; Gruppen außerhalb des Rahmens werden nicht ergänzt.")}
              </p>
              {!frames.length ? (
                <p role="status">{uiText("Keine Rahmen in diesem Bereich.")}</p>
              ) : (
                <ol className="export-frame-list" aria-label={uiText("PDF-Seiten")}>
                  {frames.slice(0, 30).map((frame, index) => (
                    <li key={frame.id}>
                      {frame.text || uiText("Rahmen {0}", index + 1)}
                    </li>
                  ))}
                </ol>
              )}
              {frames.length > 30 && (
                <p role="alert">
                  {uiText("Maximal 30 Rahmen. Bitte eine kleinere Auswahl treffen.")}
                </p>
              )}
              <small>
                {uiText("Maximal 64 Megapixel und 64 MB Grafikdaten insgesamt. Die Vorschau zeigt die erste Seite ohne Papierränder.")}
              </small>
            </div>
          )}
          <label>
            {uiText("Papierformat")}
            <select
              disabled={busy}
              value={paper}
              onChange={(e) => setPaper(e.target.value as PdfPaper)}
            >
              <option value="a4">A4</option>
              <option value="a3">A3</option>
            </select>
          </label>
          <label>
            {uiText("Seitenausrichtung")}
            <select
              disabled={busy}
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as PdfOrientation)}
            >
              <option value="auto">{uiText("Automatisch passend zum Inhalt")}</option>
              <option value="portrait">{uiText("Hochformat")}</option>
              <option value="landscape">{uiText("Querformat")}</option>
            </select>
          </label>
          <p>
            {uiText("Jede Seite erhält einen weißen Hintergrund und 10 mm Rand. Große Boards können dabei sehr klein werden; für Details eine kleinere Auswahl exportieren. Texte und Formen werden als Bild eingebettet und sind im PDF nicht durchsuchbar.")}
          </p>
        </>
      )}
      {(format === "png" || format === "pdf") && (
        <label>
          {uiText("Auflösung")}
          <select
            value={scale}
            disabled={busy}
            onChange={(e) => setScale(Number(e.target.value))}
          >
            <option value={1}>{uiText("Einfach (1×)")}</option>
            <option value={2}>{uiText("Doppelt (2×)")}</option>
          </select>
        </label>
      )}
      {format !== "pdf" && (
        <label>
          {uiText("Hintergrund")}
          <select
            value={white ? "white" : "transparent"}
            disabled={busy}
            onChange={(e) => setWhite(e.target.value === "white")}
          >
            <option value="white">{uiText("Weiß")}</option>
            <option value="transparent">Transparent</option>
          </select>
        </label>
      )}
      <small>
        {uiText("PNG und PDF: maximal 4.096 Pixel je Bildkante und 16 Megapixel. Schriften und Umbrüche können außerhalb von WiBo leicht abweichen. PDF-Seiten bleiben Bilder.")}
      </small>
      <button
        className="primary"
        disabled={busy || (frameMode && (!frames.length || frames.length > 30))}
        onClick={() => void exportBoard()}
      >
        {busy
          ? uiText("Export wird erstellt …")
          : uiText("{0} herunterladen", format.toUpperCase())}
      </button>
      {busy && (
        <button onClick={() => controller.current?.abort()}>
          {uiText("Export abbrechen")}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && <p role="status">{result}</p>}
      {preview && (
        <img
          className="export-preview"
          src={preview}
          alt={uiText("Vorschau des zuletzt erstellten Exports")}
        />
      )}
      <hr />
      <button
        disabled={busy}
        onClick={() =>
          saveBlob(
            new Blob(
              [
                JSON.stringify(
                  { format: "wibo", version: 1, ...scene },
                  null,
                  2,
                ),
              ],
              { type: "application/json" },
            ),
            "Board.wibo.json",
          )
        }
      >
        {uiText("Boarddaten als JSON")}
      </button>
      <small>{uiText("JSON enthält Bildreferenzen, keine Bilddateien.")}</small>
      {canArchive && (
        <>
          <a
            className="button"
            href={`/api/boards/${encodeURIComponent(boardId)}/archive`}
            download
          >
            {uiText("Boardarchiv herunterladen (.wibo.tar)")}
          </a>
          <small>
            {uiText("Vollständige Sicherung mit allen verwendeten Dateien. Lässt sich in jeder WiBo-Instanz unter „Alle Boards → Board importieren“ wieder einlesen. Kommentare, Abstimmungen und Versionen sind nicht enthalten.")}
          </small>
        </>
      )}
    </div>
  );
}
