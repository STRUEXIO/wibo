import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Plus, Pencil, UserRound, LockKeyhole } from "lucide-react";
import { api } from "./api";
import { PasskeySettings } from "./PasskeySettings";
import { ApiTokens } from "./ApiTokens";
import { AccountEdit } from "./AccountEdit";
import {
  accountResults,
  type Account,
  type AccountDraftGuard,
} from "./account-management";
export type { Account } from "./account-management";

export function UserManagement({
  currentId,
  refreshKey,
  onCreate,
  onSessionChange,
  onDraftChange,
}: {
  currentId: string;
  refreshKey: string;
  onCreate: () => void;
  onSessionChange: () => Promise<void>;
  onDraftChange: (guard: AccountDraftGuard) => void;
}) {
  const [users, setUsers] = useState<Account[]>([]),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("active"),
    [role, setRole] = useState("all"),
    [sort, setSort] = useState("name"),
    [limit, setLimit] = useState(20),
    [editing, setEditing] = useState<Account>(),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const alive = useRef(true),
    pending = useRef(false),
    epoch = useRef(0);
  async function refresh() {
    const ticket = ++epoch.current;
    try {
      const rows = await api<Account[]>("/users", "GET", undefined, {
        signal: AbortSignal.timeout(20000),
      });
      if (alive.current && ticket === epoch.current) setUsers(rows);
      return rows;
    } catch (e) {
      if (
        alive.current &&
        ticket === epoch.current &&
        [401, 403].includes((e as { status: number }).status)
      ) {
        setUsers([]);
        setEditing(undefined);
        setError((e as Error).message);
      }
      if ((e as Error).name === "TimeoutError")
        throw new Error(
          uiText("Konten konnten nicht rechtzeitig geladen werden. Bitte erneut aktualisieren."),
        );
      throw e;
    }
  }
  useEffect(() => {
    alive.current = true;
    setLoading(true);
    setError("");
    let disposed = false;
    void refresh()
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      alive.current = false;
      disposed = true;
      epoch.current++;
    };
  }, [refreshKey]);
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
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => setLimit(20), [query, filter, role, sort]);
  const filtered = accountResults(users, query, filter, role, sort);
  const visible = filtered.slice(0, limit);
  return (
    <section className="management account-management">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{uiText("ZUSAMMENARBEIT ORGANISIEREN")}</span>
          <h1>{uiText("Benutzerverwaltung.")}</h1>
        </div>
        <button className="primary" onClick={onCreate}>
          <Plus size={18} /> {uiText("Konto anlegen")}
        </button>
      </div>
      <p>
        {uiText("Konten verwalten, Zugriff pausieren und später wieder freigeben. Teammitgliedschaften und Boardinhalte bleiben erhalten.")}
      </p>
      <div className="account-filters">
        <label>
          {uiText("Konten suchen")}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={uiText("Name oder E-Mail …")}
          />
        </label>
        <label>
          Status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">{uiText("Aktive Konten")}</option>
            <option value="disabled">{uiText("Deaktivierte Konten")}</option>
            <option value="all">{uiText("Alle Konten")}</option>
          </select>
        </label>
        <label>
          {uiText("Instanzrolle")}
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">{uiText("Alle Rollen")}</option>
            <option value="admin">Administration</option>
            <option value="member">{uiText("Mitglied")}</option>
          </select>
        </label>
        <label>
          {uiText("Sortierung")}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Name A–Z</option>
            <option value="email">{uiText("E-Mail A–Z")}</option>
          </select>
        </label>
        {(query ||
          filter !== "active" ||
          role !== "all" ||
          sort !== "name") && (
          <button
            onClick={() => {
              setQuery("");
              setFilter("active");
              setRole("all");
              setSort("name");
            }}
          >
            {uiText("Filter zurücksetzen")}
          </button>
        )}
        <button
          disabled={busy || loading}
          onClick={() =>
            void act(async () => {
              await refresh();
              setNotice(uiText("Konten aktualisiert."));
            })
          }
        >
          {uiText("Aktualisieren")}
        </button>
      </div>
      {!editing && error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="library-notice">
          {notice}
        </p>
      )}
      <p role="status">
        {loading
          ? uiText("Konten werden geladen …")
          : uiText("{0} von {1} Treffern · {2} Konten insgesamt", visible.length, filtered.length, users.length)}
      </p>
      <div className="account-list">
        {visible.map((u) => (
          <article className="account-row" key={u.id}>
            <span className="avatar">{u.name.slice(0, 1).toUpperCase()}</span>
            <div className="account-identity">
              <strong>
                {u.name}
                {u.id === currentId ? " (du)" : ""}
              </strong>
              <small>{u.email}</small>
            </div>
            <div className="account-badges">
              <span className="role">
                {u.admin ? "Administration" : uiText("Mitglied")}
              </span>
              {u.disabled && (
                <span className="role account-disabled">{uiText("Deaktiviert")}</span>
              )}
            </div>
            <button
              aria-label={uiText("Konto bearbeiten: {0}", u.name)}
              onClick={() => {
                setError("");
                setEditing(u);
              }}
            >
              <Pencil size={16} /> {uiText("Bearbeiten")}
            </button>
          </article>
        ))}
      </div>
      {visible.length < filtered.length && (
        <button
          className="account-more"
          onClick={() => setLimit((n) => n + 20)}
        >
          {uiText("Weitere Konten anzeigen (")}{filtered.length - visible.length})
        </button>
      )}
      {!loading && !error && !filtered.length && (
        <p>{uiText("Keine passenden Konten. Suche oder Filter ändern.")}</p>
      )}
      <small>
        {uiText("Administration erlaubt die Kontoverwaltung, aber keinen automatischen Zugriff auf fremde Teams. Anonyme Gastlinks gelten unabhängig von Konten.")}
      </small>
      {editing && (
        <AccountEdit
          key={editing.id}
          initial={editing}
          currentId={currentId}
          onDraftChange={onDraftChange}
          onClose={() => setEditing(undefined)}
          onRefresh={async () =>
            (await refresh()).find((u) => u.id === editing.id)
          }
          onSave={async (input) => {
            const result = await api<{ user: Account; sessionsEnded: boolean }>(
              "/users/" + editing.id,
              "PUT",
              input,
              { signal: AbortSignal.timeout(20000) },
            );
            if (!alive.current) return;
            setUsers((rows) =>
              rows.map((row) =>
                row.id === result.user.id ? result.user : row,
              ),
            );
            setEditing(undefined);
            setNotice(
              result.sessionsEnded
                ? uiText("Konto gespeichert. Bestehende Sitzungen wurden beendet.")
                : uiText("Konto gespeichert."),
            );
            if (editing.id === currentId)
              void onSessionChange().catch((e) => {
                if (alive.current) setError(e.message);
              });
          }}
        />
      )}
    </section>
  );
}

