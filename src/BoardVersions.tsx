import { uiText, uiLocale } from "../shared/i18n.mjs";
import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { Save, History, Copy, Trash2 } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { Drawing } from "./Drawing";
import { bounds } from "./editor";
import { renderBox } from "./geometry";
import type { Scene } from "./model";
import type { SavedVersion } from "../shared/versions.mjs";
import { recoverableLazy } from "./RecoverableFeature";
const VersionComparison = recoverableLazy<
  ComponentProps<typeof import("./VersionComparison").VersionComparison>
>(
  () =>
    import("./VersionComparison").then((module) => ({
      default: module.VersionComparison,
    })),
  "VersionComparison",
  () => uiText("Boardstände vergleichen"),
  true,
);
type Detail = SavedVersion & { scene: Scene };
function VersionPreview({
  version,
  boardId,
}: {
  version: Detail;
  boardId: string;
}) {
  const marker = "saved-version-" + useId().replaceAll(":", "");
  if (!version.scene.elements.length)
    return (
      <p className="version-empty">{uiText("Dieser Stand enthält ein leeres Board.")}</p>
    );
  const box = bounds(
    version.scene.elements.map((i) => renderBox(i, version.scene.elements)),
  );
  return (
    <svg
      className="version-preview"
      viewBox={`${box.x - 30} ${box.y - 30} ${box.width + 60} ${box.height + 60}`}
      role="img"
      aria-label={uiText("Vorschau: {0}", version.title)}
    >
      <defs>
        <marker
          id={marker}
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M0 0 L8 4 L0 8" fill="#34564c" />
        </marker>
      </defs>
      {version.scene.elements.map((i) => (
        <g key={i.id} transform={`translate(${i.x},${i.y})`}>
          <Drawing
            item={i}
            items={version.scene.elements}
            boardId=""
            imageBasePath={`/api/boards/${boardId}/versions/${version.id}/images`}
            arrowMarker={marker}
          />
        </g>
      ))}
    </svg>
  );
}
export function BoardVersions({
  boardId,
  boardTitle,
  writable,
  canCopy,
  owner,
  reloadToken,
  beforeSave,
  onOpen,
}: {
  boardId: string;
  boardTitle: string;
  writable: boolean;
  canCopy: boolean;
  owner: boolean;
  reloadToken: number;
  beforeSave: () => Promise<void>;
  onOpen: (id: string) => Promise<void>;
}) {
  const [rows, setRows] = useState<SavedVersion[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [title, setTitle] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [selected, setSelected] = useState<Detail>(),
    [confirmDelete, setConfirmDelete] = useState(false),
    [copy, setCopy] = useState<{ id: string; title: string }>();
  const [comparing, setComparing] = useState(false);
  const compareTrigger = useRef<HTMLButtonElement>(null);
  const alive = useRef(true),
    opener = useRef<HTMLButtonElement | null>(null),
    pending = useRef(false),
    requestId = useRef(crypto.randomUUID()),
    epoch = useRef(0);
  const base = `/boards/${encodeURIComponent(boardId)}/versions`;
  async function refresh() {
    const ticket = ++epoch.current;
    const next = await api<SavedVersion[]>(base);
    if (alive.current && ticket === epoch.current) {
      setRows(next);
      setSelected((current) =>
        current && next.some((v) => v.id === current.id) ? current : undefined,
      );
    }
  }
  useEffect(() => {
    alive.current = true;
    let disposed = false;
    setLoading(true);
    void refresh()
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
      alive.current = false;
      epoch.current++;
    };
  }, [boardId, reloadToken]);
  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div
      className="board-versions"
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <p>
        {uiText("Sichere einen benannten Zwischenstand. Später kannst du ihn ansehen und als eigenes Board weiterverwenden.")}
      </p>
      {writable && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await beforeSave();
              await api(base, "POST", { id: requestId.current, title });
              requestId.current = crypto.randomUUID();
              if (!alive.current) return;
              setTitle("");
              setNotice(uiText("Boardstand gespeichert."));
              await refresh();
            });
          }}
        >
          <label>
            {uiText("Name des Stands")}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={uiText("z. B. Vor dem Workshop")}
              maxLength={120}
              required
              disabled={busy}
            />
          </label>
          <button className="primary" disabled={busy || rows.length >= 30}>
            <Save size={17} /> {uiText("Stand sichern")}
          </button>
        </form>
      )}
      <p className="version-scope">
        {uiText("Enthalten sind Boardobjekte und platzierte Bilder, Audio und Video. Kommentare, Abstimmungen, Timer, Gastlinks und sonstige Anhänge werden nicht übernommen.")}
      </p>
      <div className="version-list-heading">
        <span role="status">
          {loading
            ? uiText("Stände werden geladen …")
            : uiText("{0} von 30 Ständen", rows.length)}
        </span>
        <button disabled={busy || loading} onClick={() => void act(refresh)}>
          {uiText("Aktualisieren")}
        </button>
      </div>
      {!selected && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="library-notice" role="status">
          {notice}
        </p>
      )}
      {rows.length >= 30 && (
        <p>
          {uiText("Das Board hat 30 gespeicherte Stände. Ein Team-Besitzer kann nicht mehr benötigte Stände löschen.")}
        </p>
      )}
      <div className="version-list">
        {rows.map((v) => (
          <button
            key={v.id}
            disabled={busy}
            onClick={(e) => {
              opener.current = e.currentTarget;
              void act(async () => {
                const detail = await api<Detail>(`${base}/${v.id}`);
                if (alive.current) {
                  setSelected(detail);
                  setConfirmDelete(false);
                  setCopy(undefined);
                  setComparing(false);
                }
              });
            }}
          >
            <strong>
              <History size={16} />
              {v.title}
            </strong>
            <small>
              {new Date(v.created).toLocaleString(uiLocale())} · {v.author}
            </small>
            <small>
              {v.objectCount} {uiText("Objekte ·")} {v.imageCount} {uiText("Dateien")}
            </small>
          </button>
        ))}
      </div>
      {!loading && !rows.length && (
        <p>
          {uiText("Noch kein Stand gesichert. Nach dem Sichern bleibt er unabhängig von späteren Boardänderungen erhalten.")}
        </p>
      )}
      <small>
        {uiText("Manuelle Zwischenstände, keine automatische Aufzeichnung jeder Änderung. Bis zu 40 platzierte Dateien und 1 GB Dateidaten pro Stand.")}
      </small>
      {selected && (
        <div className="version-dialog">
          <Dialog
            title={selected.title}
            busy={busy}
            onClose={() => {
              setSelected(undefined);
              requestAnimationFrame(() => opener.current?.focus());
            }}
          >
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <p>
              {new Date(selected.created).toLocaleString(uiLocale())} ·{" "}
              {selected.author} · {selected.objectCount} {uiText("Objekte ·")}{" "}
              {selected.imageCount} {uiText("Dateien")}
            </p>
            {comparing ? (
              <Suspense
                fallback={<p role="status">{uiText("Vergleich wird geladen …")}</p>}
              >
                <VersionComparison
                  boardId={boardId}
                  versionId={selected.id}
                  onClose={() => {
                    setComparing(false);
                    requestAnimationFrame(() =>
                      compareTrigger.current?.focus(),
                    );
                  }}
                />
              </Suspense>
            ) : (
              <>
                <VersionPreview version={selected} boardId={boardId} />
                {!confirmDelete && (
                  <button
                    ref={compareTrigger}
                    type="button"
                    disabled={busy}
                    onClick={() => setComparing(true)}
                  >
                    {uiText("Mit aktuellem Board vergleichen")}
                  </button>
                )}
                {confirmDelete ? (
                  <div className="version-delete">
                    <h3>{uiText("Diesen Stand endgültig löschen?")}</h3>
                    <p>
                      {uiText("„{0}“ und seine gespeicherten Bildkopien werden entfernt. Das aktuelle Board und bereits daraus erstellte Boards bleiben bestehen.", selected.title)}
                    </p>
                    <div className="actions">
                      <button
                        disabled={busy}
                        onClick={() => setConfirmDelete(false)}
                      >
                        {uiText("Behalten")}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            await api(`${base}/${selected.id}`, "DELETE");
                            setSelected(undefined);
                            setNotice(uiText("Gespeicherter Stand gelöscht."));
                            await refresh();
                          })
                        }
                      >
                        {uiText("Stand endgültig löschen")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {copy ? (
                      <div className="library-notice" role="status">
                        <p>
                          {uiText("„{0}“ wurde als eigenständiges Board erstellt.", copy.title)}
                        </p>
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => void act(() => onOpen(copy.id))}
                        >
                          {uiText("Kopie öffnen")}
                        </button>
                      </div>
                    ) : (
                      canCopy && (
                        <form
                          key={selected.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            const title = new FormData(e.currentTarget).get(
                              "title",
                            );
                            void act(async () => {
                              const created = await api<{
                                id: string;
                                title: string;
                              }>(`${base}/${selected.id}/copies`, "POST", {
                                title,
                              });
                              if (alive.current) setCopy(created);
                            });
                          }}
                        >
                          <label>
                            {uiText("Name des neuen Boards")}
                            <input
                              name="title"
                              defaultValue={`${boardTitle} · ${selected.title}`.slice(
                                0,
                                120,
                              )}
                              required
                              maxLength={120}
                              disabled={busy}
                            />
                          </label>
                          <small>
                            {uiText("Die Kopie erhält eigene Objekte und Dateien im selben Team und der aktuellen Projektzuordnung.")}
                          </small>
                          <div className="actions">
                            <button className="primary" disabled={busy}>
                              <Copy size={17} /> {uiText("Als neues Board erstellen")}
                            </button>
                          </div>
                        </form>
                      )
                    )}
                    {owner && (
                      <button
                        className="version-delete-trigger"
                        disabled={busy}
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Trash2 size={16} /> {uiText("Gespeicherten Stand löschen …")}
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </Dialog>
        </div>
      )}
    </div>
  );
}
