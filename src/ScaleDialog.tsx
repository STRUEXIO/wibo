import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { bounds } from "./editor";
import { renderBox } from "./geometry";
import {
  scaleAnchors,
  scalePreview,
  type ScaleAnchor,
  type ScaleDraft,
} from "./selection-scale";

export default function ScaleDialog({
  draft,
  onApply,
  onClose,
}: {
  draft: ScaleDraft;
  onApply: (percent: number, anchor: ScaleAnchor, scaleText: boolean) => void;
  onClose: () => void;
}) {
  const [percent, setPercent] = useState("100"),
    [anchor, setAnchor] = useState<ScaleAnchor>("nw"),
    [scaleText, setScaleText] = useState(false),
    [error, setError] = useState("");
  let issue = "",
    result;
  try {
    result = scalePreview(
      draft,
      percent.trim() ? Number(percent) : NaN,
      anchor,
      scaleText,
    );
  } catch (e) {
    issue = (e as Error).message;
  }
  const next = result && bounds(result.map((i) => renderBox(i, result!)));
  const number = (n: number) =>
    n.toLocaleString(uiLocale(), { maximumFractionDigits: 2 });
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Auswahl skalieren")} busy={false} onClose={onClose}>
        <form
          className="geometry-form scale-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (issue || Number(percent) === 100) return;
            try {
              onApply(Number(percent), anchor, scaleText);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            {draft.items.length} {uiText("Elemente einschließlich Gruppen und Rahmeninhalten. Abstände, Formen und Bilder ändern sich proportional um den Fixpunkt.")}
          </p>
          <div className="geometry-fields">
            <label>
              {uiText("Skalierung in Prozent")}
              <input
                type="number"
                min="1"
                max="1000"
                step="any"
                value={percent}
                onChange={(e) => {
                  setPercent(e.target.value);
                  setError("");
                }}
              />
            </label>
            <label>
              {uiText("Fixpunkt")}
              <select
                value={anchor}
                onChange={(e) => {
                  setAnchor(e.target.value as ScaleAnchor);
                  setError("");
                }}
              >
                {Object.entries(scaleAnchors).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="scale-presets" aria-label={uiText("Skalierungsvorgaben")}>
            {[50, 75, 100, 125, 150, 200].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={Number(percent) === value}
                onClick={() => {
                  setPercent(String(value));
                  setError("");
                }}
              >
                {value} %
              </button>
            ))}
          </div>
          <label className="geometry-ratio">
            <input
              type="checkbox"
              checked={scaleText}
              onChange={(e) => {
                setScaleText(e.target.checked);
                setError("");
              }}
            />
            {uiText("Schriftgrößen mitskalieren")}
          </label>
          <small>
            {uiText("Schriftgrößen werden auf ganze Werte gerundet. Konturstärken, Innenabstände und Rahmentitel behalten ihre Größe.")}
          </small>
          <output className="scale-preview" aria-live="polite">
            <span>
              {uiText("Bisher:")} {number(draft.box.width)} × {number(draft.box.height)}
            </span>
            {next && (
              <strong>
                {uiText("Danach:")} {number(next.width)} × {number(next.height)} {uiText("Boardpunkte")}
              </strong>
            )}
            {next && (
              <span>
                Position: {number(next.x)} / {number(next.y)}
              </span>
            )}
          </output>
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
              disabled={!!issue || Number(percent) === 100}
            >
              {uiText("Übernehmen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
