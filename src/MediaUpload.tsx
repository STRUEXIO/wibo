import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { guestToken } from "./api";
import { mediaFileType, mediaLimit, mediaTypes } from "../shared/media.mjs";
import { playerModes, type MediaAsset, type PlayerMode } from "./media";
export function MediaUpload({
  boardId,
  kind,
  allowed,
  onPlace,
  onClose,
  onBusyChange,
}: {
  boardId: string;
  kind: "audio" | "video";
  allowed: boolean;
  onPlace: (asset: MediaAsset, mode: PlayerMode) => boolean;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [file, setFile] = useState<File>(),
    [mode, setMode] = useState<PlayerMode>(kind === "audio" ? "bar" : "window");
  const [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [error, setError] = useState("");
  const xhr = useRef<XMLHttpRequest | null>(null),
    alive = useRef(true);
  const rights = useRef(allowed),
    place = useRef(onPlace),
    changeBusy = useRef(onBusyChange);
  rights.current = allowed;
  place.current = onPlace;
  changeBusy.current = onBusyChange;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      xhr.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!allowed) xhr.current?.abort();
  }, [allowed]);
  function upload() {
    if (!file || busy || xhr.current || !rights.current) return;
    const type = mediaFileType(file.name, kind);
    if (
      !type ||
      !file.size ||
      file.size > mediaLimit ||
      file.name.length > 180
    ) {
      setError(uiText("Bitte eine unterstützte Datei bis 250 MB auswählen."));
      return;
    }
    const request = new XMLHttpRequest();
    xhr.current = request;
    request.open(
      "POST",
      `/api/boards/${boardId}/media?${new URLSearchParams({ name: file.name, type })}`,
    );
    request.setRequestHeader("Content-Type", "application/octet-stream");
    if (guestToken) request.setRequestHeader("X-Guest-Token", guestToken);
    request.timeout = 15 * 60000;
    setError("");
    setBusy(true);
    setProgress(0);
    changeBusy.current(true);
    request.upload.onprogress = (event) => {
      if (alive.current && event.lengthComputable)
        setProgress(Math.round((event.loaded / event.total) * 100));
    };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      xhr.current = null;
      changeBusy.current(false);
      if (alive.current) setBusy(false);
    };
    const uncertain = () => {
      finish();
      if (alive.current)
        setError(
          uiText("Upload abgebrochen oder Verbindung unterbrochen. Falls die Datei bereits gespeichert wurde, findest du sie unter Dateien und kannst sie dort platzieren."),
        );
    };
    request.onerror = uncertain;
    request.ontimeout = uncertain;
    request.onabort = uncertain;
    request.onload = () => {
      finish();
      if (!alive.current) return;
      let result;
      try {
        result = JSON.parse(request.responseText);
      } catch {
        setError(uiText("Upload nicht bestätigt. Bitte unter Dateien nachsehen."));
        return;
      }
      if (request.status !== 201) {
        setError(result.error || uiText("Upload fehlgeschlagen."));
        return;
      }
      if (
        typeof result.id !== "string" ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(result.id) ||
        result.media_type !== type ||
        result.size !== file.size ||
        result.name !== file.name.trim()
      ) {
        setError(
          uiText("Upload nicht eindeutig bestätigt. Bitte unter Dateien nachsehen, bevor du erneut hochlädst."),
        );
        return;
      }
      setFile(undefined);
      if (!rights.current || !place.current(result, mode)) {
        setError(
          uiText("Die Datei wurde gespeichert. Du kannst sie später unter Dateien platzieren."),
        );
        return;
      }
      onClose();
    };
    try {
      request.send(file);
    } catch {
      uncertain();
    }
  }
  return (
    <Dialog
      title={kind === "audio" ? uiText("Audio einfügen") : uiText("Video einfügen")}
      busy={busy}
      onClose={onClose}
    >
      <label>
        {uiText("Datei")}
        <input
          type="file"
          disabled={busy}
          accept={Object.entries(mediaTypes)
            .filter(([type]) => type.startsWith(kind + "/"))
            .flatMap(([, ext]) => ext.map((e: string) => "." + e))
            .join(",")}
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setError("");
          }}
        />
      </label>
      <p className="hint">
        {kind === "audio" ? uiText("MP3, WAV, Ogg, M4A oder WebM") : uiText("MP4 oder WebM")} {uiText("· maximal 250 MB. Die Wiedergabe hängt vom Codec und Browser ab.")}
      </p>
      <label>
        {uiText("Darstellung")}
        <select
          value={mode}
          disabled={busy}
          onChange={(e) => setMode(e.target.value as PlayerMode)}
        >
          {playerModes().map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        {uiText("Du kannst die Darstellung später in der Auswahlleiste ändern. Bei Videos spielt die schmale Leiste den Ton ab; das Bild öffnest du im großen Player.")}
      </p>
      {busy && (
        <div role="status">
          <progress max={100} value={progress} /> {progress}%
          {progress === 100 ? uiText(" · Datei wird geprüft …") : ""}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button disabled={busy || !file || !allowed} onClick={upload}>
          {uiText("Hochladen und platzieren")}
        </button>
        {busy && (
          <button onClick={() => xhr.current?.abort()}>{uiText("Upload abbrechen")}</button>
        )}
      </div>
    </Dialog>
  );
}
