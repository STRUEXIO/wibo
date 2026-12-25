import { useEffect, useState } from "react";
import { Check } from "lucide-react";

export const surfaceColors = [
  ["Gelb", "#fff0ab"],
  ["Pfirsich", "#ffd5c5"],
  ["Flieder", "#d9ccff"],
  ["Mint", "#c8eadb"],
  ["Hellblau", "#cce6ff"],
  ["Weiß", "#ffffff"],
] as const;
export const inkColors = [
  ["Dunkelgrün", "#283e32"],
  ["Schwarz", "#111111"],
  ["Weiß", "#ffffff"],
  ["Violett", "#734ba1"],
  ["Blau", "#2459a6"],
  ["Rot", "#b23a38"],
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
        throw new Error("Hexfarbe mit sechs Stellen eingeben, z. B. #2459a6.");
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
          {value === undefined && <small> · Gemischt</small>}
        </span>
        <input
          type="color"
          aria-label={`Eigene ${label}`}
          title={`Eigene ${label}`}
          value={value ?? "#34564c"}
          onChange={(e) => apply(e.target.value)}
        />
      </div>
      <div
        className="selection-color-grid"
        role="group"
        aria-label={`${label} wählen`}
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
          aria-label={`${label} als Hexwert`}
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
          title={`${label} übernehmen`}
          aria-label={`${label} übernehmen`}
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
