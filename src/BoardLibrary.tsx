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
  "Boardvorschau",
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
    setNotice(`„${file.name}“ wird eingelesen …`);
    try {
      const response = await fetch(`/api${base}/boards/import`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/x-tar" },
        body: file,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          data.error || "Das Archiv konnte nicht gelesen werden.",
        );
      setNotice(
        `„${data.title}“ importiert: ${data.objects} Objekte, ${data.files} Dateien.`,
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
          <span className="eyebrow">GEMEINSAM WEITERDENKEN</span>
          <h1>
            {selectedProject?.title ||
              (view.favorites ? "Deine Favoriten." : "Eure Boards.")}
          </h1>
          <p>
            {selectedProject?.description ||
              "Boards finden, Projekte ordnen und gemeinsam weiterarbeiten."}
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
            title="Board aus Miro übernehmen (Miro-Zugriffstoken nötig)"
            onClick={() => setMiroImport(true)}
          >
            Aus Miro
          </button>
          <button
            disabled={!canEdit || loading || busy}
            title="Ein Boardarchiv (.wibo.tar) aus WiBo einlesen"
            onClick={() => archiveInput.current?.click()}
          >
            <Upload size={18} />
            Board importieren
          </button>
          <button disabled={!canEdit || loading || busy} onClick={onTemplates}>
            <PanelsTopLeft size={18} />
            Mit Vorlage starten
          </button>
          <button
            className="primary"
            disabled={!canEdit || loading || busy}
            onClick={() => onCreate(projectForNew)}
          >
            <Plus size={18} />
            Neues Board
          </button>
        </div>
      </div>
      <div className="library-toolbar">
        <label>
          Boards suchen
          <span className="library-search-field">
            <Search size={18} aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label="Boards suchen"
              placeholder="Board- oder Projektname …"
              maxLength={200}
              value={view.query}
              onChange={(e) => updateView({ query: e.target.value })}
            />
            {view.query && (
              <button
                type="button"
                aria-label="Suchtext löschen"
                title="Suchtext löschen"
                onClick={() => clearFilter({ query: "" })}
              >
                <X size={17} />
              </button>
            )}
          </span>
        </label>
        <label>
          Projekt
          <select
            value={view.project}
            onChange={(e) => updateView({ project: e.target.value })}
          >
            <option value="">Alle Projekte</option>
            <option value="none">Ohne Projekt</option>
            {view.project && view.project !== "none" && !selectedProject && (
              <option value={view.project}>Projekt nicht mehr verfügbar</option>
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
          aria-label="Darstellung der Boards"
        >
          <button
            aria-label="Karten"
            title="Kartenansicht"
            aria-pressed={view.layout === "cards"}
            onClick={() => updateView({ layout: "cards" })}
          >
            <LayoutGrid size={18} />
          </button>
          <button
            aria-label="Liste"
            title="Listenansicht"
            aria-pressed={view.layout === "list"}
            onClick={() => updateView({ layout: "list" })}
          >
            <List size={18} />
          </button>
        </div>
        <ActionMenu
          label={`Sortierung: ${view.sort === "title" ? "Titel A–Z" : "Zuletzt bearbeitet"}`}
          icon={<ArrowDownWideNarrow size={18} />}
          iconOnly
        >
          <button
            aria-pressed={view.sort === "updated"}
            onClick={() => updateView({ sort: "updated" })}
          >
            Zuletzt bearbeitet
          </button>
          <button
            aria-pressed={view.sort === "title"}
            onClick={() => updateView({ sort: "title" })}
          >
            Titel A–Z
          </button>
        </ActionMenu>
        <button
          aria-pressed={view.favorites}
          onClick={() => updateView({ favorites: !view.favorites })}
        >
          <Star size={17} fill={view.favorites ? "currentColor" : "none"} />
          Nur Favoriten
        </button>
        {canEdit && (
          <button
            aria-label="Projekte verwalten"
            title="Projekte verwalten"
            disabled={busy || loading}
            onClick={() => openDialog({ kind: "manage" })}
          >
            <Folder size={17} />
          </button>
        )}
        <button
          aria-label="Aktualisieren"
          title="Übersicht aktualisieren"
          disabled={loading || busy}
          onClick={() =>
            void act(async () => {
              await refresh();
              setNotice("Übersicht aktualisiert.");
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
          aria-label="Aktive Boardfilter"
        >
          {view.query && (
            <button
              title={view.query}
              aria-label="Suchfilter entfernen"
              onClick={() => clearFilter({ query: "" })}
            >
              <Search size={14} />
              <span>{view.query}</span>
              <X size={14} />
            </button>
          )}
          {view.project && (
            <button
              aria-label="Projektfilter entfernen"
              onClick={() => clearFilter({ project: "" })}
            >
              <Folder size={14} />
              <span>
                {view.project === "none"
                  ? "Ohne Projekt"
                  : selectedProject?.title || "Projekt nicht mehr verfügbar"}
              </span>
              <X size={14} />
            </button>
          )}
          {view.favorites && (
            <button
              aria-label="Favoritenfilter entfernen"
              onClick={() => clearFilter({ favorites: false })}
            >
              <Star size={14} />
              <span>Favoriten</span>
              <X size={14} />
            </button>
          )}
          <button className="library-clear-filters" onClick={clearFilters}>
            Alle Filter zurücksetzen
          </button>
        </div>
      )}
      <p className="library-result-count" role="status">
        {loading
          ? "Boards werden geladen …"
          : `${Math.min(view.limit, filtered.length)} von ${filtered.length} Treffern · ${boards.length} Boards insgesamt`}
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
            {boards.length ? "Keine passenden Boards." : "Hier ist noch Platz."}
          </h2>
          <p>
            {boards.length
              ? "Für diese Suche und Filter wurden keine Boards gefunden."
              : "Erstellt euer erstes Board oder startet mit einer Vorlage."}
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
                    {p?.title || "Ohne Projekt"}
                  </span>
                  <h3>{b.title}</h3>
                  <small>
                    Bearbeitet am{" "}
                    {new Date(b.updated).toLocaleDateString("de-DE")}
                  </small>
                  <span className="library-open-hint">
                    Board öffnen <ArrowUpRight size={18} />
                  </span>
                </button>
                <div className="library-card-actions">
                  <button
                    aria-label={`Vorschau: ${b.title}`}
                    title="Boardvorschau"
                    onClick={() => setPreviewing(b)}
                  >
                    <Eye size={18} />
                  </button>
                  <button
                    aria-label={`${b.favorite ? "Favorit entfernen" : "Als Favorit merken"}: ${b.title}`}
                    title={
                      b.favorite ? "Favorit entfernen" : "Als Favorit merken"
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
                            ? `„${b.title}“ ist jetzt ein Favorit.`
                            : `„${b.title}“ wurde aus deinen Favoriten entfernt.`,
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
                      aria-label={`Board verwalten: ${b.title}`}
                      title="Board verwalten"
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
            ? "Weitere Boards anzeigen"
            : "Alle Treffer angezeigt"}
        </button>
      )}
      <small className="library-rights">
        Projekte ordnen die Boards dieses Teams. Es gelten weiterhin die
        Teamrechte. Favoriten sind nur für dein Konto sichtbar.
      </small>
      {previewing && (
        <Suspense
          fallback={
            <Dialog
              title="Boardvorschau"
              busy={false}
              onClose={() => setPreviewing(undefined)}
            >
              <p role="status">Vorschau wird geladen …</p>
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
              ? "Projekte verwalten"
              : dialog.kind === "board"
                ? "Board verwalten"
                : dialog.project
                  ? "Projekt bearbeiten"
                  : "Neues Projekt"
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
                Deine Eingaben bleiben erhalten. „Aktuellen Stand laden“ ersetzt
                sie durch den gespeicherten Stand.
              </p>
              <button disabled={busy} onClick={() => void act(reloadDialog)}>
                Aktuellen Stand laden
              </button>
            </div>
          )}
          {dialog.kind === "manage" ? (
            <>
              <p>Alle Teammitglieder sehen die Projekte und ihre Boards.</p>
              <button
                className="primary"
                onClick={() => openDialog({ kind: "project", project: null })}
              >
                <FolderPlus size={18} />
                Projekt anlegen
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
                          {p.description || "Keine Beschreibung"}
                        </small>
                      </span>
                      <Pencil size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              {!projects.length && (
                <p>
                  Noch keine Projekte. Mit einem Projekt behaltet ihr
                  zusammengehörige Boards im Blick.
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
                  setNotice(`Projekt „${saved.title}“ gespeichert.`);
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
                Projektname
                <input
                  name="title"
                  defaultValue={dialog.project?.title || ""}
                  required
                  maxLength={80}
                  disabled={busy}
                />
              </label>
              <label>
                Beschreibung
                <textarea
                  name="description"
                  defaultValue={dialog.project?.description || ""}
                  maxLength={500}
                  rows={3}
                  disabled={busy}
                />
              </label>
              <label>
                Projektfarbe
                <select
                  name="color"
                  defaultValue={dialog.project?.color || projectColors[0]}
                  disabled={busy}
                >
                  {projectColors.map((c, i) => (
                    <option key={c} value={c}>
                      {
                        ["Grün", "Blau", "Gelb", "Violett", "Apricot", "Grau"][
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
                  Zur Projektliste
                </button>
                <button className="primary" disabled={busy || conflict}>
                  {busy ? "Wird gespeichert …" : "Projekt speichern"}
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
                  setNotice("Board-Titel und Projekt gespeichert.");
                  await refresh();
                });
              }}
            >
              <label>
                Board-Titel
                <input
                  name="title"
                  defaultValue={dialog.board.title}
                  maxLength={120}
                  required
                  disabled={busy}
                />
              </label>
              <label>
                Zugehöriges Projekt
                <select
                  name="projectId"
                  defaultValue={dialog.board.project_id || ""}
                  disabled={busy}
                >
                  <option value="">Ohne Projekt</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Die Zuordnung ändert keine Inhalte, Gastlinks oder
                Zugriffsrechte. „Ohne Projekt“ hebt die Zuordnung auf.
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
                  Abbrechen
                </button>
                <button className="primary" disabled={busy || conflict}>
                  {busy ? "Wird gespeichert …" : "Änderungen speichern"}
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
