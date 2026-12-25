import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { Drawing } from "./Drawing";
import type { Item } from "./model";
import {
  canFillShape,
  contourStyle,
  type ContourStyle,
} from "../shared/stroke-style.mjs";
import { validateContourPatch, type ContourPatch } from "./contour-format";

export default function ContourDialog({
  items,
  penDefaults,
  onClose,
  onApply,
}: {
  items: Item[];
  penDefaults?: boolean;
  onClose: () => void;
  onApply: (patch: ContourPatch) => void;
}) {
  const [patch, setPatch] = useState<ContourPatch>({}),
    [error, setError] = useState("");
  const filled = items.filter(canFillShape);
  const common = Object.fromEntries(
    Object.keys(contourStyle(items[0])).map((key) => {
      const field = key as keyof ContourStyle;
      const values = (key === "fillStyle" ? filled : items).map(
        (item) => contourStyle(item)[field],
      );
      return [
        field,
        values.length && values.every((value) => value === values[0])
          ? values[0]
          : undefined,
      ];
    }),
  ) as Partial<ContourStyle>;
  const values = { ...common, ...patch };
  const change = (next: ContourPatch) => {
    setPatch((previous) => ({ ...previous, ...next }));
    setError("");
  };
  let invalid = "";
  try {
    validateContourPatch(patch);
  } catch (e) {
    invalid = (e as Error).message;
  }
  const preview: Item = {
    ...items[0],
    ...(invalid ? {} : patch),
    x: 30,
    y: 25,
    width: 260,
    height: 120,
    text: "",
    points:
      items[0].type === "pen"
        ? [
            { x: 0, y: 0.8 },
            { x: 0.25, y: 0.2 },
            { x: 0.5, y: 0.7 },
            { x: 0.75, y: 0.15 },
            { x: 1, y: 0.6 },
          ]
        : [
            { x: 0, y: 1 },
            { x: 1, y: 0 },
          ],
  };
  // A fill choice only applies to shapes, even in a mixed selection.
  if (!canFillShape(preview)) delete preview.fillStyle;
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog
        title={penDefaults ? uiText("Stift einstellen") : uiText("Kontur und Füllung")}
        busy={false}
        onClose={onClose}
      >
        <form
          className="text-format-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid || !Object.keys(patch).length) return;
            try {
              onApply(patch);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            {penDefaults
              ? uiText("Diese Einstellungen gelten für neue Freihandstriche in dieser Boardsitzung. Bestehende Striche bleiben erhalten.")
              : uiText("{0} {1}. Nur geänderte Eigenschaften werden übernommen. Gemischte Werte bleiben sonst erhalten.", items.length, items.length === 1 ? uiText("Element ausgewählt") : uiText("Elemente ausgewählt"))}
          </p>
          <div className="text-format-fields">
            <label>
              {uiText("Konturbreite")}
              <input
                type="number"
                min={1}
                max={12}
                step={0.5}
                placeholder={uiText("Gemischt")}
                value={
                  Number.isNaN(values.strokeWidth)
                    ? ""
                    : (values.strokeWidth ?? "")
                }
                onChange={(e) =>
                  change({ strokeWidth: e.target.valueAsNumber })
                }
              />
            </label>
            <label>
              {uiText("Konturmuster")}
              <select
                value={values.strokeStyle ?? ""}
                onChange={(e) =>
                  change({
                    strokeStyle: e.target.value as ContourStyle["strokeStyle"],
                  })
                }
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                <option value="solid">{uiText("Durchgezogen")}</option>
                <option value="dashed">{uiText("Gestrichelt")}</option>
                <option value="dotted">{uiText("Gepunktet")}</option>
              </select>
            </label>
            <label>
              {uiText("Konturfarbe")}
              <input
                type="color"
                value={values.stroke ?? contourStyle(items[0]).stroke}
                onChange={(e) => change({ stroke: e.target.value })}
              />
              {!values.stroke && <small>{uiText("Gemischte Farben")}</small>}
            </label>
            <label>
              {uiText("Konturfarbe als Hexwert")}
              <input
                maxLength={7}
                placeholder={uiText("Gemischt")}
                value={values.stroke ?? ""}
                onChange={(e) => change({ stroke: e.target.value })}
              />
            </label>
            {!!filled.length && (
              <label>
                {uiText("Formfüllung")}
                <select
                  value={values.fillStyle ?? ""}
                  onChange={(e) =>
                    change({
                      fillStyle: e.target.value as ContourStyle["fillStyle"],
                    })
                  }
                >
                  <option value="" disabled>
                    {uiText("Gemischt")}
                  </option>
                  <option value="solid">{uiText("Mit Farbe")}</option>
                  <option value="none">Transparent</option>
                </select>
              </label>
            )}
          </div>
          {!!filled.length && (
            <small>
              {uiText("Die Füllung betrifft nur Rechtecke, Ellipsen und Rauten. Die vorhandene Füllfarbe bleibt gespeichert. Text und Kontur bleiben sichtbar.")}
            </small>
          )}
          <section aria-label={uiText("Konturvorschau")}>
            <small>{uiText("Vorschau anhand des ersten Elements")}</small>
            <svg
              className="connection-style-preview contour-preview"
              viewBox="0 0 320 170"
              role="img"
              aria-label={uiText("Vorschau für Kontur und Füllung")}
            >
              <g transform="translate(30,25)">
                <Drawing item={preview} items={[preview]} boardId="" />
              </g>
            </svg>
          </section>
          {(invalid || error) && (
            <p className="error" role="alert">
              {invalid || error}
            </p>
          )}
          <div className="text-format-actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!!invalid || !Object.keys(patch).length}
            >
              {uiText("Übernehmen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
