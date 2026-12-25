import { uiText, uiLocale } from "../shared/i18n.mjs";
import { Film, Music2 } from "lucide-react";
import type { MediaAsset } from "./media";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "./Dialog";
import { recoverableLazy } from "./RecoverableFeature";
import { previewKind } from "./file-preview";
import { api, saveBlob, loadBlob } from "./api";
import { downloadSingleFile } from "./single-file-download";
import { openSavedPdf } from "./saved-pdf-import";
import { useImagePreviews } from "./useImagePreviews";
import {
  changeFileLibraryView,
  type FileLibraryView,
} from "./file-library-view";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import { placeSavedImages } from "./saved-image-placement";
import type { Item } from "./model";
import type { ImageAsset } from "./images";
import { FileUpload } from "./FileUpload";
import { FileDownload } from "./FileDownload";
import { ImagePlacement } from "./ImagePlacement";
import { validateUploadBatch, uploadFailure } from "./file-upload";
import { FileRename } from "./FileRename";
import {
  fileRenameDirty,
  newFileRenameDraft,
  finishFileRename,
  confirmedFileRename,
  checkedFileRename,
  type FileRenameDraft,
} from "./file-rename-draft";
import type { Dispatch, SetStateAction } from "react";
import { ActionMenu } from "./ActionMenu";
import {
  Image as ImageIcon,
  ImageOff,
  FileText,
  File as FileIcon,
  Download,
  Crosshair,
  MoreHorizontal,
  ImagePlus,
  Files,
  Pencil,
  Trash2,
  RotateCw,
  ArrowDownWideNarrow,
  Archive,
} from "lucide-react";
const FilePreview = recoverableLazy(
  () => import("./FilePreview"),
  "FilePreview",
  () => uiText("Dateivorschau"),
);
import {
  fileKind,
  fileSize,
  fileUsage,
  findFiles,
  type BoardFile,
  type FileKind,
  type FileUsageFilter,
} from "./file-library";

