import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { RefreshCw, Search, History } from "lucide-react";
import { api } from "./api";
import { GuestAuditDetails } from "./GuestAuditDetails";
import {
  GuestHistoryDialog,
  type GuestHistoryTarget,
} from "./GuestHistoryDialog";
import {
  auditActions,
  auditFields,
  auditRetentionDays,
  type AuditEntry,
  type AuditPage,
} from "../shared/audit.mjs";

export function AuditLog() {
  const [history, setHistory] = useState<GuestHistoryTarget>();
  const [entries, setEntries] = useState<AuditEntry[]>([]),
    [next, setNext] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [action, setAction] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const generation = useRef(0),
    controller = useRef<AbortController | null>(null);
  async function read(more = false) {
    controller.current?.abort();
    const current = ++generation.current;
    controller.current = new AbortController();
    setLoading(true);
    setError("");
    if (!more) {
      setEntries([]);
      setNext(null);
    }
    const params = new URLSearchParams(query);
    if (more && next) params.set("before", next);
    try {
      const data = await api<AuditPage>(
        "/admin/audit?" + params,
        "GET",
        undefined,
        { signal: controller.current.signal },
      );
      if (generation.current !== current) return;
      setEntries((previous) =>
        more ? [...previous, ...data.entries] : data.entries,
      );
      setNext(data.next);
    } catch (e) {
      if (generation.current === current) setError((e as Error).message);
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }
  useEffect(() => {
    void read();
    return () => {
      ++generation.current;
      controller.current?.abort();
    };
  }, [query]);
  return (
    <section className="audit-log" aria-labelledby="audit-title">
      <h1 id="audit-title">
        <History size={24} /> {uiText("Aktivitätsprotokoll")}
      </h1>
      <p>
        {uiText("Erfolgreiche Änderungen an Instanz, Konten und Gastlinks der letzten")}{" "}
        {auditRetentionDays} {uiText("Tage. Neue Einträge erscheinen mit „Aktualisieren“.")}
      </p>
      <form
        className="audit-filters"
        onSubmit={(e) => {
          e.preventDefault();
          if (from && to && from > to) {
            setError(uiText("Das Enddatum muss am oder nach dem Startdatum liegen."));
            return;
          }
          const params = new URLSearchParams();
          if (search.trim()) params.set("q", search.trim());
          if (action) params.set("action", action);
          if (from)
            params.set("from", String(new Date(from + "T00:00:00").getTime()));
          if (to) {
            const end = new Date(to + "T00:00:00");
            end.setDate(end.getDate() + 1);
            params.set("to", String(end.getTime()));
          }
          if (params.toString() === query) void read();
          else setQuery(params.toString());
        }}
      >
        <label>
          {uiText("Person, Konto, Gastlink, Board oder Team")}
          <input
            type="search"
            value={search}
            maxLength={120}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={uiText("Name suchen")}
          />
        </label>
        <label>
          {uiText("Ereignis")}
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{uiText("Alle Ereignisse")}</option>
            {Object.entries(auditActions).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {uiText("Von")}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {uiText("Bis einschließlich")}
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button disabled={loading}>
          <Search size={17} /> {uiText("Filter anwenden")}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setSearch("");
            setAction("");
            setFrom("");
            setTo("");
            if (query) setQuery("");
            else void read();
          }}
        >
          {uiText("Zurücksetzen")}
        </button>
      </form>
      <div className="audit-status">
        <span role="status">
          {loading
            ? uiText("Protokoll wird geladen …")
            : uiText("{0} {1} geladen{2}", entries.length, entries.length === 1 ? uiText("Eintrag") : uiText("Einträge"), next ? uiText(" · weitere vorhanden") : "")}
        </span>
        <button disabled={loading} onClick={() => void read()}>
          <RefreshCw size={17} /> {uiText("Aktualisieren")}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button
            disabled={loading}
            onClick={() => void read(!!entries.length && !!next)}
          >
            {uiText("Erneut versuchen")}
          </button>
        </p>
      )}
      {!loading && !error && !entries.length && (
        <div className="settings-card">
          <h3>{uiText("Keine passenden Aktivitäten")}</h3>
          <p>
            {uiText("Änderungen werden ab der Einführung des Protokolls erfasst. Prüfe gegebenenfalls die Filter.")}
          </p>
        </div>
      )}
      <ol
        className="audit-entries"
        aria-label={uiText("Protokolleinträge")}
        aria-busy={loading}
      >
        {entries.map((entry) => (
          <li key={entry.id} className="audit-entry">
            <time dateTime={new Date(entry.created).toISOString()}>
              {new Date(entry.created).toLocaleString(uiLocale())}
            </time>
            <div>
              <strong>{auditActions[entry.action] || entry.action}</strong>
              <p>
                <b>{entry.actor_name}</b> → {entry.target_name}
              </p>
              {entry.action.startsWith("guest.") && (
                <>
                  <GuestAuditDetails details={entry.guest_details} />
                  <button
                    aria-label={uiText("Gastlinkverlauf: {0}", entry.target_name)}
                    onClick={() =>
                      setHistory({
                        id: entry.target_id,
                        name: entry.target_name,
                      })
                    }
                  >
                    <History size={16} /> {uiText("Linkverlauf")}
                  </button>
                </>
              )}
              {!!entry.fields.length && (
                <small>
                  {uiText("Geändert:")}{" "}
                  {entry.fields
                    .map((field) => auditFields[field] || field)
                    .join(", ")}
                </small>
              )}
            </div>
          </li>
        ))}
      </ol>
      {next && (
        <button disabled={loading} onClick={() => void read(true)}>
          {uiText("Weitere 50 laden")}
        </button>
      )}
      <p className="audit-footnote">
        {uiText("Zeitangaben in deiner lokalen Zeitzone. Namen entsprechen dem Zeitpunkt der Aktion. Gastlinkdetails enthalten Rechte und Ablaufzeiten. Konfigurationswerte, Passwörter und Mailinhalte werden nicht gespeichert. Boardbearbeitungen und Anmeldeversuche sind nicht Teil dieses Protokolls.")}
      </p>
      {history && (
        <GuestHistoryDialog
          key={history.id}
          target={history}
          onClose={() => setHistory(undefined)}
        />
      )}
    </section>
  );
}
