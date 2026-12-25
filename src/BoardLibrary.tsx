import { uiText, uiLocale } from "../shared/i18n.mjs";
import { MiroImportDialog } from "./MiroImportDialog";
import { canEdit as canEditRole } from "../shared/permissions.mjs";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  Folder,
  FolderPlus,
  Star,
  Plus,
  PanelsTopLeft,
  Pencil,
  ArrowUpRight,
  Eye,
  LayoutGrid,
  List,
  Search,
  X,
  RotateCw,
  ArrowDownWideNarrow,
  Upload,
} from "lucide-react";
import { ActionMenu } from "./ActionMenu";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { recoverableLazy } from "./RecoverableFeature";
const BoardPreview = recoverableLazy<
  ComponentProps<typeof import("./BoardPreview").BoardPreview>
>(
  () =>
    import("./BoardPreview").then((module) => ({
      default: module.BoardPreview,
    })),
  "BoardPreview",
  () => uiText("Boardvorschau"),
);
import { filterBoards, type LibraryView } from "./board-library";
import type { BoardSummary, Project } from "../shared/organization.mjs";
import { projectColors } from "../shared/project-colors.mjs";
type EditDialog =
  | { kind: "board"; board: BoardSummary }
  | { kind: "project"; project: Project | null }
  | { kind: "manage" };
