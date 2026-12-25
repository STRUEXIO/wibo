import { uiText } from "../shared/i18n.mjs";
import { TeamWebhooks } from "./TeamWebhooks";
import { useEffect, useRef, useState } from "react";
import { Plus, Pencil, LogOut } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { visiblePolling } from "./visible-polling";
import {
  teamMemberResults,
  type TeamRole as Role,
  type TeamMember as Member,
} from "./team-directory";
const roles: Record<Role, string> = {
  get owner() { return uiText("Besitzer"); },
  get editor() { return uiText("Bearbeiten"); },
  get commenter() { return uiText("Kommentieren"); },
  get viewer() { return uiText("Ansehen"); },
};
const descriptions: Record<Role, string> = {
  get commenter() { return uiText("Sieht Teamboards und Dateien, schreibt Kommentare und bearbeitet eigene Beiträge. Keine Inhaltsänderungen oder Workshopsteuerung; Boardausnahmen können diese Vorgabe ersetzen."); },
  get owner() { return uiText("Verwaltet Mitglieder, Rollen, Gastlinks und gespeicherte Stände und bearbeitet alle Teamboards."); },
  get editor() { return uiText("Bearbeitet Teamboards und Dateien und steuert Workshops, soweit keine Boardausnahme gilt. Verwaltet keine Mitgliedschaften oder Gastlinks."); },
  get viewer() { return uiText("Sieht Teamboards, Dateien und gespeicherte Stände, soweit keine Boardausnahme gilt. Kann keine Boardinhalte ändern."); },
};
export function TeamMembers({
  teamId,
  currentId,
  onRoleChange,
  onExit,
}: {
  teamId: string;
  currentId: string;
  onRoleChange: (role: Role) => void;
  onExit: () => Promise<void>;
}) {
  const [members, setMembers] = useState<Member[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [status, setStatus] = useState("all"),
    [limit, setLimit] = useState(20),
    [editing, setEditing] = useState<Member>(),
    [selectedRole, setSelectedRole] = useState<Role>("viewer"),
    [mode, setMode] = useState<"role" | "remove">("role"),
    [confirm, setConfirm] = useState(false),
    [conflict, setConflict] = useState(false),
    [adding, setAdding] = useState(false);
  const alive = useRef(true),
    pending = useRef(false),
    epoch = useRef(0),
    opener = useRef<HTMLButtonElement | null>(null);
  const base = `/teams/${teamId}/members`,
    own = members.find((m) => m.id === currentId),
    owner = own?.role === "owner";
  async function refresh() {
    const ticket = ++epoch.current;
    try {
      const rows = await api<Member[]>(base, "GET", undefined, {
        signal: AbortSignal.timeout(20000),
      });
      if (alive.current && ticket === epoch.current) {
        setMembers(rows);
        const me = rows.find((m) => m.id === currentId);
        if (me) onRoleChange(me.role);
      }
      return rows;
    } catch (e) {
      if (
        alive.current &&
        ticket === epoch.current &&
        [401, 403].includes((e as { status: number }).status)
      ) {
        setMembers([]);
        setEditing(undefined);
        setAdding(false);
        await onExit();
      }
      if ((e as Error).name === "TimeoutError")
        throw new Error(
          uiText("Mitglieder konnten nicht rechtzeitig geladen werden. Bitte erneut aktualisieren."),
        );
      throw e;
    }
  }
  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    alive.current = true;
    let disposed = false;
    const load = async () => {
      if (pending.current) return;
      await refresh()
        .catch((e) => {
          if (!disposed) setError(e.message);
        })
        .finally(() => {
          if (!disposed) setLoading(false);
        });
    };
    const stopPolling = visiblePolling(load, 20000);
    return () => {
      disposed = true;
      alive.current = false;
      epoch.current++;
      stopPolling();
    };
  }, [teamId]);
  async function act(fn: () => Promise<unknown>) {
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
        if ((e as { status: number }).status === 409) setConflict(true);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function close() {
    setEditing(undefined);
    setAdding(false);
    setConfirm(false);
    setError("");
    setConflict(false);
    requestAnimationFrame(() => opener.current?.focus());
  }
  const latest = editing && members.find((m) => m.id === editing.id),
    stale =
      conflict ||
      (!!editing && (!latest || latest.revision !== editing.revision)),
    lastOwner =
      editing?.role === "owner" &&
      members.filter(
        (m) => m.role === "owner" && !m.disabled && m.id !== editing.id,
      ).length === 0;
  useEffect(() => setLimit(20), [query, filter, status]);
  const filtered = teamMemberResults(members, query, filter, status);
  const visible = filtered.slice(0, limit);
  return (
    <section className="management team-management">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{uiText("ZUSAMMENARBEIT ORGANISIEREN")}</span>
          <h1>{uiText("Euer Team.")}</h1>
        </div>
        {owner && (
          <button
            className="primary"
            disabled={busy}
            onClick={(e) => {
              opener.current = e.currentTarget;
              setAdding(true);
              setError("");
              setConflict(false);
            }}
          >
            <Plus size={18} /> {uiText("Mitglied hinzufügen")}
          </button>
        )}
      </div>
      <p>
        {uiText("Teamrollen sind die Vorgabe für die Boards dieses Teams. Besitzer können unter „Einladen → Teamrechte“ je Board abweichende Rechte festlegen.")}
      </p>
      <div className="account-filters">
        <label>
          {uiText("Mitglieder suchen")}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={uiText("Name oder E-Mail")}
          />
        </label>
        <label>
          {uiText("Teamrolle")}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{uiText("Alle Mitglieder")}</option>
            {Object.entries(roles).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {uiText("Kontostatus")}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">{uiText("Alle Konten")}</option>
            <option value="active">{uiText("Aktive Konten")}</option>
            <option value="disabled">{uiText("Deaktivierte Konten")}</option>
          </select>
        </label>
        {(query || filter !== "all" || status !== "all") && (
          <button
            onClick={() => {
              setQuery("");
              setFilter("all");
              setStatus("all");
            }}
          >
            {uiText("Filter zurücksetzen")}
          </button>
        )}
        <button disabled={busy || loading} onClick={() => void act(refresh)}>
          {uiText("Aktualisieren")}
        </button>
      </div>
      {!editing && !adding && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="library-notice" role="status">
          {notice}
        </p>
      )}
      <p role="status">
        {loading
          ? uiText("Mitglieder werden geladen …")
          : uiText("{0} von {1} Treffern · {2} Mitglieder insgesamt", visible.length, filtered.length, members.length)}
      </p>
      <div className="member-list">
        {visible.map((m) => (
          <div className="member-row" key={m.id}>
            <span className="avatar">{m.name.slice(0, 1)}</span>
            <div className="member-identity">
              <strong>
                {m.name}
                {m.id === currentId ? uiText(" · Du") : ""}
              </strong>
              <small>{m.email}</small>
              {m.disabled && <small>{uiText("Kontozugriff deaktiviert")}</small>}
            </div>
            <span className="role">{roles[m.role]}</span>
            <div className="team-member-actions">
              {owner && (
                <button
                  aria-label={uiText("Rolle ändern: {0}", m.name)}
                  disabled={busy}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEditing(m);
                    setSelectedRole(m.role);
                    setMode("role");
                    setConfirm(false);
                    setConflict(false);
                    setError("");
                  }}
                >
                  <Pencil size={15} /> {uiText("Rolle ändern")}
                </button>
              )}
              {(owner || m.id === currentId) && (
                <button
                  aria-label={
                    m.id === currentId
                      ? uiText("Team verlassen")
                      : uiText("Mitglied entfernen: {0}", m.name)
                  }
                  disabled={busy}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEditing(m);
                    setMode("remove");
                    setConflict(false);
                    setError("");
                  }}
                >
                  {m.id === currentId ? (
                    <>
                      <LogOut size={15} /> {uiText("Team verlassen")}
                    </>
                  ) : (
                    uiText("Entfernen")
                  )}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {visible.length < filtered.length && (
        <button
          className="account-more"
          onClick={() => setLimit((n) => n + 20)}
        >
          {uiText("Weitere Mitglieder anzeigen (")}{filtered.length - visible.length})
        </button>
      )}
      {!loading && !error && !filtered.length && (
        <p>{uiText("Keine passenden Mitglieder. Suche oder Filter ändern.")}</p>
      )}
      <div className="team-role-guide">
        {Object.entries(roles).map(([r, label]) => (
          <div key={r}>
            <strong>{label}</strong>
            <p>{descriptions[r as Role]}</p>
          </div>
        ))}
      </div>
      <small>
        {uiText("Die Liste wird im sichtbaren Tab alle 20 Sekunden und beim Zurückkehren aktualisiert. Ein Team benötigt mindestens einen aktiven Besitzer.")}
      </small>
      {adding && (
        <Dialog title={uiText("Mitglied hinzufügen")} busy={busy} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = Object.fromEntries(new FormData(e.currentTarget));
              void act(async () => {
                await api(base, "POST", values);
                setAdding(false);
                setNotice(uiText("Mitglied hinzugefügt."));
                await refresh();
              });
            }}
          >
            <p>
              {uiText("Das Konto muss bereits aktiv in der Benutzerverwaltung vorhanden sein.")}
            </p>
            <label>
              {uiText("E-Mail des Mitglieds")}
              <input
                name="email"
                type="email"
                maxLength={254}
                required
                disabled={busy}
              />
            </label>
            <label>
              {uiText("Teamrolle")}
              <select name="role" defaultValue="viewer" disabled={busy}>
                <option value="viewer">{uiText("Ansehen")}</option>
                <option value="commenter">{uiText("Kommentieren")}</option>
                <option value="editor">{uiText("Bearbeiten")}</option>
              </select>
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button type="button" disabled={busy} onClick={close}>
                {uiText("Abbrechen")}
              </button>
              <button className="primary" disabled={busy}>
                {uiText("Hinzufügen")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {editing && (
        <Dialog
          title={
            mode === "remove"
              ? editing.id === currentId
                ? uiText("Team verlassen?")
                : uiText("Mitglied entfernen?")
              : uiText("Teamrolle ändern")
          }
          busy={busy}
          onClose={close}
        >
          <p>
            <strong>{editing.name}</strong>
            <br />
            {editing.email}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {stale && (
            <div className="error" role="alert">
              <p>
                {uiText("Die Mitgliedschaft wurde geändert. Dein Entwurf wurde nicht übernommen.")}
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const rows = await refresh(),
                      m = rows.find((r) => r.id === editing.id);
                    if (!m) {
                      close();
                      setNotice(uiText("Diese Mitgliedschaft besteht nicht mehr."));
                      return;
                    }
                    setEditing(m);
                    setSelectedRole(m.role);
                    setConfirm(false);
                    setConflict(false);
                  })
                }
              >
                {uiText("Aktuellen Stand laden")}
              </button>
            </div>
          )}
          {mode === "role" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!confirm) {
                  setConfirm(true);
                  return;
                }
                void act(async () => {
                  await api(`${base}/${editing.id}`, "PUT", {
                    role: selectedRole,
                    revision: editing.revision,
                  });
                  setEditing(undefined);
                  setConfirm(false);
                  setNotice(
                    uiText("Teamrolle aktualisiert. Offene Boardverbindungen übernehmen die neuen Rechte."),
                  );
                  await refresh();
                });
              }}
            >
              <label>
                {uiText("Neue Teamrolle")}
                <select
                  value={selectedRole}
                  disabled={busy || confirm || stale || !owner}
                  onChange={(e) => setSelectedRole(e.target.value as Role)}
                >
                  {Object.entries(roles).map(([value, label]) => (
                    <option
                      key={value}
                      value={value}
                      disabled={value === "owner" && editing.disabled}
                    >
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <p>{descriptions[selectedRole]}</p>
              {lastOwner && (
                <p>
                  {uiText("Du kannst die letzte aktive Besitzerrolle erst abgeben, wenn ein weiteres aktives Mitglied Besitzer ist.")}
                </p>
              )}
              {confirm && (
                <div className="team-change-summary">
                  <strong>
                    {roles[editing.role]} → {roles[selectedRole]}
                  </strong>
                  <p>
                    {selectedRole === "owner"
                      ? uiText("Dieses Mitglied darf danach auch Rollen und Gastzugänge des gesamten Teams verwalten.")
                      : editing.id === currentId
                        ? uiText("Du gibst damit deine bisherigen Teamrechte ab. Ein anderer Besitzer kann deine Rolle später wieder ändern.")
                        : uiText("Die Änderung gilt für alle Boards dieses Teams, auch für bereits geöffnete Boards.")}
                  </p>
                </div>
              )}
              <div className="actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={confirm ? () => setConfirm(false) : close}
                >
                  {confirm ? uiText("Zurück") : uiText("Abbrechen")}
                </button>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    stale ||
                    !owner ||
                    selectedRole === editing.role ||
                    (!!lastOwner && selectedRole !== "owner")
                  }
                >
                  {confirm ? uiText("Rolle bestätigen") : uiText("Änderung prüfen")}
                </button>
              </div>
            </form>
          ) : (
            <>
              <p>
                {editing.id === currentId
                  ? uiText("Du verlierst deinen Mitgliedszugriff auf alle Boards dieses Teams. Ein Besitzer kann dich später wieder hinzufügen.")
                  : uiText("Dieses Mitglied verliert seinen Mitgliedszugriff auf alle Boards dieses Teams. Das Konto und seine Beiträge bleiben bestehen.")}
              </p>
              <p>
                {uiText("Separat erhaltene Gastlinks bleiben gültig und müssen bei Bedarf am jeweiligen Board widerrufen werden.")}
              </p>
              {lastOwner && (
                <p className="error">
                  {uiText("Mindestens ein aktiver Besitzer muss bleiben. Bitte zuerst ein weiteres aktives Mitglied zum Besitzer ernennen.")}
                </p>
              )}
              <div className="actions">
                <button disabled={busy} onClick={close}>
                  {uiText("Abbrechen")}
                </button>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    stale ||
                    !!lastOwner ||
                    (!owner && editing.id !== currentId)
                  }
                  onClick={() =>
                    void act(async () => {
                      await api(`${base}/${editing.id}`, "DELETE", {
                        revision: editing.revision,
                      });
                      setEditing(undefined);
                      if (editing.id === currentId) await onExit();
                      else {
                        setNotice(uiText("Mitgliedschaft entfernt."));
                        await refresh();
                      }
                    })
                  }
                >
                  {editing.id === currentId
                    ? uiText("Team verlassen")
                    : uiText("Mitglied entfernen")}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
      {owner && <TeamWebhooks teamId={teamId} />}
    </section>
  );
}
