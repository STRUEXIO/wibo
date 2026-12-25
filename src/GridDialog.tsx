import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { bounds } from "./editor";
import { gridPreview, type GridDraft, type GridOptions } from "./grid-layout";

export default function GridDialog({
  draft,
  onApply,
  onClose,
}: {
  draft: GridDraft;
  onApply: (options: GridOptions) => void;
  onClose: () => void;
}) {
  const [columns, setColumns] = useState(
    String(Math.min(20, Math.ceil(Math.sqrt(draft.units.length)))),
  );
  const [gapX, setGapX] = useState("40"),
    [gapY, setGapY] = useState("40"),
    [order, setOrder] = useState<GridOptions["order"]>("vertical"),
    [error, setError] = useState("");
  const number = (value: string) => (value.trim() ? Number(value) : NaN);
  const options: GridOptions = {
    columns: number(columns),
    gapX: number(gapX),
    gapY: number(gapY),
    order,
  };
  let preview: ReturnType<typeof gridPreview> | undefined,
    issue = "";
  try {
    preview = gridPreview(draft, options);
  } catch (e) {
    issue = (e as Error).message;
  }
  const format = (n: number) =>
    n.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Auswahl aufräumen")} busy={false} onClose={onClose}>
        <form
          className="geometry-form grid-layout-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!preview || issue) return;
            try {
              onApply(options);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            {draft.units.length} {uiText("Einheiten mit")}{" "}
            {draft.units.reduce((sum, u) => sum + u.items.length, 0)} {uiText("Elementen. Gruppen und Rahmen samt Inhalt bleiben zusammen. Die linke obere Ecke der gesamten Auswahl bleibt fest.")}
          </p>
          <div className="geometry-fields">
            <label>
              {uiText("Spalten")}
              <input
                type="number"
                min={1}
                max={Math.min(20, draft.units.length)}
                step={1}
                value={columns}
                onChange={(e) => {
                  setColumns(e.target.value);
                  setError("");
                }}
              />
            </label>
            <label>
              {uiText("Reihenfolge")}
              <select
                value={order}
                onChange={(e) => {
                  setOrder(e.target.value as GridOptions["order"]);
                  setError("");
                }}
              >
                <option value="vertical">{uiText("Oben nach unten")}</option>
                <option value="horizontal">{uiText("Links nach rechts")}</option>
              </select>
            </label>
            <label>
              {uiText("Spaltenabstand")}
              <input
                type="number"
                min={0}
                max={1000}
                step="any"
                value={gapX}
                onChange={(e) => {
                  setGapX(e.target.value);
                  setError("");
                }}
              />
            </label>
            <label>
              {uiText("Zeilenabstand")}
              <input
                type="number"
                min={0}
                max={1000}
                step="any"
                value={gapY}
                onChange={(e) => {
                  setGapY(e.target.value);
                  setError("");
                }}
              />
            </label>
          </div>
          <small>
            {uiText("Sortiert von oben nach unten oder links nach rechts, danach zeilenweise ins Raster. Jede Spalte und Zeile richtet sich nach ihrem größten Element; kleinere Einheiten stehen links oben. Abstände in Boardpunkten.")}
          </small>
          {preview && (
            <>
              <div className="grid-layout-previews">
                {(["before", "after"] as const).map((kind) => {
                  const total = bounds(preview!.placements.map((p) => p[kind])),
                    scale = Math.min(
                      280 / Math.max(1, total.width),
                      150 / Math.max(1, total.height),
                    );
                  return (
                    <figure key={kind}>
                      <figcaption>
                        {kind === "before" ? uiText("Bisher") : uiText("Danach")}
                      </figcaption>
                      <svg
                        viewBox="0 0 320 190"
                        role="img"
                        aria-label={
                          kind === "before"
                            ? uiText("Bisherige Anordnung")
                            : uiText("Vorschau der Rasteranordnung")
                        }
                      >
                        {preview!.placements.map((p) => {
                          const box = p[kind],
                            x = 20 + (box.x - total.x) * scale,
                            y = 20 + (box.y - total.y) * scale;
                          return (
                            <g key={p.key}>
                              <rect
                                x={x}
                                y={y}
                                width={Math.max(2, box.width * scale)}
                                height={Math.max(2, box.height * scale)}
                                rx={3}
                                fill="#d7eadf"
                                stroke="#236b54"
                              />
                              <text
                                x={x + 4}
                                y={y + 14}
                                fontSize={12}
                                fill="#173f31"
                              >
                                {p.index}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </figure>
                  );
                })}
              </div>
              <output className="scale-preview" aria-live="polite">
                {preview.rows === 1 ? uiText("1 Zeile") : uiText("{0} Zeilen", preview.rows)} ·{" "}
                {format(preview.box.width)} × {format(preview.box.height)}{" "}
                {uiText("Boardpunkte ·")}{" "}
                {preview.changes.length === 1
                  ? uiText("1 Element wird verschoben")
                  : uiText("{0} Elemente werden verschoben", preview.changes.length)}
              </output>
            </>
          )}
          <small>
            {uiText("Größen und Texte bleiben erhalten. Verbundene Linien folgen ihren Ankern; freie Enden bleiben an ihrer bisherigen Position. Andere Objekte außerhalb der Auswahl werden nicht verdrängt.")}
          </small>
          {(issue || error) && (
            <p role="alert" className="error">
              {issue || error}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!!issue || !preview}
            >
              {uiText("Aufräumen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
