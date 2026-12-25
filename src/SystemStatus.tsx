import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Database,
  HardDrive,
  Archive,
} from "lucide-react";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";

type Snapshot = {
  version: string;
  checkedAt: number;
  ready: boolean;
  database: { ok: boolean };
  files: {
    ok: boolean;
    configured: boolean;
    capacity: { totalBytes: number; freeBytes: number } | null;
  };
  usage: {
    kind: "attachments" | "templates" | "versions";
    count: number;
    bytes: number;
  }[];
  backup?: Backup;
  storage?: Storage;
  process?: {
    uptimeSeconds: number;
    rssBytes: number;
    heapUsedBytes: number;
    liveConnections: number;
  };
  disk?: { known: boolean; low: boolean; thresholdBytes?: number };
  schema?: { version: number; appVersion: string; expected: number } | null;
  mail?: { failed: number; queued: number; sent: number };
};
function duration(seconds: number) {
  const d = Math.floor(seconds / 86400),
    h = Math.floor((seconds % 86400) / 3600),
    m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} Tg. ${h} Std.` : h ? `${h} Std. ${m} Min.` : `${m} Min.`;
}
type Cleanup = {
  checkedAt: number;
  dryRun: boolean;
  objects: number;
  orphans: number;
  orphanBytes: number;
  removed: number;
  removedBytes: number;
  waiting: number;
  waitingBytes: number;
};
type Storage = {
  teamQuotaBytes: number | null;
  reserveBytes: number | null;
  teams: { id: string; name: string; bytes: number }[];
  cleanup: { last: Cleanup | null; error: string | null };
};
function StorageCard({
  storage,
  onChanged,
}: {
  storage?: Storage;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(""),
    [result, setResult] = useState<Cleanup>(),
    [error, setError] = useState("");
  if (!storage) return null;
  const quota = storage.teamQuotaBytes;
  async function run(dryRun: boolean) {
    setBusy(dryRun ? "Prüfe …" : "Räume auf …");
    setError("");
    try {
      const value = await api<Cleanup>("/admin/storage/cleanup", "POST", {
        dryRun,
      });
      setResult(value);
      if (!dryRun) onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const shown = result ?? storage.cleanup.last;
  return (
    <article className="settings-card">
      <h2>
        <HardDrive size={20} aria-hidden="true" /> Speicher der Teams
      </h2>
      <p>
        {quota
          ? `Kontingent je Team: ${size(quota)}. Uploads darüber werden mit einem Hinweis abgelehnt.`
          : "Kein Kontingent je Team gesetzt (WIBO_TEAM_STORAGE_MB)."}{" "}
        {storage.reserveBytes
          ? `Uploads stoppen, wenn weniger als ${size(storage.reserveBytes)} frei wären.`
          : ""}
      </p>
      {storage.teams.length > 0 && (
        <dl className="system-usage">
          {storage.teams.map((team) => {
            const near = quota && team.bytes >= quota * 0.9;
            return (
              <div key={team.id}>
                <dt>
                  {near && <AlertTriangle size={14} aria-label="Fast voll" />}{" "}
                  {team.name}
                </dt>
                <dd>
                  {size(team.bytes)}
                  {quota ? ` von ${size(quota)}` : ""}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <h3>Nicht mehr benötigte Dateien</h3>
      <p>
        Dateien, die kein Board, keine Vorlage und kein gespeicherter Stand mehr
        verwendet, werden täglich um 04:15 Uhr entfernt – frühestens zwei Tage
        nachdem sie frei geworden sind, damit laufende Sicherungen vollständig
        bleiben.
      </p>
      {shown && (
        <p role="status">
          {shown.dryRun ? "Prüfung" : "Letzter Lauf"}{" "}
          {new Date(shown.checkedAt).toLocaleString("de-DE")}: {shown.orphans}{" "}
          ungenutzt ({size(shown.orphanBytes)}),{" "}
          {shown.dryRun
            ? `davon ${shown.waiting} noch in der Wartezeit`
            : `${shown.removed} entfernt (${size(shown.removedBytes)}), ${shown.waiting} warten noch`}
          .
        </p>
      )}
      {storage.cleanup.error && (
        <p className="error">Letzter Fehler: {storage.cleanup.error}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="system-actions">
        <button disabled={!!busy} onClick={() => void run(true)}>
          Prüfen
        </button>
        <button disabled={!!busy} onClick={() => void run(false)}>
          Jetzt aufräumen
        </button>
        {busy && <span role="status">{busy}</span>}
      </div>
    </article>
  );
}
type Backup = {
  configured: boolean;
  ok?: boolean;
  pending?: boolean;
  stale?: boolean;
  checkedAt?: string;
  lastSuccess?: { time: string; name: string; bytes: number } | null;
  count?: number;
  keepDays?: number;
  schedule?: string;
  error?: string;
  offsite?: {
    enabled: boolean;
    problem: boolean;
    error: string | null;
    lastSuccess: number | null;
  };
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
function BackupCard({ backup }: { backup?: Backup }) {
  let headline: string, detail: string;
  if (!backup?.configured) {
    headline = "Nicht eingerichtet";
    detail =
      "Diese Instanz hat keinen automatischen Sicherungsdienst. Die Compose-Vorlage ab WiBo 0.4 enthält ihn; alternativ manuell sichern (siehe Betriebsanleitung).";
  } else if (backup.pending) {
    headline = "Erste Sicherung läuft";
    detail =
      "Der Sicherungsdienst ist eingerichtet, hat aber noch keine Sicherung abgeschlossen.";
  } else if (backup.ok) {
    headline = "Aktuell";
    detail = `Täglich um ${backup.schedule} Uhr, Aufbewahrung ${backup.keepDays} Tage, ${backup.count} Sicherung(en) vorhanden.`;
  } else if (backup.error) {
    headline = "Letzte Sicherung fehlgeschlagen";
    detail = `${backup.error} Details stehen im Log des Containers „backup“.`;
  } else {
    headline = "Überfällig";
    detail =
      "Seit über 26 Stunden wurde keine Sicherung abgeschlossen. Läuft der Container „backup“?";
  }
  const healthy =
    backup?.configured &&
    (backup.ok || backup.pending) &&
    !backup.offsite?.problem;
  return (
    <article className="settings-card" data-state={healthy ? "ok" : "warning"}>
      <h2>
        <Archive size={20} aria-hidden="true" /> Automatische Sicherung
      </h2>
      <strong>
        {healthy ? null : <AlertTriangle size={16} aria-hidden="true" />}{" "}
        {headline}
      </strong>
      <p>{detail}</p>
      {backup?.lastSuccess && (
        <p>
          Letzte erfolgreiche Sicherung: {when(backup.lastSuccess.time)} ·{" "}
          {size(backup.lastSuccess.bytes)}
        </p>
      )}
      {backup?.offsite?.enabled ? (
        <p>
          {backup.offsite.problem && (
            <AlertTriangle size={16} aria-hidden="true" />
          )}{" "}
          Externe Sicherung:{" "}
          {backup.offsite.problem
            ? backup.offsite.error || "Übertragung überfällig"
            : `zuletzt übertragen ${backup.offsite.lastSuccess ? new Date(backup.offsite.lastSuccess).toLocaleString("de-DE") : "noch nie"}`}
        </p>
      ) : (
        backup?.configured && (
          <p className="muted">
            Sicherungen liegen im Volume „wibo-backups“ auf demselben Server.
            Für echte Ausfallsicherheit unter „Externe Sicherung“ einen
            S3-Speicher einrichten.
          </p>
        )
      )}
    </article>
  );
}
function size(bytes: number) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: unit ? 1 : 0 }).format(bytes)} ${units[unit]}`;
}
const labels = {
  attachments: "Boarddateien",
  templates: "Vorlagenbilder",
  versions: "Bilder gespeicherter Stände",
};

