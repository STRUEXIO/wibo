import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import { canRotate, normalizeAngle } from "../shared/rotation.mjs";
import { boxKeys } from "./resize";
import type { Box } from "./editor";

export default function GeometryDialog({
  item,
  onClose,
  onApply,
}: {
  item: Item;
  onClose: () => void;
  onApply: (patch: Partial<Box> & { rotation?: number }) => void;
}) {
  const [values, setValues] = useState(
      Object.fromEntries(
        boxKeys.map((key) => [key, String(item[key])]),
      ) as Record<keyof Box, string>,
    ),
    [ratio, setRatio] = useState(item.type === "image"),
    [error, setError] = useState("");
  const [rotation, setRotation] = useState(String(item.rotation || 0));
  const sizesLocked = item.lock === "position";
  const patch: Partial<Box> & { rotation?: number } = {};
  if (
    canRotate(item) &&
    (Number(rotation) !== (item.rotation || 0) || !rotation.trim())
  )
    patch.rotation = rotation.trim() ? Number(rotation) : NaN;
  for (const key of boxKeys)
    if (Number(values[key]) !== item[key] || !values[key].trim())
      patch[key] = values[key].trim() ? Number(values[key]) : NaN;
  const invalid =
    !rotation.trim() ||
    !Number.isFinite(Number(rotation)) ||
    boxKeys.some((key) => {
      const value = Number(values[key]);
      return (
        !values[key].trim() ||
        !Number.isFinite(value) ||
        (key === "x" || key === "y"
          ? Math.abs(value) > 1000000
          : value < 1 || value > 10000)
      );
    });
  function change(key: keyof Box, value: string) {
    setError("");
    setValues((previous) => {
      const next = { ...previous, [key]: value };
      if (
        ratio &&
        (key === "width" || key === "height") &&
        value.trim() &&
        Number.isFinite(Number(value))
      ) {
        const other = key === "width" ? "height" : "width";
        next[other] = String((Number(value) * item[other]) / item[key]);
      }
      return next;
    });
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Position und Größe")} busy={false} onClose={onClose}>
        <form
          className="geometry-form"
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
            {uiText("Maße in Boardpunkten, unabhängig vom Zoom. X und Y bestimmen die obere linke Ecke. Nur geänderte Werte werden übernommen.")}
          </p>
          <div className="geometry-fields">
            {boxKeys.map((key) => (
              <label key={key}>
                {
                  {
                    x: "X-Position",
                    y: "Y-Position",
                    width: uiText("Breite"),
                    height: uiText("Höhe"),
                  }[key]
                }
                <input
                  type="number"
                  step="any"
                  min={key === "x" || key === "y" ? -1000000 : 1}
                  max={key === "x" || key === "y" ? 1000000 : 10000}
                  disabled={
                    sizesLocked && (key === "width" || key === "height")
                  }
                  value={values[key]}
                  onChange={(e) => change(key, e.target.value)}
                />
              </label>
            ))}
          </div>
          {canRotate(item) && (
            <label>
              {uiText("Winkel (Grad)")}
              <input
                type="number"
                step="1"
                value={rotation}
                disabled={sizesLocked}
                onChange={(e) => setRotation(e.target.value)}
              />
              <span className="actions">
                <button
                  type="button"
                  disabled={sizesLocked}
                  onClick={() =>
                    setRotation(String(normalizeAngle(Number(rotation) - 90)))
                  }
                >
                  −90°
                </button>
                <button
                  type="button"
                  disabled={sizesLocked}
                  onClick={() => setRotation("0")}
                >
                  0°
                </button>
                <button
                  type="button"
                  disabled={sizesLocked}
                  onClick={() =>
                    setRotation(String(normalizeAngle(Number(rotation) + 90)))
                  }
                >
                  +90°
                </button>
              </span>
            </label>
          )}
          <label className="geometry-ratio">
            <input
              type="checkbox"
              checked={ratio}
              disabled={item.type === "image" || sizesLocked}
              onChange={(e) => {
                const checked = e.target.checked;
                setRatio(checked);
                setError("");
                if (checked)
                  setValues((v) => ({
                    ...v,
                    height: v.width.trim()
                      ? String((Number(v.width) * item.height) / item.width)
                      : "",
                  }));
              }}
            />
            {uiText("Seitenverhältnis beibehalten")}
          </label>
          {item.type === "image" && (
            <small>{uiText("Bilder behalten ihr Seitenverhältnis automatisch.")}</small>
          )}
          {sizesLocked && (
            <p>
              {uiText("„Nur verschieben“ ist aktiv. Größe und Seitenverhältnis bleiben unverändert.")}
            </p>
          )}
          {item.type === "frame" && (
            <p>
              {uiText("Eine Positionsänderung nimmt enthaltene Objekte mit. Eine reine Größenänderung verändert nur den Rahmen.")}
            </p>
          )}
          {(invalid || error) && (
            <p role="alert" className="error">
              {invalid
                ? uiText("Bitte gültige Maße von 1 bis 10.000 und Positionen zwischen −1.000.000 und 1.000.000 eingeben.")
                : error}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={invalid || !Object.keys(patch).length}
            >
              {uiText("Übernehmen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
