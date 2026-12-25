import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Bold, Italic, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import type { Item } from "./model";
import {
  textFormat,
  textKeys,
  type TextFormat,
  type TextPatch,
} from "./text-format";
import { editable } from "./editor";
import { ColorPalette, inkColors } from "./ColorPalette";

export function QuickTextTools({
  items,
  onApply,
}: {
  items: Item[];
  onApply: (patch: TextPatch) => void;
}) {
  const [error, setError] = useState("");
  const styles = items.map(textFormat),
    first = styles[0];
  if (!first) return null;
  const common = Object.fromEntries(
    textKeys.map((key) => [
      key,
      styles.every((s) => s[key] === first[key]) ? first[key] : undefined,
    ]),
  ) as Partial<TextFormat>;
  const disabled = items.some((item) => !editable(item));
  function apply(patch: TextPatch) {
    try {
      onApply(patch);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const sizes = [
    ...new Set([
      8,
      10,
      12,
      14,
      16,
      18,
      20,
      24,
      28,
      32,
      40,
      48,
      64,
      72,
      96,
      ...(common.fontSize ? [common.fontSize] : []),
    ]),
  ].sort((a, b) => a - b);
  return (
    <div className="quick-text-tools">
      <fieldset disabled={disabled} className="settings-fields">
        <div className="quick-text-row">
          <select
            aria-label={uiText("Schriftgröße")}
            value={common.fontSize ?? ""}
            onChange={(e) => apply({ fontSize: Number(e.target.value) })}
          >
            <option value="" disabled>
              {uiText("Gemischt")}
            </option>
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size} px
              </option>
            ))}
          </select>
          <button
            type="button"
            title={uiText("Fett")}
            aria-label={uiText("Fett")}
            aria-pressed={
              common.fontWeight === undefined
                ? "mixed"
                : common.fontWeight === 700
            }
            onClick={() =>
              apply({ fontWeight: common.fontWeight === 700 ? 400 : 700 })
            }
          >
            <Bold size={18} />
          </button>
          <button
            type="button"
            title={uiText("Kursiv")}
            aria-label={uiText("Kursiv")}
            aria-pressed={
              common.fontStyle === undefined
                ? "mixed"
                : common.fontStyle === "italic"
            }
            onClick={() =>
              apply({
                fontStyle: common.fontStyle === "italic" ? "normal" : "italic",
              })
            }
          >
            <Italic size={18} />
          </button>
        </div>
        <div
          className="quick-text-row"
          role="group"
          aria-label={uiText("Textausrichtung")}
        >
          {(
            [
              ["left", uiText("Linksbündig"), AlignLeft],
              ["center", uiText("Zentriert"), AlignCenter],
              ["right", uiText("Rechtsbündig"), AlignRight],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={common.textAlign === value}
              onClick={() => apply({ textAlign: value })}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
        <ColorPalette
          label={uiText("Textfarbe")}
          value={common.textColor}
          colors={inkColors()}
          onApply={(color) => onApply({ textColor: color })}
        />
      </fieldset>
      {disabled && <small>{uiText("Auswahl enthält gesperrten Text.")}</small>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
