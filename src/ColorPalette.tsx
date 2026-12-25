import { uiText } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";

export const surfaceColors = () => [
  [uiText("Gelb"), "#fff0ab"],
  [uiText("Pfirsich"), "#ffd5c5"],
  [uiText("Flieder"), "#d9ccff"],
  ["Mint", "#c8eadb"],
  [uiText("Hellblau"), "#cce6ff"],
  [uiText("Weiß"), "#ffffff"],
] as const;
export const inkColors = () => [
  [uiText("Dunkelgrün"), "#283e32"],
  [uiText("Schwarz"), "#111111"],
  [uiText("Weiß"), "#ffffff"],
  [uiText("Violett"), "#734ba1"],
  [uiText("Blau"), "#2459a6"],
  [uiText("Rot"), "#b23a38"],
] as const;

export function ColorPalette({
  label,
  value,
  colors,
  onApply,
}: {
  label: string;
  value?: string;
  colors: readonly (readonly [string, string])[];
  onApply: (color: string) => void;
}) {
  const [hex, setHex] = useState(value ?? ""),
    [error, setError] = useState("");
  useEffect(() => {
    setHex(value ?? "");
    setError("");
  }, [value]);
  function apply(color: string) {
    try {
      const normalized = color.trim();
      if (!/^#[0-9a-f]{6}$/i.test(normalized))
        throw new Error(uiText("Hexfarbe mit sechs Stellen eingeben, z. B. #2459a6."));
      onApply(normalized.toLowerCase());
      setHex(normalized.toLowerCase());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="color-palette">
      <div className="quick-color-heading">
        <span>
          {label}
          {value === undefined && <small> {uiText("· Gemischt")}</small>}
        </span>
        <input
          type="color"
          aria-label={uiText("Eigene {0}", label)}
          title={uiText("Eigene {0}", label)}
          value={value ?? "#34564c"}
          onChange={(e) => apply(e.target.value)}
        />
      </div>
      <div
        className="selection-color-grid"
        role="group"
        aria-label={uiText("{0} wählen", label)}
      >
        {colors.map(([name, color]) => (
          <button
            key={color}
            type="button"
            className="swatch"
            title={name}
            aria-label={`${label} ${name}`}
            aria-pressed={value?.toLowerCase() === color}
            style={{ background: color }}
            onClick={() => apply(color)}
          />
        ))}
      </div>
      <div className="quick-color-value">
        <input
          aria-label={uiText("{0} als Hexwert", label)}
          placeholder="#RRGGBB"
          value={hex}
          spellCheck={false}
          maxLength={7}
          aria-invalid={!!error}
          onChange={(e) => {
            setHex(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply(hex);
            }
          }}
        />
        <button
          type="button"
          title={uiText("{0} übernehmen", label)}
          aria-label={uiText("{0} übernehmen", label)}
          onClick={() => apply(hex)}
        >
          <Check size={17} />
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
