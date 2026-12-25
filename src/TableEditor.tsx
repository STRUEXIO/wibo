import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import {
  checkTable,
  insertColumn,
  insertRow,
  pasteCells,
  removeColumn,
  removeRow,
  TABLE_MAX_CELL,
} from "./table";

export type TableChange = {
  cells: string[][];
  header: boolean;
  colors?: string[][];
  widths?: number[];
};
type Grid = { cells: string[][]; colors: string[][]; widths?: number[] };
const cellColors = () => [
  ["", uiText("Keine")],
  ["#e6f3ed", uiText("Grün")],
  ["#fff6c7", uiText("Gelb")],
  ["#ffe0d6", uiText("Rot")],
  ["#dcebff", uiText("Blau")],
  ["#ece3ff", uiText("Lila")],
  ["#eeeeee", uiText("Grau")],
] as const;
const average = (w: number[]) => w.reduce((a, b) => a + b, 0) / w.length;
const gridOps = {
  insertRow: (g: Grid, at: number): Grid => ({
    ...g,
    cells: insertRow(g.cells, at),
    colors: insertRow(g.colors, at),
  }),
  insertColumn: (g: Grid, at: number): Grid => {
    const widths = g.widths && [...g.widths];
    widths?.splice(at, 0, average(g.widths!));
    return {
      cells: insertColumn(g.cells, at),
      colors: insertColumn(g.colors, at),
      widths,
    };
  },
  removeRow: (g: Grid, at: number): Grid => ({
    ...g,
    cells: removeRow(g.cells, at),
    colors: removeRow(g.colors, at),
  }),
  removeColumn: (g: Grid, at: number): Grid => ({
    cells: removeColumn(g.cells, at),
    colors: removeColumn(g.colors, at),
    widths: g.widths?.filter((_, i) => i !== at),
  }),
};

