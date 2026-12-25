import { uiText, uiLocale } from "../shared/i18n.mjs";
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
  return d ? uiText("{0} Tg. {1} Std.", d, h) : h ? uiText("{0} Std. {1} Min.", h, m) : uiText("{0} Min.", m);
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
    setBusy(dryRun ? uiText("Prüfe …") : uiText("Räume auf …"));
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
        <HardDrive size={20} aria-hidden="true" /> {uiText("Speicher der Teams")}
      </h2>
      <p>
        {quota
          ? uiText("Kontingent je Team: {0}. Uploads darüber werden mit einem Hinweis abgelehnt.", size(quota))
          : uiText("Kein Kontingent je Team gesetzt (WIBO_TEAM_STORAGE_MB).")}{" "}
        {storage.reserveBytes
          ? uiText("Uploads stoppen, wenn weniger als {0} frei wären.", size(storage.reserveBytes))
          : ""}
      </p>
      {storage.teams.length > 0 && (
        <dl className="system-usage">
          {storage.teams.map((team) => {
            const near = quota && team.bytes >= quota * 0.9;
            return (
              <div key={team.id}>
                <dt>
                  {near && <AlertTriangle size={14} aria-label={uiText("Fast voll")} />}{" "}
                  {team.name}
                </dt>
                <dd>
                  {size(team.bytes)}
                  {quota ? uiText(" von {0}", size(quota)) : ""}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <h3>{uiText("Nicht mehr benötigte Dateien")}</h3>
      <p>
        {uiText("Dateien, die kein Board, keine Vorlage und kein gespeicherter Stand mehr verwendet, werden täglich um 04:15 Uhr entfernt – frühestens zwei Tage nachdem sie frei geworden sind, damit laufende Sicherungen vollständig bleiben.")}
      </p>
      {shown && (
        <p role="status">
          {shown.dryRun ? uiText("Prüfung") : uiText("Letzter Lauf")}{" "}
          {new Date(shown.checkedAt).toLocaleString(uiLocale())}: {shown.orphans}{" "}
          {uiText("ungenutzt (")}{size(shown.orphanBytes)}),{" "}
          {shown.dryRun
            ? uiText("davon {0} noch in der Wartezeit", shown.waiting)
            : uiText("{0} entfernt ({1}), {2} warten noch", shown.removed, size(shown.removedBytes), shown.waiting)}
          .
        </p>
      )}
      {storage.cleanup.error && (
        <p className="error">{uiText("Letzter Fehler:")} {storage.cleanup.error}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="system-actions">
        <button disabled={!!busy} onClick={() => void run(true)}>
          {uiText("Prüfen")}
        </button>
        <button disabled={!!busy} onClick={() => void run(false)}>
          {uiText("Jetzt aufräumen")}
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
  new Date(iso).toLocaleString(uiLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
function BackupCard({ backup }: { backup?: Backup }) {
  let headline: string, detail: string;
  if (!backup?.configured) {
    headline = uiText("Nicht eingerichtet");
    detail =
      uiText("Diese Instanz hat keinen automatischen Sicherungsdienst. Die Compose-Vorlage ab WiBo 0.4 enthält ihn; alternativ manuell sichern (siehe Betriebsanleitung).");
  } else if (backup.pending) {
    headline = uiText("Erste Sicherung läuft");
    detail =
      uiText("Der Sicherungsdienst ist eingerichtet, hat aber noch keine Sicherung abgeschlossen.");
  } else if (backup.ok) {
    headline = uiText("Aktuell");
    detail = uiText("Täglich um {0} Uhr, Aufbewahrung {1} Tage, {2} Sicherung(en) vorhanden.", backup.schedule, backup.keepDays, backup.count);
  } else if (backup.error) {
    headline = uiText("Letzte Sicherung fehlgeschlagen");
    detail = uiText("{0} Details stehen im Log des Containers „backup“.", backup.error);
  } else {
    headline = uiText("Überfällig");
    detail =
      uiText("Seit über 26 Stunden wurde keine Sicherung abgeschlossen. Läuft der Container „backup“?");
  }
  const healthy =
    backup?.configured &&
    (backup.ok || backup.pending) &&
    !backup.offsite?.problem;
  return (
    <article className="settings-card" data-state={healthy ? "ok" : "warning"}>
      <h2>
        <Archive size={20} aria-hidden="true" /> {uiText("Automatische Sicherung")}
      </h2>
      <strong>
        {healthy ? null : <AlertTriangle size={16} aria-hidden="true" />}{" "}
        {headline}
      </strong>
      <p>{detail}</p>
      {backup?.lastSuccess && (
        <p>
          {uiText("Letzte erfolgreiche Sicherung:")} {when(backup.lastSuccess.time)} ·{" "}
          {size(backup.lastSuccess.bytes)}
        </p>
      )}
      {backup?.offsite?.enabled ? (
        <p>
          {backup.offsite.problem && (
            <AlertTriangle size={16} aria-hidden="true" />
          )}{" "}
          {uiText("Externe Sicherung:")}{" "}
          {backup.offsite.problem
            ? backup.offsite.error || uiText("Übertragung überfällig")
            : uiText("zuletzt übertragen {0}", backup.offsite.lastSuccess ? new Date(backup.offsite.lastSuccess).toLocaleString(uiLocale()) : uiText("noch nie"))}
        </p>
      ) : (
        backup?.configured && (
          <p className="muted">
            {uiText("Sicherungen liegen im Volume „wibo-backups“ auf demselben Server. Für echte Ausfallsicherheit unter „Externe Sicherung“ einen S3-Speicher einrichten.")}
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
  return `${new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: unit ? 1 : 0 }).format(bytes)} ${units[unit]}`;
}
const labels = {
  get attachments() { return uiText("Boarddateien"); },
  get templates() { return uiText("Vorlagenbilder"); },
  get versions() { return uiText("Bilder gespeicherter Stände"); },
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
          <Activity aria-hidden="true" /> {uiText("Systemstatus")}
        </h1>
        <button
          ref={refreshButton}
          onClick={() => {
            restoreFocus.current = true;
            void refresh();
          }}
          disabled={loading}
          aria-label={uiText("Systemstatus aktualisieren")}
        >
          <RefreshCw size={18} aria-hidden="true" /> {uiText("Aktualisieren")}
        </button>
      </div>
      <p>{uiText("Version und Betriebsbereitschaft dieser WiBo-Instanz.")}</p>
      <div role="status" aria-live="polite">
        {loading
          ? uiText("Status wird geprüft …")
          : snapshot
            ? uiText("Zuletzt geprüft: {0}", new Date(snapshot.checkedAt).toLocaleString(uiLocale()))
            : uiText("Noch kein Prüfstand verfügbar.")}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {snapshot
            ? uiText("Der angezeigte Stand stammt aus der letzten erfolgreichen Abfrage.")
            : uiText("Bitte erneut aktualisieren.")}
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
                {snapshot.ready ? uiText("Betriebsbereit") : uiText("Betrieb eingeschränkt")}
              </strong>
              <p>
                WiBo {snapshot.version}
                {snapshot.schema &&
                  uiText(" · Datenbankschema {0}", snapshot.schema.version)}
              </p>
            </div>
          </div>
          <div className="system-checks">
            <article className="settings-card">
              <h2>
                <Database size={20} aria-hidden="true" /> {uiText("Datenbank")}
              </h2>
              <strong>
                {snapshot.database.ok ? uiText("Erreichbar") : uiText("Nicht erreichbar")}
              </strong>
              <p>{uiText("Verbindung zur Datenbank geprüft.")}</p>
            </article>
            <article className="settings-card">
              <h2>
                <HardDrive size={20} aria-hidden="true" /> {uiText("Dateiablage")}
              </h2>
              <strong>
                {!snapshot.files.configured
                  ? uiText("Datenbankablage")
                  : snapshot.files.ok
                    ? uiText("Lesen und Schreiben möglich")
                    : uiText("Lesen oder Schreiben fehlgeschlagen")}
              </strong>
              <p>
                {!snapshot.files.configured
                  ? uiText("Diese Instanz verwendet kein separates Dateivolume.")
                  : snapshot.files.ok
                    ? uiText("Eine temporäre Prüfdatei wurde geschrieben, gelesen und entfernt.")
                    : uiText("Volume-Einbindung, Dateirechte und freien Speicherplatz prüfen. Weitere Hinweise stehen in den Container-Logs.")}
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
                {uiText("Freier Speicherplatz")}
              </h2>
              {snapshot.disk?.low && (
                <p className="error">
                  {uiText("Speicherplatz wird knapp (Warnschwelle")}{" "}
                  {size(snapshot.disk.thresholdBytes || 0)}{uiText("). Alle Admins erhalten eine Mail.")}
                </p>
              )}
              <p>
                <strong>{size(snapshot.files.capacity.freeBytes)}</strong> {uiText("frei von")} {size(snapshot.files.capacity.totalBytes)}
              </p>
              <p>
                {uiText("Werte des Datenträgers hinter der Dateiablage. Andere Anwendungen können denselben Speicher nutzen; dies ist keine WiBo-Speicherquote.")}
              </p>
            </article>
          )}
          {snapshot.process && (
            <article
              className="settings-card"
              data-state={snapshot.mail?.failed ? "warning" : "ok"}
            >
              <h2>
                <Activity size={20} aria-hidden="true" /> {uiText("Betrieb")}
              </h2>
              <dl className="system-usage">
                <div>
                  <dt>{uiText("Läuft seit")}</dt>
                  <dd>{duration(snapshot.process.uptimeSeconds)}</dd>
                </div>
                <div>
                  <dt>{uiText("Arbeitsspeicher der App")}</dt>
                  <dd>{size(snapshot.process.rssBytes)}</dd>
                </div>
                <div>
                  <dt>{uiText("Live-Verbindungen")}</dt>
                  <dd>{snapshot.process.liveConnections}</dd>
                </div>
                {snapshot.mail && (
                  <div>
                    <dt>{uiText("Mails (7 Tage)")}</dt>
                    <dd>
                      {snapshot.mail.sent} {uiText("gesendet ·")} {snapshot.mail.queued}{" "}
                      {uiText("wartend ·")} {snapshot.mail.failed} {uiText("fehlgeschlagen")}
                    </dd>
                  </div>
                )}
              </dl>
              {!!snapshot.mail?.failed && (
                <p className="error">
                  {uiText("Es gibt fehlgeschlagene Mails. Unter Mailausgang Ursache prüfen und Mailversand testen.")}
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
            <h2>{uiText("Gespeicherte Dateiverweise")}</h2>
            <dl className="system-usage">
              {snapshot.usage.map((item) => (
                <div key={item.kind}>
                  <dt>{labels[item.kind]}</dt>
                  <dd>
                    {item.count.toLocaleString(uiLocale())} · {size(item.bytes)}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              {uiText("Mehrfach verwendete Inhalte zählen hier pro Verweis. Gleiche Inhalte können sich eine Datei teilen; nicht mehr referenzierte Dateien sind nicht mitgezählt.")}
            </p>
          </article>
          <p className="muted">
            {uiText("Betriebsprüfungen werden höchstens alle zehn Sekunden wiederholt. Sie ersetzen weder eine vollständige Dateiprüfung noch eine Sicherung.")}
          </p>
        </>
      )}
    </section>
  );
}
