import { uiText } from "../shared/i18n.mjs";
import { useEffect, useId, useRef, useState } from "react";
import { ImageOff, Image as ImageIcon } from "lucide-react";
import { useLocalImagePreviews } from "./useLocalImagePreviews";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { fileSize } from "./file-library";
import {
  confirmedImage,
  confirmedImages,
  importedImageName,
} from "./image-import";
import type { ImageAsset } from "./images";
import {
  uploadBatch,
  selectUploadRows,
  uploadNameWarnings,
  type UploadRow,
} from "./file-upload";

const names = {
  get pending() { return uiText("Ausstehend"); },
  get uploading() { return uiText("Wird hochgeladen …"); },
  get saved() { return uiText("Hochgeladen"); },
  get failed() { return uiText("Fehlgeschlagen"); },
  get unknown() { return uiText("Bestätigung unklar"); },
  get excluded() { return uiText("Nicht ausgewählt"); },
};
export function FileUpload({
  files,
  boardId,
  writable,
  onClose,
  onChanged,
  onBusyChange,
  existingNames,
  onImagesReady,
  canPlaceImages = false,
}: {
  files: File[];
  boardId: string;
  writable: boolean;
  onClose: () => void;
  onChanged: () => void;
  onBusyChange: (busy: boolean) => void;
  existingNames: string[];
  onImagesReady?: (assets: ImageAsset[]) => void;
  canPlaceImages?: boolean;
}) {
  const [rows, setRows] = useState<UploadRow[]>(() =>
    files.map(() => ({ state: "pending" })),
  );
  const [busy, setBusy] = useState(false),
    [stopping, setStopping] = useState(false),
    [started, setStarted] = useState(false);
  const alive = useRef(true),
    running = useRef(false),
    stop = useRef(false),
    canUpload = useRef(writable);
  canUpload.current = writable;
  const descriptionId = useId();
  const imageAssets = useRef(new Map<File, ImageAsset>());
  const imageMode = !!onImagesReady;
  const previews = useLocalImagePreviews(files, imageMode);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop.current = true;
    };
  }, []);
  const saved = rows.filter((row) => row.state === "saved").length,
    pending = rows.filter((row) => row.state === "pending").length;
  const failed = rows.filter((row) => row.state === "failed").length,
    unknown = rows.filter((row) => row.state === "unknown").length;
  const excluded = rows.filter((row) => row.state === "excluded").length;
  const warnings = uploadNameWarnings(
    imageMode
      ? files.map((file) => ({ name: importedImageName(file.name) }))
      : files,
    rows,
    existingNames,
  );
  function select(indices: number[], included: boolean) {
    if (running.current || !canUpload.current) return;
    setRows((previous) => selectUploadRows(previous, indices, included));
  }
  async function run(retry = false) {
    if (running.current || !canUpload.current) return;
    running.current = true;
    stop.current = false;
    setStopping(false);
    setStarted(true);
    setBusy(true);
    onBusyChange(true);
    const targets = rows.flatMap((row, index) =>
      (retry ? row.state === "failed" : row.state === "pending") ? [index] : [],
    );
    const initial = rows.map((row) =>
      retry && row.state === "failed" ? { state: "pending" as const } : row,
    );
    setRows(initial);
    try {
      await uploadBatch(
        targets.map((index) => files[index]),
        targets.map((index) => initial[index]),
        {
          shouldStop: () => stop.current || !canUpload.current,
          read: (file) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve(String(reader.result).split(",")[1]);
              reader.onerror = reader.onabort = () =>
                reject(new Error(uiText("Datei konnte nicht gelesen werden.")));
              reader.readAsDataURL(file);
            }),
          send: async (file, data) => {
            const result = await requestWithDeadline(
              (signal) =>
                api(
                  `/boards/${boardId}/${imageMode ? "images" : "files"}`,
                  "POST",
                  { name: file.name, data },
                  { signal },
                ),
              undefined,
              60000,
            );
            if (imageMode)
              imageAssets.current.set(file, confirmedImage(result));
          },
          onRow: (index, row) => {
            if (alive.current)
              setRows((previous) =>
                previous.map((value, n) =>
                  n === targets[index] ? row : value,
                ),
              );
          },
        },
      );
    } finally {
      running.current = false;
      onBusyChange(false);
      if (alive.current) {
        setBusy(false);
        onChanged();
      }
    }
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog
        title={imageMode ? uiText("Bilder importieren") : uiText("Dateien hochladen")}
        busy={busy}
        onClose={onClose}
      >
        <div className={"batch-upload" + (imageMode ? " image-upload" : "")}>
          <p>
            {files.length - excluded} {uiText("von")} {files.length} {uiText("ausgewählt ·")}{" "}
            {fileSize(
              files.reduce(
                (sum, file, index) =>
                  sum + (rows[index].state === "excluded" ? 0 : file.size),
                0,
              ),
            )}
            .{" "}
            {imageMode
              ? uiText("Nach dem Hochladen kannst du die Bilder gemeinsam anordnen.")
              : uiText("Die Dateien werden als Boardanhänge gespeichert.")}
          </p>
          {imageMode && (
            <small>
              {uiText("Die Vorschauen entstehen auf deinem Gerät. Erst „Hochladen“ überträgt die Bilder.")}
            </small>
          )}
          <div className="batch-upload-actions">
            <button
              disabled={busy || !writable || excluded === 0}
              onClick={() =>
                select(
                  rows.map((_, index) => index),
                  true,
                )
              }
            >
              {uiText("Offene auswählen")}
            </button>
            <button
              disabled={busy || !writable || pending + failed === 0}
              onClick={() =>
                select(
                  rows.map((_, index) => index),
                  false,
                )
              }
            >
              {uiText("Offene abwählen")}
            </button>
          </div>
          <ol className="batch-upload-list batch-upload-selection">
            {files.map((file, index) => (
              <li key={index}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={uiText("Datei {0}: {1} auswählen", index + 1, file.name)}
                    aria-describedby={`${descriptionId}-${index}`}
                    checked={rows[index].state !== "excluded"}
                    disabled={
                      busy ||
                      !writable ||
                      !["pending", "failed", "excluded"].includes(
                        rows[index].state,
                      )
                    }
                    onChange={(e) => select([index], e.target.checked)}
                  />
                  {imageMode && (
                    <span className="image-upload-thumb" aria-hidden="true">
                      {previews.get(file) ? (
                        <img
                          src={previews.get(file)!}
                          alt=""
                          draggable={false}
                        />
                      ) : previews.get(file) === null ? (
                        <ImageOff size={20} />
                      ) : (
                        <ImageIcon size={20} />
                      )}
                    </span>
                  )}
                  <span>
                    <strong>{file.name}</strong>
                    <small id={`${descriptionId}-${index}`}>
                      {fileSize(file.size)} · {names[rows[index].state]}
                    </small>
                    {imageMode && previews.get(file) === null && (
                      <small>
                        {uiText("Vorschau nicht verfügbar. Der Upload wird separat geprüft.")}
                      </small>
                    )}
                    {warnings[index].onBoard && (
                      <small>{uiText("Dieser Name ist bereits im Board vorhanden.")}</small>
                    )}
                    {warnings[index].inBatch && (
                      <small>
                        {uiText("Dieser Name kommt mehrfach in der Auswahl vor.")}
                      </small>
                    )}
                    {rows[index].message && (
                      <small className="error">{rows[index].message}</small>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ol>
          <p role="status">
            {saved} {uiText("hochgeladen ·")} {pending} {uiText("ausstehend")}
            {failed ? uiText(" · {0} fehlgeschlagen", failed) : ""}
            {unknown ? uiText(" · {0} unklar", unknown) : ""}
            {excluded ? uiText(" · {0} abgewählt", excluded) : ""}
            {busy ? uiText(" · Upload läuft") : ""}
          </p>
          {unknown > 0 && (
            <p role="alert" className="error">
              {uiText("Bei")} {unknown} {unknown === 1 ? uiText("Datei fehlt") : uiText("Dateien fehlt")}{" "}
              {uiText("die Speicherbestätigung. Sie könnten bereits vorhanden sein. Prüfe die Dateiliste, bevor du sie erneut auswählst. Diese Einträge werden nicht erneut gesendet.")}
            </p>
          )}
          {!writable && (
            <p role="alert">
              {uiText("Du hast derzeit keine Rechte zum Hochladen. Ausstehende Dateien bleiben in dieser Liste.")}
            </p>
          )}
          {stopping && (busy || pending > 0) && (
            <p>
              {busy
                ? uiText("Die laufende Datei wird noch abgeschlossen. Danach bleibt der Upload angehalten.")
                : uiText("Upload angehalten. Ausstehende Dateien können fortgesetzt werden.")}
            </p>
          )}
          <div
            className={
              "batch-upload-actions" + (imageMode ? " image-upload-submit" : "")
            }
          >
            {busy ? (
              <button
                disabled={stopping}
                onClick={() => {
                  stop.current = true;
                  setStopping(true);
                }}
              >
                {uiText("Nach dieser Datei stoppen")}
              </button>
            ) : (
              <>
                {(pending > 0 || !started) && (
                  <button
                    className="primary"
                    disabled={!writable || pending === 0}
                    onClick={() => void run()}
                  >
                    {started ? uiText("Ausstehende fortsetzen") : uiText("Hochladen")}
                  </button>
                )}
                {failed > 0 && (
                  <button disabled={!writable} onClick={() => void run(true)}>
                    {uiText("Fehlgeschlagene erneut versuchen")}
                  </button>
                )}
                {imageMode && saved > 0 && (
                  <button
                    className="primary"
                    disabled={!canPlaceImages}
                    onClick={() =>
                      onImagesReady?.(
                        confirmedImages(files, rows, imageAssets.current),
                      )
                    }
                  >
                    {saved} {uiText("hochgeladene")}{" "}
                    {saved === 1 ? uiText("Bild anordnen") : uiText("Bilder anordnen")}
                  </button>
                )}
                <button onClick={onClose}>
                  {started
                    ? imageMode
                      ? uiText("Schließen")
                      : uiText("Zur Dateiliste")
                    : uiText("Abbrechen")}
                </button>
              </>
            )}
          </div>
          <details>
            <summary>{uiText("Hinweise zum Upload")}</summary>
            <small>
              {uiText("Bereits hochgeladene Dateien bleiben erhalten. Beim Schließen werden offene Einträge verworfen; du kannst die Dateien später erneut auswählen. Maximal 20 Dateien, 5 MB je Datei und 50 MB insgesamt. Abgewählte Dateien bleiben in der Liste und können wieder ausgewählt werden. Gleiche Namen sind nur ein Hinweis, kein Inhaltsvergleich: Dateien werden weder ersetzt noch automatisch übersprungen.")}{" "}
              {imageMode
                ? uiText("PNG, JPEG und WebP werden als Boardbilder gespeichert. Erst die anschließende Anordnung fügt Objekte ein. Ein Abbruch löscht bereits importierte Bilder nicht. Aus der Anordnung kannst du zu dieser Uploadliste zurückkehren.")
                : uiText("Bilder und PDFs werden hier nicht auf der Zeichenfläche platziert.")}
            </small>
          </details>
        </div>
      </Dialog>
    </div>
  );
}
