import { useLanguage } from "./language";
import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Drawing } from "./Drawing";
import { bounds } from "./editor";
import { renderBox } from "./geometry";
import type { Scene } from "./model";
import type { TemplateInfo } from "../shared/templates.mjs";
import { TemplateEdit } from "./TemplateEdit";
import { TemplateVersions } from "./TemplateVersions";

const categoryNames: Record<string, string> = {
  get workshop() { return uiText("Workshop & Moderation"); },
  get present() { return uiText("Präsentieren"); },
  get ideas() { return uiText("Ideen & Kreativität"); },
  get strategy() { return uiText("Strategie & Analyse"); },
  get projects() { return uiText("Projekte & Planung"); },
  get education() { return uiText("Bildung & MINT"); },
  get team() { return uiText("Team & Organisation"); },
  get custom() { return uiText("Eigene Teamvorlagen"); },
};
const categoryOrder = Object.keys(categoryNames);
const categoryOf = (t: TemplateInfo) =>
  t.category && t.category in categoryNames
    ? t.category
    : t.builtin
      ? "workshop"
      : "custom";

// Do not reuse a thumbnail that was generated in a different language.
const builtinScenes = new Map<string, Map<string, Scene>>();
async function loadBuiltinScenes(language: string) {
  const m = await import("../shared/templates.mjs");
  if (language !== document.documentElement.lang) return new Map<string, Scene>();
  let scenes = builtinScenes.get(language);
  if (!scenes) {
    scenes = new Map(m.createBuiltinTemplates().map(t => [t.id, t.scene]));
    builtinScenes.set(language, scenes);
  }
  return scenes;
}
function CardArt({ template }: { template: TemplateInfo }) {
  const { language } = useLanguage();
  const [scene, setScene] = useState<Scene>();
  useEffect(() => {
    if (!template.builtin) return;
    let alive = true;
    void loadBuiltinScenes(language).then(
      (map) => alive && setScene(map.get(template.id)),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [template.id, template.builtin, language]);
  if (scene)
    return (
      <div className="template-art thumb" aria-hidden="true">
        <Preview scene={scene} path="" thumbnail />
      </div>
    );
  return (
    <div
      className={`template-art ${template.builtin ? "builtin" : "custom"}`}
      aria-hidden="true"
    >
      <span />
      <span />
      <span />
    </div>
  );
}

function Preview({
  scene,
  path,
  thumbnail = false,
}: {
  scene: Scene;
  path: string;
  thumbnail?: boolean;
}) {
  const box = bounds(scene.elements.map((i) => renderBox(i, scene.elements)));
  return (
    <svg
      className={thumbnail ? "template-thumb" : "template-preview"}
      viewBox={`${box.x - 30} ${box.y - 30} ${box.width + 60} ${box.height + 60}`}
      preserveAspectRatio={thumbnail ? "xMidYMin meet" : undefined}
      role={thumbnail ? undefined : "img"}
      aria-label={thumbnail ? undefined : uiText("Vorschau der Vorlage")}
    >
      <defs>
        <marker
          id="template-arrow"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M0 0 L8 4 L0 8" fill="#34564c" />
        </marker>
      </defs>
      {scene.elements.map((item) => (
        <g key={item.id} transform={`translate(${item.x},${item.y})`}>
          <Drawing
            item={item}
            items={scene.elements}
            boardId=""
            imageBasePath={path}
            arrowMarker="template-arrow"
          />
        </g>
      ))}
    </svg>
  );
}
export function Templates({
  teamId,
  canEdit,
  boards,
  onOpen,
}: {
  teamId: string;
  canEdit: boolean;
  boards: { id: string; title: string }[];
  onOpen: (id: string) => void;
}) {
  const [editing, setEditing] = useState<TemplateInfo>();
  const [templates, setTemplates] = useState<TemplateInfo[]>([]),
    [selected, setSelected] = useState<TemplateInfo & { scene: Scene }>(),
    [selectedId, setSelectedId] = useState(""),
    [detailAttempt, setDetailAttempt] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [archive, setArchive] = useState(false),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("all"),
    [save, setSave] = useState(false),
    [boardTitle, setBoardTitle] = useState(""),
    [versionPreview, setVersionPreview] = useState<{
      version: number;
      scene: Scene;
    }>();
  const alive = useRef(true),
    listEpoch = useRef(0),
    pending = useRef(false),
    detail = useRef<HTMLDivElement>(null);
  const { language } = useLanguage();
  const base = `/teams/${encodeURIComponent(teamId)}/templates`;
  async function reload(quiet = false) {
    const ticket = ++listEpoch.current;
    if (!quiet) setLoading(true);
    try {
      const rows = await api<TemplateInfo[]>(base);
      if (alive.current && ticket === listEpoch.current) {
        setTemplates(rows);
        setSelected((previous) => {
          if (!previous) return previous;
          const next = rows.find((row) => row.id === previous.id);
          return next ? { ...previous, ...next } : undefined;
        });
      }
      return rows;
    } catch (e) {
      if (alive.current && ticket === listEpoch.current) {
        setError((e as Error).message);
        if ([401, 403].includes((e as { status?: number }).status || 0)) {
          setTemplates([]);
          setSelected(undefined);
        }
      }
      throw e;
    } finally {
      if (alive.current && ticket === listEpoch.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void reload().catch(() => {});
    const poll = setInterval(() => {
      if (!document.hidden) void reload(true).catch(() => {});
    }, 15000);
    const visible = () => {
      if (!document.hidden) void reload(true).catch(() => {});
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive.current = false;
      listEpoch.current++;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [teamId, language]);
  useEffect(() => {
    if (!selectedId) {
      setSelected(undefined);
      return;
    }
    let ignore = false;
    setSelected(undefined);
    setVersionPreview(undefined);
    setError("");
    api<TemplateInfo & { scene: Scene }>(
      `${base}/${encodeURIComponent(selectedId)}`,
    )
      .then((t) => {
        if (!ignore) {
          setSelected(t);
          setBoardTitle(t.title);
        }
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [selectedId, teamId, detailAttempt, language]);
  useEffect(() => {
    if (selected) {
      detail.current?.focus({ preventScroll: true });
      detail.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected?.id]);
  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (alive.current) {
        if ((e as { status?: number }).status === 409)
          await reload(true).catch(() => {});
        setError((e as Error).message);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const matching = templates.filter(
    (t) =>
      t.archived === archive &&
      `${t.title} ${t.description} ${categoryNames[categoryOf(t)]}`
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
  );
  const listed = matching.filter(
    (t) => category === "all" || categoryOf(t) === category,
  );
  const present = new Set(matching.map(categoryOf));
  const groups = categoryOrder
    .map((key) => ({
      key,
      items: listed.filter((t) => categoryOf(t) === key),
    }))
    .filter((g) => g.items.length);
  const card = (t: TemplateInfo) => (
    <button
      key={t.id}
      className="template-card"
      aria-pressed={selectedId === t.id}
      disabled={busy}
      onClick={() => {
        setSelectedId(t.id);
        setDetailAttempt((n) => n + 1);
      }}
    >
      <CardArt template={t} />
      <small>
        {t.builtin ? categoryNames[categoryOf(t)] : uiText("Eigene Teamvorlage")}
      </small>
      <h3>{t.title}</h3>
      <p>{t.description || uiText("Ein gespeicherter Ablauf aus eurem Team.")}</p>
      <small>
        {t.objectCount} {uiText("Objekte ·")} {t.imageCount} {uiText("Dateien")}
      </small>
    </button>
  );
  return (
    <section className="templates-page">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{uiText("GUTE ABLÄUFE WIEDERVERWENDEN")}</span>
          <h1>{uiText("Vorlagen für euer Team.")}</h1>
        </div>
        {canEdit && (
          <button
            className="primary"
            disabled={!boards.length || busy}
            onClick={() => {
              setSave(true);
              setError("");
            }}
          >
            {uiText("Eigene Vorlage speichern")}
          </button>
        )}
      </div>
      <p>
        {uiText("Mit einem vorbereiteten Board starten oder euren bewährten Ablauf als Teamvorlage sichern.")}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="template-filters">
        <button
          aria-pressed={!archive}
          disabled={busy}
          onClick={() => {
            setArchive(false);
            setSelectedId("");
          }}
        >
          {uiText("Verfügbare Vorlagen")}
        </button>
        <button
          aria-pressed={archive}
          disabled={busy}
          onClick={() => {
            setArchive(true);
            setSelectedId("");
          }}
        >
          {uiText("Archiv")}
        </button>
        <label className="search">
          <input
            type="search"
            aria-label={uiText("Vorlagen durchsuchen")}
            placeholder={uiText("Vorlagen durchsuchen …")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <button
          disabled={loading || busy}
          onClick={() => {
            setError("");
            void reload().catch(() => {});
          }}
        >
          {uiText("Aktualisieren")}
        </button>
      </div>
      <div className="template-categories" role="group" aria-label={uiText("Bereiche")}>
        {["all", ...categoryOrder]
          .filter((key) => key === "all" || present.has(key))
          .map((key) => (
            <button
              key={key}
              aria-pressed={category === key}
              disabled={busy}
              onClick={() => setCategory(key)}
            >
              {key === "all" ? uiText("Alle Bereiche") : categoryNames[key]}
            </button>
          ))}
      </div>
      <div className="template-layout">
        <div className="template-grid" aria-label={uiText("Vorlagenbibliothek")}>
          {groups.map((g) =>
            groups.length > 1 ? (
              <section
                key={g.key}
                className="template-group"
                aria-label={categoryNames[g.key]}
              >
                <h2>{categoryNames[g.key]}</h2>
                <div className="template-group-cards">{g.items.map(card)}</div>
              </section>
            ) : (
              g.items.map(card)
            ),
          )}
          {loading ? (
            <p role="status">{uiText("Vorlagen werden geladen …")}</p>
          ) : (
            !listed.length && (
              <p>
                {archive
                  ? uiText("Keine archivierten Vorlagen gefunden.")
                  : uiText("Keine passenden Vorlagen gefunden.")}
              </p>
            )
          )}
        </div>
        {selectedId && (
          <div
            ref={detail}
            tabIndex={-1}
            className="template-detail"
            aria-label={uiText("Vorlagendetails")}
          >
            {!selected ? (
              <p role="status">
                {error
                  ? uiText("Vorschau nicht verfügbar. Wähle die Vorlage erneut, um sie neu zu laden.")
                  : uiText("Vorschau wird geladen …")}
              </p>
            ) : (
              <>
                <div className="section-heading">
                  <h2>{selected.title}</h2>
                  <button
                    aria-label={uiText("Vorlagendetails schließen")}
                    disabled={busy}
                    onClick={() => setSelectedId("")}
                  >
                    ×
                  </button>
                </div>
                {versionPreview && (
                  <p className="template-preview-note" role="status">
                    {uiText("Vorschau von Version")} {versionPreview.version} ·{" "}
                    <button
                      className="link-button"
                      onClick={() => setVersionPreview(undefined)}
                    >
                      {uiText("Aktuelle Version zeigen")}
                    </button>
                  </p>
                )}
                <Preview
                  scene={versionPreview?.scene ?? selected.scene}
                  path={`/api${base}/${encodeURIComponent(selected.id)}/images`}
                />
                <p>{selected.description}</p>
                <small>
                  {selected.objectCount} {uiText("Objekte ·")} {selected.imageCount} {uiText("Dateien ·")}{" "}
                  {selected.archived
                    ? uiText("Archiviert")
                    : uiText("Bereit für ein neues Board")}
                </small>
                {canEdit && !selected.archived && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        const b = await api<{ id: string }>(
                          `${base}/${encodeURIComponent(selected.id)}/boards`,
                          "POST",
                          { title: boardTitle },
                        );
                        onOpen(b.id);
                      });
                    }}
                  >
                    <label>
                      {uiText("Neuer Board-Titel")}
                      <input
                        value={boardTitle}
                        required
                        maxLength={120}
                        disabled={busy}
                        onChange={(e) => setBoardTitle(e.target.value)}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={busy || !boardTitle.trim()}
                    >
                      {busy
                        ? uiText("Board wird angelegt …")
                        : uiText("Board aus Vorlage erstellen")}
                    </button>
                  </form>
                )}
                {!canEdit && (
                  <p>
                    {uiText("Du kannst Vorlagen ansehen. Bearbeiter und Besitzer können daraus Boards erstellen.")}
                  </p>
                )}
                {!selected.builtin && (
                  <TemplateVersions
                    base={base}
                    template={selected}
                    canEdit={canEdit}
                    boards={boards}
                    busy={busy}
                    error={error}
                    act={act}
                    preview={versionPreview?.version}
                    onPreview={setVersionPreview}
                    onChanged={async () => {
                      // Refresh in place so the open history stays visible.
                      const fresh = await api<TemplateInfo & { scene: Scene }>(
                        `${base}/${encodeURIComponent(selected.id)}`,
                      );
                      if (alive.current) setSelected(fresh);
                      await reload(true);
                    }}
                  />
                )}
                {canEdit && !selected.builtin && (
                  <button disabled={busy} onClick={() => setEditing(selected)}>
                    {uiText("Name und Beschreibung bearbeiten")}
                  </button>
                )}
                {canEdit && !selected.builtin && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api(
                          `${base}/${encodeURIComponent(selected.id)}`,
                          "PATCH",
                          {
                            archived: !selected.archived,
                            revision: selected.revision,
                          },
                        );
                        setSelectedId("");
                        await reload();
                      })
                    }
                  >
                    {selected.archived
                      ? uiText("Vorlage wiederherstellen")
                      : uiText("Vorlage archivieren")}
                  </button>
                )}
                <small>
                  {uiText("Jedes neue Board erhält eigene Objekte und Bilddateien aus der aktuellen Version. Die Vorlage bleibt unverändert.")}
                </small>
              </>
            )}
          </div>
        )}
      </div>
      {editing && (
        <TemplateEdit
          initial={editing}
          current={templates.find((t) => t.id === editing.id)}
          onBusy={setBusy}
          onClose={() => setEditing(undefined)}
          onRefresh={async () =>
            (await reload(true)).find((t) => t.id === editing.id)
          }
          onSave={async (input) => {
            await api(
              `${base}/${encodeURIComponent(editing.id)}`,
              "PATCH",
              input,
            );
            await reload(true);
            if (alive.current) setEditing(undefined);
          }}
        />
      )}
      {save && (
        <div className="overlay">
          <form
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-template-title"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !busy) {
                e.preventDefault();
                setSave(false);
                setError("");
              }
              if (e.key === "Tab") {
                const fields = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>(
                    "input,select,textarea,button",
                  ),
                ).filter((el) => !(el as HTMLButtonElement).disabled);
                const first = fields[0],
                  last = fields[fields.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              void act(async () => {
                const t = await api<TemplateInfo>(base, "POST", data);
                setSave(false);
                setArchive(false);
                setSelectedId(t.id);
                await reload();
              });
            }}
          >
            <h2 id="save-template-title">{uiText("Eigene Vorlage speichern")}</h2>
            <p>
              {uiText("Der gespeicherte Boardstand wird für alle Mitglieder dieses Teams als eigenständige Vorlage verfügbar.")}
            </p>
            <label>
              {uiText("Quellboard")}
              <select name="boardId" required disabled={busy}>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {uiText("Vorlagenname")}
              <input
                name="title"
                autoFocus
                required
                maxLength={120}
                disabled={busy}
              />
            </label>
            <label>
              {uiText("Beschreibung")}
              <textarea
                name="description"
                maxLength={500}
                rows={3}
                disabled={busy}
              />
            </label>
            <small>
              {uiText("Enthalten: sichtbare Objekte, Gruppen, Sperren und verwendete Bilder/PDF-Seiten sowie Audio und Video. Kommentare, Abstimmungen, Timer, Gäste und übrige Dateianhänge werden nicht übernommen.")}
            </small>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setSave(false);
                  setError("");
                }}
              >
                {uiText("Abbrechen")}
              </button>
              <button className="primary" disabled={busy}>
                {busy ? uiText("Wird gespeichert …") : uiText("Vorlage speichern")}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
