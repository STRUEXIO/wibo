import { uiText, uiLocale } from "../shared/i18n.mjs";
import { newItem, type Item } from "./model.ts";
import { parseTable } from "./table-import.ts";

export const TABLE_MAX_ROWS = 50;
export const TABLE_MAX_COLUMNS = 20;
export const TABLE_MAX_CELL = 1000;
export const TABLE_MAX_TEXT = 20000;
export const TABLE_ROW_HEIGHT = 40;
export const TABLE_COLUMN_WIDTH = 160;

/** All cell texts in reading order (search, screen readers, export). */
export function tableText(item: Item, separator = " · ") {
  return (item.tableCells || [])
    .flat()
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(separator);
}

/** A new table centered on a board point. */
export function newTable(
  point: { x: number; y: number },
  rows = 3,
  columns = 3,
  cells?: string[][],
): Item {
  const grid =
    cells ?? Array.from({ length: rows }, () => Array(columns).fill(""));
  const width = TABLE_COLUMN_WIDTH * grid[0].length,
    height = TABLE_ROW_HEIGHT * grid.length;
  return {
    ...newItem(
      "table",
      Math.round(point.x - width / 2),
      Math.round(point.y - height / 2),
      "#e6f3ed",
    ),
    width,
    height,
    text: "",
    tableCells: grid,
    tableHeader: true,
  };
}

/** Throws a readable message if the grid exceeds the limits. */
export function checkTable(cells: string[][]) {
  if (!cells.length || cells.length > TABLE_MAX_ROWS)
    throw new Error(uiText("Eine Tabelle hat 1 bis {0} Zeilen.", TABLE_MAX_ROWS));
  const columns = cells[0].length;
  if (!columns || columns > TABLE_MAX_COLUMNS)
    throw new Error(uiText("Eine Tabelle hat 1 bis {0} Spalten.", TABLE_MAX_COLUMNS));
  if (cells.some((row) => row.length !== columns))
    throw new Error(uiText("Alle Zeilen brauchen gleich viele Spalten."));
  if (cells.some((row) => row.some((cell) => cell.length > TABLE_MAX_CELL)))
    throw new Error(
      uiText("Eine Zelle darf höchstens {0} Zeichen haben.", TABLE_MAX_CELL),
    );
  if (cells.flat().reduce((sum, cell) => sum + cell.length, 0) > TABLE_MAX_TEXT)
    throw new Error(
      uiText("Eine Tabelle darf höchstens {0} Zeichen enthalten.", TABLE_MAX_TEXT.toLocaleString(uiLocale())),
    );
  return cells;
}

export function insertRow(cells: string[][], at: number) {
  const next = cells.map((row) => [...row]);
  next.splice(at, 0, Array(cells[0].length).fill(""));
  return checkTable(next);
}
export function insertColumn(cells: string[][], at: number) {
  return checkTable(
    cells.map((row) => {
      const next = [...row];
      next.splice(at, 0, "");
      return next;
    }),
  );
}
export function removeRow(cells: string[][], at: number) {
  if (cells.length === 1) throw new Error(uiText("Die letzte Zeile bleibt erhalten."));
  return cells.filter((_, index) => index !== at).map((row) => [...row]);
}
export function removeColumn(cells: string[][], at: number) {
  if (cells[0].length === 1)
    throw new Error(uiText("Die letzte Spalte bleibt erhalten."));
  return cells.map((row) => row.filter((_, index) => index !== at));
}

/**
 * Paste tab-separated text (spreadsheet clipboard) starting at a cell; the
 * table grows to fit. Returns undefined for plain single-cell text.
 */
export function pasteCells(
  cells: string[][],
  row: number,
  column: number,
  text: string,
) {
  if (!text.includes("\t") && !text.replace(/\r?\n$/, "").includes("\n"))
    return undefined;
  const block = parseTable(text.replace(/\r?\n$/, ""), "\t");
  const width = Math.max(...block.map((r) => r.length));
  const rows = Math.max(cells.length, row + block.length),
    columns = Math.max(cells[0].length, column + width);
  const next = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => cells[r]?.[c] ?? ""),
  );
  block.forEach((values, r) =>
    values.forEach((value, c) => (next[row + r][column + c] = value)),
  );
  return checkTable(next);
}

/**
 * New size after the grid changed: existing rows and columns keep their
 * current size, added ones get the average size.
 */
export function resizedTable(item: Item, cells: string[][]) {
  const old = item.tableCells || [[""]];
  const rowHeight = item.height / old.length,
    columnWidth = item.width / old[0].length;
  return {
    width: Math.min(10000, Math.round(columnWidth * cells[0].length)),
    height: Math.min(10000, Math.round(rowHeight * cells.length)),
  };
}

/** Markdown representation for text export. */
export function tableMarkdown(item: Item) {
  const cells = item.tableCells || [];
  if (!cells.length) return "";
  const line = (row: string[]) =>
    "| " +
    row
      .map((c) => c.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " "))
      .join(" | ") +
    " |";
  const [head, ...rest] = item.tableHeader
    ? cells
    : [cells[0].map(() => ""), ...cells];
  return [
    line(head),
    "| " + head.map(() => "---").join(" | ") + " |",
    ...rest.map(line),
  ].join("\n");
}

/** Relative column widths (equal when unset), normalized to sum 1. */
export function columnFractions(item: Item) {
  const count = item.tableCells?.[0]?.length || 1;
  const weights =
    item.tableColumnWidths?.length === count
      ? item.tableColumnWidths
      : Array(count).fill(1);
  const total = weights.reduce((sum, w) => sum + w, 0);
  return weights.map((w) => w / total);
}
/** Drag the border right of column `index` by `dx` board points. */
export function dragColumnBorder(item: Item, index: number, dx: number) {
  const fractions = columnFractions(item);
  const widths = fractions.map((f) => f * item.width);
  const min = 40;
  const pair = widths[index] + widths[index + 1];
  const left = Math.max(min, Math.min(pair - min, widths[index] + dx));
  widths[index] = left;
  widths[index + 1] = pair - left;
  return widths.map((w) => Math.round((w / item.width) * 10000) / 100);
}
/** Keep widths and colors in shape after rows/columns changed. */
export function reshapeExtras(
  item: Item,
  cells: string[][],
  ops: { widths?: number[]; colors?: string[][] } = {},
) {
  const columns = cells[0].length;
  const widths = ops.widths ?? item.tableColumnWidths;
  const colors = ops.colors ?? item.tableCellColors;
  const fixedWidths = widths && widths.length === columns ? widths : undefined;
  const fixedColors = colors
    ? cells.map((row, r) => row.map((_, c) => colors[r]?.[c] ?? ""))
    : undefined;
  return {
    tableColumnWidths: fixedWidths,
    tableCellColors: fixedColors?.some((row) => row.some(Boolean))
      ? fixedColors
      : undefined,
  };
}
