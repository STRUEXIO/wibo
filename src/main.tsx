import { NotificationButton } from "./Notifications";
import { canEdit as canEditRole } from "../shared/permissions.mjs";
import { AppearanceProvider, Brand, ThemeChoice } from "./Appearance";
import { ActionMenu } from "./ActionMenu";
import { Dialog } from "./Dialog";
import { CreateResourceDialog } from "./CreateResourceDialog";
import type { ResourceKind } from "./resource-draft";
import { cleanSettingsGuard } from "./settings-draft";
import { cleanAccountGuard } from "./account-management";
import { workspaceHistory } from "./workspace-history";
import { PasswordReset } from "./PasswordReset";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowLeft,
  Palette,
  Mail,
  Send,
  History,
  Plus,
  Search,
  LayoutDashboard,
  Users,
  LogOut,
  Shield,
  ArrowRight,
  PanelsTopLeft,
  UserRound,
  Link2,
  Activity,
  CloudUpload,
  LogIn,
} from "lucide-react";
import { api, guestToken } from "./api";
import { BoardLibrary } from "./BoardLibrary";
import { defaultLibraryView, type LibraryView } from "./board-library";
import type { Project } from "../shared/organization.mjs";
import { readElementTarget } from "./element-link";
import "./style.css";
import { lazyNamed, PageSuspense } from "./lazy-page";
import { LoginMethods, takeLoginError, useAuthMethods } from "./LoginMethods";

