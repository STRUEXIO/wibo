import { uiText } from "../shared/i18n.mjs";
import { newItem, type Scene } from "./model.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { readTable, type TableOptions } from "./table-import.ts";

export type NoteMode = "single" | "lines" | "table" | "csv";
export type NotePlan = {
  notes: { text: string; row: number; column: number }[];
  rows: number;
  columns: number;
};
export const NOTE_TEXT_LIMIT = 50000;

// TSV copied from spreadsheets may quote cells containing tabs or line breaks.
// Interpret only delimiters/quotes, never formulas, markup or URLs.
function tableRows(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
    } else if (char === "\t" || char === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      closed = false;
      if (char === "\n") rows.push([]);
    } else if (char === '"' && !cell && !closed) quoted = true;
    else {
      if (closed)
        throw new Error(
          uiText("Nach einem schließenden Anführungszeichen muss ein Tabulator oder Zeilenumbruch folgen."),
        );
      cell += char;
    }
  }
  if (quoted)
    throw new Error(
      uiText("Eine Tabellenzelle hat ein nicht geschlossenes Anführungszeichen."),
    );
  rows.at(-1)!.push(cell);
  return rows;
}

export function planNotes(
  text: string,
  mode: NoteMode,
  columns = 3,
  options: TableOptions = { delimiter: "auto", skipHeader: false },
): NotePlan {
  if (text.length > NOTE_TEXT_LIMIT)
    throw new Error(
      uiText("Maximal 50.000 Zeichen je Import. Bitte den Text aufteilen."),
    );
  if (!Number.isInteger(columns) || columns < 1 || columns > 8)
    throw new Error(uiText("Bitte 1 bis 8 Spalten wählen."));
  const normalized = text.replace(/\r\n?/g, "\n");
  let notes: NotePlan["notes"];
  if (mode === "table" || mode === "csv") {
    const rows =
      mode === "csv"
        ? readTable(normalized, options.delimiter).rows
        : tableRows(normalized);
    // Header means the first record, including an intentionally empty header.
    if (mode === "csv" && options.skipHeader) rows.shift();
    notes = rows.flatMap((row, r) =>
      row.flatMap((cell, c) =>
        cell.trim() ? [{ text: cell.trim(), row: r, column: c }] : [],
      ),
    );
    // Keep gaps within the table, discard empty outer margins.
    const minRow = Math.min(...notes.map((n) => n.row));
    const minColumn = Math.min(...notes.map((n) => n.column));
    notes = notes.map((n) => ({
      ...n,
      row: n.row - minRow,
      column: n.column - minColumn,
    }));
  } else {
    const texts = (mode === "single" ? [normalized] : normalized.split("\n"))
      .map((t) => t.trim())
      .filter(Boolean);
    notes = texts.map((text, i) => ({
      text,
      row: Math.floor(i / columns),
      column: i % columns,
    }));
  }
  if (!notes.length)
    throw new Error(uiText("Bitte Text für mindestens eine Notiz eingeben."));
  if (notes.length > 100)
    throw new Error(uiText("Maximal 100 Notizen je Import. Bitte den Text aufteilen."));
  if (notes.some((n) => n.text.length > 5000))
    throw new Error(
      uiText("Eine Notiz enthält mehr als 5.000 Zeichen. Bitte den Text weiter aufteilen."),
    );
  const result = {
    notes,
    rows: Math.max(...notes.map((n) => n.row)) + 1,
    columns: Math.max(...notes.map((n) => n.column)) + 1,
  };
  if (result.rows > 100 || result.columns > 100)
    throw new Error(
      uiText("Der Tabellenbereich darf höchstens 100 Zeilen und 100 Spalten umfassen."),
    );
  return result;
}

export function noteItems(
  text: string,
  mode: NoteMode,
  columns: number,
  color: string,
  center: { x: number; y: number },
  scene: Scene,
  options?: TableOptions,
) {
  const plan = planNotes(text, mode, columns, options);
  if (scene.elements.length + plan.notes.length > 10000)
    throw new Error(
      uiText("Das Board hat nicht mehr genug Platz (maximal 10.000 Objekte einschließlich Verlauf)."),
    );
  const width = 240,
    height = 180,
    gap = 24;
  const left = center.x - (plan.columns * (width + gap) - gap) / 2;
  const top = center.y - (plan.rows * (height + gap) - gap) / 2;
  const z = Math.max(0, ...scene.elements.map((i) => i.z ?? 0));
  const items = plan.notes.map((n, i) => ({
    ...newItem(
      "rectangle",
      left + n.column * (width + gap),
      top + n.row * (height + gap),
      color,
    ),
    width,
    height,
    text: n.text,
    z: z + i + 1,
  }));
  if (!sceneSchema.safeParse({ elements: items, files: {} }).success)
    throw new Error(
      uiText("Die Notizen können an dieser Position nicht eingefügt werden. Bitte näher zur Boardmitte navigieren."),
    );
  return items;
}

export function isBoardClipboard(text: string) {
  // Include malformed WiBo envelopes so they get a useful validation error.
  return /^\s*\{/.test(text) && /"format"\s*:\s*"wibo\/clipboard"/.test(text);
}