/** Grid editor for a table object; spreadsheet clipboard can be pasted. */
export default function TableEditor({
  table,
  start,
  onClose,
  onApply,
}: {
  table: Item;
  start?: { row: number; column: number };
  onClose: () => void;
  onApply: (change: TableChange) => void;
}) {
  const [grid, setGrid] = useState<Grid>(() => {
    const cells = (table.tableCells || [[""]]).map((row) => [...row]);
    return {
      cells,
      colors: cells.map((row, r) =>
        row.map((_, c) => table.tableCellColors?.[r]?.[c] ?? ""),
      ),
      widths: table.tableColumnWidths && [...table.tableColumnWidths],
    };
  });
  const cells = grid.cells;
  const setCells = (next: string[][]) =>
    setGrid((g) => ({
      ...g,
      cells: next,
      colors: next.map((row, r) => row.map((_, c) => g.colors[r]?.[c] ?? "")),
      widths:
        g.widths && g.widths.length === next[0].length
          ? g.widths
          : g.widths && [
              ...g.widths,
              ...Array(Math.max(0, next[0].length - g.widths.length)).fill(
                average(g.widths),
              ),
            ],
    }));
  const [header, setHeader] = useState(!!table.tableHeader);
  const [focus, setFocus] = useState(start ?? { row: 0, column: 0 });
  useEffect(() => {
    if (start) focusCell(start.row, start.column);
  }, []);
  const [error, setError] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const focusCell = (row: number, column: number) =>
    requestAnimationFrame(() =>
      gridRef.current
        ?.querySelector<HTMLTextAreaElement>(`[data-cell="${row}-${column}"]`)
        ?.focus(),
    );
  function edit(task: () => { grid: Grid; row?: number; column?: number }) {
    try {
      const result = task();
      setGrid(result.grid);
      const next = { ...result, cells: result.grid.cells };
      setError("");
      const row = Math.min(next.row ?? focus.row, next.cells.length - 1),
        column = Math.min(
          next.column ?? focus.column,
          next.cells[0].length - 1,
        );
      setFocus({ row, column });
      focusCell(row, column);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const { row, column } = focus;
  return (
    <Dialog title={uiText("Tabelle bearbeiten")} busy={false} onClose={onClose}>
      <form
        className="table-editor"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          try {
            onApply({
              cells: checkTable(cells),
              header,
              colors: grid.colors,
              widths: grid.widths,
            });
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <div
          className="table-editor-tools"
          role="toolbar"
          aria-label={uiText("Zeilen und Spalten")}
        >
          <button
            type="button"
            onClick={() =>
              edit(() => ({ grid: gridOps.insertRow(grid, row), row }))
            }
          >
            {uiText("Zeile darüber")}
          </button>
          <button
            type="button"
            onClick={() =>
              edit(() => ({
                grid: gridOps.insertRow(grid, row + 1),
                row: row + 1,
              }))
            }
          >
            {uiText("Zeile darunter")}
          </button>
          <button
            type="button"
            disabled={cells.length === 1}
            onClick={() => edit(() => ({ grid: gridOps.removeRow(grid, row) }))}
          >
            {uiText("Zeile löschen")}
          </button>
          <button
            type="button"
            onClick={() =>
              edit(() => ({ grid: gridOps.insertColumn(grid, column), column }))
            }
          >
            {uiText("Spalte links")}
          </button>
          <button
            type="button"
            onClick={() =>
              edit(() => ({
                grid: gridOps.insertColumn(grid, column + 1),
                column: column + 1,
              }))
            }
          >
            {uiText("Spalte rechts")}
          </button>
          <button
            type="button"
            disabled={cells[0].length === 1}
            onClick={() =>
              edit(() => ({ grid: gridOps.removeColumn(grid, column) }))
            }
          >
            {uiText("Spalte löschen")}
          </button>
        </div>
        <div
          className="table-editor-colors"
          role="group"
          aria-label={uiText("Farbe der ausgewählten Zelle")}
        >
          <span>{uiText("Zellfarbe:")}</span>
          {cellColors().map(([value, name]) => (
            <button
              key={name}
              type="button"
              title={name}
              aria-label={uiText("Zellfarbe {0}", name)}
              aria-pressed={(grid.colors[row]?.[column] ?? "") === value}
              style={{ background: value || "#ffffff" }}
              onClick={() => {
                setGrid((g) => ({
                  ...g,
                  colors: g.colors.map((line, r) =>
                    line.map((color, c) =>
                      r === row && c === column ? value : color,
                    ),
                  ),
                }));
                focusCell(row, column);
              }}
            >
              {value ? "" : "∅"}
            </button>
          ))}
        </div>
        <div className="table-editor-grid" ref={gridRef}>
          <table>
            <tbody>
              {cells.map((values, r) => (
                <tr key={r} className={header && r === 0 ? "head" : undefined}>
                  {values.map((value, c) => (
                    <td
                      key={c}
                      style={
                        grid.colors[r]?.[c]
                          ? { background: grid.colors[r][c] }
                          : undefined
                      }
                    >
                      <textarea
                        data-cell={`${r}-${c}`}
                        aria-label={uiText("Zeile {0}, Spalte {1}", r + 1, c + 1)}
                        rows={1}
                        maxLength={TABLE_MAX_CELL}
                        value={value}
                        onFocus={() => setFocus({ row: r, column: c })}
                        onChange={(e) => {
                          const next = cells.map((line) => [...line]);
                          next[r][c] = e.target.value;
                          setCells(next);
                        }}
                        onPaste={(e) => {
                          const text = e.clipboardData.getData("text/plain");
                          let next: string[][] | undefined;
                          try {
                            next = pasteCells(cells, r, c, text);
                          } catch (err) {
                            e.preventDefault();
                            setError((err as Error).message);
                            return;
                          }
                          if (!next) return;
                          e.preventDefault();
                          setCells(next);
                          setError("");
                        }}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter")
                            return;
                          if (e.key === "Enter" && !e.shiftKey) {
                            // Enter: next row (new row at the end), Shift+Enter: line break.
                            e.preventDefault();
                            if (r + 1 < cells.length) focusCell(r + 1, c);
                            else
                              edit(() => ({
                                grid: gridOps.insertRow(grid, r + 1),
                                row: r + 1,
                              }));
                          }
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={header}
            onChange={(e) => setHeader(e.target.checked)}
          />{" "}
          {uiText("Erste Zeile als Kopfzeile hervorheben")}
        </label>
        <small className="muted">
          {uiText("Tab: nächste Zelle · Enter: Zelle darunter · Umschalt+Enter: Zeilenumbruch · Aus Excel oder Calc kopierte Bereiche lassen sich direkt einfügen.")}
        </small>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={onClose}>
            {uiText("Abbrechen")}
          </button>
          <button type="submit" className="primary">
            {uiText("Übernehmen")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
