import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { ConnectionTarget } from "./ConnectionTarget";
import { anchor, canBind } from "./geometry";
import type { Item } from "./model";
import {
  connectionMetrics,
  type ConnectionDraft,
  type ConnectionValues,
} from "./connection-edit";

export default function ConnectionDialog({
  draft,
  items,
  onApply,
  onClose,
}: {
  draft: ConnectionDraft;
  items: Item[];
  onApply: (values: ConnectionValues) => void;
  onClose: () => void;
}) {
  const [points, setPoints] = useState(
      draft.points.map((p) => ({ x: String(p.x), y: String(p.y) })),
    ),
    [detach, setDetach] = useState<[boolean, boolean]>([false, false]),
    [choosing, setChoosing] = useState<[boolean, boolean]>([false, false]),
    [attachments, setAttachments] = useState<
      NonNullable<ConnectionValues["attach"]>
    >([draft.item.startBinding, draft.item.endBinding]),
    [reverse, setReverse] = useState(false),
    [routing, setRouting] = useState<"straight" | "orthogonal">(
      draft.item.routing ?? "straight",
    ),
    [error, setError] = useState("");
  const numeric = points.map((p) => ({
    x: p.x.trim() ? Number(p.x) : NaN,
    y: p.y.trim() ? Number(p.y) : NaN,
  })) as ConnectionValues["points"];
  const bound = [!!draft.item.startBinding, !!draft.item.endBinding];
  const targets = attachments.map((binding) =>
    items.find((item) => item.id === binding?.id && canBind(item)),
  );
  const invalidTarget = choosing.some((active, n) => active && !targets[n]);
  const invalidCoordinates = numeric.some(
    (p, n) =>
      !choosing[n] &&
      (!bound[n] || detach[n]) &&
      Object.values(p).some(
        (v) => !Number.isFinite(v) || Math.abs(v) > 1000000,
      ),
  );
  const invalid = invalidTarget || invalidCoordinates;
  const changed =
    reverse ||
    routing !== (draft.item.routing ?? "straight") ||
    detach.some((value, n) => value && !choosing[n]) ||
    choosing.some(
      (active, n) =>
        active &&
        JSON.stringify(attachments[n] ?? null) !==
          JSON.stringify(
            [draft.item.startBinding, draft.item.endBinding][n] ?? null,
          ),
    ) ||
    numeric.some(
      (p, n) =>
        !choosing[n] &&
        (p.x !== draft.points[n].x || p.y !== draft.points[n].y),
    );
  const displayedPoints = numeric.map((point, n) =>
    choosing[n] && targets[n] && attachments[n]
      ? anchor(targets[n]!, attachments[n]!.side)
      : point,
  ) as ConnectionValues["points"];
  const metrics = connectionMetrics(displayedPoints, reverse),
    number = (n: number) =>
      n.toLocaleString(uiLocale(), { maximumFractionDigits: 2 });
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Endpunkte bearbeiten")} busy={false} onClose={onClose}>
        <form
          className="geometry-form connection-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid || !changed) return;
            try {
              onApply({
                points: numeric,
                detach,
                reverse,
                routing,
                attach: attachments.map((binding, n) =>
                  choosing[n] ? binding : null,
                ) as ConnectionValues["attach"],
              });
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            {uiText("Koordinaten in Boardpunkten. Nur geänderte Werte werden übernommen; erhaltene Anker folgen weiterhin ihren Objekten. Als Ziele stehen Notizen, Texte, Formen und Bilder zur Verfügung.")}
          </p>
          <div className="connection-points">
            {([0, 1] as const).map((n) => (
              <fieldset key={n}>
                <legend>{n === 0 ? "Start" : uiText("Ende")}</legend>
                <small>
                  {choosing[n]
                    ? uiText("Neues Ziel im Entwurf")
                    : bound[n]
                      ? uiText("Anker: {0}", draft.targets[n])
                      : uiText("Freier Endpunkt")}
                </small>
                <label className="geometry-ratio">
                  <input
                    type="checkbox"
                    checked={choosing[n]}
                    onChange={(event) => {
                      const active = event.target.checked;
                      setChoosing(
                        (previous) =>
                          previous.map((value, i) =>
                            i === n ? active : value,
                          ) as [boolean, boolean],
                      );
                      if (active)
                        setDetach(
                          (previous) =>
                            previous.map((value, i) =>
                              i === n ? false : value,
                            ) as [boolean, boolean],
                        );
                      setError("");
                    }}
                  />
                  {n === 0 ? "Start" : uiText("Ende")}
                  {bound[n] ? uiText(": Ziel oder Seite ändern") : uiText(": An Objekt binden")}
                </label>
                {choosing[n] && (
                  <ConnectionTarget
                    items={items}
                    name={n === 0 ? "Start" : "Ende"}
                    binding={attachments[n]}
                    onChange={(binding) => {
                      setAttachments(
                        (previous) =>
                          previous.map((value, i) =>
                            i === n ? binding : value,
                          ) as NonNullable<ConnectionValues["attach"]>,
                      );
                      setError("");
                    }}
                  />
                )}
                {bound[n] && !choosing[n] && (
                  <label className="geometry-ratio">
                    <input
                      type="checkbox"
                      checked={detach[n]}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDetach((previous) => {
                          const next = [...previous] as [boolean, boolean];
                          next[n] = checked;
                          return next;
                        });
                        if (!checked)
                          setPoints((previous) =>
                            previous.map((p, i) =>
                              i === n
                                ? {
                                    x: String(draft.points[n].x),
                                    y: String(draft.points[n].y),
                                  }
                                : p,
                            ),
                          );
                        setError("");
                      }}
                    />
                    {n === 0 ? uiText("Startanker lösen") : uiText("Endanker lösen")}
                  </label>
                )}
                <div className="geometry-fields">
                  {(["x", "y"] as const).map((axis) => (
                    <label key={axis}>
                      {n === 0 ? "Start" : uiText("Ende")} {axis.toUpperCase()}
                      <input
                        type="number"
                        step="any"
                        min="-1000000"
                        max="1000000"
                        value={
                          choosing[n]
                            ? Number.isFinite(displayedPoints[n][axis])
                              ? displayedPoints[n][axis]
                              : ""
                            : points[n][axis]
                        }
                        disabled={choosing[n] || (bound[n] && !detach[n])}
                        onChange={(e) => {
                          setPoints((previous) =>
                            previous.map((p, i) =>
                              i === n ? { ...p, [axis]: e.target.value } : p,
                            ),
                          );
                          setError("");
                        }}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <label>
            {uiText("Linienführung")}
            <select
              value={routing}
              onChange={(e) => {
                setRouting(e.target.value as typeof routing);
                setError("");
              }}
            >
              <option value="straight">{uiText("Gerade")}</option>
              <option value="orthogonal">{uiText("Rechtwinklig")}</option>
            </select>
          </label>
          <label className="geometry-ratio">
            <input
              type="checkbox"
              checked={reverse}
              onChange={(e) => {
                setReverse(e.target.checked);
                setError("");
              }}
            />
            {uiText("Richtung umkehren")}
          </label>
          {reverse && (
            <small>
              {uiText("Beim Übernehmen werden Start und Ende einschließlich ihrer Anker getauscht. Beim Pfeil wechselt dadurch die Pfeilspitze die Seite.")}
            </small>
          )}
          {!invalid && (
            <output className="scale-preview" aria-live="polite">
              <strong>
                {uiText("Direkter Abstand:")} {number(metrics.distance)} {uiText("Boardpunkte")}
              </strong>
              <span>
                {uiText("Winkel im Entwurf:")} {number(metrics.angle)}{uiText("° · 0° rechts, 90° unten")}
              </span>
              {routing === "orthogonal" && (
                <small>
                  {uiText("Der Abstand misst die direkte Strecke zwischen den Endpunkten, nicht die Länge der rechtwinkligen Route.")}
                </small>
              )}
            </output>
          )}
          {(invalid || error) && (
            <p role="alert" className="error">
              {invalidTarget
                ? uiText("Bitte für jeden zu verbindenden Endpunkt ein vorhandenes Zielobjekt auswählen.")
                : invalidCoordinates
                  ? uiText("Bitte gültige Endpunktkoordinaten zwischen −1.000.000 und 1.000.000 eingeben.")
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
              disabled={invalid || !changed}
            >
              {uiText("Übernehmen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
