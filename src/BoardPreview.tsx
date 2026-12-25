import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useId, useMemo, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { Drawing } from "./Drawing";
import type { Scene } from "./model";
import {
  boardPreview,
  previewImageLimit,
  previewImagePlaceholder,
  previewObjectLimit,
} from "./board-preview";

type SavedBoard = {
  id: string;
  title: string;
  updated: number | string;
  scene: Scene;
};
export function BoardPreview({
  boardId,
  title,
  onClose,
  onOpen,
}: {
  boardId: string;
  title: string;
  onClose: () => void;
  onOpen: () => void;
}) {
  const [saved, setSaved] = useState<SavedBoard>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [frameId, setFrameId] = useState("");
  const [images, setImages] = useState(false);
  const clip = "board-preview-" + useId().replace(/:/g, "");
  const preview = useMemo(
    () => (saved ? boardPreview(saved.scene, frameId) : undefined),
    [saved, frameId],
  );
  useEffect(() => {
    const abort = new AbortController();
    let alive = true,
      timedOut = false;
    setLoading(true);
    setSaved(undefined);
    setError("");
    setImages(false);
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, 20000);
    void api<SavedBoard>(
      `/boards/${encodeURIComponent(boardId)}`,
      "GET",
      undefined,
      { signal: abort.signal },
    )
      .then((board) => {
        if (alive) setSaved(board);
      })
      .catch((failure) => {
        if (alive)
          setError(
            timedOut
              ? uiText("Die Vorschau konnte nicht rechtzeitig geladen werden. Bitte erneut versuchen.")
              : failure.message,
          );
      })
      .finally(() => {
        clearTimeout(timer);
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [boardId, attempt]);
  return (
    <div className="board-preview-modal">
      <Dialog title={uiText("Boardvorschau")} busy={false} onClose={onClose}>
        <div className="board-preview-content">
          <strong>{saved?.title || title}</strong>
          <p>
            {uiText("Gespeicherter Stand, keine Live-Ansicht. Zum Bearbeiten das Board öffnen.")}
          </p>
          {loading && <p role="status">{uiText("Vorschau wird geladen …")}</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {saved && preview && (
            <>
              <small>
                {uiText("Board bearbeitet:")}{" "}
                {new Date(Number(saved.updated)).toLocaleString(uiLocale())} ·{" "}
                {preview.boardTotal}{" "}
                {preview.boardTotal === 1 ? uiText("Objekt") : uiText("Objekte")} {uiText("insgesamt")}
              </small>
              {!!preview.frames.length && (
                <label>
                  {uiText("Vorschaubereich")}
                  <select
                    value={preview.frame?.id || ""}
                    onChange={(e) => {
                      setFrameId(e.target.value);
                      setImages(false);
                    }}
                  >
                    <option value="">{uiText("Gesamtes Board")}</option>
                    {preview.frames.map((frame, index) => (
                      <option key={frame.id} value={frame.id}>
                        {index + 1}. {frame.text || uiText("Rahmen")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p role="status">
                {preview.elements.length} {uiText("von")} {preview.total} {uiText("Objekten im Vorschaubereich")}
                {preview.truncated
                  ? uiText(" · Vorschau auf {0} Objekte begrenzt. Bitte einen Rahmen wählen oder das Board öffnen.", previewObjectLimit)
                  : ""}
              </p>
              {preview.total ? (
                <svg
                  className="board-quick-preview"
                  role="img"
                  aria-label={uiText("Gespeicherte Vorschau: {0}{1}", saved.title, preview.frame ? ` · ${preview.frame.text || uiText("Rahmen")}` : "")}
                  viewBox={`${preview.box.x - 30} ${preview.box.y - 30} ${preview.box.width + 60} ${preview.box.height + 60}`}
                >
                  {preview.frame && (
                    <defs>
                      <clipPath id={clip}>
                        <rect
                          x={preview.frame.x}
                          y={preview.frame.y}
                          width={preview.frame.width}
                          height={preview.frame.height}
                        />
                      </clipPath>
                    </defs>
                  )}
                  <g clipPath={preview.frame ? `url(#${clip})` : undefined}>
                    {preview.elements.map((item) => (
                      <g
                        key={item.id}
                        transform={`translate(${item.x},${item.y})`}
                      >
                        <Drawing
                          item={
                            item.type === "image" &&
                            (!images || !preview.imageIds.has(item.id))
                              ? previewImagePlaceholder(item)
                              : item
                          }
                          items={saved.scene.elements}
                          boardId={boardId}
                          arrowMarker={clip}
                        />
                      </g>
                    ))}
                  </g>
                </svg>
              ) : (
                <p className="library-empty">
                  {uiText("Dieses Board hat noch keine sichtbaren Objekte.")}
                </p>
              )}
              {!!preview.images && (
                <>
                  <label className="board-preview-images">
                    <input
                      type="checkbox"
                      checked={images}
                      onChange={(e) => setImages(e.target.checked)}
                    />
                    {uiText("Bilder laden (bis zu")} {previewImageLimit})
                  </label>
                  <small>
                    {images
                      ? uiText("{0} Bildobjekte werden geladen. Weitere Bilder bleiben Platzhalter.", preview.imageIds.size)
                      : uiText("Bilder werden zunächst als beschriftete Platzhalter gezeigt.")}
                  </small>
                </>
              )}
            </>
          )}
          <div className="actions">
            <button
              disabled={loading}
              onClick={() => setAttempt((value) => value + 1)}
            >
              {error ? uiText("Erneut versuchen") : uiText("Vorschau aktualisieren")}
            </button>
            <button
              className="primary"
              disabled={loading || !saved}
              onClick={onOpen}
            >
              {uiText("Board öffnen")}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
