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
              ? "Die Vorschau konnte nicht rechtzeitig geladen werden. Bitte erneut versuchen."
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
      <Dialog title="Boardvorschau" busy={false} onClose={onClose}>
        <div className="board-preview-content">
          <strong>{saved?.title || title}</strong>
          <p>
            Gespeicherter Stand, keine Live-Ansicht. Zum Bearbeiten das Board
            öffnen.
          </p>
          {loading && <p role="status">Vorschau wird geladen …</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {saved && preview && (
            <>
              <small>
                Board bearbeitet:{" "}
                {new Date(Number(saved.updated)).toLocaleString("de-DE")} ·{" "}
                {preview.boardTotal}{" "}
                {preview.boardTotal === 1 ? "Objekt" : "Objekte"} insgesamt
              </small>
              {!!preview.frames.length && (
                <label>
                  Vorschaubereich
                  <select
                    value={preview.frame?.id || ""}
                    onChange={(e) => {
                      setFrameId(e.target.value);
                      setImages(false);
                    }}
                  >
                    <option value="">Gesamtes Board</option>
                    {preview.frames.map((frame, index) => (
                      <option key={frame.id} value={frame.id}>
                        {index + 1}. {frame.text || "Rahmen"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p role="status">
                {preview.elements.length} von {preview.total} Objekten im
                Vorschaubereich
                {preview.truncated
                  ? ` · Vorschau auf ${previewObjectLimit} Objekte begrenzt. Bitte einen Rahmen wählen oder das Board öffnen.`
                  : ""}
              </p>
              {preview.total ? (
                <svg
                  className="board-quick-preview"
                  role="img"
                  aria-label={`Gespeicherte Vorschau: ${saved.title}${preview.frame ? ` · ${preview.frame.text || "Rahmen"}` : ""}`}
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
                  Dieses Board hat noch keine sichtbaren Objekte.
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
                    Bilder laden (bis zu {previewImageLimit})
                  </label>
                  <small>
                    {images
                      ? `${preview.imageIds.size} Bildobjekte werden geladen. Weitere Bilder bleiben Platzhalter.`
                      : "Bilder werden zunächst als beschriftete Platzhalter gezeigt."}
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
              {error ? "Erneut versuchen" : "Vorschau aktualisieren"}
            </button>
            <button
              className="primary"
              disabled={loading || !saved}
              onClick={onOpen}
            >
              Board öffnen
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
