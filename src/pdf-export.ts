import { uiText } from "../shared/i18n.mjs";
import {
  PDFDocument,
  degrees,
  StandardFonts,
  TextRenderingMode,
  popGraphicsState,
  pushGraphicsState,
  setTextRenderingMode,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";

import { rotatePoint } from "../shared/rotation.mjs";
/** A text in board coordinates; `box` is the board area of the page image. */
export type PdfText = {
  rotation?: number;
  rotationCenter?: { x: number; y: number };
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
};
export type PdfPageInput =
  | Uint8Array
  | {
      png: Uint8Array;
      box: { x: number; y: number; width: number; height: number };
      texts: PdfText[];
    };

/** Characters the standard PDF font can encode (others become spaces). */
function encodable(font: PDFFont) {
  const cache = new Map<string, boolean>();
  return (text: string) =>
    [...text]
      .map((ch) => {
        if (ch === "\n") return ch;
        if (!cache.has(ch))
          try {
            font.encodeText(ch);
            cache.set(ch, true);
          } catch {
            cache.set(ch, false);
          }
        return cache.get(ch) ? ch : " ";
      })
      .join("");
}

/**
 * Invisible text layer over the page image (like OCR): the PDF becomes
 * searchable and text can be copied, the picture stays unchanged.
 */
export function drawTextLayer(
  page: PDFPage,
  font: PDFFont,
  texts: PdfText[],
  box: { x: number; y: number; width: number; height: number },
  layout: { x: number; y: number; width: number; height: number },
) {
  const clean = encodable(font);
  const factor = layout.width / box.width;
  page.pushOperators(
    pushGraphicsState(),
    setTextRenderingMode(TextRenderingMode.Invisible),
  );
  for (const run of texts.slice(0, 5000)) {
    const text = clean(run.text).slice(0, 5000);
    if (!text.trim()) continue;
    const size = Math.max(1, run.size * factor);
    const baseline = rotatePoint(
      { x: run.x, y: run.y + run.size },
      run.rotationCenter ?? { x: run.x, y: run.y },
      run.rotation || 0,
    );
    const left = layout.x + (baseline.x - box.x) * factor;
    const top = layout.y + layout.height - (baseline.y - box.y) * factor;
    page.drawText(text, {
      x: left,
      y: top,
      rotate: degrees(-(run.rotation || 0)),
      size,
      font,
      maxWidth: Math.max(size, run.width * factor),
      lineHeight: size * 1.3,
    });
  }
  page.pushOperators(popGraphicsState());
}

export type PdfPaper = "a4" | "a3";
export type PdfOrientation = "auto" | "portrait" | "landscape";
const papers = { a4: [595.28, 841.89], a3: [841.89, 1190.55] } as const;

export function pdfPlacement(
  width: number,
  height: number,
  paper: PdfPaper,
  orientation: PdfOrientation,
) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Object.hasOwn(papers, paper) ||
    !["auto", "portrait", "landscape"].includes(orientation)
  )
    throw new Error(
      uiText("Bitte gültiges Papierformat, Ausrichtung und Bildgröße wählen."),
    );
  const landscape =
    orientation === "landscape" || (orientation === "auto" && width > height);
  const [short, long] = papers[paper];
  const pageWidth = landscape ? long : short,
    pageHeight = landscape ? short : long;
  const margin = 28.35; // 10 mm on each side, measured in PDF points.
  const factor = Math.min(
    (pageWidth - 2 * margin) / width,
    (pageHeight - 2 * margin) / height,
  );
  const imageWidth = width * factor,
    imageHeight = height * factor;
  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - imageWidth) / 2,
    y: (pageHeight - imageHeight) / 2,
    width: imageWidth,
    height: imageHeight,
    landscape,
  };
}

/** Pages arrive sequentially to avoid retaining every source bitmap. */
export async function createPdfPages(
  pages: AsyncIterable<PdfPageInput>,
  title: string,
  paper: PdfPaper,
  orientation: PdfOrientation,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const doc = await PDFDocument.create();
  doc.setTitle(title.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160));
  doc.setCreator("WiBo");
  doc.setProducer("WiBo");
  let count = 0,
    bytesTotal = 0,
    pixelsTotal = 0;
  const orientations: boolean[] = [];
  let font: PDFFont | undefined;
  for await (const input of pages) {
    const png = input instanceof Uint8Array ? input : input.png;
    signal?.throwIfAborted();
    if (++count > 30)
      throw new Error(uiText("Bitte höchstens 30 Seiten auf einmal exportieren."));
    bytesTotal += png.byteLength;
    if (!png.byteLength || bytesTotal > 64 * 1024 * 1024)
      throw new Error(
        uiText("Die Exportgrafik ist leer oder zu groß (maximal 64 MB insgesamt)."),
      );
    const image = await doc.embedPng(png);
    pixelsTotal += image.width * image.height;
    if (
      image.width > 4096 ||
      image.height > 4096 ||
      image.width * image.height > 16000000 ||
      pixelsTotal > 64000000
    )
      throw new Error(
        uiText("Die Exportgrafik überschreitet die erlaubte Auflösung (64 Megapixel insgesamt). Bitte weniger Rahmen oder einfache Auflösung wählen."),
      );
    signal?.throwIfAborted();
    const layout = pdfPlacement(image.width, image.height, paper, orientation);
    const page = doc.addPage([layout.pageWidth, layout.pageHeight]);
    page.drawImage(image, {
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
    });
    if (!(input instanceof Uint8Array) && input.texts.length) {
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      drawTextLayer(page, font, input.texts, input.box, layout);
    }
    // Encode now so the document need not retain all decoded RGB buffers.
    await image.embed();
    orientations.push(layout.landscape);
  }
  if (!count) throw new Error(uiText("Keine Seiten zum Exportieren ausgewählt."));
  const bytes = await doc.save();
  signal?.throwIfAborted();
  return { bytes, orientations };
}

export async function createBoardPdf(
  png: PdfPageInput,
  title: string,
  paper: PdfPaper,
  orientation: PdfOrientation,
  signal?: AbortSignal,
) {
  async function* pages() {
    yield png;
  }
  const result = await createPdfPages(
    pages(),
    title,
    paper,
    orientation,
    signal,
  );
  return { bytes: result.bytes, landscape: result.orientations[0] };
}
