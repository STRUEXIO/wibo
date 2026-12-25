import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownWideNarrow,
  Copy,
  Clock3,
  Link2,
  RefreshCw,
  RotateCw,
  Search,
  ShieldX,
  ShieldCheck,
  Pencil,
  X,
} from "lucide-react";
import { ActionMenu } from "./ActionMenu";
import { BoardPermissions } from "./BoardPermissions";
import {
  findGuestLinks,
  guestRoleName as roleName,
  type GuestLink as Invite,
  type GuestStatus,
  type GuestRole,
  type GuestSort,
} from "./guest-library";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import { Dialog } from "./Dialog";
import { GuestDuration } from "./GuestDuration";
import { GuestExpiryDialog } from "./GuestExpiryDialog";
import { GuestAccessDialog } from "./GuestAccessDialog";
import { GuestNameDialog } from "./GuestNameDialog";
import { GuestCleanupDialog } from "./GuestCleanupDialog";
import { guestDurationLabel } from "../shared/invite-duration.mjs";
import {
  guestStatusLabels,
  guestExpiryWindows,
  matchesGuestStatus,
  guestExpiryStatus,
} from "../shared/invite-status.mjs";
type Issued = Invite & { token: string };
const date = (value: number) => new Date(value).toLocaleString(uiLocale());
export function GuestLinks({
  boardId,
  reloadToken,
}: {
  boardId: string;
  reloadToken: number;
}) {
  const [rows, setRows] = useState<Invite[]>([]),
    [section, setSection] = useState<"guests" | "members">("guests"),
    [loading, setLoading] = useState(true),
    [acting, setBusy] = useState(false),
    [cleanupBusy, setCleanupBusy] = useState(false),
    [cleanup, setCleanup] = useState(false),
    [batch, setBatch] = useState<Invite[]>([]),
    [cleanupReview, setCleanupReview] = useState(false),
    [creating, setCreating] = useState(false),
    [createHours, setCreateHours] = useState(168),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState<GuestStatus>("active"),
    [query, setQuery] = useState(""),
    [roleFilter, setRoleFilter] = useState<GuestRole>("all"),
    [sort, setSort] = useState<GuestSort>("newest"),
    [limit, setLimit] = useState(20),
    [now, setNow] = useState(Date.now()),
    [issued, setIssued] = useState<Issued>(),
    [editing, setEditing] = useState<Invite>(),
    [expiring, setExpiring] = useState<Invite>(),
    [accessing, setAccessing] = useState<Invite>(),
    [renaming, setRenaming] = useState<Invite>(),
    [mode, setMode] = useState<"replace" | "revoke">("replace"),
    [label, setLabel] = useState(""),
    [role, setRole] = useState<Invite["role"]>("viewer"),
    [hours, setHours] = useState(168),
    [confirm, setConfirm] = useState(false),
    [conflict, setConflict] = useState(false);
  const alive = useRef(true),
    pending = useRef(false),
    epoch = useRef(0),
    opener = useRef<HTMLButtonElement | null>(null),
    linkInput = useRef<HTMLInputElement>(null),
    searchInput = useRef<HTMLInputElement>(null);
  const busy = acting || cleanupBusy;
  const cleanupOpen = useRef(false);
  cleanupOpen.current = cleanup;
  useEffect(() => setLimit(20), [query, filter, roleFilter, sort]);
  useEffect(() => {
    setCleanup(false);
    setBatch([]);
    setCleanupReview(false);
  }, [section, boardId]);
  useEffect(() => {
    setBatch([]);
    setCleanupReview(false);
  }, [query, filter, roleFilter, sort, section]);
  const base = `/boards/${boardId}/invites`;
  async function refresh(background = false) {
    if (!background) {
      setBatch([]);
      setCleanupReview(false);
    }
    const ticket = ++epoch.current;
    try {
      const next = await requestWithDeadline((signal) =>
        api<Invite[]>(base, "GET", undefined, { signal }),
      );
      if (
        alive.current &&
        ticket === epoch.current &&
        !(background && cleanupOpen.current)
      ) {
        setRows(next);
        setNow(Date.now());
        setIssued((current) =>
          current &&
          next.some(
            (i) =>
              i.id === current.id &&
              i.revision === current.revision &&
              i.expires > Date.now(),
          )
            ? current
            : undefined,
        );
      }
      return next;
    } catch (e) {
      if (
        alive.current &&
        ticket === epoch.current &&
        [401, 403].includes((e as { status: number }).status)
      ) {
        setRows([]);
        setIssued(undefined);
        setEditing(undefined);
        setExpiring(undefined);
        setAccessing(undefined);
        setRenaming(undefined);
        setBatch([]);
        setCleanupReview(false);
        setCleanup(false);
      }
      throw e;
    }
  }
  useEffect(() => {
    alive.current = true;
    let disposed = false;
    const load = async () => {
      if (pending.current || cleanupOpen.current) return;
      await refresh(true)
        .catch((e) => {
          if (!disposed) setError(e.message);
        })
        .finally(() => {
          if (!disposed) setLoading(false);
        });
    };
    const stopPolling = visiblePolling(load, 15000);
    return () => {
      disposed = true;
      alive.current = false;
      epoch.current++;
      stopPolling();
    };
  }, [boardId, reloadToken]);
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
    setConfirm(false);
    setConflict(false);
    setError("");
    requestAnimationFrame(() =>
      (opener.current?.isConnected
        ? opener.current
        : searchInput.current
      )?.focus(),
    );
  }
  async function retrieve(invite: Invite) {
    setIssued(undefined);
    const current = await requestWithDeadline((signal) =>
      api<Issued>(
        `${base}/${invite.id}/link?revision=${invite.revision}`,
        "GET",
        undefined,
        { signal },
      ),
    );
    if (!alive.current) return;
    setNow(Date.now());
    setIssued(current);
    try {
      await navigator.clipboard.writeText(
        `${location.origin}/?board=${encodeURIComponent(boardId)}#guest=${encodeURIComponent(current.token)}`,
      );
      if (alive.current)
        setNotice(uiText("Gastlink kopiert. Rechte und Ablauf bleiben unverändert."));
    } catch {
      if (alive.current) {
        setNotice(
          uiText("Gastlink geöffnet. Bitte im Feld markieren und selbst kopieren."),
        );
        requestAnimationFrame(() => {
          linkInput.current?.focus();
          linkInput.current?.select();
        });
      }
    }
  }
  const stale =
      conflict ||
      (!!editing &&
        !rows.some(
          (i) => i.id === editing.id && i.revision === editing.revision,
        )),
    filtered = findGuestLinks(rows, query, filter, roleFilter, sort, now);
  const link = issued
    ? `${location.origin}/?board=${encodeURIComponent(boardId)}#guest=${encodeURIComponent(issued.token)}`
    : "";
  return (
    <div
      className="guest-links"
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <div className="guest-list-toolbar" role="group" aria-label={uiText("Freigabeart")}>
        <button
          aria-pressed={section === "guests"}
          onClick={() => setSection("guests")}
        >
          {uiText("Gastlinks")}
        </button>
        <button
          aria-pressed={section === "members"}
          onClick={() => setSection("members")}
        >
          {uiText("Teamrechte")}
        </button>
      </div>
      {section === "members" ? (
        <BoardPermissions boardId={boardId} />
      ) : (
        <>
          <p>{uiText("Teile dieses Board samt Dateien per Gastlink – ohne Anmeldung.")}</p>
          {!creating ? (
            <button
              className="primary"
              disabled={busy || loading || rows.length >= 50}
              aria-expanded={false}
              onClick={() => setCreating(true)}
            >
              <Link2 size={17} /> {uiText("Neuer Gastlink")}
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  values = new FormData(form);
                void act(async () => {
                  const created = await api<Issued>(base, "POST", {
                    label: values.get("label"),
                    role: values.get("role"),
                    hours: createHours,
                  });
                  if (!alive.current) return;
                  setIssued(created);
                  setFilter("active");
                  setQuery("");
                  setRoleFilter("all");
                  form.reset();
                  setCreating(false);
                  setNotice(
                    uiText("Gastlink erstellt. Jetzt kopieren und gezielt weitergeben."),
                  );
                  await refresh();
                });
              }}
            >
              <label>
                {uiText("Name des Gastlinks")}
                <input
                  autoFocus
                  name="label"
                  required
                  maxLength={100}
                  placeholder={uiText("z. B. Workshop am Freitag")}
                  disabled={busy}
                />
              </label>
              <label>
                {uiText("Zugriff")}
                <select name="role" defaultValue="viewer" disabled={busy}>
                  <option value="viewer">{uiText("Nur ansehen")}</option>
                  <option value="commenter">{uiText("Ansehen und kommentieren")}</option>
                  <option value="editor">{uiText("Bearbeiten")}</option>
                </select>
              </label>
              <GuestDuration
                hours={createHours}
                onChange={setCreateHours}
                disabled={busy}
              />
              <small>
                {uiText("Kommentieren erlaubt Beiträge ohne Änderungen an Boardinhalten. Bearbeiten erlaubt Änderungen und Datei-Uploads sowie die Steuerung von Workshops. Ein Link ist nicht an eine bestimmte Person gebunden.")}
              </small>
              <button
                className="primary"
                disabled={busy || loading || rows.length >= 50}
              >
                <Link2 size={17} /> {uiText("Gastlink erstellen")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCreating(false);
                  setError("");
                }}
              >
                {uiText("Abbrechen")}
              </button>
            </form>
          )}
          {!editing && error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="library-notice" role="status">
              {notice}
            </p>
          )}
          {issued && issued.expires > now && (
            <div className="issued-guest-link">
              <strong>{issued.label}</strong>
              <small>
                {roleName(issued.role)} {uiText("· Bis")} {date(issued.expires)}
              </small>
              <label>
                {uiText("Gastlink")}
                <input
                  ref={linkInput}
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setNotice(uiText("Gastlink kopiert."));
                    } catch {
                      throw new Error(
                        uiText("Bitte den Gastlink im Feld markieren und selbst kopieren."),
                      );
                    }
                  })
                }
              >
                <Copy size={16} /> {uiText("Link kopieren")}
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const to = String(
                    new FormData(e.currentTarget).get("to") || "",
                  );
                  void act(async () => {
                    await api(`/boards/${boardId}/mail`, "POST", {
                      to,
                      token: issued.token,
                    });
                    setNotice(
                      uiText("Einladung für den Versand vorgemerkt. Den Versandstatus findet eure Administration im Mailausgang."),
                    );
                  });
                }}
              >
                <label>
                  {uiText("Per Mail einladen")}
                  <input
                    name="to"
                    type="email"
                    required
                    placeholder={uiText("name@beispiel.de")}
                  />
                </label>
                <button disabled={busy}>{uiText("Einladung senden")}</button>
                <small>
                  {uiText("Versendet diesen Gastlink mit den oben angezeigten Rechten. SMTP muss eingerichtet sein.")}
                </small>
              </form>
              <p>
                {uiText("Du kannst diesen Link später über das Kopiersymbol in der Liste erneut aufrufen. Rechte und Ablauf bleiben dabei unverändert.")}
              </p>
            </div>
          )}
          <label className="guest-search">
            {uiText("Gastlinks suchen")}
            <span>
              <Search size={17} aria-hidden="true" />
              <input
                ref={searchInput}
                type="search"
                aria-label={uiText("Gastlinks suchen")}
                maxLength={200}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={uiText("Name des Gastlinks")}
              />
              {query && (
                <button
                  type="button"
                  aria-label={uiText("Gastlinksuche leeren")}
                  title={uiText("Suche leeren")}
                  onClick={() => {
                    setQuery("");
                    searchInput.current?.focus();
                  }}
                >
                  <X size={17} />
                </button>
              )}
            </span>
          </label>
          <div className="guest-list-controls">
            <label>
              {uiText("Gastlinks anzeigen")}
              <select
                value={filter}
                onChange={(e) => {
                  const value = e.target.value as GuestStatus;
                  setFilter(value);
                  if (guestExpiryWindows[value]) setSort("expiry");
                }}
              >
                {Object.entries(guestStatusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label} (
                    {
                      rows.filter((i) =>
                        matchesGuestStatus(
                          i.expires,
                          value as GuestStatus,
                          now,
                        ),
                      ).length
                    }
                    )
                  </option>
                ))}
              </select>
            </label>
            <label>
              {uiText("Gastzugriff")}
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as GuestRole)}
              >
                <option value="all">{uiText("Alle Rechte")}</option>
                <option value="viewer">{uiText("Nur ansehen")}</option>
                <option value="commenter">{uiText("Ansehen und kommentieren")}</option>
                <option value="editor">{uiText("Bearbeiten")}</option>
              </select>
            </label>
          </div>
          <div className="guest-list-toolbar">
            <ActionMenu
              label={uiText("Gastlinksortierung: {0}", sort === "newest" ? uiText("Neueste zuerst") : sort === "expiry" ? uiText("Ablauf zuerst") : "Name A–Z")}
              icon={<ArrowDownWideNarrow size={18} />}
              iconOnly
            >
              <button
                aria-pressed={sort === "newest"}
                onClick={() => setSort("newest")}
              >
                {uiText("Neueste zuerst")}
              </button>
              <button
                aria-pressed={sort === "expiry"}
                onClick={() => setSort("expiry")}
              >
                {uiText("Ablauf zuerst")}
              </button>
              <button
                aria-pressed={sort === "name"}
                onClick={() => setSort("name")}
              >
                Name A–Z
              </button>
            </ActionMenu>
            <button
              disabled={busy || loading}
              aria-label={uiText("Gastlinks aktualisieren")}
              title={uiText("Gastlinks aktualisieren")}
              onClick={() => void act(refresh)}
            >
              <RotateCw size={18} />
            </button>
            {(query || filter !== "active" || roleFilter !== "all") && (
              <button
                onClick={() => {
                  setQuery("");
                  setFilter("active");
                  setRoleFilter("all");
                  searchInput.current?.focus();
                }}
              >
                {uiText("Gastlinkfilter zurücksetzen")}
              </button>
            )}
          </div>
          <p role="status">
            {loading
              ? uiText("Gastlinks werden geladen …")
              : uiText("{0} / {1} angezeigt · {2} von 50 Links", Math.min(limit, filtered.length), filtered.length, rows.length)}
          </p>
          {rows.length >= 50 && (
            <p>
              {uiText("Das Limit ist erreicht. Nicht mehr benötigte Links widerrufen, um Platz freizugeben.")}
            </p>
          )}
          {(cleanup ||
            filtered.slice(0, limit).some((i) => i.expires <= now)) && (
            <div className="guest-cleanup-toolbar">
              {!cleanup ? (
                <button
                  disabled={busy || loading}
                  onClick={() => {
                    setCleanup(true);
                    setNotice("");
                  }}
                >
                  {uiText("Abgelaufene aufräumen")}
                </button>
              ) : (
                <>
                  <p role="status">
                    {batch.length} {uiText("von höchstens 50 Links ausgewählt. Automatische Aktualisierung pausiert während der Auswahl. Aktualisieren oder Filterwechsel hebt die Auswahl auf.")}
                  </p>
                  <div className="actions">
                    <button
                      disabled={busy || loading}
                      onClick={() =>
                        setBatch(
                          filtered
                            .slice(0, limit)
                            .filter((i) => i.expires <= now)
                            .slice(0, 50),
                        )
                      }
                    >
                      {uiText("Angezeigte abgelaufene auswählen")}
                    </button>
                    <button
                      disabled={busy || loading || !batch.length}
                      onClick={() => setBatch([])}
                    >
                      {uiText("Auswahl aufheben")}
                    </button>
                    <button
                      className="primary"
                      disabled={busy || loading || !batch.length}
                      onClick={() => setCleanupReview(true)}
                    >
                      {uiText("Auswahl prüfen (")}{batch.length})
                    </button>
                    <button
                      disabled={busy || loading}
                      onClick={() => {
                        setCleanup(false);
                        setBatch([]);
                      }}
                    >
                      {uiText("Aufräumen beenden")}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <div className="guest-link-list">
            {filtered.slice(0, limit).map((i) => (
              <article key={i.id}>
                {cleanup && (
                  <label className="guest-cleanup-choice">
                    <input
                      type="checkbox"
                      checked={batch.some((entry) => entry.id === i.id)}
                      disabled={
                        busy ||
                        loading ||
                        i.expires > now ||
                        (batch.length >= 50 &&
                          !batch.some((entry) => entry.id === i.id))
                      }
                      aria-label={uiText("Zum Aufräumen auswählen: {0}", i.label)}
                      onChange={(e) =>
                        setBatch((previous) =>
                          e.target.checked
                            ? [...previous, i]
                            : previous.filter((entry) => entry.id !== i.id),
                        )
                      }
                    />
                    {i.expires > now
                      ? uiText("Aktiver Link bleibt erhalten")
                      : uiText("Zum Aufräumen auswählen")}
                  </label>
                )}
                <div className="guest-link-heading">
                  <strong>{i.label}</strong>
                  <span>{guestExpiryStatus(i.expires, now)}</span>
                </div>
                <small>
                  {roleName(i.role)} {uiText("· Bis")} {date(i.expires)}
                </small>
                {i.created > 0 && <small>{uiText("Angelegt am")} {date(i.created)}</small>}
                {i.createdBy && <small>{uiText("Angelegt von")} {i.createdBy}</small>}
                {!i.canRetrieve && i.expires > now && (
                  <small>
                    {uiText("Älterer Link: zum erneuten Kopieren einmal ersetzen.")}
                  </small>
                )}
                <div className="guest-link-actions">
                  <button
                    disabled={busy}
                    aria-label={uiText("Gastlink umbenennen: {0}", i.label)}
                    title={uiText("Gastlink umbenennen")}
                    onClick={() => setRenaming(i)}
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    disabled={busy || i.expires <= now}
                    aria-label={uiText("Gastrechte ändern: {0}", i.label)}
                    title={uiText("Gastrechte ändern, Link behalten")}
                    onClick={() => setAccessing(i)}
                  >
                    <ShieldCheck size={18} />
                  </button>
                  <button
                    disabled={busy || i.expires <= now}
                    aria-label={uiText("Laufzeit ändern: {0}", i.label)}
                    title={uiText("Laufzeit ändern, Link behalten")}
                    onClick={() => setExpiring(i)}
                  >
                    <Clock3 size={18} />
                  </button>
                  <button
                    disabled={busy || !i.canRetrieve || i.expires <= now}
                    aria-label={uiText("Link kopieren: {0}", i.label)}
                    title={
                      i.expires <= now
                        ? uiText("Link abgelaufen")
                        : !i.canRetrieve
                          ? uiText("Älteren Link zuerst ersetzen")
                          : uiText("Link kopieren")
                    }
                    onClick={() => void act(() => retrieve(i))}
                  >
                    <Copy size={18} />
                  </button>
                  <button
                    disabled={busy}
                    aria-label={uiText("Link ersetzen: {0}", i.label)}
                    title={uiText("Link ersetzen")}
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setEditing(i);
                      setLabel(i.label);
                      setRole(i.role);
                      setHours(168);
                      setMode("replace");
                      setConfirm(false);
                      setConflict(false);
                      setError("");
                    }}
                  >
                    <RefreshCw size={18} />
                  </button>
                  <button
                    disabled={busy}
                    aria-label={uiText("Link widerrufen: {0}", i.label)}
                    title={uiText("Link widerrufen")}
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setEditing(i);
                      setMode("revoke");
                      setConflict(false);
                      setError("");
                    }}
                  >
                    <ShieldX size={18} />
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!loading && !filtered.length && (
            <p>
              {rows.length
                ? uiText("Keine passenden Gastlinks. Suche oder Filter ändern.")
                : uiText("Noch keine Gastlinks vorhanden.")}
            </p>
          )}
          {filtered.length > limit && (
            <button onClick={() => setLimit((value) => value + 20)}>
              {uiText("Weitere Gastlinks anzeigen")}
            </button>
          )}
          <details className="guest-help">
            <summary>{uiText("Hinweise zum Gastzugriff")}</summary>
            <p>
              {uiText("Jeder mit einem gültigen Gastlink erhält Zugriff auf dieses Board und seine Dateien. Gib den Link gezielt weiter. Andere Teamboards und gespeicherte Stände bleiben ausgeschlossen. Die Liste aktualisiert sich live und alle 15 Sekunden. Ablauf und Widerruf gelten unabhängig von der Anzeige; andere Gastlinks und Teammitgliedschaften bleiben bestehen.")}
            </p>
          </details>
        </>
      )}
      {cleanupReview && (
        <GuestCleanupDialog
          boardId={boardId}
          entries={batch.map((i) => ({ ...i, boardId }))}
          onBusyChange={setCleanupBusy}
          onClose={() => setCleanupReview(false)}
          onReload={() => {
            setCleanupReview(false);
            setBatch([]);
            void act(refresh);
          }}
          onSaved={(count) => {
            setCleanupReview(false);
            setBatch([]);
            setCleanup(false);
            setIssued(undefined);
            void act(async () => {
              await refresh();
              setNotice(uiText("{0} abgelaufene Gastlinks wurden widerrufen.", count));
            });
          }}
        />
      )}
      {renaming && (
        <GuestNameDialog
          invite={renaming}
          boardId={boardId}
          onClose={() => setRenaming(undefined)}
          onSaved={() => {
            setRenaming(undefined);
            setIssued(undefined);
            void act(async () => {
              await refresh();
              setNotice(
                uiText("Gastlink umbenannt. Der bisherige Link bleibt erhalten."),
              );
            });
          }}
        />
      )}
      {expiring && (
        <GuestExpiryDialog
          invite={expiring}
          boardId={boardId}
          onClose={() => setExpiring(undefined)}
          onSaved={() => {
            setExpiring(undefined);
            setIssued(undefined);
            void act(async () => {
              await refresh();
              setNotice(
                uiText("Laufzeit geändert. Der bisherige Link bleibt erhalten."),
              );
            });
          }}
        />
      )}
      {accessing && (
        <GuestAccessDialog
          invite={accessing}
          boardId={boardId}
          onClose={() => setAccessing(undefined)}
          onSaved={() => {
            setAccessing(undefined);
            setIssued(undefined);
            void act(async () => {
              await refresh();
              setNotice(
                uiText("Gastrechte geändert. Der bisherige Link bleibt erhalten."),
              );
            });
          }}
        />
      )}
      {editing && (
        <div className="guest-link-dialog">
          <Dialog
            title={
              mode === "replace" ? uiText("Gastlink ersetzen") : uiText("Gastlink widerrufen?")
            }
            busy={busy}
            onClose={close}
          >
            <p>
              <strong>{editing.label}</strong>
              <br />
              {roleName(editing.role)} {uiText("· Bis")} {date(editing.expires)}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {stale && (
              <div className="error" role="alert">
                <p>
                  {uiText("Dieser Gastlink wurde geändert oder widerrufen. Dein Entwurf wurde nicht gespeichert.")}
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      const next = await refresh(),
                        current = next.find((i) => i.id === editing.id);
                      if (!current) {
                        close();
                        setNotice(uiText("Der Gastlink besteht nicht mehr."));
                        return;
                      }
                      setEditing(current);
                      setLabel(current.label);
                      setRole(current.role);
                      setConfirm(false);
                      setConflict(false);
                    })
                  }
                >
                  {uiText("Aktuellen Stand laden")}
                </button>
              </div>
            )}
            {mode === "replace" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!confirm) {
                    setConfirm(true);
                    return;
                  }
                  void act(async () => {
                    const replacement = await api<Issued>(
                      `${base}/${editing.id}/replace`,
                      "POST",
                      { label, role, hours, revision: editing.revision },
                    );
                    setEditing(undefined);
                    setIssued(replacement);
                    setFilter("active");
                    setQuery("");
                    setRoleFilter("all");
                    setNotice(
                      uiText("Der alte Link ist ungültig. Bitte den neuen Link kopieren und weitergeben."),
                    );
                    await refresh();
                  });
                }}
              >
                <label>
                  {uiText("Name des neuen Gastlinks")}
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    required
                    maxLength={100}
                    disabled={busy || confirm || stale}
                  />
                </label>
                <label>
                  {uiText("Neuer Zugriff")}
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as Invite["role"])}
                    disabled={busy || confirm || stale}
                  >
                    <option value="viewer">{uiText("Nur ansehen")}</option>
                    <option value="commenter">{uiText("Ansehen und kommentieren")}</option>
                    <option value="editor">{uiText("Bearbeiten")}</option>
                  </select>
                </label>
                <GuestDuration
                  key={`${editing.id}:${editing.revision}`}
                  label={uiText("Neue Gültigkeit")}
                  hours={hours}
                  onChange={setHours}
                  disabled={busy || confirm || stale}
                />
                <p>
                  {uiText("Der bisherige Link verliert sofort seine Gültigkeit. Gäste müssen den neuen Link erhalten. Die neue Laufzeit beginnt beim Bestätigen.")}
                </p>
                {confirm && (
                  <div className="guest-replacement-summary">
                    <strong>
                      {label} · {roleName(role)} · {guestDurationLabel(hours)}
                    </strong>
                    <p>
                      {uiText("Aktive Verbindungen über den alten Link werden getrennt. Teammitglieder und andere Gastlinks behalten ihre eigenen Rechte.")}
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
                  <button className="primary" disabled={busy || stale}>
                    {confirm ? uiText("Link jetzt ersetzen") : uiText("Änderung prüfen")}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>
                  {uiText("Dieser Link wird endgültig ungültig und aus der Liste entfernt. Aktive Gastverbindungen über diesen Link werden getrennt. Inhalte werden nicht gelöscht; andere Gastlinks und Teammitgliedschaften bleiben bestehen.")}
                </p>
                <div className="actions">
                  <button disabled={busy} onClick={close}>
                    {uiText("Behalten")}
                  </button>
                  <button
                    className="primary"
                    disabled={busy || stale}
                    onClick={() =>
                      void act(async () => {
                        await api(`${base}/${editing.id}`, "DELETE", {
                          revision: editing.revision,
                        });
                        setEditing(undefined);
                        setNotice(uiText("Gastlink widerrufen."));
                        await refresh();
                      })
                    }
                  >
                    {uiText("Zugang widerrufen")}
                  </button>
                </div>
              </>
            )}
          </Dialog>
        </div>
      )}
    </div>
  );
}
