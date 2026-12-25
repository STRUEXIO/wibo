import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Circle, CircleOff } from "lucide-react";
import type { Item } from "./model";
import { editable } from "./editor";
import { canColorSurface } from "./object-color";
import {
  canFillShape,
  canStyleStroke,
  contourStyle,
} from "../shared/stroke-style.mjs";
import type { ContourPatch } from "./contour-format";
import { ColorPalette, inkColors, surfaceColors } from "./ColorPalette";

const common = <T,>(values: T[]): T | undefined =>
  values.length && values.every((value) => value === values[0])
    ? values[0]
    : undefined;

export function QuickAppearanceTools({
  items,
  onColor,
  onContour,
}: {
  items: Item[];
  onColor: (color: string) => void;
  onContour: (patch: ContourPatch) => void;
}) {
  const [error, setError] = useState("");
  const surfaces = items.filter(canColorSurface),
    strokes = items.filter(canStyleStroke),
    shapes = items.filter(canFillShape),
    styles = strokes.map(contourStyle),
    width = common(styles.map((s) => s.strokeWidth)),
    pattern = common(styles.map((s) => s.strokeStyle)),
    fill = common(shapes.map((i) => contourStyle(i).fillStyle));
  const locked = items
    .filter((i) => canColorSurface(i) || canStyleStroke(i))
    .some((i) => !editable(i));
  function contour(patch: ContourPatch) {
    onContour(patch);
    setError("");
  }
  function apply(patch: ContourPatch) {
    try {
      contour(patch);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="quick-appearance-tools">
      <fieldset className="settings-fields" disabled={locked}>
        {!!surfaces.length && (
          <ColorPalette
            label={uiText("Objektfarbe")}
            value={common(surfaces.map((i) => i.color.toLowerCase()))}
            colors={surfaceColors()}
            onApply={onColor}
          />
        )}
        {!!shapes.length && (
          <div className="quick-text-row" role="group" aria-label={uiText("Füllung")}>
            <button
              type="button"
              title={uiText("Gefüllt")}
              aria-label={uiText("Gefüllt")}
              aria-pressed={fill === "solid"}
              onClick={() => apply({ fillStyle: "solid" })}
            >
              <Circle size={18} fill="currentColor" />
            </button>
            <button
              type="button"
              title={uiText("Ohne Füllung")}
              aria-label={uiText("Ohne Füllung")}
              aria-pressed={fill === "none"}
              onClick={() => apply({ fillStyle: "none" })}
            >
              <CircleOff size={18} />
            </button>
          </div>
        )}
        {!!strokes.length && (
          <>
            <ColorPalette
              label={uiText("Konturfarbe")}
              value={common(styles.map((s) => s.stroke.toLowerCase()))}
              colors={inkColors()}
              onApply={(color) => contour({ stroke: color })}
            />
            <div
              className="quick-text-row"
              role="group"
              aria-label={uiText("Kontur gestalten")}
            >
              <select
                aria-label={uiText("Konturbreite")}
                title={uiText("Konturbreite")}
                value={width ?? ""}
                onChange={(e) => apply({ strokeWidth: Number(e.target.value) })}
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                {Array.from({ length: 23 }, (_, i) => 1 + i * 0.5).map(
                  (size) => (
                    <option key={size} value={size}>
                      {size} px
                    </option>
                  ),
                )}
              </select>
              {(
                [
                  ["solid", uiText("Durchgezogen")],
                  ["dashed", uiText("Gestrichelt")],
                  ["dotted", uiText("Gepunktet")],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={pattern === value}
                  onClick={() => apply({ strokeStyle: value })}
                >
                  <svg
                    width="20"
                    height="18"
                    viewBox="0 0 20 18"
                    aria-hidden="true"
                  >
                    <path
                      d="M2 9H18"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={
                        value === "dashed"
                          ? "5 4"
                          : value === "dotted"
                            ? "0 5"
                            : undefined
                      }
                    />
                  </svg>
                </button>
              ))}
            </div>
          </>
        )}
      </fieldset>
      {locked && <small>{uiText("Auswahl enthält gesperrte Elemente.")}</small>}
      {items.some((i) => i.type === "image") && (
        <small>{uiText("Bilder bleiben unverändert.")}</small>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
