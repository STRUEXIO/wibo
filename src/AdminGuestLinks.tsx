import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import {
  Link2,
  RefreshCw,
  Search,
  ShieldX,
  Clock3,
  History,
  ShieldCheck,
  Pencil,
  Filter,
  X,
} from "lucide-react";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { visiblePolling } from "./visible-polling";
import { Dialog } from "./Dialog";
import { GuestExpiryDialog } from "./GuestExpiryDialog";
import { GuestAccessDialog } from "./GuestAccessDialog";
import { GuestNameDialog } from "./GuestNameDialog";
import { GuestCleanupDialog } from "./GuestCleanupDialog";
import {
  GuestHistoryDialog,
  type GuestHistoryTarget,
} from "./GuestHistoryDialog";
import { guestRoleName, type GuestLink } from "./guest-library";
import {
  guestStatusLabels,
  guestExpiryWindows,
  guestExpiryStatus,
  type GuestStatus,
} from "../shared/invite-status.mjs";
import {
  type AccountDraftGuard,
  cleanAccountGuard,
} from "./account-management";
type Entry = GuestLink & {
  createdBy: string;
  boardId: string;
  boardTitle: string;
  teamId: string;
  teamName: string;
};
type Cursor = { created: number; expires: number; id: string };
type Scope = {
  team?: { id: string; name: string };
  board?: { id: string; name: string };
};
type Page = {
  entries: Entry[];
  next: Cursor | null;
  counts: { active: number; expired: number };
  now: number;
};
const date = (value: number) => new Date(value).toLocaleString(uiLocale());
export function AdminGuestLinks({
  onGuardChange,
}: {
  onGuardChange: (value: AccountDraftGuard) => void;
}) {
  const [rows, setRows] = useState<Entry[]>([]),
    [next, setNext] = useState<Cursor | null>(null),
    [counts, setCounts] = useState({ active: 0, expired: 0 }),
    [now, setNow] = useState(0),
    [loading, setLoading] = useState(true),
    [refreshing, setRefreshing] = useState(false),
    [expanded, setExpanded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState<GuestStatus>("active"),
    [sort, setSort] = useState("newest"),
    [role, setRole] = useState("all"),
    [query, setQuery] = useState("status=active"),
    [scope, setScope] = useState<Scope>({}),
    [selected, setSelected] = useState<Entry>(),
    [expiring, setExpiring] = useState<Entry>(),
    [history, setHistory] = useState<GuestHistoryTarget>(),
    [expiryBusy, setExpiryBusy] = useState(false),
    [accessing, setAccessing] = useState<Entry>(),
    [accessBusy, setAccessBusy] = useState(false),
    [renaming, setRenaming] = useState<Entry>(),
    [nameBusy, setNameBusy] = useState(false),
    [cleanup, setCleanup] = useState(false),
    [batch, setBatch] = useState<Entry[]>([]),
    [cleanupReview, setCleanupReview] = useState(false),
    [cleanupBusy, setCleanupBusy] = useState(false),
    [conflict, setConflict] = useState(false);
  const generation = useRef(0),
    controller = useRef<AbortController | null>(null),
    alive = useRef(true),
    pending = useRef(false),
    reading = useRef(false),
    autoRead = useRef<() => Promise<void>>(async () => {}),
    mayRefresh = useRef(false),
    scopeSummary = useRef<HTMLDivElement>(null),
    focusScope = useRef(false);
  useEffect(() => {
    if (!focusScope.current) return;
    focusScope.current = false;
    scopeSummary.current?.focus();
    scopeSummary.current?.scrollIntoView({ block: "nearest" });
  }, [scope]);
  function scopedParams(params: URLSearchParams, nextScope: Scope) {
    params.delete("teamId");
    params.delete("boardId");
    if (nextScope.team) params.set("teamId", nextScope.team.id);
    if (nextScope.board) params.set("boardId", nextScope.board.id);
    return params;
  }
  function changeScope(nextScope: Scope) {
    focusScope.current = true;
    setScope(nextScope);
    // Scope shortcuts keep the applied filters. Unapplied search/filter drafts
    // remain untouched until the user explicitly applies them.
    const nextQuery = scopedParams(
      new URLSearchParams(query),
      nextScope,
    ).toString();
    if (nextQuery === query) void read();
    else setQuery(nextQuery);
    setNotice("");
  }
  const applied = new URLSearchParams(query);
  const draftFilters =
    search.trim() !== (applied.get("q") || "") ||
    status !== (applied.get("status") || "active") ||
    role !== (applied.get("role") || "all") ||
    sort !== (applied.get("sort") || "newest");
  const pauseReason =
    selected ||
    expiring ||
    accessing ||
    renaming ||
    history ||
    cleanup ||
    busy ||
    expiryBusy ||
    accessBusy ||
    nameBusy
      ? uiText("während ein Dialog, eine Auswahl oder eine Änderung geöffnet ist")
      : draftFilters
        ? uiText("bis du die eingestellten Filter anwendest oder zurücksetzt")
        : expanded
          ? uiText("während du weitere Seiten ansiehst; Aktualisieren lädt die erste Seite neu")
          : "";
  mayRefresh.current = !pauseReason;
  useEffect(() => {
    onGuardChange({
      dirty: false,
      busy: busy || expiryBusy || accessBusy || nameBusy || cleanupBusy,
    });
    return () => onGuardChange(cleanAccountGuard);
  }, [busy, expiryBusy, accessBusy, nameBusy, cleanupBusy, onGuardChange]);
  async function read(more = false, background = false) {
    if (!more && !background) {
      setBatch([]);
      setCleanupReview(false);
    }
    controller.current?.abort();
    const ticket = ++generation.current;
    controller.current = new AbortController();
    reading.current = true;
    setRefreshing(background);
    if (!background) setLoading(true);
    setError("");
    const params = new URLSearchParams(query);
    if (more && next) {
      params.set(
        "before",
        String(params.get("sort") === "expiry" ? next.expires : next.created),
      );
      params.set("beforeId", next.id);
    }
    try {
      const data = await requestWithDeadline(
        (signal) =>
          api<Page>("/admin/invites?" + params, "GET", undefined, { signal }),
        controller.current.signal,
      );
      if (ticket !== generation.current || !alive.current) return;
      // A dialog, draft filter or next-page request may have started while this
      // background read was in flight. Keep the user's current view untouched.
      if (background && !mayRefresh.current) return;
      setRows((previous) =>
        more
          ? [
              ...previous,
              ...data.entries.filter(
                (row) => !previous.some((old) => old.id === row.id),
              ),
            ]
          : data.entries,
      );
      setNext(data.next);
      setExpanded(more);
      setCounts(data.counts);
      setNow(data.now);
    } catch (reason) {
      if (ticket === generation.current && alive.current) {
        const denied = [401, 403].includes(
          (reason as { status: number }).status,
        );
        if (background && !mayRefresh.current && !denied) return;
        setError(
          background
            ? uiText("Automatische Aktualisierung fehlgeschlagen. Die Anzeige bleibt auf dem bisherigen Stand. {0}", (reason as Error).message)
            : (reason as Error).message,
        );
        if (denied) {
          setRows([]);
          setNext(null);
          setCounts({ active: 0, expired: 0 });
          setNow(0);
          setExpanded(false);
          setSelected(undefined);
          setExpiring(undefined);
          setAccessing(undefined);
          setRenaming(undefined);
          setHistory(undefined);
          setCleanup(false);
          setBatch([]);
          setCleanupReview(false);
        }
      }
    } finally {
      if (ticket === generation.current && alive.current) {
        reading.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void read();
    return () => {
      alive.current = false;
      ++generation.current;
      controller.current?.abort();
    };
  }, [query]);
  autoRead.current = async () => {
    if (reading.current || pending.current || !mayRefresh.current) return;
    await read(false, true);
  };
  useEffect(() => visiblePolling(() => autoRead.current(), 20000), []);
  function close() {
    setSelected(undefined);
    setConflict(false);
    setError("");
  }
  async function revoke() {
    if (!selected || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await requestWithDeadline((signal) =>
        api(
          `/admin/boards/${selected.boardId}/invites/${selected.id}`,
          "DELETE",
          { revision: selected.revision },
          { signal },
        ),
      );
      if (!alive.current) return;
      setSelected(undefined);
      setNotice(uiText("„{0}“ wurde widerrufen.", selected.label));
      await read();
    } catch (reason) {
      if (alive.current) {
        setError((reason as Error).message);
        setConflict((reason as { status: number }).status === 409);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="admin-settings admin-guest-links">
      <h1>
        <Link2 size={24} /> {uiText("Gastlinks")}
      </h1>
      <p>
        {uiText("Gastfreigaben aller Teams. Du kannst als Administrator auch Links anderer Besitzer widerrufen. Boardinhalte werden dadurch nicht verändert.")}
      </p>
      <form
        className="audit-filters"
        onSubmit={(e) => {
          e.preventDefault();
          const params = new URLSearchParams({ status, role, sort });
          if (search.trim()) params.set("q", search.trim());
          scopedParams(params, scope);
          if (params.toString() === query) void read();
          else setQuery(params.toString());
        }}
      >
        <label>
          {uiText("Link, Board, Team oder Ersteller")}
          <input
            type="search"
            value={search}
            maxLength={120}
            disabled={busy}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={uiText("Gastfreigaben suchen")}
          />
        </label>
        <label>
          Status
          <select
            value={status}
            disabled={busy}
            onChange={(e) => {
              const value = e.target.value as GuestStatus;
              setStatus(value);
              if (guestExpiryWindows[value]) setSort("expiry");
            }}
          >
            {Object.entries(guestStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {uiText("Gastzugriff")}
          <select
            value={role}
            disabled={busy}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="all">{uiText("Alle Rechte")}</option>
            <option value="viewer">{uiText("Nur ansehen")}</option>
            <option value="commenter">{uiText("Ansehen und kommentieren")}</option>
            <option value="editor">{uiText("Bearbeiten")}</option>
          </select>
        </label>
        <label>
          {uiText("Sortierung")}
          <select
            value={sort}
            disabled={busy}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="newest">{uiText("Neueste zuerst")}</option>
            <option value="expiry">{uiText("Ablauf zuerst")}</option>
          </select>
        </label>
        <button disabled={busy || loading}>
          <Search size={17} /> {uiText("Filter anwenden")}
        </button>
        <button
          type="button"
          disabled={busy || loading}
          onClick={() => {
            setSearch("");
            setStatus("active");
            setRole("all");
            setSort("newest");
            setScope({});
            setCleanup(false);
            if (query === "status=active") void read();
            else setQuery("status=active");
          }}
        >
          {uiText("Zurücksetzen")}
        </button>
      </form>
      <div
        className="admin-guest-scope"
        ref={scopeSummary}
        tabIndex={-1}
        role="group"
        aria-label={uiText("Eingrenzung nach Team und Board")}
      >
        {scope.team ? (
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => changeScope({})}
            aria-label={uiText("Teamfilter entfernen: {0}", scope.team.name)}
            title={uiText("Team- und Boardfilter entfernen")}
          >
            <span>Team: {scope.team.name}</span>
            <X size={16} />
          </button>
        ) : (
          <span>{uiText("Alle Teams und Boards")}</span>
        )}
        {scope.board && (
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => changeScope({ team: scope.team })}
            aria-label={uiText("Boardfilter entfernen: {0}", scope.board.name)}
            title={uiText("Boardfilter entfernen, Team beibehalten")}
          >
            <span>Board: {scope.board.name}</span>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="audit-status">
        <span role="status">
          {loading
            ? uiText("Gastlinks werden geladen …")
            : uiText("{0} angezeigt · {1} aktiv · {2} abgelaufen{3}", rows.length, counts.active, counts.expired, next ? uiText(" · weitere vorhanden") : "")}
        </span>
        <button disabled={busy || loading} onClick={() => void read()}>
          <RefreshCw size={17} /> {uiText("Aktualisieren")}
        </button>
      </div>
      {now > 0 && (
        <small>
          {uiText("Stand:")} {date(now)} {uiText("· Zähler berücksichtigen Suche, Gastzugriff und Team-/Boardfilter. Anzeige:")}{" "}
          {
            guestStatusLabels[
              (new URLSearchParams(query).get("status") ||
                "active") as GuestStatus
            ]
          }
          {uiText(". Widerrufene Links stehen im Aktivitätsprotokoll.")}
        </small>
      )}
      <p className="admin-guest-refresh" role="status">
        {refreshing
          ? uiText("Gastlinks werden im Hintergrund aktualisiert …")
          : pauseReason
            ? uiText("Automatische Aktualisierung pausiert {0}.", pauseReason)
            : uiText("Automatisch alle 20 Sekunden und beim Zurückkehren in den Tab aktualisiert. In inaktiven Tabs pausiert.")}
      </p>
      {notice && (
        <p className="library-notice" role="status">
          {notice}
        </p>
      )}
      {!selected && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {(cleanup || rows.some((row) => row.expires <= now)) && (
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
                {batch.length} {uiText("von höchstens 50 Links ausgewählt. Nur abgelaufene Freigaben sind auswählbar. Aktualisieren oder Filterwechsel hebt die Auswahl auf.")}
              </p>
              <div className="actions">
                <button
                  disabled={busy || loading}
                  onClick={() =>
                    setBatch(
                      rows.filter((row) => row.expires <= now).slice(0, 50),
                    )
                  }
                >
                  {uiText("Angezeigte abgelaufene auswählen (max. 50)")}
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
      <div className="admin-guest-list">
        {rows.map((row) => (
          <article className="settings-card" key={row.id}>
            {cleanup && (
              <label className="guest-cleanup-choice">
                <input
                  type="checkbox"
                  checked={batch.some((entry) => entry.id === row.id)}
                  disabled={
                    busy ||
                    loading ||
                    row.expires > now ||
                    (batch.length >= 50 &&
                      !batch.some((entry) => entry.id === row.id))
                  }
                  aria-label={uiText("Zum Aufräumen auswählen: {0}", row.label)}
                  onChange={(e) =>
                    setBatch((previous) =>
                      e.target.checked
                        ? [...previous, row]
                        : previous.filter((entry) => entry.id !== row.id),
                    )
                  }
                />
                {row.expires > now
                  ? uiText("Aktiver Link bleibt erhalten")
                  : uiText("Zum Aufräumen auswählen")}
              </label>
            )}
            <div className="guest-link-heading">
              <strong>{row.label}</strong>
              <span>{guestExpiryStatus(row.expires, now)}</span>
            </div>
            <div className="admin-guest-location">
              <button
                type="button"
                disabled={busy || loading}
                title={uiText("Nur dieses Team anzeigen")}
                aria-label={uiText("Nur Gastlinks dieses Teams anzeigen: {0}", row.teamName)}
                onClick={() =>
                  changeScope({ team: { id: row.teamId, name: row.teamName } })
                }
              >
                <Filter size={14} />
                <span>{row.teamName}</span>
              </button>
              <button
                type="button"
                disabled={busy || loading}
                title={uiText("Nur dieses Board anzeigen")}
                aria-label={uiText("Nur Gastlinks dieses Boards anzeigen: {0}", row.boardTitle)}
                onClick={() =>
                  changeScope({
                    team: { id: row.teamId, name: row.teamName },
                    board: { id: row.boardId, name: row.boardTitle },
                  })
                }
              >
                <Filter size={14} />
                <span>{row.boardTitle}</span>
              </button>
            </div>
            <small>
              {guestRoleName(row.role)} {uiText("· Bis")} {date(row.expires)}
            </small>
            <small>
              {row.created > 0
                ? uiText("Angelegt am {0}", date(row.created))
                : uiText("Anlagezeit nicht erfasst")}{" "}
              ·{" "}
              {row.createdBy
                ? uiText("Von {0}", row.createdBy)
                : uiText("Ersteller bei älterem Link nicht erfasst")}
            </small>
            <div className="actions">
              <button
                disabled={busy || loading}
                aria-label={uiText("Gastlink umbenennen: {0}", row.label)}
                onClick={() => setRenaming(row)}
              >
                <Pencil size={17} /> {uiText("Name")}
              </button>
              <button
                disabled={busy || loading || row.expires <= now}
                aria-label={uiText("Gastrechte ändern: {0}", row.label)}
                onClick={() => setAccessing(row)}
              >
                <ShieldCheck size={17} /> {uiText("Rechte")}
              </button>
              <button
                disabled={busy || loading}
                aria-label={uiText("Verlauf anzeigen: {0}", row.label)}
                onClick={() => setHistory({ id: row.id, name: row.label })}
              >
                <History size={17} /> {uiText("Verlauf")}
              </button>
              <button
                disabled={busy || loading || row.expires <= now}
                aria-label={uiText("Laufzeit ändern: {0}", row.label)}
                onClick={() => setExpiring(row)}
              >
                <Clock3 size={17} /> {uiText("Laufzeit")}
              </button>
              <button
                disabled={busy || loading}
                aria-label={uiText("Gastlink widerrufen: {0}", row.label)}
                onClick={() => {
                  setSelected(row);
                  setConflict(false);
                  setError("");
                  setNotice("");
                }}
              >
                <ShieldX size={17} /> {uiText("Widerrufen")}
              </button>
            </div>
          </article>
        ))}
      </div>
      {!loading && !error && !rows.length && (
        <p>{uiText("Keine passenden Gastlinks. Suche oder Filter ändern.")}</p>
      )}
      {next && (
        <button disabled={busy || loading} onClick={() => void read(true)}>
          {uiText("Weitere Gastlinks anzeigen")}
        </button>
      )}
      {history && (
        <GuestHistoryDialog
          key={history.id}
          target={history}
          onClose={() => setHistory(undefined)}
        />
      )}
      {cleanupReview && (
        <GuestCleanupDialog
          entries={batch}
          onBusyChange={setCleanupBusy}
          onClose={() => setCleanupReview(false)}
          onReload={() => {
            setCleanupReview(false);
            setBatch([]);
            void read();
          }}
          onSaved={(count) => {
            setCleanupReview(false);
            setBatch([]);
            setCleanup(false);
            setNotice(uiText("{0} abgelaufene Gastlinks wurden widerrufen.", count));
            void read();
          }}
        />
      )}
      {renaming && (
        <GuestNameDialog
          invite={renaming}
          boardId={renaming.boardId}
          admin
          context={`${renaming.teamName} · ${renaming.boardTitle}`}
          onBusyChange={setNameBusy}
          onClose={() => setRenaming(undefined)}
          onSaved={() => {
            setRenaming(undefined);
            setNotice(
              uiText("Gastlink umbenannt. Der bisherige Link bleibt erhalten."),
            );
            void read();
          }}
        />
      )}
      {expiring && (
        <GuestExpiryDialog
          invite={expiring}
          boardId={expiring.boardId}
          admin
          context={`${expiring.teamName} · ${expiring.boardTitle}`}
          onBusyChange={setExpiryBusy}
          onClose={() => setExpiring(undefined)}
          onSaved={() => {
            setExpiring(undefined);
            setNotice(uiText("Laufzeit geändert. Der bisherige Link bleibt erhalten."));
            void read();
          }}
        />
      )}
      {accessing && (
        <GuestAccessDialog
          invite={accessing}
          boardId={accessing.boardId}
          admin
          context={`${accessing.teamName} · ${accessing.boardTitle}`}
          onBusyChange={setAccessBusy}
          onClose={() => setAccessing(undefined)}
          onSaved={() => {
            setAccessing(undefined);
            setNotice(
              uiText("Gastrechte geändert. Der bisherige Link bleibt erhalten."),
            );
            void read();
          }}
        />
      )}
      {selected && (
        <Dialog title={uiText("Gastlink widerrufen?")} busy={busy} onClose={close}>
          <p>
            <strong>{selected.label}</strong>
            <br />
            {selected.teamName} · {selected.boardTitle}
            <br />
            {guestRoleName(selected.role)} {uiText("· Bis")} {date(selected.expires)}
          </p>
          <p>
            {uiText("Dieser Link wird endgültig ungültig und aus der Liste entfernt. Gäste mit diesem Link verlieren den Zugriff; bestehende Gastverbindungen werden neu geprüft. Andere Links und Teammitgliedschaften bleiben bestehen.")}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {conflict && (
            <button
              disabled={busy}
              onClick={() => {
                close();
                void read();
              }}
            >
              {uiText("Liste aktualisieren und neu prüfen")}
            </button>
          )}
          <div className="actions">
            <button disabled={busy} onClick={close}>
              {uiText("Behalten")}
            </button>
            <button
              className="primary"
              disabled={busy || conflict}
              onClick={() => void revoke()}
            >
              {uiText("Zugang widerrufen")}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
