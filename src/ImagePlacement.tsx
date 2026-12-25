import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowDown, ImageOff, RotateCcw } from "lucide-react";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { placeSavedImages } from "./saved-image-placement";
import type { BoardFile } from "./file-library";
import type { ImageAsset } from "./images";
import {
  placementAssets,
  planImagePlacement,
  placementDraft,
  movePlacementImage,
  type ImagePlacementDraft,
} from "./image-placement";
import { useImagePreviews } from "./useImagePreviews";

export function ImagePlacement({
  files,
  boardId,
  canPlace,
  onPlace,
  onClose,
  onBusyChange,
  initiallySelected = false,
  atDropPosition = false,
  initialDraft,
  onDraftChange,
}: {
  files: BoardFile[];
  boardId: string;
  canPlace: boolean;
  onPlace: (assets: ImageAsset[], columns: number) => boolean;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  initiallySelected?: boolean;
  atDropPosition?: boolean;
  initialDraft?: ImagePlacementDraft;
  onDraftChange?: (draft: ImagePlacementDraft) => void;
}) {
  const [draft, setDraft] = useState(() =>
      placementDraft(
        files.map((file) => file.id),
        initiallySelected,
        initialDraft,
      ),
    ),
    [limit, setLimit] = useState(20),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { order, selected, columns } = draft;
  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);
  const orderedFiles = order.flatMap(
    (id) => files.find((file) => file.id === id) ?? [],
  );
  const shownFiles = orderedFiles.slice(0, limit);
  const previews = useImagePreviews(
    boardId,
    orderedFiles.filter(
      (file) => shownFiles.includes(file) || selected.includes(file.id),
    ),
  );
  const root = useRef<HTMLDivElement>(null);
  function move(id: string, direction: -1 | 1) {
    if (busy || !canPlace) return;
    const next = movePlacementImage(order, selected, id, direction);
    if (next === order) return;
    setDraft((previous) => ({ ...previous, order: next }));
    setLimit((n) => Math.max(n, next.indexOf(id) + 1));
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLInputElement>(
          `input[data-placement-id="${CSS.escape(id)}"]`,
        )
        ?.focus(),
    );
  }
  const alive = useRef(true),
    running = useRef<AbortController | null>(null),
    place = useRef(onPlace),
    allowed = useRef(canPlace);
  place.current = onPlace;
  allowed.current = canPlace;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      running.current?.abort();
    };
  }, []);
  const ids = order.filter((id) => selected.includes(id));
  let plan: ReturnType<typeof planImagePlacement> | undefined,
    issue = "";
  try {
    plan = planImagePlacement(placementAssets(ids, files), columns);
  } catch (e) {
    issue = (e as Error).message;
  }
  async function apply() {
    if (running.current || !allowed.current || issue) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    onBusyChange(true);
    try {
      await placeSavedImages(ids, {
        signal: controller.signal,
        canPlace: () => alive.current && allowed.current,
        load: (signal) =>
          api<BoardFile[]>(`/boards/${boardId}/files`, "GET", undefined, {
            signal,
          }),
        place: (assets) => place.current(assets, columns),
      });
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      running.current = null;
      onBusyChange(false);
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Bilder gemeinsam platzieren")} busy={busy} onClose={onClose}>
        <div className="image-placement" ref={root}>
          <p>
            {initiallySelected
              ? uiText("Bilder auswählen, anordnen und gemeinsam einfügen.")
              : uiText("Bis zu 20 Boardbilder aus deinen Dateifiltern gemeinsam anordnen.")}
          </p>
          <div className="batch-upload-actions">
            <button
              disabled={busy || !canPlace}
              onClick={() =>
                setDraft((previous) => ({
                  ...previous,
                  selected: files.slice(0, 20).map((f) => f.id),
                }))
              }
            >
              {uiText("Erste")} {Math.min(20, files.length)} {uiText("auswählen")}
            </button>
            <button
              disabled={busy || !selected.length}
              onClick={() =>
                setDraft((previous) => ({ ...previous, selected: [] }))
              }
            >
              {uiText("Auswahl aufheben")}
            </button>
          </div>
          <small>{uiText("Reihenfolge mit den Pfeilen ändern.")}</small>
          <ul className="file-download-list image-placement-list">
            {shownFiles.map((file) => (
              <li
                key={file.id}
                onKeyDown={(event) => {
                  if (
                    event.altKey &&
                    (event.key === "ArrowUp" || event.key === "ArrowDown") &&
                    selected.includes(file.id)
                  ) {
                    event.preventDefault();
                    move(file.id, event.key === "ArrowUp" ? -1 : 1);
                  }
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    aria-label={uiText("{0} auswählen", file.name)}
                    data-placement-id={file.id}
                    checked={selected.includes(file.id)}
                    disabled={
                      busy ||
                      !canPlace ||
                      (!selected.includes(file.id) && selected.length >= 20)
                    }
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setDraft((previous) => ({
                        ...previous,
                        selected: checked
                          ? [...previous.selected, file.id]
                          : previous.selected.filter((id) => id !== file.id),
                      }));
                    }}
                  />
                  <span className="image-placement-thumb" aria-hidden="true">
                    {previews[file.id] ? (
                      <img src={previews[file.id]!} alt="" draggable={false} />
                    ) : (
                      <ImageOff size={20} />
                    )}
                  </span>
                  <span>
                    <strong>{file.name}</strong>
                    <small>
                      {ids.includes(file.id)
                        ? uiText("{0}. Bild · ", ids.indexOf(file.id) + 1)
                        : ""}
                      {file.width} × {file.height} px
                    </small>
                    {previews[file.id] === null && (
                      <small>{uiText("Vorschau nicht verfügbar")}</small>
                    )}
                  </span>
                </label>
                {ids.includes(file.id) && (
                  <div className="image-placement-move">
                    <button
                      type="button"
                      aria-label={uiText("{0} nach vorne", file.name)}
                      title={uiText("Ein Bild nach vorne")}
                      disabled={busy || !canPlace || ids.indexOf(file.id) === 0}
                      onClick={() => move(file.id, -1)}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={uiText("{0} nach hinten", file.name)}
                      title={uiText("Ein Bild nach hinten")}
                      disabled={
                        busy ||
                        !canPlace ||
                        ids.indexOf(file.id) === ids.length - 1
                      }
                      onClick={() => move(file.id, 1)}
                    >
                      <ArrowDown size={18} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {files.length > limit && (
            <button disabled={busy} onClick={() => setLimit((n) => n + 20)}>
              {uiText("Weitere Bilder anzeigen")}
            </button>
          )}
          <div className="image-placement-options">
            <label className="image-placement-columns">
              {uiText("Spalten")}
              <select
                value={columns}
                disabled={busy}
                onChange={(e) =>
                  setDraft((previous) => ({
                    ...previous,
                    columns: Number(e.target.value),
                  }))
                }
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-label={uiText("Dateireihenfolge wiederherstellen")}
              title={uiText("Dateireihenfolge wiederherstellen")}
              disabled={
                busy ||
                !canPlace ||
                order.every((id, index) => files[index]?.id === id)
              }
              onClick={() =>
                setDraft((previous) => ({
                  ...previous,
                  order: files.map((file) => file.id),
                }))
              }
            >
              <RotateCcw size={18} />
            </button>
          </div>
          {plan && (
            <svg
              className="image-placement-preview"
              role="img"
              aria-label={uiText("Anordnung von {0} Bildern in {1} Spalten", ids.length, Math.min(columns, ids.length))}
              viewBox={`-16 -16 ${plan.width + 32} ${plan.height + 32}`}
            >
              {plan.positions.map((p, index) => (
                <g key={ids[index]}>
                  <title>
                    {index + 1}.{" "}
                    {files.find((file) => file.id === ids[index])?.name}
                  </title>
                  <rect
                    {...p}
                    fill="var(--surface-soft)"
                    stroke="var(--brand)"
                    strokeWidth={2}
                  />
                  {previews[ids[index]] && (
                    <image
                      {...p}
                      href={previews[ids[index]]!}
                      preserveAspectRatio="xMidYMid meet"
                    />
                  )}
                  <text
                    x={p.x + p.width / 2}
                    y={p.y + p.height / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="var(--ink)"
                    stroke="var(--surface)"
                    strokeWidth={4}
                    paintOrder="stroke"
                    fontSize={Math.min(40, p.height / 2, p.width / 2)}
                  >
                    {index + 1}
                  </text>
                </g>
              ))}
            </svg>
          )}
          <p role="status">
            {ids.length} {uiText("Bilder ausgewählt")}
            {plan
              ? uiText(" · {0} × {1} Boardpunkte", Math.round(plan.width), Math.round(plan.height))
              : ""}
          </p>
          {!canPlace && (
            <p role="alert">{uiText("Du hast derzeit keine Rechte zum Platzieren.")}</p>
          )}
          {atDropPosition && (
            <small>{uiText("Die Anordnung wird um deine Ablagestelle eingefügt.")}</small>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {issue && ids.length > 0 && (
            <p role="alert" className="error">
              {issue}
            </p>
          )}
          <div className="batch-upload-actions image-placement-submit">
            <button
              className="primary"
              disabled={busy || !canPlace || !!issue}
              onClick={() => void apply()}
            >
              {busy ? uiText("Bilder werden geprüft …") : uiText("Auf Board platzieren")}
            </button>
            <button disabled={busy} onClick={onClose}>
              {initiallySelected ? uiText("Zur Uploadliste") : uiText("Abbrechen")}
            </button>
          </div>
          <details>
            <summary>{uiText("Hinweise zur Anordnung")}</summary>
            <small>
              {uiText("Tastatur: Alt + ↑ / ↓ am ausgewählten Bild ändert die Reihenfolge. Die Vorschau zeigt die geplante Reihenfolge mit verkleinerten Bildern. Fehlende Vorschaubilder verhindern die Platzierung nicht; vor dem Einfügen werden alle ausgewählten Dateien erneut geprüft. Bilder behalten ihre Proportionen und werden nicht vergrößert. Die neuen Objekte liegen mit Abstand")}{" "}
              {atDropPosition
                ? uiText("um deine Ablagestelle")
                : uiText("in der aktuellen Boardmitte")}
              {uiText(". Ein Rückgängig-Schritt entfernt die gesamte Platzierung; bestehende Objekte und Dateien bleiben erhalten. Allgemeine Bildanhänge müssen zuerst als Boardbild importiert werden.")}
            </small>
          </details>
        </div>
      </Dialog>
    </div>
  );
}