export function SystemStatus() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!loading && restoreFocus.current) {
      restoreFocus.current = false;
      if (document.activeElement === document.body)
        refreshButton.current?.focus();
    }
  }, [loading]);
  async function refresh() {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setError("");
    try {
      const value = await requestWithDeadline(
        (signal) =>
          api<Snapshot>("/admin/system", "GET", undefined, { signal }),
        request.signal,
      );
      if (!request.signal.aborted) setSnapshot(value);
    } catch (e) {
      if (!request.signal.aborted) setError((e as Error).message);
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    void refresh();
    return () => {
      const pending = controller.current;
      controller.current = null;
      pending?.abort();
    };
  }, []);
  return (
    <section
      className="admin-settings system-status"
      aria-labelledby="system-title"
    >
      <div className="system-heading">
        <h1 id="system-title">
          <Activity aria-hidden="true" /> Systemstatus
        </h1>
        <button
          ref={refreshButton}
          onClick={() => {
            restoreFocus.current = true;
            void refresh();
          }}
          disabled={loading}
          aria-label="Systemstatus aktualisieren"
        >
          <RefreshCw size={18} aria-hidden="true" /> Aktualisieren
        </button>
      </div>
      <p>Version und Betriebsbereitschaft dieser WiBo-Instanz.</p>
      <div role="status" aria-live="polite">
        {loading
          ? "Status wird geprüft …"
          : snapshot
            ? `Zuletzt geprüft: ${new Date(snapshot.checkedAt).toLocaleString("de-DE")}`
            : "Noch kein Prüfstand verfügbar."}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {snapshot
            ? "Der angezeigte Stand stammt aus der letzten erfolgreichen Abfrage."
            : "Bitte erneut aktualisieren."}
        </p>
      )}
      {snapshot && (
        <>
          <div className="system-summary settings-card">
            {snapshot.ready ? (
              <CheckCircle2 aria-hidden="true" />
            ) : (
              <AlertTriangle aria-hidden="true" />
            )}
            <div>
              <strong>
                {snapshot.ready ? "Betriebsbereit" : "Betrieb eingeschränkt"}
              </strong>
              <p>
                WiBo {snapshot.version}
                {snapshot.schema &&
                  ` · Datenbankschema ${snapshot.schema.version}`}
              </p>
            </div>
          </div>
          <div className="system-checks">
            <article className="settings-card">
              <h2>
                <Database size={20} aria-hidden="true" /> Datenbank
              </h2>
              <strong>
                {snapshot.database.ok ? "Erreichbar" : "Nicht erreichbar"}
              </strong>
              <p>Verbindung zur Datenbank geprüft.</p>
            </article>
            <article className="settings-card">
              <h2>
                <HardDrive size={20} aria-hidden="true" /> Dateiablage
              </h2>
              <strong>
                {!snapshot.files.configured
                  ? "Datenbankablage"
                  : snapshot.files.ok
                    ? "Lesen und Schreiben möglich"
                    : "Lesen oder Schreiben fehlgeschlagen"}
              </strong>
              <p>
                {!snapshot.files.configured
                  ? "Diese Instanz verwendet kein separates Dateivolume."
                  : snapshot.files.ok
                    ? "Eine temporäre Prüfdatei wurde geschrieben, gelesen und entfernt."
                    : "Volume-Einbindung, Dateirechte und freien Speicherplatz prüfen. Weitere Hinweise stehen in den Container-Logs."}
              </p>
            </article>
          </div>
          {snapshot.files.capacity && (
            <article
              className="settings-card"
              data-state={snapshot.disk?.low ? "warning" : "ok"}
            >
              <h2>
                {snapshot.disk?.low && (
                  <AlertTriangle size={20} aria-hidden="true" />
                )}{" "}
                Freier Speicherplatz
              </h2>
              {snapshot.disk?.low && (
                <p className="error">
                  Speicherplatz wird knapp (Warnschwelle{" "}
                  {size(snapshot.disk.thresholdBytes || 0)}). Alle Admins
                  erhalten eine Mail.
                </p>
              )}
              <p>
                <strong>{size(snapshot.files.capacity.freeBytes)}</strong> frei
                von {size(snapshot.files.capacity.totalBytes)}
              </p>
              <p>
                Werte des Datenträgers hinter der Dateiablage. Andere
                Anwendungen können denselben Speicher nutzen; dies ist keine
                WiBo-Speicherquote.
              </p>
            </article>
          )}
          {snapshot.process && (
            <article
              className="settings-card"
              data-state={snapshot.mail?.failed ? "warning" : "ok"}
            >
              <h2>
                <Activity size={20} aria-hidden="true" /> Betrieb
              </h2>
              <dl className="system-usage">
                <div>
                  <dt>Läuft seit</dt>
                  <dd>{duration(snapshot.process.uptimeSeconds)}</dd>
                </div>
                <div>
                  <dt>Arbeitsspeicher der App</dt>
                  <dd>{size(snapshot.process.rssBytes)}</dd>
                </div>
                <div>
                  <dt>Live-Verbindungen</dt>
                  <dd>{snapshot.process.liveConnections}</dd>
                </div>
                {snapshot.mail && (
                  <div>
                    <dt>Mails (7 Tage)</dt>
                    <dd>
                      {snapshot.mail.sent} gesendet · {snapshot.mail.queued}{" "}
                      wartend · {snapshot.mail.failed} fehlgeschlagen
                    </dd>
                  </div>
                )}
              </dl>
              {!!snapshot.mail?.failed && (
                <p className="error">
                  Es gibt fehlgeschlagene Mails. Unter Mailausgang Ursache
                  prüfen und Mailversand testen.
                </p>
              )}
            </article>
          )}
          <BackupCard backup={snapshot.backup} />
          <StorageCard
            storage={snapshot.storage}
            onChanged={() => void refresh()}
          />
          <article className="settings-card">
            <h2>Gespeicherte Dateiverweise</h2>
            <dl className="system-usage">
              {snapshot.usage.map((item) => (
                <div key={item.kind}>
                  <dt>{labels[item.kind]}</dt>
                  <dd>
                    {item.count.toLocaleString("de-DE")} · {size(item.bytes)}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              Mehrfach verwendete Inhalte zählen hier pro Verweis. Gleiche
              Inhalte können sich eine Datei teilen; nicht mehr referenzierte
              Dateien sind nicht mitgezählt.
            </p>
          </article>
          <p className="muted">
            Betriebsprüfungen werden höchstens alle zehn Sekunden wiederholt.
            Sie ersetzen weder eine vollständige Dateiprüfung noch eine
            Sicherung.
          </p>
        </>
      )}
    </section>
  );
}
