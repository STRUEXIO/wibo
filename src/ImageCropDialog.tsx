import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import type { Item } from "./model";
import { CropPreview } from "./CropPreview";
import { fitCropRatio, tidyCrop } from "./crop-controls";
import { Dialog } from "./Dialog";
import { cropImage, type ImageCrop } from "./image-crop";
import { fullImageCrop } from "../shared/image-crop.mjs";

export default function ImageCropDialog({
  item,
  boardId,
  onClose,
  onApply,
}: {
  item: Item;
  boardId: string;
  onClose: () => void;
  onApply: (crop: ImageCrop) => void;
}) {
  const original = item.crop ?? fullImageCrop;
  const [edges, setEdges] = useState({
    left: original.x * 100,
    top: original.y * 100,
    right: (1 - original.x - original.width) * 100,
    bottom: (1 - original.y - original.height) * 100,
  });
  const [error, setError] = useState("");
  const [ratioMode, setRatioMode] = useState("free"),
    [dragging, setDragging] = useState(false);
  const crop = tidyCrop({
    x: edges.left / 100,
    y: edges.top / 100,
    width: (100 - edges.left - edges.right) / 100,
    height: (100 - edges.top - edges.bottom) / 100,
  });
  let invalid = "",
    changed = false;
  try {
    changed = !!cropImage([item], item, crop).length;
  } catch (e) {
    invalid = (e as Error).message;
  }
  const shown = invalid ? original : crop;
  const width = item.width / original.width,
    height = item.height / original.height;
  const full = { ...item, crop: undefined, x: 0, y: 0, width, height };
  const ratio =
    ratioMode === "free"
      ? undefined
      : ratioMode === "original"
        ? width / height
        : Number(ratioMode);
  const setCrop = (value: ImageCrop) => {
    setEdges({
      left: value.x * 100,
      top: value.y * 100,
      right: Math.max(0, (1 - value.x - value.width) * 100),
      bottom: Math.max(0, (1 - value.y - value.height) * 100),
    });
    setError("");
  };
  return (
    <div
      className="image-crop-overlay"
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Bild zuschneiden")} busy={false} onClose={onClose}>
        <form
          className="image-crop-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid || !changed || dragging) return;
            try {
              onApply(crop);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <label className="image-crop-ratio">
            {uiText("Seitenverhältnis")}
            <select
              value={ratioMode}
              disabled={dragging}
              onChange={(e) => {
                const mode = e.target.value;
                try {
                  if (mode !== "free")
                    setCrop(
                      fitCropRatio(
                        shown,
                        width,
                        height,
                        mode === "original" ? width / height : Number(mode),
                      ),
                    );
                  setRatioMode(mode);
                  setError("");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <option value="free">{uiText("Frei")}</option>
              <option value="original">{uiText("Wie das Original")}</option>
              <option value="1">{uiText("Quadrat · 1:1")}</option>
              <option value={4 / 3}>4:3</option>
              <option value={3 / 2}>3:2</option>
              <option value={16 / 9}>{uiText("Querformat · 16:9")}</option>
              <option value={9 / 16}>{uiText("Hochformat · 9:16")}</option>
            </select>
          </label>
          <CropPreview
            item={full}
            boardId={boardId}
            crop={shown}
            ratio={ratio}
            onChange={setCrop}
            onBusy={setDragging}
          />
          <p>
            {uiText("Ecken ziehen, Ausschnitt innen verschieben. Pfeiltasten: 1 %, mit Umschalt 10 %. Escape bricht eine Ziehbewegung ab.")}
          </p>
          <small>
            {uiText("Das Schachbrett zeigt transparente Bereiche und gehört nicht zum Bild.")}
          </small>
          <details className="image-crop-precision">
            <summary>{uiText("Kanten genauer einstellen")}</summary>
            <p>
              {uiText("Änderungen an Prozentwerten wechseln zum freien Seitenverhältnis.")}
            </p>
            <div className="image-crop-fields">
              {(
                [
                  ["left", uiText("Links")],
                  ["right", uiText("Rechts")],
                  ["top", uiText("Oben")],
                  ["bottom", uiText("Unten")],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label} (%)
                  <input
                    type="number"
                    disabled={dragging}
                    min="0"
                    max="99"
                    step="any"
                    value={
                      Number.isNaN(edges[key])
                        ? ""
                        : Number(edges[key].toFixed(6))
                    }
                    onChange={(e) => {
                      setEdges({ ...edges, [key]: e.target.valueAsNumber });
                      setError("");
                      setRatioMode("free");
                    }}
                  />
                  <input
                    type="range"
                    disabled={dragging}
                    aria-label={uiText("{0} zuschneiden", label)}
                    min="0"
                    max="99"
                    step="1"
                    value={Number.isFinite(edges[key]) ? edges[key] : 0}
                    onChange={(e) => {
                      setEdges({ ...edges, [key]: Number(e.target.value) });
                      setError("");
                      setRatioMode("free");
                    }}
                  />
                </label>
              ))}
            </div>
          </details>
          <small>
            {uiText("Das Original bleibt erhalten. Ausgeblendete Bereiche sind weiterhin in der Bilddatei und im SVG-Export enthalten.")}
          </small>
          {(invalid || error) && (
            <p className="error" role="alert">
              {invalid || error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              disabled={dragging}
              onClick={() => {
                setEdges({ left: 0, right: 0, top: 0, bottom: 0 });
                setRatioMode("free");
                setError("");
              }}
            >
              {uiText("Ganzes Bild")}
            </button>
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              className="primary"
              type="submit"
              disabled={!!invalid || !changed || dragging}
            >
              {uiText("Zuschnitt übernehmen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