export function AccountProfile({
  onChanged,
  onPasswordChanged,
}: {
  onChanged: () => Promise<void>;
  onPasswordChanged: () => void;
}) {
  const [account, setAccount] = useState<Account>(),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [conflict, setConflict] = useState(false);
  const pending = useRef(false),
    alive = useRef(true);
  async function load() {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError("");
    try {
      const next = await api<Account>("/account", "GET", undefined, {
        signal: AbortSignal.timeout(20000),
      });
      if (alive.current) setAccount(next);
    } catch (e) {
      if (alive.current)
        setError(
          (e as Error).name === "TimeoutError"
            ? uiText("Das Laden dauert zu lange. Bitte erneut versuchen.")
            : (e as Error).message,
        );
    } finally {
      pending.current = false;
      if (alive.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, []);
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
        if ((e as { conflictId?: string }).conflictId) setConflict(true);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="account-profile">
      <span className="eyebrow">{uiText("DEIN KONTO")}</span>
      <h1>{uiText("Profil und Sicherheit.")}</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="library-notice">
          {notice}
        </p>
      )}
      {!account ? (
        loading ? (
          <p role="status">{uiText("Konto wird geladen …")}</p>
        ) : (
          <button onClick={() => void load()}>{uiText("Konto erneut laden")}</button>
        )
      ) : (
        <div className="account-panels">
          <section className="account-card">
            <h2>
              <UserRound size={21} /> {uiText("Dein Profil")}
            </h2>
            <p>{account.email}</p>
            <small>
              {account.admin ? "Administration" : uiText("Mitglied")} {uiText("· Die Anmelde-E-Mail verwaltet eure Administration.")}
            </small>
            {conflict && (
              <div className="library-conflict">
                <p>
                  {uiText("Neuladen ersetzt deinen Namensentwurf durch den aktuellen Stand.")}
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      setAccount(await api<Account>("/account"));
                      setConflict(false);
                    })
                  }
                >
                  {uiText("Aktuellen Stand laden")}
                </button>
              </div>
            )}
            <form
              key={account.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const name = new FormData(e.currentTarget).get("name");
                void act(async () => {
                  const saved = await api<Account>("/account", "PUT", {
                    name,
                    revision: account.revision,
                  });
                  setAccount(saved);
                  setNotice(uiText("Dein Name wurde gespeichert."));
                  await onChanged();
                });
              }}
            >
              <label>
                {uiText("Anzeigename")}
                <input
                  name="name"
                  defaultValue={account.name}
                  required
                  maxLength={120}
                  autoComplete="name"
                  disabled={busy}
                />
              </label>
              <button className="primary" disabled={busy || conflict}>
                {uiText("Profil speichern")}
              </button>
            </form>
          </section>
          <section className="account-card">
            <h2>
              <LockKeyhole size={21} /> {uiText("Passwort ändern")}
            </h2>
            <p>
              {uiText("Nach dem Wechsel werden alle deine Sitzungen beendet, auch diese. Melde dich anschließend mit dem neuen Passwort an.")}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  data = new FormData(form);
                void act(async () => {
                  if (data.get("newPassword") !== data.get("confirmPassword"))
                    throw new Error(
                      uiText("Die neuen Passwörter stimmen nicht überein."),
                    );
                  await api("/account/password", "POST", {
                    currentPassword: data.get("currentPassword"),
                    newPassword: data.get("newPassword"),
                  });
                  form.reset();
                  onPasswordChanged();
                });
              }}
            >
              <label>
                {uiText("Aktuelles Passwort")}
                <input
                  name="currentPassword"
                  type="password"
                  required
                  maxLength={128}
                  autoComplete="current-password"
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Neues Passwort")}
                <input
                  name="newPassword"
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Neues Passwort wiederholen")}
                <input
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  disabled={busy}
                />
              </label>
              <small>
                {uiText("12 bis 128 Zeichen. Das aktuelle Passwort ist zur Bestätigung erforderlich.")}
              </small>
              <button className="primary" disabled={busy}>
                {uiText("Passwort ändern und abmelden")}
              </button>
            </form>
          </section>
          <PasskeySettings />
          <ApiTokens />
        </div>
      )}
    </section>
  );
}