export function FilePanel({
  boardId,
  items,
  writable,
  canPlace,
  reloadToken,
  reviewRequest = 0,
  reviewKind = "image",
  view,
  onViewChange,
  renameDraft,
  onRenameDraftChange,
  onPlaceMedia,
  onPlace,
  onPlaceMany,
  onLocate,
  onPdf,
  onBusyChange,
}: {
  boardId: string;
  items: Item[];
  writable: boolean;
  canPlace: boolean;
  reloadToken: number;
  reviewRequest?: number;
  reviewKind?: "all" | "image";
  view: FileLibraryView;
  onViewChange: Dispatch<SetStateAction<FileLibraryView>>;
  renameDraft?: FileRenameDraft;
  onRenameDraftChange: Dispatch<SetStateAction<FileRenameDraft | undefined>>;
  onPlaceMedia: (asset: MediaAsset) => boolean;
  onPlace: (asset: ImageAsset) => boolean;
  onPlaceMany: (assets: ImageAsset[], columns: number) => boolean;
  onLocate: (assetId: string) => void;
  onPdf: (file: File, originalId: string) => boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [files, setFiles] = useState<BoardFile[]>([]),
    [loading, setLoading] = useState(true),
    [loaded, setLoaded] = useState(false),
    [loadError, setLoadError] = useState(""),
    [previewRevision, setPreviewRevision] = useState(0),
    [localBusy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [removing, setRemoving] = useState<BoardFile>(),
    [previewing, setPreviewing] = useState<BoardFile>(),
    [uploads, setUploads] = useState<File[]>(),
    [downloading, setDownloading] = useState<BoardFile[]>(),
    [placing, setPlacing] = useState<BoardFile[]>();
  const { query, kind, sort, usageFilter, limit } = view;
  function changeView(change: Partial<Omit<FileLibraryView, "limit">>) {
    onViewChange((current) => changeFileLibraryView(current, change));
  }
  const renaming = renameDraft?.file;
  const busy =
    localBusy ||
    (renameDraft?.pending
      ? renameDraft.checking
        ? uiText("Dateiname wird geprüft …")
        : uiText("Datei wird umbenannt …")
      : "");
  const renameTrigger = useRef<HTMLButtonElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const reviewHint = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!reviewRequest) return;
    reviewHint.current?.focus();
  }, [reviewRequest, reviewKind]);
  function cancelRename() {
    onRenameDraftChange(undefined);
    setError("");
    requestAnimationFrame(() => {
      if (!alive.current) return;
      if (renameTrigger.current?.isConnected) renameTrigger.current.focus();
      else searchInput.current?.focus();
    });
  }
  const alive = useRef(true),
    epoch = useRef(0),
    running = useRef(false);
  const placement = useRef<AbortController | null>(null),
    placementAllowed = useRef(canPlace),
    place = useRef(onPlace);
  const singleDownload = useRef<AbortController | null>(null);
  const pdfLoading = useRef<AbortController | null>(null),
    pdfAllowed = useRef(writable && canPlace),
    pdfOpen = useRef(onPdf),
    pdfCancel = useRef<HTMLButtonElement>(null);
  pdfAllowed.current = writable && canPlace;
  pdfOpen.current = onPdf;
  const downloadCancel = useRef<HTMLButtonElement>(null),
    downloadTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (singleDownload.current) {
      downloadCancel.current?.focus();
      downloadCancel.current?.scrollIntoView({ block: "nearest" });
    }
    if (pdfLoading.current) {
      pdfCancel.current?.focus();
      pdfCancel.current?.scrollIntoView({ block: "nearest" });
    }
  }, [localBusy]);
  placementAllowed.current = canPlace;
  place.current = onPlace;
  const confirmation = useRef<HTMLElement>(null),
    deleteTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (removing) {
      confirmation.current?.focus();
      confirmation.current?.scrollIntoView({ block: "nearest" });
    }
  }, [removing?.id]);
  function cancelDelete() {
    setRemoving(undefined);
    if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus();
    else searchInput.current?.focus();
  }
  const base = `/boards/${boardId}/files`;
  const usage = useMemo(() => fileUsage(items), [items]);
  const results = useMemo(
    () => findFiles(files, query, kind, sort, usageFilter, usage),
    [files, query, kind, sort, usageFilter, usage],
  );
  const shownFiles = results.slice(0, limit);
  const previews = useImagePreviews(
    boardId,
    shownFiles.filter((file) => fileKind(file) === "image"),
    previewRevision,
  );
  const [teamStorage, setTeamStorage] = useState<{
    quotaBytes: number | null;
    usedBytes: number | null;
  }>();
  async function refresh() {
    void api<{ quotaBytes: number | null; usedBytes: number | null }>(
      `/boards/${boardId}/storage`,
    )
      .then((value) => alive.current && setTeamStorage(value))
      .catch(() => {});
    const ticket = ++epoch.current;
    try {
      const next = await requestWithDeadline((signal) =>
        api<BoardFile[]>(base, "GET", undefined, { signal }),
      );
      if (alive.current && ticket === epoch.current) {
        setFiles(next);
        setLoading(false);
        setLoaded(true);
        setLoadError("");
      }
    } catch (error) {
      if (alive.current && ticket === epoch.current) {
        setLoadError((error as Error).message);
        setLoading(false);
        if ([401, 403].includes((error as { status: number }).status)) {
          setFiles([]);
          setLoaded(false);
        }
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      epoch.current++;
      placement.current?.abort();
      singleDownload.current?.abort();
      pdfLoading.current?.abort();
    };
  }, []);
  useEffect(() => {
    const stopPolling = visiblePolling(() => refresh(), 15000);
    return () => {
      stopPolling();
      epoch.current++;
    };
  }, [boardId, reloadToken]);
  async function run(label: string, action: () => Promise<void>) {
    if (running.current || renameDraft?.pending) return;
    running.current = true;
    setBusy(label);
    setError("");
    setNotice("");
    onBusyChange(true);
    try {
      await action();
    } catch (error) {
      if (alive.current) setError((error as Error).message);
    } finally {
      running.current = false;
      onBusyChange(false);
      if (alive.current) setBusy("");
    }
  }
  function placeFile(file: BoardFile) {
    if (!placementAllowed.current) return;
    void run(uiText("Bild wird geprüft …"), async () => {
      const controller = new AbortController();
      placement.current = controller;
      try {
        await placeSavedImages([file.id], {
          signal: controller.signal,
          canPlace: () => alive.current && placementAllowed.current,
          load: (signal) =>
            api<BoardFile[]>(base, "GET", undefined, { signal }),
          place: (assets) => place.current(assets[0]),
        });
      } finally {
        if (placement.current === controller) placement.current = null;
      }
    });
  }
  function downloadFile(file: BoardFile) {
    void run(uiText("„{0}“ wird heruntergeladen …", file.name), async () => {
      const controller = new AbortController();
      singleDownload.current = controller;
      try {
        if (fileKind(file) === "audio" || fileKind(file) === "video") {
          await api(
            `/boards/${boardId}/media/session`,
            "POST",
            {},
            {
              signal: AbortSignal.any([
                controller.signal,
                AbortSignal.timeout(15000),
              ]),
            },
          );
          if (!alive.current || controller.signal.aborted) return;
          const link = document.createElement("a");
          link.href = `/api/boards/${boardId}/media/${file.id}?download=1`;
          link.download = file.name;
          link.click();
          setNotice(
            uiText("Download an den Browser übergeben. Dort kannst du ihn abbrechen."),
          );
          return;
        }
        await downloadSingleFile(file, {
          signal: controller.signal,
          load: (id, signal) => loadBlob(`${base}/${id}`, signal),
          save: saveBlob,
        });
        if (alive.current) setNotice(uiText("Download gestartet."));
      } catch (error) {
        if (!controller.signal.aborted) throw error;
        if (alive.current)
          setNotice(
            uiText("Download abgebrochen. Es wurde keine Datei heruntergeladen."),
          );
      } finally {
        if (singleDownload.current === controller)
          singleDownload.current = null;
        requestAnimationFrame(() => {
          if (!alive.current) return;
          if (downloadTrigger.current?.isConnected)
            downloadTrigger.current.focus();
          else searchInput.current?.focus();
        });
      }
    });
  }
  function preparePdf(file: BoardFile) {
    void run(
      uiText("„{0}“ wird für die Seitenauswahl geladen …", file.name),
      async () => {
        const controller = new AbortController();
        pdfLoading.current = controller;
        let opened = false;
        try {
          await openSavedPdf(file.id, {
            signal: controller.signal,
            canOpen: () => alive.current && pdfAllowed.current,
            list: (signal) =>
              api<BoardFile[]>(base, "GET", undefined, { signal }),
            load: (id, signal) => loadBlob(`${base}/${id}`, signal),
            open: (file, id) => pdfOpen.current(file, id),
          });
          opened = true;
        } catch (error) {
          if (!controller.signal.aborted) throw error;
          if (alive.current)
            setNotice(
              uiText("PDF-Abruf abgebrochen. Es wurden keine Seiten eingefügt."),
            );
        } finally {
          if (pdfLoading.current === controller) pdfLoading.current = null;
          if (!opened)
            requestAnimationFrame(() => {
              if (alive.current) searchInput.current?.focus();
            });
        }
      },
    );
  }
  function selectUploads(files: FileList | null) {
    if (!files?.length || !writable || busy) return;
    try {
      const selected = Array.from(files);
      validateUploadBatch(selected);
      setError("");
      setNotice("");
      setUploads(selected);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const referenced = removing && usage.has(removing.id);
  return (
    <div
      className="file-library"
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && removing && !busy) {
          e.preventDefault();
          cancelDelete();
        }
      }}
    >
      {reviewRequest > 0 && (
        <p ref={reviewHint} tabIndex={-1} className="file-review-hint">
          {reviewKind === "image"
            ? uiText("Prüfe hier bereits gespeicherte Bilder, bevor du erneut hochlädst.")
            : uiText("Prüfe hier bereits gespeicherte PDFs und Seitenbilder, bevor du einen neuen Import beginnst.")}{" "}
          {uiText("Fehlt eine Datei: Liste aktualisieren oder Dateifilter zurücksetzen.")}
        </p>
      )}
      <p>
        {uiText("Alle mit Boardzugriff können diese Dateien herunterladen. Maximal 5 MB pro Upload.")}
      </p>
      {teamStorage?.quotaBytes && teamStorage.usedBytes !== null && (
        <p
          className={
            teamStorage.usedBytes >= teamStorage.quotaBytes * 0.9
              ? "library-notice"
              : "muted"
          }
        >
          {uiText("Teamspeicher:")} {fileSize(teamStorage.usedBytes)} {uiText("von")}{" "}
          {fileSize(teamStorage.quotaBytes)} {uiText("belegt")}
          {teamStorage.usedBytes >= teamStorage.quotaBytes * 0.9
            ? uiText(" – bald voll. Nicht mehr benötigte Dateien, Vorlagen oder gespeicherte Stände löschen.")
            : "."}
        </p>
      )}
      {previewing &&
        createPortal(
          <div
            onKeyDown={(e) => e.stopPropagation()}
            onCopy={(e) => e.stopPropagation()}
            onCut={(e) => e.stopPropagation()}
            onPaste={(e) => e.stopPropagation()}
          >
            <Suspense
              fallback={
                <Dialog
                  title={uiText("Dateivorschau")}
                  busy={false}
                  onClose={() => setPreviewing(undefined)}
                >
                  <p role="status">{uiText("Vorschau wird geöffnet …")}</p>
                </Dialog>
              }
            >
              <FilePreview
                boardId={boardId}
                file={files.find((file) => file.id === previewing.id)}
                name={previewing.name}
                onClose={() => setPreviewing(undefined)}
                onDownload={async (signal) => {
                  const current = files.find(
                    (file) => file.id === previewing.id,
                  );
                  if (!current)
                    throw new Error(uiText("Die Datei ist nicht mehr verfügbar."));
                  onBusyChange(true);
                  try {
                    await downloadSingleFile(current, {
                      signal,
                      load: (id, signal) => loadBlob(`${base}/${id}`, signal),
                      save: saveBlob,
                    });
                  } finally {
                    onBusyChange(false);
                  }
                }}
              />
            </Suspense>
          </div>,
          document.body,
        )}
      {uploads &&
        createPortal(
          <FileUpload
            files={uploads}
            existingNames={files.map((file) => file.name)}
            boardId={boardId}
            writable={writable}
            onBusyChange={onBusyChange}
            onChanged={() => void refresh()}
            onClose={() => setUploads(undefined)}
          />,
          document.body,
        )}
      {placing &&
        createPortal(
          <ImagePlacement
            files={placing}
            boardId={boardId}
            canPlace={canPlace}
            onPlace={onPlaceMany}
            onClose={() => setPlacing(undefined)}
            onBusyChange={onBusyChange}
          />,
          document.body,
        )}
      {downloading &&
        createPortal(
          <FileDownload
            files={downloading}
            boardId={boardId}
            onClose={() => setDownloading(undefined)}
            onBusyChange={onBusyChange}
          />,
          document.body,
        )}
      {writable && (
        <label className="upload">
          {uiText("Dateien hinzufügen")}
          <input
            type="file"
            multiple
            disabled={!!busy}
            onChange={(e) => {
              selectUploads(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      )}
      <label>
        {uiText("Dateien suchen")}
        <input
          ref={searchInput}
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => changeView({ query: e.target.value })}
          placeholder={uiText("Dateiname oder Endung")}
        />
      </label>
      <div className="file-filter-pair">
        <label>
          {uiText("Dateityp")}
          <select
            value={kind}
            onChange={(e) => changeView({ kind: e.target.value as FileKind })}
          >
            <option value="all">{uiText("Alle Dateien")}</option>
            <option value="image">{uiText("Boardbilder")}</option>
            <option value="audio">{uiText("Audio")}</option>
            <option value="video">Video</option>
            <option value="pdf">{uiText("PDF-Dateien")}</option>
            <option value="other">{uiText("Weitere Anhänge")}</option>
          </select>
        </label>
        <label>
          {uiText("Verwendung")}
          <select
            value={usageFilter}
            onChange={(e) =>
              changeView({ usageFilter: e.target.value as FileUsageFilter })
            }
          >
            <option value="all">{uiText("Alle Dateien")}</option>
            <option value="active">{uiText("Auf Board platziert")}</option>
            <option value="retained">{uiText("Nur im Verlauf")}</option>
            <option value="unplaced">{uiText("Ohne Bildobjekt")}</option>
          </select>
        </label>
      </div>
      <small>
        {uiText("Verwendung zählt Bildobjekte, keine Links oder PDF-Originale.")}
      </small>
      <div className="file-filter-actions">
        {canPlace && (
          <button
            aria-label={uiText("Mehrere Boardbilder platzieren")}
            title={uiText("Mehrere Boardbilder platzieren")}
            disabled={
              !!busy ||
              !loaded ||
              !results.some((file) => fileKind(file) === "image")
            }
            onClick={() =>
              setPlacing(
                results
                  .filter((file) => fileKind(file) === "image")
                  .map((file) => ({ ...file })),
              )
            }
          >
            <ImagePlus size={18} />
          </button>
        )}
        <button
          aria-label={uiText("Mehrere Dateien als ZIP herunterladen")}
          title={uiText("Mehrere Dateien als ZIP herunterladen")}
          disabled={!!busy || !results.length || !loaded}
          onClick={() => setDownloading(results.map((file) => ({ ...file })))}
        >
          <Archive size={18} />
        </button>
        <ActionMenu
          label={uiText("Dateisortierung: {0}", sort === "newest" ? uiText("Neueste zuerst") : sort === "name" ? "Name A–Z" : uiText("Größte zuerst"))}
          icon={<ArrowDownWideNarrow size={18} />}
          iconOnly
        >
          {(
            [
              ["newest", uiText("Neueste zuerst")],
              ["name", "Name A–Z"],
              ["largest", uiText("Größte zuerst")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={sort === value}
              onClick={() => changeView({ sort: value })}
            >
              {label}
            </button>
          ))}
        </ActionMenu>
        <button
          aria-label={uiText("Dateiliste aktualisieren")}
          title={uiText("Dateiliste aktualisieren")}
          disabled={!!busy}
          onClick={() => {
            setError("");
            setPreviewRevision((n) => n + 1);
            void refresh();
          }}
        >
          <RotateCw size={18} />
        </button>
      </div>
      {loading ? (
        <p role="status">{uiText("Dateien werden geladen …")}</p>
      ) : loaded ? (
        <p role="status">
          {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length} ·{" "}
          {uiText("Dateien:")} {files.length} ·{" "}
          {fileSize(files.reduce((sum, file) => sum + Number(file.size), 0))}{" "}
          {uiText("insgesamt")}
        </p>
      ) : (
        <p>{uiText("Dateiliste noch nicht verfügbar.")}</p>
      )}
      {(query || kind !== "all" || usageFilter !== "all") && (
        <button
          onClick={() => {
            changeView({ query: "", kind: "all", usageFilter: "all" });
            searchInput.current?.focus();
          }}
        >
          {uiText("Dateifilter zurücksetzen")}
        </button>
      )}
      {loadError && (
        <p role="alert" className="error">
          {loadError}
        </p>
      )}
      {busy && <p role="status">{busy}</p>}
      {singleDownload.current && (
        <button
          ref={downloadCancel}
          onClick={() => singleDownload.current?.abort()}
        >
          {uiText("Download abbrechen")}
        </button>
      )}
      {pdfLoading.current && (
        <button ref={pdfCancel} onClick={() => pdfLoading.current?.abort()}>
          {uiText("PDF-Abruf abbrechen")}
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {removing && (
        <section
          ref={confirmation}
          tabIndex={-1}
          className="file-delete-confirm"
          aria-label={uiText("Datei löschen bestätigen")}
        >
          <h3>{uiText("„{0}“ endgültig löschen?", removing.name)}</h3>
          <p>
            {uiText("Die Datei wird für alle aus diesem Board entfernt. Das lässt sich nicht rückgängig machen.")}
          </p>
          {referenced && (
            <p role="alert">
              {uiText("Dieses Bild wird inzwischen im Board oder im Wiederherstellungsverlauf verwendet.")}
            </p>
          )}
          {!files.some((file) => file.id === removing.id) && (
            <p>{uiText("Die Datei ist nicht mehr in der Liste.")}</p>
          )}
          {files.some(
            (file) =>
              file.id === removing.id && file.revision !== removing.revision,
          ) && (
            <p role="alert">
              {uiText("Die Datei wurde inzwischen umbenannt. Bitte abbrechen und die Löschung mit dem aktuellen Namen erneut öffnen.")}
            </p>
          )}
          <div className="file-actions">
            <button disabled={!!busy} onClick={cancelDelete}>
              {uiText("Löschen abbrechen")}
            </button>
            <button
              disabled={
                !!busy ||
                !!referenced ||
                !files.some((file) => file.id === removing.id) ||
                files.some(
                  (file) =>
                    file.id === removing.id &&
                    file.revision !== removing.revision,
                ) ||
                !writable
              }
              onClick={() =>
                void run(uiText("Datei wird gelöscht …"), async () => {
                  await api(`${base}/${removing.id}`, "DELETE", {
                    revision: removing.revision,
                  });
                  if (alive.current) {
                    setNotice(uiText("„{0}“ wurde gelöscht.", removing.name));
                    setRemoving(undefined);
                    await refresh();
                  }
                })
              }
            >
              {uiText("Endgültig löschen")}
            </button>
          </div>
        </section>
      )}
      {renameDraft && renaming && (
        <FileRename
          key={`${renaming.id}:${renaming.revision}`}
          file={renaming}
          stem={renameDraft.stem}
          onStemChange={(stem) =>
            onRenameDraftChange((current) =>
              current && !current.pending && !current.uncertain
                ? { ...current, stem, error: "" }
                : current,
            )
          }
          error={renameDraft.error}
          uncertain={renameDraft.uncertain}
          onCheck={() =>
            void run(uiText("Dateiname wird geprüft …"), async () => {
              if (!renameDraft.uncertain) return;
              const submitted = {
                ...renameDraft,
                pending: true,
                checking: true,
                error: "",
              };
              onRenameDraftChange(submitted);
              const ticket = ++epoch.current;
              try {
                const next = await requestWithDeadline((signal) =>
                  api<BoardFile[]>(base, "GET", undefined, { signal }),
                );
                const outcome = checkedFileRename(submitted, next);
                if (alive.current && ticket !== epoch.current)
                  throw new Error(
                    uiText("Die Dateiliste wurde inzwischen aktualisiert. Bitte den Namen erneut prüfen."),
                  );
                if (alive.current) {
                  setFiles(next);
                  setLoading(false);
                  setLoaded(true);
                  setLoadError("");
                }
                const message =
                  outcome === "saved"
                    ? undefined
                    : outcome === "unchanged"
                      ? uiText("Die Datei trägt noch den bisherigen Namen. Du kannst die Umbenennung erneut speichern.")
                      : outcome === "changed"
                        ? uiText("Der Dateiname wurde inzwischen geändert. Dein Entwurf bleibt erhalten.")
                        : uiText("Die Datei ist nicht mehr vorhanden. Dein Entwurf bleibt erhalten.");
                onRenameDraftChange((current) =>
                  finishFileRename(current, submitted, message),
                );
                if (alive.current && outcome === "saved") {
                  setNotice(
                    uiText("Datei heißt bereits „{0}“.", next.find((file) => file.id === submitted.file.id)!.name),
                  );
                  searchInput.current?.focus();
                }
              } catch (error) {
                onRenameDraftChange((current) =>
                  finishFileRename(
                    current,
                    submitted,
                    (error as Error).message,
                    true,
                  ),
                );
              }
            })
          }
          loaded={loaded}
          current={files.find((file) => file.id === renaming.id)}
          busy={!!busy}
          writable={writable}
          onCancel={cancelRename}
          onReload={(file) => {
            onRenameDraftChange(newFileRenameDraft(file));
            setError("");
          }}
          onSave={(stem) =>
            void run(uiText("Datei wird umbenannt …"), async () => {
              if (renameDraft.uncertain) return;
              const submitted = {
                ...renameDraft,
                stem,
                pending: true,
                error: "",
              };
              onRenameDraftChange(submitted);
              try {
                const response = await requestWithDeadline((signal) =>
                  api<unknown>(
                    `${base}/${renaming.id}`,
                    "PATCH",
                    { stem, revision: renaming.revision },
                    { signal },
                  ),
                );
                const result = confirmedFileRename(submitted, response);
                onRenameDraftChange((current) =>
                  finishFileRename(current, submitted),
                );
                if (alive.current) {
                  setNotice(uiText("Neuer Dateiname: „{0}“.", result.name));
                  await refresh();
                  searchInput.current?.focus();
                }
              } catch (error) {
                onRenameDraftChange((current) =>
                  finishFileRename(
                    current,
                    submitted,
                    (error as Error).message,
                    uploadFailure(error, true).state === "unknown",
                  ),
                );
                if (
                  alive.current &&
                  [404, 409].includes((error as { status: number }).status)
                )
                  await refresh();
              }
            })
          }
        />
      )}
      <ul className="file-list" aria-label={uiText("Boarddateien")}>
        {shownFiles.map((file) => {
          const type = fileKind(file),
            counts = usage.get(file.id),
            canPreview = !!previewKind(file);
          const thumbnail = (
            <span className="file-thumbnail-content" aria-hidden="true">
              {type === "image" ? (
                previews[file.id] ? (
                  <img src={previews[file.id]!} alt="" draggable={false} />
                ) : previews[file.id] === null ? (
                  <ImageOff size={26} />
                ) : (
                  <ImageIcon size={26} />
                )
              ) : type === "audio" ? (
                <Music2 size={26} />
              ) : type === "video" ? (
                <Film size={26} />
              ) : type === "pdf" ? (
                <>
                  <FileText size={26} />
                  <span>PDF</span>
                </>
              ) : (
                <FileIcon size={26} />
              )}
            </span>
          );
          return (
            <li key={file.id}>
              <div className="file-entry-heading">
                {canPreview ? (
                  <button
                    className={`file-thumbnail${type === "image" ? " is-image" : ""}`}
                    disabled={!!busy || !!renaming || !!removing}
                    aria-label={uiText("{0} Vorschau öffnen", file.name)}
                    title={uiText("Vorschau öffnen")}
                    onClick={() => setPreviewing(file)}
                  >
                    {thumbnail}
                  </button>
                ) : (
                  <span className="file-thumbnail">{thumbnail}</span>
                )}
                <div className="file-entry-details">
                  <strong>{file.name}</strong>
                  <small>
                    {type === "image"
                      ? uiText("Boardbild")
                      : type === "audio"
                        ? uiText("Audio")
                        : type === "video"
                          ? "Video"
                          : type === "pdf"
                            ? "PDF"
                            : uiText("Anhang")}{" "}
                    · {fileSize(Number(file.size))}
                    {type === "image"
                      ? ` · ${file.width} × ${file.height} px`
                      : ""}
                  </small>
                  {type === "image" && previews[file.id] === null && (
                    <small>{uiText("Miniatur nicht verfügbar")}</small>
                  )}
                </div>
              </div>
              <time dateTime={new Date(Number(file.created)).toISOString()}>
                {new Date(Number(file.created)).toLocaleString(uiLocale())}
              </time>
              {counts && (
                <small>
                  {counts.active} {uiText("auf dem Board ·")} {counts.retained} {uiText("im Verlauf · löschgeschützt")}
                </small>
              )}
              {type === "image" && !counts && (
                <small className="file-unplaced">{uiText("Ohne Bildobjekt")}</small>
              )}
              <div className="file-actions file-quick-actions">
                <button
                  disabled={!!busy}
                  aria-label={uiText("{0} herunterladen", file.name)}
                  title={uiText("Herunterladen")}
                  onClick={(event) => {
                    downloadTrigger.current = event.currentTarget;
                    downloadFile(file);
                  }}
                >
                  <Download size={18} />
                </button>
                {!!counts?.active && (
                  <button
                    aria-label={uiText("{0} auf Board zeigen", file.name)}
                    title={uiText("{0} {1} auf Board zeigen", counts.active, counts.active === 1 ? uiText("Bildobjekt") : uiText("Bildobjekte"))}
                    disabled={!!busy || !!renaming || !!removing}
                    onClick={() => onLocate(file.id)}
                  >
                    <Crosshair size={18} />
                  </button>
                )}
                {(writable ||
                  (canPlace && ["image", "audio", "video"].includes(type))) && (
                  <ActionMenu
                    label={uiText("Dateiaktionen: {0}", file.name)}
                    icon={<MoreHorizontal size={18} />}
                    iconOnly
                    panelClassName="file-object-menu"
                  >
                    {canPlace && (type === "audio" || type === "video") && (
                      <button
                        disabled={!!busy || !!renaming || !!removing}
                        aria-label={file.name + uiText(" auf Board platzieren")}
                        onClick={() =>
                          onPlaceMedia({
                            id: file.id,
                            name: file.name,
                            media_type: file.media_type!,
                          })
                        }
                      >
                        <Film size={18} /> {uiText("Auf Board platzieren")}
                      </button>
                    )}
                    {canPlace && type === "image" && (
                      <button
                        disabled={!!busy || !!renaming || !!removing}
                        aria-label={uiText("{0} auf Board platzieren", file.name)}
                        onClick={() => placeFile(file)}
                      >
                        <ImagePlus size={18} /> {uiText("Auf Board platzieren")}
                      </button>
                    )}
                    {writable && canPlace && type === "pdf" && (
                      <button
                        disabled={!!busy || !!renaming || !!removing}
                        aria-label={uiText("{0} als Seiten einfügen", file.name)}
                        onClick={() => preparePdf(file)}
                      >
                        <Files size={18} /> {uiText("Seiten einfügen")}
                      </button>
                    )}
                    {writable && (
                      <button
                        disabled={!!busy || !!renaming || !!removing}
                        aria-label={uiText("{0} umbenennen", file.name)}
                        onClick={(e) => {
                          renameTrigger.current = e.currentTarget;
                          if (renaming?.id === file.id) return;
                          if (fileRenameDirty(renameDraft)) {
                            setError(
                              uiText("Bitte zuerst die offene Umbenennung speichern oder abbrechen."),
                            );
                            return;
                          }
                          onRenameDraftChange(newFileRenameDraft(file));
                          setError("");
                          setNotice("");
                        }}
                      >
                        <Pencil size={18} /> {uiText("Umbenennen")}
                      </button>
                    )}
                    {writable && (
                      <button
                        disabled={!!busy || !!counts || !!renaming}
                        aria-label={uiText("{0} löschen", file.name)}
                        onClick={(e) => {
                          deleteTrigger.current = e.currentTarget;
                          setRemoving(file);
                        }}
                      >
                        <Trash2 size={18} /> {uiText("Löschen …")}
                      </button>
                    )}
                  </ActionMenu>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {loaded && !loading && !results.length && (
        <p>
          {files.length
            ? uiText("Keine passenden Dateien. Suche, Dateityp oder Verwendung ändern.")
            : uiText("Noch keine Dateien in diesem Board.")}
        </p>
      )}
      {results.length > limit && (
        <button
          onClick={() =>
            onViewChange((current) => ({
              ...current,
              limit: current.limit + 20,
            }))
          }
        >
          {uiText("Weitere Dateien anzeigen")}
        </button>
      )}
      <small>
        {uiText("Die Liste aktualisiert sich live und alle 15 Sekunden. Bilder mit Board- oder Verlaufsbezug bleiben vor dem Löschen geschützt. Bilddateien als allgemeiner Anhang werden nicht automatisch zu Boardbildern.")}
      </small>
    </div>
  );
}
