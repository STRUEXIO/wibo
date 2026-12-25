import { uiText, uiLocale } from "../shared/i18n.mjs";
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
  get queued() { return uiText("Wartet"); },
  get sending() { return uiText("Wird gesendet"); },
  get sent() { return uiText("Vom SMTP-Server angenommen"); },
  get failed() { return uiText("Fehlgeschlagen"); },
  get expired() { return uiText("Abgelaufen"); },
  get cancelled() { return uiText("Abgebrochen"); },
};
const errors: Record<string, string> = {
  get temporary() { return uiText("Vorübergehender Versandfehler. Ein weiterer Versuch ist geplant."); },
  get smtp() { return uiText("Versand fehlgeschlagen. Bitte SMTP-Einstellungen prüfen."); },
  get configuration() { return uiText("Nachricht kann mit dem aktuellen Instanzschlüssel nicht geöffnet werden."); },
  get invalid() { return uiText("Link oder Zugriffsrechte sind nicht mehr gültig."); },
  get expired() { return uiText("Die Versandfrist ist abgelaufen."); },
};
const date = (value: number) => new Date(value).toLocaleString(uiLocale());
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
          ? uiText("Neuer Versandversuch vorgemerkt.")
          : uiText("Die wartende Nachricht wurde abgebrochen."),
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
        <Send size={26} /> {uiText("Mailausgang")}
      </h1>
      <p>
        {uiText("Einladungen, Passwort-Hilfe und Sicherungsmeldungen der letzten sieben Tage. Vorübergehende Fehler werden automatisch erneut versucht.")}
      </p>
      {!data.enabled && (
        <p className="library-notice" role="status">
          {uiText("Der Mailversand ist deaktiviert. Wartende Nachrichten bleiben bis zu ihrer Versandfrist pausiert.")}
        </p>
      )}
      <div className="outbox-controls">
        <label>
          {uiText("Versandstatus")}
          <select
            value={filter}
            disabled={busy}
            onChange={(e) => {
              setFilter(e.target.value);
              setNotice("");
            }}
          >
            <option value="">{uiText("Alle Nachrichten")}</option>
            {Object.entries(statuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={loading || busy} onClick={() => void read()}>
          <RefreshCw size={17} /> {uiText("Aktualisieren")}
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
            {uiText("Neu laden")}
          </button>
        </p>
      )}
      <p role="status">
        {loading
          ? uiText("Mailausgang wird geladen …")
          : uiText("{0} {1} geladen{2}", data.entries.length, data.entries.length === 1 ? uiText("Nachricht") : uiText("Nachrichten"), data.next ? uiText(" · weitere vorhanden") : "")}
      </p>
      {!loading && !error && !data.entries.length && (
        <div className="settings-card">
          <h2>{uiText("Keine passenden Nachrichten")}</h2>
          <p>
            {uiText("Hier erscheinen neue Boardeinladungen, angeforderte Passwort-Reset-Mails und Meldungen zur automatischen Sicherung. SMTP-Testmails werden direkt aus den Einstellungen gesendet.")}
          </p>
        </div>
      )}
      <ol
        className="audit-entries"
        aria-label={uiText("Nachrichten im Mailausgang")}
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
                  ? uiText("Diskussionshinweis")
                  : row.kind === "reset"
                    ? uiText("Passwort-Hilfe")
                    : row.kind === "backup"
                      ? uiText("Sicherungsmeldung")
                      : row.kind === "ops"
                        ? uiText("Betriebsmeldung")
                        : uiText("Boardeinladung")}
              </strong>
              <p>{row.recipient}</p>
              <p>
                <span className="mail-status">{statuses[row.status]}</span> ·{" "}
                {row.attempts} {row.attempts === 1 ? uiText("Versuch") : uiText("Versuche")}
              </p>
              <small>{uiText("Ausgelöst von")} {row.actor}</small>
              {row.error && (
                <p>{errors[row.error] || uiText("Versand nicht abgeschlossen.")}</p>
              )}
              {row.status === "queued" && data.enabled && (
                <p>{uiText("Nächster Versuch:")} {date(row.nextAttempt)}</p>
              )}
              {["queued", "failed", "sending"].includes(row.status) && (
                <small>{uiText("Versandfrist:")} {date(row.expires)}</small>
              )}
              {confirm?.row.id === row.id ? (
                <div className="outbox-confirm">
                  <p>
                    {confirm.action === "retry"
                      ? uiText("Erneut an {0} senden? Bei einer unklaren vorherigen SMTP-Annahme kann eine doppelte Mail eintreffen.", row.recipient)
                      : uiText("Die wartende Nachricht an {0} abbrechen? Der zugehörige Link bleibt davon unabhängig gültig.", row.recipient)}
                  </p>
                  <div className="actions">
                    <button
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      {uiText("Zurück")}
                    </button>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => void act()}
                    >
                      {confirm.action === "retry"
                        ? uiText("Versand erneut starten")
                        : uiText("Versand abbrechen")}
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
                      {uiText("Erneut versuchen")}
                    </button>
                  )}
                  {["queued", "failed"].includes(row.status) && (
                    <button
                      disabled={busy || loading}
                      onClick={() => setConfirm({ row, action: "cancel" })}
                    >
                      {uiText("Abbrechen …")}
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
          {uiText("Weitere 50 laden")}
        </button>
      )}
      <p className="audit-footnote">
        {uiText("„Angenommen“ bestätigt die Übergabe an den SMTP-Server, nicht die Zustellung im Posteingang. Neue Statuswerte erscheinen mit „Aktualisieren“. Links werden vor jedem Versuch erneut geprüft; abgelaufene oder widerrufene Freigaben werden nicht versendet.")}
      </p>
    </section>
  );
}
