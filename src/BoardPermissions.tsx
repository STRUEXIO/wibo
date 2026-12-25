import { useEffect, useRef, useState } from "react";
import { Pencil, RotateCw } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { visiblePolling } from "./visible-polling";
import {
  roleNames,
  boardCapabilities,
  capabilityLabels,
  type BoardCapabilities,
  type AccessRole,
} from "../shared/permissions.mjs";

type Override = "viewer" | "commenter" | "editor" | "none";
type Member = {
  id: string;
  name: string;
  email: string;
  disabled: boolean;
  team_role: AccessRole;
  override_role: Override | null;
  effective_role: AccessRole | null;
  revision: string | null;
  member_revision: string;
  custom_capabilities: BoardCapabilities | null;
  capabilities: BoardCapabilities;
};
const descriptions: Record<Override | "inherit", string> = {
  inherit:
    "Die Teamrolle gilt auch hier. Künftige Teamrollenänderungen werden übernommen.",
  none: "Dieses Board, seine Dateien, Kommentare und gespeicherten Stände sind für dieses Teammitglied nicht zugänglich.",
  viewer:
    "Board, Dateien und Kommentare lesen. Keine Kommentare schreiben oder Inhalte verändern.",
  commenter:
    "Zusätzlich kommentieren, antworten und eigene Beiträge bearbeiten. Keine Inhalte verändern oder Diskussionen abschließen.",
  editor:
    "Inhalte und Dateien bearbeiten, kommentieren und Workshops steuern. Keine Mitglieder oder Gastlinks verwalten.",
};
export function BoardPermissions({ boardId }: { boardId: string }) {
  const [members, setMembers] = useState<Member[]>([]),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [onlyExceptions, setOnlyExceptions] = useState(false),
    [limit, setLimit] = useState(20),
    [editing, setEditing] = useState<Member>(),
    [choice, setChoice] = useState<Override | "inherit">("inherit"),
    [custom, setCustom] = useState(false),
    [draftRights, setDraftRights] = useState<BoardCapabilities>(
      boardCapabilities("viewer"),
    ),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const alive = useRef(true),
    pending = useRef(false),
    epoch = useRef(0),
    search = useRef<HTMLInputElement>(null),
    opener = useRef<HTMLButtonElement | null>(null);
  const base = `/boards/${boardId}/permissions`;
  async function refresh() {
    const ticket = ++epoch.current;
    const next = await api<Member[]>(base, "GET", undefined, {
      signal: AbortSignal.timeout(20000),
    });
    if (alive.current && ticket === epoch.current) {
      setMembers(next);
      setLoading(false);
    }
    return next;
  }
  useEffect(() => {
    alive.current = true;
    const stop = visiblePolling(async () => {
      if (pending.current) return;
      try {
        await refresh();
      } catch (e) {
        if (alive.current) {
          setError((e as Error).message);
          setLoading(false);
        }
      }
    }, 15000);
    return () => {
      alive.current = false;
      epoch.current++;
      stop();
    };
  }, [boardId]);
  useEffect(() => setLimit(20), [query, onlyExceptions]);
  const current = members.find((m) => m.id === editing?.id);
  const keys = Object.keys(capabilityLabels) as (keyof BoardCapabilities)[];
  const unchanged =
    editing &&
    choice === (editing.override_role ?? "inherit") &&
    custom === !!editing.custom_capabilities &&
    (!custom ||
      keys.every((key) => draftRights[key] === editing.capabilities[key]));
  const stale =
    !!editing &&
    (!current ||
      current.revision !== editing.revision ||
      current.member_revision !== editing.member_revision);
  const words = query
    .trim()
    .toLocaleLowerCase("de-DE")
    .split(/\s+/)
    .filter(Boolean);
  const results = members.filter(
    (m) =>
      (!onlyExceptions || m.override_role !== null) &&
      words.every((w) =>
        `${m.name} ${m.email}`.toLocaleLowerCase("de-DE").includes(w),
      ),
  );
  function close() {
    setEditing(undefined);
    setConfirm(false);
    setError("");
    requestAnimationFrame(() =>
      (opener.current?.isConnected ? opener.current : search.current)?.focus(),
    );
  }
  async function save() {
    if (!editing || stale || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        base + "/" + editing.id,
        "PUT",
        {
          role: choice === "inherit" ? null : choice,
          revision: editing.revision,
          memberRevision: editing.member_revision,
          capabilities: custom ? draftRights : null,
        },
        { signal: AbortSignal.timeout(20000) },
      );
      if (!alive.current) return;
      setEditing(undefined);
      setConfirm(false);
      setNotice(`Boardrechte für ${editing.name} gespeichert.`);
      await refresh();
      search.current?.focus();
    } catch (e) {
      if (alive.current) {
        setError(
          (e as Error).name === "TimeoutError"
            ? "Bestätigung fehlt. Bitte den aktuellen Stand laden, bevor du erneut speicherst."
            : (e as Error).message,
        );
        // Do not replace the draft; refreshed revisions expose concurrent writes.
        await refresh().catch(() => {});
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className="board-permissions" onKeyDown={(e) => e.stopPropagation()}>
      <p>
        Teamrollen gelten als Vorgabe. Hier legst du Ausnahmen nur für dieses
        Board fest.
      </p>
      <small>
        Besitzer behalten den vollständigen Zugriff. Ausnahmen bleiben bei
        Teamrollenänderungen bestehen; „Teamvorgabe“ hebt sie auf. Gastlinks
        sind separate Zugänge.
      </small>
      <label>
        Teammitglieder suchen
        <input
          ref={search}
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name oder E-Mail"
        />
      </label>
      <div className="guest-list-toolbar">
        <button
          aria-pressed={onlyExceptions}
          onClick={() => setOnlyExceptions(!onlyExceptions)}
        >
          Nur Boardausnahmen
        </button>
        <button
          title="Boardrechte aktualisieren"
          aria-label="Boardrechte aktualisieren"
          disabled={busy || loading}
          onClick={() => void refresh().catch((e) => setError(e.message))}
        >
          <RotateCw size={18} />
        </button>
      </div>
      {error && !editing && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <p role="status">
        {loading
          ? "Boardrechte werden geladen …"
          : `${Math.min(limit, results.length)} / ${results.length} Teammitglieder`}
      </p>
      <div className="guest-link-list">
        {results.slice(0, limit).map((m) => (
          <article key={m.id}>
            <strong>
              {m.name}
              {m.disabled ? " · Konto deaktiviert" : ""}
            </strong>
            <small>{m.email}</small>
            <small>Im Team: {roleNames[m.team_role]}</small>
            <strong>
              Dieses Board:{" "}
              {m.custom_capabilities &&
              m.effective_role &&
              m.team_role !== "owner"
                ? "Individuelle Rechte"
                : roleNames[m.effective_role ?? "none"]}
            </strong>
            {m.custom_capabilities && m.effective_role && (
              <small>
                {keys
                  .filter((key) => m.capabilities[key])
                  .map((key) => capabilityLabels[key])
                  .join(" · ") || "Nur lesen"}
              </small>
            )}
            <small>
              {m.team_role === "owner"
                ? "Besitzerzugriff"
                : m.override_role === null
                  ? "Aus Teamvorgabe"
                  : "Boardausnahme"}
            </small>
            {m.team_role !== "owner" && (
              <div className="guest-link-actions">
                <button
                  disabled={busy}
                  title="Boardrechte ändern"
                  aria-label={`Boardrechte ändern: ${m.name}`}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    setEditing(m);
                    setChoice(m.override_role ?? "inherit");
                    setCustom(!!m.custom_capabilities);
                    setDraftRights(m.capabilities);
                    setConfirm(false);
                    setError("");
                    setNotice("");
                  }}
                >
                  <Pencil size={18} />
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
      {!loading && !results.length && <p>Keine passenden Teammitglieder.</p>}
      {results.length > limit && (
        <button onClick={() => setLimit(limit + 20)}>
          Weitere Teammitglieder anzeigen
        </button>
      )}
      {editing && (
        <Dialog title="Boardrechte ändern" busy={busy} onClose={close}>
          <p>
            <strong>{editing.name}</strong>
            <br />
            {editing.email}
          </p>
          <p>
            Teamvorgabe: {roleNames[editing.team_role]} · Bisher hier:{" "}
            {editing.custom_capabilities
              ? "Individuelle Rechte"
              : roleNames[editing.effective_role ?? "none"]}
          </p>
          <label>
            Zugriff auf dieses Board
            <select
              value={choice}
              disabled={busy || confirm || stale}
              onChange={(e) => {
                const next = e.target.value as Override | "inherit";
                setChoice(next);
                setCustom(false);
                setDraftRights(
                  boardCapabilities(
                    next === "inherit" ? editing.team_role : next,
                  ),
                );
              }}
            >
              <option value="inherit">Teamvorgabe übernehmen</option>
              <option value="none">Kein Zugriff</option>
              <option value="viewer">Ansehen</option>
              <option value="commenter">Kommentieren</option>
              <option value="editor">Bearbeiten</option>
            </select>
          </label>
          <p>
            {custom
              ? "Die folgenden Einzelrechte ersetzen die gewählte Rollenvorgabe für dieses Board."
              : descriptions[choice]}
          </p>
          {choice !== "inherit" && choice !== "none" && (
            <fieldset
              className="capability-options"
              disabled={busy || confirm || stale}
            >
              <legend>Einzelrechte</legend>
              <label>
                <input
                  type="checkbox"
                  checked={custom}
                  onChange={(e) => {
                    setCustom(e.target.checked);
                    setDraftRights(boardCapabilities(choice));
                  }}
                />
                Einzelrechte anpassen
              </label>
              {custom &&
                keys.map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={draftRights[key]}
                      onChange={(e) =>
                        setDraftRights({
                          ...draftRights,
                          [key]: e.target.checked,
                        })
                      }
                    />
                    {capabilityLabels[key]}
                  </label>
                ))}
              <small>
                Dateien verwalten: hochladen, umbenennen, löschen. Workshops
                steuern: Timer, Abstimmungen, Ansicht teilen und Diskussionen
                abschließen. Lesen und Herunterladen bleiben erlaubt.
              </small>
            </fieldset>
          )}
          {confirm && (
            <div className="guest-replacement-summary">
              <strong>
                Neu:{" "}
                {custom
                  ? "Individuelle Rechte"
                  : choice === "inherit"
                    ? `${roleNames[editing.team_role]} (Teamvorgabe)`
                    : roleNames[choice]}
              </strong>
              {custom && (
                <ul>
                  {keys.map((key) => (
                    <li key={key}>
                      {capabilityLabels[key]}:{" "}
                      {draftRights[key] ? "Erlaubt" : "Nicht erlaubt"}
                      {editing.capabilities[key] !== draftRights[key]
                        ? " · geändert"
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
              <p>
                Bestehende Live-Verbindungen dieser Person werden neu verbunden
                und prüfen ihre Rechte erneut. Andere Teamboards behalten ihre
                bisherigen Rechte.
              </p>
            </div>
          )}
          {stale && (
            <p className="error" role="alert">
              Team- oder Boardrechte wurden inzwischen geändert. Dein Entwurf
              wurde nicht gespeichert.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {(stale || error) && (
            <button
              disabled={busy}
              onClick={() =>
                void refresh()
                  .then((rows) => {
                    const m = rows.find((m) => m.id === editing.id);
                    if (!m || m.team_role === "owner") {
                      close();
                      return;
                    }
                    setEditing(m);
                    setChoice(m.override_role ?? "inherit");
                    setCustom(!!m.custom_capabilities);
                    setDraftRights(m.capabilities);
                    setConfirm(false);
                    setError("");
                  })
                  .catch((e) => setError(e.message))
              }
            >
              Aktuellen Stand laden
            </button>
          )}
          <div className="actions">
            <button
              disabled={busy}
              onClick={confirm ? () => setConfirm(false) : close}
            >
              {confirm ? "Zurück" : "Abbrechen"}
            </button>
            <button
              className="primary"
              disabled={busy || stale || !!unchanged}
              onClick={() => (confirm ? void save() : setConfirm(true))}
            >
              {confirm ? "Boardrechte speichern" : "Änderung prüfen"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