export function BoardLibrary({
  teamId,
  canEdit,
  view,
  onViewChange,
  onOpen,
  onCreate,
  onTemplates,
  onBoardsChange,
  onProjectsChange,
}: {
  teamId: string;
  canEdit: boolean;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  onOpen: (id: string) => void;
  onCreate: (project: string | null) => void;
  onTemplates: () => void;
  onBoardsChange: (boards: BoardSummary[]) => void;
  onProjectsChange: (projects: Project[]) => void;
}) {
  const [boards, setBoards] = useState<BoardSummary[]>([]),
    [projects, setProjects] = useState<Project[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [dialog, setDialog] = useState<EditDialog>(),
    [conflict, setConflict] = useState(false);
  const [previewing, setPreviewing] = useState<BoardSummary>();
  const search = useRef<HTMLInputElement>(null);
  const archiveInput = useRef<HTMLInputElement>(null);
  const [miroImport, setMiroImport] = useState(false);
  /** Uploads a board archive as a new board of this team and opens it. */
  async function importArchive(file: File) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice(uiText("„{0}“ wird eingelesen …", file.name));
    try {
      const response = await fetch(`/api${base}/boards/import`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Accept-Language": document.documentElement.lang, "content-type": "application/x-tar" },
        body: file,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          data.error || uiText("Das Archiv konnte nicht gelesen werden."),
        );
      setNotice(
        uiText("„{0}“ importiert: {1} Objekte, {2} Dateien.", data.title, data.objects, data.files),
      );
      await refresh().catch(() => {});
      if (alive.current) onOpen(data.id);
    } catch (e) {
      if (alive.current) {
        setNotice("");
        setError((e as Error).message);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const alive = useRef(true),
    pending = useRef(false),
    epoch = useRef(0);
  const base = `/teams/${encodeURIComponent(teamId)}`;
  async function refresh() {
    const ticket = ++epoch.current;
    setLoading(true);
    try {
      const [nextBoards, nextProjects] = await Promise.all([
        api<BoardSummary[]>(`${base}/boards`),
        api<Project[]>(`${base}/projects`),
      ]);
      if (alive.current && ticket === epoch.current) {
        setBoards(nextBoards);
        setProjects(nextProjects);
        onBoardsChange(nextBoards);
        onProjectsChange(nextProjects);
      }
      return { boards: nextBoards, projects: nextProjects };
    } catch (e) {
      if (alive.current && ticket === epoch.current) {
        setError((e as Error).message);
        if ([401, 403].includes((e as { status?: number }).status || 0)) {
          setPreviewing(undefined);
          setBoards([]);
          setProjects([]);
          onBoardsChange([]);
          onProjectsChange([]);
        }
      }
      throw e;
    } finally {
      if (alive.current && ticket === epoch.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => {});
    return () => {
      alive.current = false;
      epoch.current++;
    };
  }, [teamId]);
  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message);
        const failure = e as { status?: number; conflictId?: string };
        setConflict(failure.status === 409 && !!failure.conflictId);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function openDialog(next: EditDialog) {
    setError("");
    setConflict(false);
    setDialog(next);
  }
  const selectedProject = projects.find((p) => p.id === view.project),
    filtered = filterBoards(boards, projects, view),
    projectForNew = selectedProject?.id || null;
  const counts = new Map(
    projects.map((p) => [
      p.id,
      boards.filter((b) => b.project_id === p.id).length,
    ]),
  );
  const updateView = (patch: Partial<LibraryView>) =>
    onViewChange({
      ...view,
      ...patch,
      limit:
        patch.limit ??
        (Object.keys(patch).some((key) =>
          ["query", "project", "favorites", "sort"].includes(key),
        )
          ? 20
          : view.limit),
    });
  const hasFilters = !!(view.query || view.project || view.favorites);
  function clearFilters() {
    updateView({ query: "", project: "", favorites: false });
    search.current?.focus();
  }
  function clearFilter(patch: Partial<LibraryView>) {
    updateView(patch);
    search.current?.focus();
  }
  async function reloadDialog() {
    const data = await refresh();
    if (dialog?.kind === "board") {
      const current = data.boards.find((b) => b.id === dialog.board.id);
      if (current) setDialog({ kind: "board", board: current });
      else setDialog(undefined);
    } else if (dialog?.kind === "project" && dialog.project) {
      const current = data.projects.find((p) => p.id === dialog.project!.id);
      if (current) setDialog({ kind: "project", project: current });
      else setDialog(undefined);
    }
    setConflict(false);
    setError("");
  }
  return (
    <section className="board-library">
      <div className="welcome">
        <div>
          <span className="eyebrow">{uiText("GEMEINSAM WEITERDENKEN")}</span>
          <h1>
            {selectedProject?.title ||
              (view.favorites ? uiText("Deine Favoriten.") : uiText("Eure Boards."))}
          </h1>
          <p>
            {selectedProject?.description ||
              uiText("Boards finden, Projekte ordnen und gemeinsam weiterarbeiten.")}
          </p>
        </div>
        <div className="library-create">
          <input
            ref={archiveInput}
            type="file"
            accept=".tar,.wibo.tar,application/x-tar"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importArchive(file);
            }}
          />
          <button
            disabled={!canEdit || loading || busy}
            title={uiText("Board aus Miro übernehmen (Miro-Zugriffstoken nötig)")}
            onClick={() => setMiroImport(true)}
          >
            {uiText("Aus Miro")}
          </button>
          <button
            disabled={!canEdit || loading || busy}
            title={uiText("Ein Boardarchiv (.wibo.tar) aus WiBo einlesen")}
            onClick={() => archiveInput.current?.click()}
          >
            <Upload size={18} />
            {uiText("Board importieren")}
          </button>
          <button disabled={!canEdit || loading || busy} onClick={onTemplates}>
            <PanelsTopLeft size={18} />
            {uiText("Mit Vorlage starten")}
          </button>
          <button
            className="primary"
            disabled={!canEdit || loading || busy}
            onClick={() => onCreate(projectForNew)}
          >
            <Plus size={18} />
            {uiText("Neues Board")}
          </button>
        </div>
      </div>
      <div className="library-toolbar">
        <label>
          {uiText("Boards suchen")}
          <span className="library-search-field">
            <Search size={18} aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label={uiText("Boards suchen")}
              placeholder={uiText("Board- oder Projektname …")}
              maxLength={200}
              value={view.query}
              onChange={(e) => updateView({ query: e.target.value })}
            />
            {view.query && (
              <button
                type="button"
                aria-label={uiText("Suchtext löschen")}
                title={uiText("Suchtext löschen")}
                onClick={() => clearFilter({ query: "" })}
              >
                <X size={17} />
              </button>
            )}
          </span>
        </label>
        <label>
          {uiText("Projekt")}
          <select
            value={view.project}
            onChange={(e) => updateView({ project: e.target.value })}
          >
            <option value="">{uiText("Alle Projekte")}</option>
            <option value="none">{uiText("Ohne Projekt")}</option>
            {view.project && view.project !== "none" && !selectedProject && (
              <option value={view.project}>{uiText("Projekt nicht mehr verfügbar")}</option>
            )}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({counts.get(p.id) || 0})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="library-filters">
        <div
          className="library-layout"
          role="group"
          aria-label={uiText("Darstellung der Boards")}
        >
          <button
            aria-label={uiText("Karten")}
            title={uiText("Kartenansicht")}
            aria-pressed={view.layout === "cards"}
            onClick={() => updateView({ layout: "cards" })}
          >
            <LayoutGrid size={18} />
          </button>
          <button
            aria-label={uiText("Liste")}
            title={uiText("Listenansicht")}
            aria-pressed={view.layout === "list"}
            onClick={() => updateView({ layout: "list" })}
          >
            <List size={18} />
          </button>
        </div>
        <ActionMenu
          label={uiText("Sortierung: {0}", view.sort === "title" ? uiText("Titel A–Z") : uiText("Zuletzt bearbeitet"))}
          icon={<ArrowDownWideNarrow size={18} />}
          iconOnly
        >
          <button
            aria-pressed={view.sort === "updated"}
            onClick={() => updateView({ sort: "updated" })}
          >
            {uiText("Zuletzt bearbeitet")}
          </button>
          <button
            aria-pressed={view.sort === "title"}
            onClick={() => updateView({ sort: "title" })}
          >
            {uiText("Titel A–Z")}
          </button>
        </ActionMenu>
        <button
          aria-pressed={view.favorites}
          onClick={() => updateView({ favorites: !view.favorites })}
        >
          <Star size={17} fill={view.favorites ? "currentColor" : "none"} />
          {uiText("Nur Favoriten")}
        </button>
        {canEdit && (
          <button
            aria-label={uiText("Projekte verwalten")}
            title={uiText("Projekte verwalten")}
            disabled={busy || loading}
            onClick={() => openDialog({ kind: "manage" })}
          >
            <Folder size={17} />
          </button>
        )}
        <button
          aria-label={uiText("Aktualisieren")}
          title={uiText("Übersicht aktualisieren")}
          disabled={loading || busy}
          onClick={() =>
            void act(async () => {
              await refresh();
              setNotice(uiText("Übersicht aktualisiert."));
            })
          }
        >
          <RotateCw size={18} />
        </button>
      </div>
      {hasFilters && (
        <div
          className="library-active-filters"
          role="group"
          aria-label={uiText("Aktive Boardfilter")}
        >
          {view.query && (
            <button
              title={view.query}
              aria-label={uiText("Suchfilter entfernen")}
              onClick={() => clearFilter({ query: "" })}
            >
              <Search size={14} />
              <span>{view.query}</span>
              <X size={14} />
            </button>
          )}
          {view.project && (
            <button
              aria-label={uiText("Projektfilter entfernen")}
              onClick={() => clearFilter({ project: "" })}
            >
              <Folder size={14} />
              <span>
                {view.project === "none"
                  ? uiText("Ohne Projekt")
                  : selectedProject?.title || uiText("Projekt nicht mehr verfügbar")}
              </span>
              <X size={14} />
            </button>
          )}
          {view.favorites && (
            <button
              aria-label={uiText("Favoritenfilter entfernen")}
              onClick={() => clearFilter({ favorites: false })}
            >
              <Star size={14} />
              <span>{uiText("Favoriten")}</span>
              <X size={14} />
            </button>
          )}
          <button className="library-clear-filters" onClick={clearFilters}>
            {uiText("Alle Filter zurücksetzen")}
          </button>
        </div>
      )}
      <p className="library-result-count" role="status">
        {loading
          ? uiText("Boards werden geladen …")
          : uiText("{0} von {1} Treffern · {2} Boards insgesamt", Math.min(view.limit, filtered.length), filtered.length, boards.length)}
      </p>
      {!dialog && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="library-notice" role="status">
          {notice}
        </p>
      )}
      {!loading && !filtered.length ? (
        <div className="library-empty">
          <Folder size={32} />
          <h2>
            {boards.length ? uiText("Keine passenden Boards.") : uiText("Hier ist noch Platz.")}
          </h2>
          <p>
            {boards.length
              ? uiText("Für diese Suche und Filter wurden keine Boards gefunden.")
              : uiText("Erstellt euer erstes Board oder startet mit einer Vorlage.")}
          </p>
        </div>
      ) : (
        <div
          className={`board-grid library-grid${view.layout === "list" ? " library-list" : ""}`}
        >
          {filtered.slice(0, view.limit).map((b) => {
            const p = projects.find((p) => p.id === b.project_id);
            return (
              <article
                className="library-card"
                key={b.id}
                style={{ borderTopColor: p?.color || "#dce5d8" }}
              >
                <button className="library-open" onClick={() => onOpen(b.id)}>
                  <span className="library-project">
                    <Folder size={16} />
                    {p?.title || uiText("Ohne Projekt")}
                  </span>
                  <h3>{b.title}</h3>
                  <small>
                    {uiText("Bearbeitet am")}{" "}
                    {new Date(b.updated).toLocaleDateString(uiLocale())}
                  </small>
                  <span className="library-open-hint">
                    {uiText("Board öffnen")} <ArrowUpRight size={18} />
                  </span>
                </button>
                <div className="library-card-actions">
                  <button
                    aria-label={uiText("Vorschau: {0}", b.title)}
                    title={uiText("Boardvorschau")}
                    onClick={() => setPreviewing(b)}
                  >
                    <Eye size={18} />
                  </button>
                  <button
                    aria-label={`${b.favorite ? uiText("Favorit entfernen") : uiText("Als Favorit merken")}: ${b.title}`}
                    title={
                      b.favorite ? uiText("Favorit entfernen") : uiText("Als Favorit merken")
                    }
                    aria-pressed={b.favorite}
                    disabled={busy || loading}
                    onClick={() =>
                      void act(async () => {
                        const result = await api<{ favorite: boolean }>(
                          `${base}/boards/${b.id}/favorite`,
                          "PUT",
                          { favorite: !b.favorite },
                        );
                        const next = boards.map((row) =>
                          row.id === b.id
                            ? { ...row, favorite: result.favorite }
                            : row,
                        );
                        setBoards(next);
                        if (view.favorites && b.favorite)
                          search.current?.focus();
                        onBoardsChange(next);
                        setNotice(
                          result.favorite
                            ? uiText("„{0}“ ist jetzt ein Favorit.", b.title)
                            : uiText("„{0}“ wurde aus deinen Favoriten entfernt.", b.title),
                        );
                      })
                    }
                  >
                    <Star
                      size={18}
                      fill={b.favorite ? "currentColor" : "none"}
                    />
                  </button>
                  {(b.canEdit ?? (b.role ? canEditRole(b.role) : canEdit)) && (
                    <button
                      aria-label={uiText("Board verwalten: {0}", b.title)}
                      title={uiText("Board verwalten")}
                      disabled={busy || loading}
                      onClick={() => openDialog({ kind: "board", board: b })}
                    >
                      <Pencil size={17} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {filtered.length > 20 && (
        <button
          className="library-more"
          disabled={view.limit >= filtered.length}
          onClick={() => updateView({ limit: view.limit + 20 })}
        >
          {view.limit < filtered.length
            ? uiText("Weitere Boards anzeigen")
            : uiText("Alle Treffer angezeigt")}
        </button>
      )}
      <small className="library-rights">
        {uiText("Projekte ordnen die Boards dieses Teams. Es gelten weiterhin die Teamrechte. Favoriten sind nur für dein Konto sichtbar.")}
      </small>
      {previewing && (
        <Suspense
          fallback={
            <Dialog
              title={uiText("Boardvorschau")}
              busy={false}
              onClose={() => setPreviewing(undefined)}
            >
              <p role="status">{uiText("Vorschau wird geladen …")}</p>
            </Dialog>
          }
        >
          <BoardPreview
            key={previewing.id}
            boardId={previewing.id}
            title={previewing.title}
            onClose={() => setPreviewing(undefined)}
            onOpen={() => {
              setPreviewing(undefined);
              onOpen(previewing.id);
            }}
          />
        </Suspense>
      )}
      {dialog && (
        <Dialog
          key={
            dialog.kind +
            (dialog.kind === "project"
              ? (dialog.project?.id || "new") + (dialog.project?.revision || 0)
              : dialog.kind === "board"
                ? dialog.board.id + dialog.board.metadata_version
                : "")
          }
          title={
            dialog.kind === "manage"
              ? uiText("Projekte verwalten")
              : dialog.kind === "board"
                ? uiText("Board verwalten")
                : dialog.project
                  ? uiText("Projekt bearbeiten")
                  : uiText("Neues Projekt")
          }
          busy={busy}
          onClose={() => {
            setDialog(undefined);
            setError("");
            setConflict(false);
          }}
        >
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {conflict && dialog.kind !== "manage" && (
            <div className="library-conflict">
              <p>
                {uiText("Deine Eingaben bleiben erhalten. „Aktuellen Stand laden“ ersetzt sie durch den gespeicherten Stand.")}
              </p>
              <button disabled={busy} onClick={() => void act(reloadDialog)}>
                {uiText("Aktuellen Stand laden")}
              </button>
            </div>
          )}
          {dialog.kind === "manage" ? (
            <>
              <p>{uiText("Alle Teammitglieder sehen die Projekte und ihre Boards.")}</p>
              <button
                className="primary"
                onClick={() => openDialog({ kind: "project", project: null })}
              >
                <FolderPlus size={18} />
                {uiText("Projekt anlegen")}
              </button>
              <ul className="project-list">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button
                      onClick={() =>
                        openDialog({ kind: "project", project: p })
                      }
                    >
                      <span
                        className="project-color"
                        style={{ background: p.color }}
                      />
                      <span>
                        <strong>{p.title}</strong>
                        <small>
                          {counts.get(p.id) || 0} Boards ·{" "}
                          {p.description || uiText("Keine Beschreibung")}
                        </small>
                      </span>
                      <Pencil size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              {!projects.length && (
                <p>
                  {uiText("Noch keine Projekte. Mit einem Projekt behaltet ihr zusammengehörige Boards im Blick.")}
                </p>
              )}
            </>
          ) : dialog.kind === "project" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(
                    new FormData(e.currentTarget),
                  ),
                  project = dialog.project;
                void act(async () => {
                  const saved = await api<Project>(
                    `${base}/projects${project ? `/${project.id}` : ""}`,
                    project ? "PATCH" : "POST",
                    {
                      ...fields,
                      ...(project ? { revision: project.revision } : {}),
                    },
                  );
                  setDialog(undefined);
                  setNotice(uiText("Projekt „{0}“ gespeichert.", saved.title));
                  await refresh();
                  if (!project)
                    updateView({
                      project: saved.id,
                      query: "",
                      favorites: false,
                    });
                });
              }}
            >
              <label>
                {uiText("Projektname")}
                <input
                  name="title"
                  defaultValue={dialog.project?.title || ""}
                  required
                  maxLength={80}
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Beschreibung")}
                <textarea
                  name="description"
                  defaultValue={dialog.project?.description || ""}
                  maxLength={500}
                  rows={3}
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Projektfarbe")}
                <select
                  name="color"
                  defaultValue={dialog.project?.color || projectColors[0]}
                  disabled={busy}
                >
                  {projectColors.map((c, i) => (
                    <option key={c} value={c}>
                      {
                        [uiText("Grün"), uiText("Blau"), uiText("Gelb"), uiText("Violett"), uiText("Apricot"), uiText("Grau")][
                          i
                        ]
                      }
                    </option>
                  ))}
                </select>
              </label>
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openDialog({ kind: "manage" })}
                >
                  {uiText("Zur Projektliste")}
                </button>
                <button className="primary" disabled={busy || conflict}>
                  {busy ? uiText("Wird gespeichert …") : uiText("Projekt speichern")}
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(
                    new FormData(e.currentTarget),
                  ),
                  b = dialog.board;
                void act(async () => {
                  await api(`${base}/boards/${b.id}/organization`, "PUT", {
                    title: fields.title,
                    projectId: fields.projectId || null,
                    revision: b.metadata_version,
                  });
                  setDialog(undefined);
                  setNotice(uiText("Board-Titel und Projekt gespeichert."));
                  await refresh();
                });
              }}
            >
              <label>
                {uiText("Board-Titel")}
                <input
                  name="title"
                  defaultValue={dialog.board.title}
                  maxLength={120}
                  required
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Zugehöriges Projekt")}
                <select
                  name="projectId"
                  defaultValue={dialog.board.project_id || ""}
                  disabled={busy}
                >
                  <option value="">{uiText("Ohne Projekt")}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {uiText("Die Zuordnung ändert keine Inhalte, Gastlinks oder Zugriffsrechte. „Ohne Projekt“ hebt die Zuordnung auf.")}
              </p>
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDialog(undefined);
                    setError("");
                  }}
                >
                  {uiText("Abbrechen")}
                </button>
                <button className="primary" disabled={busy || conflict}>
                  {busy ? uiText("Wird gespeichert …") : uiText("Änderungen speichern")}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
      {miroImport && (
        <MiroImportDialog
          teamId={teamId}
          onClose={() => setMiroImport(false)}
          onImported={(id, summary) => {
            setMiroImport(false);
            setNotice(summary);
            void refresh().catch(() => {});
            onOpen(id);
          }}
        />
      )}
    </section>
  );
}
