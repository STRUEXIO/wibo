import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { ArrowLeftRight, Unlink, Minus, CornerDownRight } from "lucide-react";
import type { Item } from "./model";
import { editable } from "./editor";
import {
  connectionStyle,
  type ConnectionStyle,
} from "../shared/connection-style.mjs";
import type { ConnectionPatch } from "./connection-format";
import type { ConnectionAction } from "./connection-edit";

const markers = () => [
  ["auto", uiText("Automatisch")],
  ["none", uiText("Ohne")],
  ["arrow", uiText("Pfeil")],
  ["circle", uiText("Kreis")],
  ["diamond", uiText("Raute")],
] as const;
const common = <T,>(values: T[]) =>
  values.every((value) => value === values[0]) ? values[0] : undefined;

function MarkerIcon({
  value,
  start,
}: {
  value: ConnectionStyle["startMarker"];
  start: boolean;
}) {
  if (value === "auto")
    return (
      <span className="marker-auto" aria-hidden="true">
        A
      </span>
    );
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden="true">
      <g transform={start ? "translate(26 0) scale(-1 1)" : undefined}>
        <path d="M3 10H19" stroke="currentColor" strokeWidth="1.7" />
        {value === "arrow" && (
          <path
            d="m16 5 7 5-7 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        )}
        {value === "circle" && (
          <circle
            cx="20"
            cy="10"
            r="4"
            fill="var(--surface)"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        )}
        {value === "diamond" && (
          <path
            d="m20 5 5 5-5 5-5-5Z"
            fill="var(--surface)"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        )}
      </g>
    </svg>
  );
}

export function QuickConnectionTools({
  items,
  onStyle,
  onAction,
}: {
  items: Item[];
  onStyle: (patch: ConnectionPatch) => void;
  onAction: (action: ConnectionAction) => void;
}) {
  const [error, setError] = useState("");
  const styles = items.map(connectionStyle),
    routing = common(items.map((i) => i.routing ?? "straight"));
  const locked = items.some((i) => !editable(i));
  function apply(action: () => void) {
    try {
      action();
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="quick-connection-tools">
      <fieldset className="settings-fields" disabled={locked}>
        {(["startMarker", "endMarker"] as const).map((key) => {
          const value = common(styles.map((s) => s[key])),
            label = key === "startMarker" ? "Start" : uiText("Ende");
          return (
            <div key={key}>
              <span className="quick-section-label">
                {label}
                {value === undefined ? uiText(" · Gemischt") : ""}
              </span>
              <div
                className="marker-options"
                role="group"
                aria-label={uiText("Symbol am {0}", label)}
              >
                {markers().map(([marker, name]) => (
                  <button
                    key={marker}
                    type="button"
                    title={`${label}: ${name}`}
                    aria-label={`${label}: ${name}`}
                    aria-pressed={value === marker}
                    onClick={() => apply(() => onStyle({ [key]: marker }))}
                  >
                    <MarkerIcon value={marker} start={key === "startMarker"} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <span className="quick-section-label">
          {uiText("Linienführung")}{routing === undefined ? uiText(" · Gemischt") : ""}
        </span>
        <div className="quick-text-row" role="group" aria-label={uiText("Linienführung")}>
          <button
            type="button"
            title={uiText("Gerade")}
            aria-label={uiText("Gerade")}
            aria-pressed={routing === "straight"}
            onClick={() => apply(() => onAction("straight"))}
          >
            <Minus size={19} />
          </button>
          <button
            type="button"
            title={uiText("Rechtwinklig")}
            aria-label={uiText("Rechtwinklig")}
            aria-pressed={routing === "orthogonal"}
            onClick={() => apply(() => onAction("orthogonal"))}
          >
            <CornerDownRight size={19} />
          </button>
        </div>
        <div className="quick-text-row selection-text-actions">
          <button
            type="button"
            title={uiText("Richtung umkehren")}
            aria-label={uiText("Richtung umkehren")}
            onClick={() => apply(() => onAction("reverse"))}
          >
            <ArrowLeftRight size={19} />
          </button>
          <button
            type="button"
            title={uiText("Verankerungen lösen")}
            aria-label={uiText("Verankerungen lösen")}
            disabled={!items.some((i) => i.startBinding || i.endBinding)}
            onClick={() => apply(() => onAction("detach"))}
          >
            <Unlink size={19} />
          </button>
        </div>
      </fieldset>
      <small className="arrange-hint">
        {uiText("A: automatisch. Startkreis bei Verankerung; Endspitze bei Pfeilen.")}
      </small>
      {locked && (
        <small className="arrange-hint">
          {uiText("Auswahl enthält gesperrte Verbindungen.")}
        </small>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
