import { useEffect, useState } from "react";
import { CloudUpload, AlertTriangle, CheckCircle2 } from "lucide-react";
import { api } from "./api";
import { fileSize } from "./file-library";

type Config = {
  enabled: boolean;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  pathStyle: boolean;
  keepDays: number;
};
type Status = {
  enabled: boolean;
  configured: boolean;
  lastSuccess: number | null;
  lastAttempt: number | null;
  error: string | null;
  overdue: boolean;
  problem: boolean;
  uploads: number;
  newest: { name: string; time: number; bytes: number } | null;
  keepDays: number;
};
type View = {
  config: Config;
  hasSecret: boolean;
  revision: number;
  available: boolean;
  status: Status;
};
const when = (time: number | null) =>
  time ? new Date(time).toLocaleString("de-DE") : "noch nie";

export function OffsiteBackup() {
  const [view, setView] = useState<View>();
  const [form, setForm] = useState<Config>();
  const [secret, setSecret] = useState(""),
    [clearSecret, setClearSecret] = useState(false);
  const [busy, setBusy] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  async function load() {
    const next = await api<View>("/admin/offsite");
    setView(next);
    setForm(next.config);
    setSecret("");
    setClearSecret(false);
  }
  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, []);
  async function action(label: string, run: () => Promise<void>) {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await run();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  if (!view || !form)
    return (
      <section className="admin-settings">
        <h1>
          <CloudUpload size={26} /> Externe Sicherung
        </h1>
        <p role="status">{error || "Wird geladen …"}</p>
      </section>
    );
  const dirty =
    JSON.stringify(form) !== JSON.stringify(view.config) ||
    !!secret ||
    clearSecret;
  const field = (key: keyof Config, label: string, hint?: string) => (
    <label key={key}>
      {label}
      <input
        value={String(form[key])}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
  const status = view.status;
  return (
    <section className="admin-settings offsite-backup">
      <h1>
        <CloudUpload size={26} /> Externe Sicherung
      </h1>
      <p>
        Überträgt jede neue automatische Sicherung zusätzlich in einen
        S3-kompatiblen Speicher (zum Beispiel Hetzner Object Storage, IONOS,
        Backblaze B2, Wasabi, MinIO oder AWS). Datenbank und Dateien werden vor
        der Übertragung mit dem Einrichtungsschlüssel dieser Instanz
        verschlüsselt.
      </p>
      {!view.available && (
        <p className="library-notice" role="status">
          Diese Instanz hat keinen automatischen Sicherungsdienst. Die
          Einstellungen lassen sich speichern, übertragen wird erst mit dem
          Dienst „backup“ der Compose-Vorlage.
        </p>
      )}
      <article
        className="settings-card"
        data-state={status.problem ? "warning" : "ok"}
      >
        <h2>
          {status.problem ? (
            <AlertTriangle size={20} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={20} aria-hidden="true" />
          )}{" "}
          {!status.enabled
            ? "Ausgeschaltet"
            : status.problem
              ? status.error
                ? "Letzte Übertragung fehlgeschlagen"
                : "Übertragung überfällig"
              : "Aktuell"}
        </h2>
        {status.error && <p className="error">{status.error}</p>}
        <p>
          Letzte erfolgreiche Übertragung: {when(status.lastSuccess)}
          {status.newest &&
            ` · neueste Sicherung ${status.newest.name} (${fileSize(status.newest.bytes)})`}
          {status.uploads ? ` · ${status.uploads} im Speicher` : ""}
        </p>
        <p className="muted">
          Neue Sicherungen werden innerhalb von zehn Minuten übertragen. Bei
          Problemen erhalten alle Admins eine Mail.
        </p>
      </article>
      <form
        className="settings-card"
        onSubmit={(e) => {
          e.preventDefault();
          void action("Speichere …", async () => {
            const next = await api<View>("/admin/offsite", "PUT", {
              ...form,
              keepDays: Number(form.keepDays),
              revision: view.revision,
              ...(secret ? { secretAccessKey: secret } : {}),
              ...(clearSecret ? { clearSecret: true } : {}),
            });
            setView(next);
            setForm(next.config);
            setSecret("");
            setClearSecret(false);
            setMessage("Gespeichert.");
          });
        }}
      >
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          />{" "}
          Externe Sicherung aktiv
        </label>
        <div className="settings-grid">
          {field(
            "endpoint",
            "Endpunkt",
            "z. B. fsn1.your-objectstorage.com – https:// wird ergänzt",
          )}
          {field("region", "Region", "z. B. fsn1, eu-central-1 oder auto")}
          {field("bucket", "Bucket")}
          {field("prefix", "Pfad im Bucket", "z. B. wibo/ – leer für Wurzel")}
          {field("accessKeyId", "Access Key ID")}
          <label>
            Secret Access Key
            <input
              type="password"
              autoComplete="new-password"
              value={secret}
              disabled={clearSecret}
              placeholder={
                view.hasSecret
                  ? "Gespeichert · leer lassen zum Beibehalten"
                  : "Secret Access Key"
              }
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          <label>
            Aufbewahrung im Speicher (Tage)
            <input
              type="number"
              min={1}
              max={3650}
              value={form.keepDays}
              onChange={(e) =>
                setForm({ ...form, keepDays: Number(e.target.value) })
              }
            />
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.pathStyle}
            onChange={(e) => setForm({ ...form, pathStyle: e.target.checked })}
          />{" "}
          Pfadstil-Adressen (für MinIO und viele kleinere Anbieter nötig;
          Hetzner und AWS funktionieren mit beidem)
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            disabled={!view.hasSecret}
            checked={clearSecret}
            onChange={(e) => {
              setClearSecret(e.target.checked);
              if (e.target.checked) setSecret("");
            }}
          />{" "}
          Gespeicherten Secret Access Key entfernen
        </label>
        {form.endpoint.startsWith("http://") && (
          <p className="library-notice">
            Ohne HTTPS sind Verbindungsdaten im Netz lesbar. Die Sicherungen
            selbst bleiben verschlüsselt.
          </p>
        )}
        <p className="muted">
          Wichtig: Ohne den Einrichtungsschlüssel (WIBO_SETUP_KEY) lassen sich
          die externen Sicherungen nicht entschlüsseln. Ihn getrennt vom Server
          aufbewahren. Der Zugang braucht Lese-, Schreib-, Listen- und
          Löschrechte für den Bucket; ältere Sicherungen werden nach der
          Aufbewahrungszeit entfernt, die neueste bleibt immer erhalten.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <div className="system-actions">
          <button type="submit" disabled={!!busy || !dirty}>
            Speichern
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              void action("Teste Verbindung …", async () => {
                const { enabled, keepDays, ...rest } = form;
                const result = await api<{ ok: boolean; error?: string }>(
                  "/admin/offsite/test",
                  "POST",
                  { ...rest, ...(secret ? { secretAccessKey: secret } : {}) },
                );
                if (result.ok)
                  setMessage(
                    "Verbindung erfolgreich: Schreiben, Lesen, Auflisten und Löschen funktionieren.",
                  );
                else throw new Error(result.error);
              })
            }
          >
            Verbindung testen
          </button>
          <button
            type="button"
            disabled={
              !!busy || dirty || !view.config.enabled || !view.available
            }
            onClick={() =>
              void action("Übertrage …", async () => {
                const result = await api<{
                  result: { uploaded: number; removed?: number };
                  status: Status;
                }>("/admin/offsite/sync", "POST", {});
                setView({ ...view, status: result.status });
                setMessage(
                  result.result.uploaded
                    ? `${result.result.uploaded} Sicherung(en) übertragen.`
                    : "Alles bereits übertragen.",
                );
              })
            }
          >
            Jetzt übertragen
          </button>
          {busy && <span role="status">{busy}</span>}
        </div>
      </form>
    </section>
  );
}
