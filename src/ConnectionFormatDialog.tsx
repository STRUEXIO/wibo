import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { Drawing } from "./Drawing";
import type { Item } from "./model";
import {
  connectionStyle,
  connectionStyleDefaults,
  type ConnectionStyle,
} from "../shared/connection-style.mjs";
import {
  validateConnectionPatch,
  type ConnectionPatch,
} from "./connection-format";

const markerOptions = () => [
  ["auto", uiText("Automatisch")],
  ["none", uiText("Ohne")],
  ["arrow", uiText("Pfeil")],
  ["circle", uiText("Kreis")],
  ["diamond", uiText("Raute")],
];
export default function ConnectionFormatDialog({
  items,
  onClose,
  onApply,
}: {
  items: Item[];
  onClose: () => void;
  onApply: (patch: ConnectionPatch) => void;
}) {
  const [patch, setPatch] = useState<ConnectionPatch>({});
  const [error, setError] = useState("");
  const styles = items.map(connectionStyle),
    first = styles[0];
  const common = Object.fromEntries(
    Object.keys(first).map((key) => {
      const field = key as keyof ConnectionStyle;
      return [
        field,
        styles.every((style) => style[field] === first[field])
          ? first[field]
          : undefined,
      ];
    }),
  ) as Partial<ConnectionStyle>;
  const values = { ...common, ...patch };
  const change = (next: ConnectionPatch) => {
    setPatch((previous) => ({ ...previous, ...next }));
    setError("");
  };
  let invalid = "";
  try {
    validateConnectionPatch(patch);
  } catch (e) {
    invalid = (e as Error).message;
  }
  const preview: Item = {
    ...items[0],
    ...(invalid ? {} : patch),
    x: 30,
    y: 40,
    width: 260,
    height: 60,
    text: "",
    points: [
      { x: 0, y: 1 },
      { x: 1, y: 0 },
    ],
  };
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Linien gestalten")} busy={false} onClose={onClose}>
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
              ? uiText("Eine Verbindung ausgewählt.")
              : uiText("{0} Verbindungen ausgewählt.", items.length)}{" "}
            {uiText("Nur geänderte Eigenschaften werden übernommen. Gemischte Werte bleiben sonst erhalten.")}
          </p>
          <div className="text-format-fields">
            <label>
              {uiText("Linienbreite")}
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
              {uiText("Linienmuster")}
              <select
                value={values.strokeStyle ?? ""}
                onChange={(e) =>
                  change({
                    strokeStyle: e.target
                      .value as ConnectionStyle["strokeStyle"],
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
            {(["startMarker", "endMarker"] as const).map((key) => (
              <label key={key}>
                {key === "startMarker" ? uiText("Symbol am Start") : uiText("Symbol am Ende")}
                <select
                  value={values[key] ?? ""}
                  onChange={(e) => change({ [key]: e.target.value })}
                >
                  <option value="" disabled>
                    {uiText("Gemischt")}
                  </option>
                  {markerOptions().map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <small>
            {uiText("Automatisch: am Start ein Kreis bei einer Verankerung; am Ende eine Spitze für Pfeile. Eigene Symbole gelten unabhängig von Ankern. Die Konturfarbe stellst du in der Auswahlleiste ein.")}
          </small>
          <section aria-label={uiText("Linienvorschau")}>
            <small>
              {uiText("Vorschau anhand der ersten Verbindung · Start links, Ende rechts")}
            </small>
            <svg
              className="connection-style-preview"
              viewBox="0 0 320 140"
              role="img"
              aria-label={uiText("Vorschau der Liniengestaltung")}
            >
              <g transform="translate(30,40)">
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
            <button
              type="button"
              onClick={() => {
                setPatch({ ...connectionStyleDefaults });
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
