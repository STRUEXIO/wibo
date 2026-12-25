import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import {
  textCss,
  textFormat,
  textKeys,
  validateTextPatch,
  type TextFormat,
  type TextPatch,
} from "./text-format";
import { textStyleDefaults } from "../shared/text-style.mjs";

export default function TextFormatDialog({
  items,
  onClose,
  onApply,
}: {
  items: Item[];
  onClose: () => void;
  onApply: (patch: TextPatch) => void;
}) {
  const [patch, setPatch] = useState<TextPatch>({}),
    [error, setError] = useState("");
  const styles = items.map(textFormat),
    first = styles[0];
  const common = Object.fromEntries(
    textKeys.map((key) => [
      key,
      styles.every((style) => style[key] === first[key])
        ? first[key]
        : undefined,
    ]),
  ) as Partial<TextFormat>;
  const values = { ...common, ...patch };
  const change = (next: TextPatch) => {
    setPatch((previous) => ({ ...previous, ...next }));
    setError("");
  };
  let invalid = "";
  try {
    validateTextPatch(patch);
  } catch (e) {
    invalid = (e as Error).message;
  }
  const preview = { ...items[0], ...(invalid ? {} : patch) };
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Text gestalten")} busy={false} onClose={onClose}>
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
            {items.length === 1
              ? uiText("Ein Textelement ausgewählt.")
              : uiText("{0} Textelemente ausgewählt.", items.length)}{" "}
            {uiText("Nur hier geänderte Eigenschaften werden übernommen. Gemischte Werte bleiben sonst erhalten.")}
          </p>
          <div className="text-format-fields">
            <label>
              {uiText("Schriftgröße")}
              <input
                type="number"
                min={8}
                max={96}
                step={1}
                placeholder={uiText("Gemischt")}
                value={
                  Number.isNaN(values.fontSize) ? "" : (values.fontSize ?? "")
                }
                onChange={(e) => change({ fontSize: e.target.valueAsNumber })}
              />
            </label>
            <label>
              {uiText("Schriftstärke")}
              <select
                value={values.fontWeight ?? ""}
                onChange={(e) =>
                  change({ fontWeight: Number(e.target.value) as 400 | 700 })
                }
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                <option value="400">Normal</option>
                <option value="700">{uiText("Fett")}</option>
              </select>
            </label>
            <label>
              {uiText("Schriftstil")}
              <select
                value={values.fontStyle ?? ""}
                onChange={(e) =>
                  change({
                    fontStyle: e.target.value as TextFormat["fontStyle"],
                  })
                }
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                <option value="normal">Normal</option>
                <option value="italic">{uiText("Kursiv")}</option>
              </select>
            </label>
            <label>
              {uiText("Textfarbe")}
              <input
                type="color"
                value={values.textColor ?? first.textColor}
                onChange={(e) => change({ textColor: e.target.value })}
              />
              {values.textColor === undefined && (
                <small>{uiText("Gemischt · unverändert")}</small>
              )}
            </label>
            <label>
              Horizontal
              <select
                value={values.textAlign ?? ""}
                onChange={(e) =>
                  change({
                    textAlign: e.target.value as TextFormat["textAlign"],
                  })
                }
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                <option value="left">{uiText("Linksbündig")}</option>
                <option value="center">{uiText("Zentriert")}</option>
                <option value="right">{uiText("Rechtsbündig")}</option>
              </select>
            </label>
            <label>
              {uiText("Vertikal")}
              <select
                value={values.verticalAlign ?? ""}
                onChange={(e) =>
                  change({
                    verticalAlign: e.target
                      .value as TextFormat["verticalAlign"],
                  })
                }
              >
                <option value="" disabled>
                  {uiText("Gemischt")}
                </option>
                <option value="top">{uiText("Oben")}</option>
                <option value="middle">{uiText("Mittig")}</option>
                <option value="bottom">{uiText("Unten")}</option>
              </select>
            </label>
          </div>
          <div
            className="text-format-colors"
            role="group"
            aria-label={uiText("Textfarbe wählen")}
          >
            {[
              [uiText("Dunkelgrün"), "#283e32"],
              [uiText("Schwarz"), "#111111"],
              [uiText("Weiß"), "#ffffff"],
              [uiText("Violett"), "#734ba1"],
              [uiText("Blau"), "#2459a6"],
              [uiText("Rot"), "#b23a38"],
            ].map(([name, color]) => (
              <button
                key={color}
                type="button"
                aria-label={uiText("Textfarbe {0}", name)}
                aria-pressed={values.textColor === color}
                style={{ background: color }}
                onClick={() => change({ textColor: color })}
              />
            ))}
            <input
              aria-label={uiText("Textfarbe als Hexwert")}
              placeholder={uiText("Gemischt")}
              value={values.textColor ?? ""}
              maxLength={7}
              onChange={(e) => change({ textColor: e.target.value })}
            />
          </div>
          <section aria-label={uiText("Textvorschau")}>
            <small>
              {uiText("Vorschau anhand des ersten Elements · Textfelder behalten ihre Größe")}
            </small>
            <div
              className="text-format-preview"
              style={{
                background:
                  items[0].type === "text" ? "#ffffff" : items[0].color,
              }}
            >
              <div className="note-text-wrap">
                <div className="note-text" style={textCss(preview)}>
                  {items[0].text || uiText("Deine nächste gute Idee")}
                </div>
              </div>
            </div>
          </section>
          {(invalid || error) && (
            <p className="error" role="alert">
              {invalid || error}
            </p>
          )}
          <div className="text-format-actions">
            <button
              type="button"
              onClick={() => {
                setPatch(textStyleDefaults as TextFormat);
                setError("");
              }}
            >
              {uiText("Standardgestaltung")}
            </button>
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              className="primary"
              type="submit"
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
