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
      <Dialog title="Text gestalten" busy={false} onClose={onClose}>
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
              ? "Ein Textelement ausgewählt."
              : `${items.length} Textelemente ausgewählt.`}{" "}
            Nur hier geänderte Eigenschaften werden übernommen. Gemischte Werte
            bleiben sonst erhalten.
          </p>
          <div className="text-format-fields">
            <label>
              Schriftgröße
              <input
                type="number"
                min={8}
                max={96}
                step={1}
                placeholder="Gemischt"
                value={
                  Number.isNaN(values.fontSize) ? "" : (values.fontSize ?? "")
                }
                onChange={(e) => change({ fontSize: e.target.valueAsNumber })}
              />
            </label>
            <label>
              Schriftstärke
              <select
                value={values.fontWeight ?? ""}
                onChange={(e) =>
                  change({ fontWeight: Number(e.target.value) as 400 | 700 })
                }
              >
                <option value="" disabled>
                  Gemischt
                </option>
                <option value="400">Normal</option>
                <option value="700">Fett</option>
              </select>
            </label>
            <label>
              Schriftstil
              <select
                value={values.fontStyle ?? ""}
                onChange={(e) =>
                  change({
                    fontStyle: e.target.value as TextFormat["fontStyle"],
                  })
                }
              >
                <option value="" disabled>
                  Gemischt
                </option>
                <option value="normal">Normal</option>
                <option value="italic">Kursiv</option>
              </select>
            </label>
            <label>
              Textfarbe
              <input
                type="color"
                value={values.textColor ?? first.textColor}
                onChange={(e) => change({ textColor: e.target.value })}
              />
              {values.textColor === undefined && (
                <small>Gemischt · unverändert</small>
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
                  Gemischt
                </option>
                <option value="left">Linksbündig</option>
                <option value="center">Zentriert</option>
                <option value="right">Rechtsbündig</option>
              </select>
            </label>
            <label>
              Vertikal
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
                  Gemischt
                </option>
                <option value="top">Oben</option>
                <option value="middle">Mittig</option>
                <option value="bottom">Unten</option>
              </select>
            </label>
          </div>
          <div
            className="text-format-colors"
            role="group"
            aria-label="Textfarbe wählen"
          >
            {[
              ["Dunkelgrün", "#283e32"],
              ["Schwarz", "#111111"],
              ["Weiß", "#ffffff"],
              ["Violett", "#734ba1"],
              ["Blau", "#2459a6"],
              ["Rot", "#b23a38"],
            ].map(([name, color]) => (
              <button
                key={color}
                type="button"
                aria-label={`Textfarbe ${name}`}
                aria-pressed={values.textColor === color}
                style={{ background: color }}
                onClick={() => change({ textColor: color })}
              />
            ))}
            <input
              aria-label="Textfarbe als Hexwert"
              placeholder="Gemischt"
              value={values.textColor ?? ""}
              maxLength={7}
              onChange={(e) => change({ textColor: e.target.value })}
            />
          </div>
          <section aria-label="Textvorschau">
            <small>
              Vorschau anhand des ersten Elements · Textfelder behalten ihre
              Größe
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
                  {items[0].text || "Deine nächste gute Idee"}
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
              Standardgestaltung
            </button>
            <button type="button" onClick={onClose}>
              Abbrechen
            </button>
            <button
              className="primary"
              type="submit"
              disabled={!!invalid || !Object.keys(patch).length}
            >
              Übernehmen
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
