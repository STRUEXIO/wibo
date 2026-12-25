import { useEffect, useRef, useState } from "react";
import { Send, RefreshCw } from "lucide-react";
import { api } from "./api";
type Entry = {
  id: string;
  kind: string;
  recipient: string;
  actor: string;
  status: string;
  created: number;
  updated: number;
  expires: number;
  nextAttempt: number;
  attempts: number;
  revision: number;
  error: string;
};
type Page = { entries: Entry[]; next: string | null; enabled: boolean };
const statuses: Record<string, string> = {
  queued: "Wartet",
  sending: "Wird gesendet",
  sent: "Vom SMTP-Server angenommen",
  failed: "Fehlgeschlagen",
  expired: "Abgelaufen",
  cancelled: "Abgebrochen",
};
const errors: Record<string, string> = {
  temporary: "Vorübergehender Versandfehler. Ein weiterer Versuch ist geplant.",
  smtp: "Versand fehlgeschlagen. Bitte SMTP-Einstellungen prüfen.",
  configuration:
    "Nachricht kann mit dem aktuellen Instanzschlüssel nicht geöffnet werden.",
  invalid: "Link oder Zugriffsrechte sind nicht mehr gültig.",
  expired: "Die Versandfrist ist abgelaufen.",
};
const date = (value: number) => new Date(value).toLocaleString("de-DE");
export function MailOutbox() {
  const [data, setData] = useState<Page>({
      entries: [],
      next: null,
      enabled: true,
    }),
    [filter, setFilter] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState<{
      row: Entry;
      action: "retry" | "cancel";
    }>();
  const generation = useRef(0),
    alive = useRef(true),
    pending = useRef(false),
    controller = useRef<AbortController | null>(null);
  async function read(more = false) {
    controller.current?.abort();
    const current = ++generation.current;
    controller.current = new AbortController();
    setLoading(true);
    setError("");
    setConfirm(undefined);
    if (!more)
      setData((previous) => ({ ...previous, entries: [], next: null }));
    const params = new URLSearchParams();
    if (filter) params.set("status", filter);
    if (more && data.next) params.set("before", data.next);
    try {
      const page = await api<Page>(
        "/admin/mail-queue?" + params,
        "GET",
        undefined,
        { signal: controller.current.signal },
      );
      if (generation.current === current)
        setData((previous) => ({
          ...page,
          entries: more ? [...previous.entries, ...page.entries] : page.entries,
        }));
    } catch (e) {
      if (generation.current === current) setError((e as Error).message);
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    void read();
    return () => {
      ++generation.current;
      controller.current?.abort();
    };
  }, [filter]);
  async function act() {
    if (!confirm || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(
        `/admin/mail-queue/${confirm.row.id}/${confirm.action}`,
        "POST",
        { revision: confirm.row.revision },
      );
      if (!alive.current) return;
      setNotice(
        confirm.action === "retry"
          ? "Neuer Versandversuch vorgemerkt."
          : "Die wartende Nachricht wurde abgebrochen.",
      );
      await read();
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message);
        setConfirm(undefined);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="admin-settings mail-outbox">
      <h1>
        <Send size={26} /> Mailausgang
      </h1>
      <p>
        Einladungen, Passwort-Hilfe und Sicherungsmeldungen der letzten sieben
        Tage. Vorübergehende Fehler werden automatisch erneut versucht.
      </p>
      {!data.enabled && (
        <p className="library-notice" role="status">
          Der Mailversand ist deaktiviert. Wartende Nachrichten bleiben bis zu
          ihrer Versandfrist pausiert.
        </p>
      )}
      <div className="outbox-controls">
        <label>
          Versandstatus
          <select
            value={filter}
            disabled={busy}
            onChange={(e) => {
              setFilter(e.target.value);
              setNotice("");
            }}
          >
            <option value="">Alle Nachrichten</option>
            {Object.entries(statuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={loading || busy} onClick={() => void read()}>
          <RefreshCw size={17} /> Aktualisieren
        </button>
      </div>
      {notice && (
        <p className="library-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button disabled={loading || busy} onClick={() => void read()}>
            Neu laden
          </button>
        </p>
      )}
      <p role="status">
        {loading
          ? "Mailausgang wird geladen …"
          : `${data.entries.length} ${data.entries.length === 1 ? "Nachricht" : "Nachrichten"} geladen${data.next ? " · weitere vorhanden" : ""}`}
      </p>
      {!loading && !error && !data.entries.length && (
        <div className="settings-card">
          <h2>Keine passenden Nachrichten</h2>
          <p>
            Hier erscheinen neue Boardeinladungen, angeforderte
            Passwort-Reset-Mails und Meldungen zur automatischen Sicherung.
            SMTP-Testmails werden direkt aus den Einstellungen gesendet.
          </p>
        </div>
      )}
      <ol
        className="audit-entries"
        aria-label="Nachrichten im Mailausgang"
        aria-busy={loading}
      >
        {data.entries.map((row) => (
          <li key={row.id} className="audit-entry">
            <time dateTime={new Date(row.created).toISOString()}>
              {date(row.created)}
            </time>
            <div>
              <strong>
                {row.kind === "comment"
                  ? "Diskussionshinweis"
                  : row.kind === "reset"
                    ? "Passwort-Hilfe"
                    : row.kind === "backup"
                      ? "Sicherungsmeldung"
                      : row.kind === "ops"
                        ? "Betriebsmeldung"
                        : "Boardeinladung"}
              </strong>
              <p>{row.recipient}</p>
              <p>
                <span className="mail-status">{statuses[row.status]}</span> ·{" "}
                {row.attempts} {row.attempts === 1 ? "Versuch" : "Versuche"}
              </p>
              <small>Ausgelöst von {row.actor}</small>
              {row.error && (
                <p>{errors[row.error] || "Versand nicht abgeschlossen."}</p>
              )}
              {row.status === "queued" && data.enabled && (
                <p>Nächster Versuch: {date(row.nextAttempt)}</p>
              )}
              {["queued", "failed", "sending"].includes(row.status) && (
                <small>Versandfrist: {date(row.expires)}</small>
              )}
              {confirm?.row.id === row.id ? (
                <div className="outbox-confirm">
                  <p>
                    {confirm.action === "retry"
                      ? `Erneut an ${row.recipient} senden? Bei einer unklaren vorherigen SMTP-Annahme kann eine doppelte Mail eintreffen.`
                      : `Die wartende Nachricht an ${row.recipient} abbrechen? Der zugehörige Link bleibt davon unabhängig gültig.`}
                  </p>
                  <div className="actions">
                    <button
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      Zurück
                    </button>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => void act()}
                    >
                      {confirm.action === "retry"
                        ? "Versand erneut starten"
                        : "Versand abbrechen"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  {row.status === "failed" && row.expires > Date.now() && (
                    <button
                      disabled={busy || loading || !data.enabled}
                      onClick={() => setConfirm({ row, action: "retry" })}
                    >
                      Erneut versuchen
                    </button>
                  )}
                  {["queued", "failed"].includes(row.status) && (
                    <button
                      disabled={busy || loading}
                      onClick={() => setConfirm({ row, action: "cancel" })}
                    >
                      Abbrechen …
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {data.next && (
        <button disabled={loading || busy} onClick={() => void read(true)}>
          Weitere 50 laden
        </button>
      )}
      <p className="audit-footnote">
        „Angenommen“ bestätigt die Übergabe an den SMTP-Server, nicht die
        Zustellung im Posteingang. Neue Statuswerte erscheinen mit
        „Aktualisieren“. Links werden vor jedem Versuch erneut geprüft;
        abgelaufene oder widerrufene Freigaben werden nicht versendet.
      </p>
    </section>
  );
}