// Board, admin and team pages load on first use; the start page stays small.
const Board = lazyNamed(() => import("./Board"), "Board");
const Templates = lazyNamed(() => import("./Templates"), "Templates");
const TeamMembers = lazyNamed(() => import("./TeamMembers"), "TeamMembers");
const AccountProfile = lazyNamed(() => import("./Accounts"), "AccountProfile");
const UserManagement = lazyNamed(() => import("./Accounts"), "UserManagement");
const AdminSettings = lazyNamed(
  () => import("./AdminSettings"),
  "AdminSettings",
);
const AdminGuestLinks = lazyNamed(
  () => import("./AdminGuestLinks"),
  "AdminGuestLinks",
);
const AuditLog = lazyNamed(() => import("./AuditLog"), "AuditLog");
const SystemStatus = lazyNamed(() => import("./SystemStatus"), "SystemStatus");
const SearchPage = lazyNamed(() => import("./SearchPage"), "SearchPage");
const MailOutbox = lazyNamed(() => import("./MailOutbox"), "MailOutbox");
const SsoSettings = lazyNamed(() => import("./SsoSettings"), "SsoSettings");
const OffsiteBackup = lazyNamed(
  () => import("./OffsiteBackup"),
  "OffsiteBackup",
);
type User = { id: string; name: string; email: string; admin: boolean };
type Team = { id: string; name: string; role: string };
const adminSections = [
  { id: "system", label: "Systemstatus", icon: Activity },
  { id: "appearance", label: "Gestaltung", icon: Palette },
  { id: "smtp", label: "Mailversand", icon: Mail },
  { id: "outbox", label: "Mailausgang", icon: Send },
  { id: "offsite", label: "Externe Sicherung", icon: CloudUpload },
  { id: "auth", label: "Anmeldung", icon: LogIn },
  { id: "users", label: "Benutzerverwaltung", icon: Users },
  { id: "guests", label: "Gastlinks", icon: Link2 },
  { id: "audit", label: "Aktivitätsprotokoll", icon: History },
] as const;
type AdminSection = (typeof adminSections)[number]["id"];
function rememberedTeam(userId: string) {
  try {
    return localStorage.getItem(`wibo-team:${userId}`);
  } catch {
    return null;
  }
}
function App() {
  const [settingsGuard, setSettingsGuard] = useState(cleanSettingsGuard);
  const authMethods = useAuthMethods();
  const [accountGuard, setAccountGuard] = useState(cleanAccountGuard);
  const [creationGuard, setCreationGuard] = useState(cleanAccountGuard);
  const adminBusy =
    settingsGuard.busy || accountGuard.busy || creationGuard.busy;
  const adminDirty =
    settingsGuard.appearance ||
    settingsGuard.smtp ||
    accountGuard.dirty ||
    creationGuard.dirty;
  const [leaving, setLeaving] = useState<{ proceed: () => void } | null>(null);
  const navigation = useRef<ReturnType<typeof workspaceHistory> | null>(null);
  const [adminSection, setAdminSection] = useState<AdminSection>("system");
  const [resetMode, setResetMode] = useState<string | null>(() =>
    new URLSearchParams(location.hash.slice(1)).get("reset"),
  );
  useEffect(() => {
    if (resetMode)
      history.replaceState({}, "", location.pathname + location.search);
  }, []);
  const [elementTarget, setElementTarget] = useState(() =>
    readElementTarget(location.search),
  );
  const [user, setUser] = useState<User | null>(null),
    [setup, setSetup] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(takeLoginError),
    [sessionMessage, setSessionMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [teams, setTeams] = useState<Team[]>([]),
    [team, setTeam] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [boards, setBoards] = useState<any[]>([]),
    [page, setPage] = useState("boards"),
    [projects, setProjects] = useState<Project[]>([]),
    [libraryViews, setLibraryViews] = useState<Record<string, LibraryView>>({}),
    [boardProject, setBoardProject] = useState(""),
    [modal, setModal] = useState(""),
    [members, setMembers] = useState<any[]>([]),
    [fitBoard, setFitBoard] = useState(false),
    [boardId, setBoardId] = useState(
      new URLSearchParams(location.search).get("board") || "",
    );
  const guarded =
    !boardId &&
    ((page === "admin" && Boolean(user?.admin) && (adminDirty || adminBusy)) ||
      creationGuard.dirty ||
      creationGuard.busy);
  const guardedRef = useRef(guarded);
  guardedRef.current = guarded;
  function leave(proceed: () => void) {
    if (guardedRef.current) setLeaving({ proceed });
    else proceed();
  }
  // The chosen team survives reloads (per account, in this browser only).
  function chooseTeam(id: string) {
    setTeam(id);
    try {
      if (user?.id) localStorage.setItem(`wibo-team:${user.id}`, id);
    } catch {
      /* storage unavailable: selection lasts for this tab */
    }
  }
  async function boot() {
    try {
      const s = await api("/session");
      setUser(s.user);
      setSetup(s.setup);
      if (s.user) {
        const ts = await api<Team[]>("/teams");
        setTeams(ts);
        const remembered = rememberedTeam(s.user.id);
        setTeam((t) =>
          ts.some((x) => x.id === t)
            ? t
            : ts.some((x) => x.id === remembered)
              ? remembered!
              : ts[0]?.id || "",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    boot();
  }, []);
  useEffect(() => {
    if (!team) return;
    let ignore = false;
    setBoards([]);
    api("/teams/" + team + "/boards")
      .then((rows) => {
        if (!ignore) setBoards(rows);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [team, modal, boardId]);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function open(id: string, fit = false, objectId?: string) {
    setElementTarget(
      objectId ? { id: objectId, invalid: false } : { invalid: false },
    );
    setFitBoard(fit);
    navigation.current?.push(
      "/?" +
        new URLSearchParams(
          objectId ? { board: id, object: objectId } : { board: id },
        ),
    );
    setBoardId(id);
  }
  useEffect(() => {
    const routes = workspaceHistory(
      history,
      () => location.href,
      () => guardedRef.current,
      (proceed) => setLeaving({ proceed }),
      () => {
        setModal("");
        setElementTarget(readElementTarget(location.search));
        setFitBoard(false);
        setBoardId(new URLSearchParams(location.search).get("board") || "");
      },
    );
    navigation.current = routes;
    addEventListener("popstate", routes.pop);
    return () => removeEventListener("popstate", routes.pop);
  }, []);
  if (resetMode !== null)
    return (
      <main className="login reset-page">
        <section className="login-form">
          <Brand />
          <PasswordReset
            token={resetMode}
            onBack={() => {
              setResetMode(null);
              void boot();
            }}
          />
        </section>
      </main>
    );
  if (boardId && (user || guestToken))
    return (
      <PageSuspense>
        <Board
          key={boardId}
          id={boardId}
          recoveryOwner={guestToken ? undefined : user?.id}
          fitOnOpen={fitBoard}
          elementTarget={elementTarget}
          onOpen={(id) => open(id, true)}
          onBack={(teamId) => {
            navigation.current?.push("/");
            setBoardId("");
            setElementTarget({ invalid: false });
            // Return to the board's own team instead of the previously open one.
            if (teamId) chooseTeam(teamId);
            boot();
          }}
        />
      </PageSuspense>
    );
  if (!ready) return <div className="loading">WiBo wird geladen …</div>;
  const passwordHidden = !setup && !!authMethods?.hidePassword && !showPassword;
  if (!user)
    return (
      <main className="login">
        <section className="login-story">
          <Brand />
          <div>
            <span className="eyebrow">GEMEINSAM WEITERDENKEN</span>
            <h1>
              Große Ideen.
              <br />
              Ein gemeinsamer Raum.
            </h1>
            <p>
              Euer Whiteboard für Workshops, neue Perspektiven und die nächsten
              guten Schritte.
            </p>
            <div className="note-art" aria-hidden="true">
              <span>
                Was wäre,
                <br />
                wenn …?
              </span>
              <span>
                Zusammen
                <br />
                wird mehr draus.
              </span>
              <ArrowUpRight size={70} />
            </div>
          </div>
          <small>Auf eurem Server. In euren Händen.</small>
        </section>
        <section className="login-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              action(async () => {
                await api(setup ? "/setup" : "/login", "POST", data);
                setSessionMessage("");
                await boot();
              });
            }}
          >
            <span className="eyebrow">WILLKOMMEN BEI WIBO</span>
            {sessionMessage && (
              <p role="status" className="library-notice">
                {sessionMessage}
              </p>
            )}
            <h2>
              {setup
                ? "Euer Raum für Zusammenarbeit."
                : "Schön, dass du da bist."}
            </h2>
            <p>
              {setup
                ? "Lege das erste Administratorkonto an."
                : "Melde dich an und denke mit deinem Team weiter."}
            </p>
            {!setup && (
              <LoginMethods
                methods={authMethods}
                busy={busy}
                onError={setError}
                onSignedIn={async () => {
                  setSessionMessage("");
                  await boot();
                }}
              />
            )}
            {passwordHidden && (
              <button
                type="button"
                className="quiet-button"
                onClick={() => setShowPassword(true)}
              >
                Mit E-Mail und Passwort anmelden
              </button>
            )}
            {setup && (
              <label>
                Dein Name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={120}
                />
              </label>
            )}
            {!passwordHidden && (
              <>
                <label>
                  E-Mail
                  <input
                    name="email"
                    type="email"
                    autoComplete="email webauthn"
                    required
                  />
                </label>
                <label>
                  Passwort
                  <input
                    name="password"
                    type="password"
                    autoComplete={setup ? "new-password" : "current-password"}
                    minLength={setup ? 12 : undefined}
                    required
                  />
                </label>
              </>
            )}
            {setup && (
              <label>
                Einrichtungsschlüssel
                <input name="key" type="password" required minLength={16} />
                <small>
                  Aus der WIBO_SETUP_KEY-Konfiguration eurer Instanz.
                </small>
              </label>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {!passwordHidden && (
              <button className="primary" disabled={busy}>
                {setup ? "WiBo einrichten" : "Anmelden"}
                <ArrowRight size={18} />
              </button>
            )}
            {!setup && !passwordHidden && (
              <button
                type="button"
                className="quiet-button"
                onClick={() => setResetMode("")}
              >
                Passwort vergessen?
              </button>
            )}
            <ThemeChoice />
            <small className="login-foot">WiBo · Entwicklungsvorschau · <a href="/wibo-source.tar.gz" download>Quellcode (AGPL)</a></small>
          </form>
        </section>
      </main>
    );
  const current = teams.find((t) => t.id === team),
    canEdit = canEditRole(current?.role),
    inAdmin = page === "admin" && user.admin;
  return (
    <div className="workspace">
      <aside className={`sidebar ${inAdmin ? "admin-sidebar" : ""}`}>
        <Brand />
        {inAdmin ? (
          <>
            <p className="admin-context">
              <Shield size={17} /> Administration
            </p>
            <nav aria-label="Administration">
              {adminSections.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  className={adminSection === id ? "selected" : ""}
                  aria-current={adminSection === id ? "page" : undefined}
                  onClick={() => setAdminSection(id)}
                >
                  <Icon size={19} />
                  {label}
                  {(id === "appearance" || id === "smtp") &&
                    settingsGuard[id] && (
                      <span
                        className="settings-dirty-dot"
                        aria-label="Ungespeicherte Änderungen"
                      >
                        •
                      </span>
                    )}
                </button>
              ))}
            </nav>
            <button
              className="workspace-return"
              onClick={() => leave(() => setPage("boards"))}
            >
              <ArrowLeft size={18} /> Zum Arbeitsbereich
            </button>
          </>
        ) : (
          <>
            <label className="team-select">
              ARBEITSBEREICH
              <select
                aria-label="Team auswählen"
                value={team}
                onChange={(e) => {
                  chooseTeam(e.target.value);
                  setProjects([]);
                  setBoardProject("");
                  setError("");
                }}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <nav aria-label="Arbeitsbereich">
              <button
                className={page === "boards" ? "selected" : ""}
                onClick={() => setPage("boards")}
              >
                <LayoutDashboard size={19} />
                Alle Boards<span>{boards.length}</span>
              </button>
              <button
                className={page === "search" ? "selected" : ""}
                onClick={() => setPage("search")}
              >
                <Search size={19} />
                Suche
              </button>
              <button
                className={page === "templates" ? "selected" : ""}
                onClick={() => setPage("templates")}
              >
                <PanelsTopLeft size={19} />
                Vorlagen
              </button>
              <button
                className={page === "team" ? "selected" : ""}
                onClick={() => setPage("team")}
              >
                <Users size={19} />
                Teammitglieder
              </button>
            </nav>
            <button className="new-team" onClick={() => setModal("team")}>
              <Plus size={17} />
              Neues Team
            </button>
          </>
        )}
        <div className="sidebar-bottom">
          <p>
            Platz für den nächsten
            <br />
            <strong>guten Gedanken.</strong>
          </p>
          <div className="profile">
            <ActionMenu
              label={user.name}
              icon={
                <span className="avatar">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
              }
              className="profile-trigger"
            >
              <button onClick={() => leave(() => setPage("profile"))}>
                <UserRound size={18} /> Mein Konto
              </button>
              {user.admin && (
                <button onClick={() => setPage("admin")}>
                  <Shield size={18} /> Admin-Bereich
                </button>
              )}
              <ThemeChoice />
              <button
                onClick={() =>
                  leave(
                    () =>
                      void action(async () => {
                        await api("/logout", "POST", {});
                        setUser(null);
                        setTeam("");
                        setPage("boards");
                      }),
                  )
                }
              >
                <LogOut size={18} /> Abmelden
              </button>
            </ActionMenu>
          </div>
        </div>
      </aside>
      <main className="workspace-main">
        <header className="topline">
          <NotificationButton key={user.id} />
          <span>
            {inAdmin
              ? "Administration"
              : current?.name || "Dein Arbeitsbereich"}
            <span className="breadcrumb">
              {" "}
              /{" "}
              {inAdmin
                ? adminSections.find((section) => section.id === adminSection)
                    ?.label
                : page === "boards"
                  ? "Boards"
                  : page === "search"
                    ? "Suche"
                    : page === "templates"
                      ? "Vorlagen"
                      : page === "team"
                        ? "Team"
                        : page === "profile"
                          ? "Mein Konto"
                          : "Administration"}
            </span>
          </span>
        </header>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {page === "boards" ? (
          team ? (
            <BoardLibrary
              key={team}
              teamId={team}
              canEdit={canEdit}
              view={libraryViews[team] || defaultLibraryView}
              onViewChange={(view) =>
                setLibraryViews((previous) => ({ ...previous, [team]: view }))
              }
              onOpen={open}
              onCreate={(project) => {
                setBoardProject(project || "");
                setModal("board");
              }}
              onTemplates={() => setPage("templates")}
              onBoardsChange={setBoards}
              onProjectsChange={setProjects}
            />
          ) : (
            <section className="welcome">
              <div>
                <h1>Ein Team für eure Ideen.</h1>
                <p>
                  Lege zuerst ein Team an oder lass dich in ein bestehendes Team
                  einladen.
                </p>
                <button onClick={() => setModal("team")}>Neues Team</button>
              </div>
            </section>
          )
        ) : page === "search" ? (
          <PageSuspense>
            <SearchPage
              teamId={team}
              teamName={current?.name}
              onOpen={(id, objectId) => open(id, !objectId, objectId)}
            />
          </PageSuspense>
        ) : page === "templates" ? (
          team ? (
            <PageSuspense>
              <Templates
                key={team}
                teamId={team}
                canEdit={canEdit}
                boards={boards}
                onOpen={(id) => open(id, true)}
              />
            </PageSuspense>
          ) : (
            <p>Lege zuerst ein Team an, um mit Vorlagen zu arbeiten.</p>
          )
        ) : page === "profile" ? (
          <PageSuspense>
            <AccountProfile
              onChanged={boot}
              onPasswordChanged={() => {
                setSessionMessage(
                  "Passwort geändert. Bitte mit dem neuen Passwort anmelden.",
                );
                setUser(null);
                setTeam("");
                setPage("boards");
                setError("");
              }}
            />
          </PageSuspense>
        ) : inAdmin ? (
          <PageSuspense>
            <div
              hidden={adminSection !== "appearance" && adminSection !== "smtp"}
            >
              <AdminSettings
                email={user.email}
                onGuardChange={setSettingsGuard}
                section={adminSection === "smtp" ? "smtp" : "appearance"}
              />
            </div>
            {adminSection === "outbox" && <MailOutbox />}
            {adminSection === "offsite" && <OffsiteBackup />}
            {adminSection === "auth" && <SsoSettings />}
            {adminSection === "system" && <SystemStatus />}
            {adminSection === "guests" && (
              <AdminGuestLinks onGuardChange={setAccountGuard} />
            )}
            {adminSection === "audit" && (
              <section className="admin-settings">
                <AuditLog />
              </section>
            )}
            {adminSection === "users" && (
              <UserManagement
                onDraftChange={setAccountGuard}
                currentId={user.id}
                refreshKey={modal}
                onCreate={() => setModal("user")}
                onSessionChange={async () => {
                  await boot();
                }}
              />
            )}
          </PageSuspense>
        ) : (
          <PageSuspense>
            <TeamMembers
              key={team}
              teamId={team}
              currentId={user.id}
              onRoleChange={(role) =>
                setTeams((ts) =>
                  ts.map((t) => (t.id === team ? { ...t, role } : t)),
                )
              }
              onExit={async () => {
                await boot();
                setPage("boards");
              }}
            />
          </PageSuspense>
        )}
        <footer>WiBo · Ideen verbinden. Gemeinsam gestalten. · <a href="/wibo-source.tar.gz" download>Quellcode (AGPL)</a></footer>
      </main>
      {modal && (
        <CreateResourceDialog
          key={modal}
          kind={modal as ResourceKind}
          projects={projects}
          initialProject={modal === "board" ? boardProject : ""}
          onDraftChange={setCreationGuard}
          onClose={() => {
            setModal("");
            void boot();
          }}
          onCreate={async (data) => {
            const options = { signal: AbortSignal.timeout(20000) };
            if (modal === "board") {
              const board = await api(
                "/teams/" + team + "/boards",
                "POST",
                data,
                options,
              );
              setModal("");
              open(board.id);
            } else if (modal === "team") {
              const created = await api("/teams", "POST", data, options);
              await boot();
              chooseTeam(created.id);
              setPage("boards");
              setModal("");
            } else {
              await api("/users", "POST", data, options);
              setModal("");
            }
          }}
        />
      )}
      {leaving && (
        <Dialog
          title={
            page === "admin"
              ? "Administration verlassen?"
              : "Bereich verlassen?"
          }
          busy={adminBusy}
          onClose={() => setLeaving(null)}
        >
          <p>
            {adminBusy
              ? "Ein Vorgang läuft noch. Bitte warte, bis er abgeschlossen ist."
              : adminDirty
                ? `Ungespeicherte Änderungen (${[settingsGuard.appearance && "Gestaltung", settingsGuard.smtp && "Mailversand", accountGuard.dirty && "Konto", creationGuard.dirty && "Neuanlage"].filter(Boolean).join(" und ")}) gehen dabei verloren.`
                : "Der Vorgang ist abgeschlossen. Du kannst jetzt weitergehen."}
          </p>
          <div className="settings-actions">
            <button disabled={adminBusy} onClick={() => setLeaving(null)}>
              Hier bleiben
            </button>
            <button
              disabled={adminBusy}
              onClick={() => {
                const next = leaving.proceed;
                setLeaving(null);
                setModal("");
                next();
              }}
            >
              {adminDirty ? "Verwerfen und weiter" : "Weiter"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <AppearanceProvider>
    <App />
  </AppearanceProvider>,
);
