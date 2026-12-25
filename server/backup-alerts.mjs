import { backupStatus } from "./backup-service.mjs";

const hour = 3600000,
  day = 24 * hour;

const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString("de-DE", {
        timeZone: process.env.TZ || "Europe/Berlin",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "noch nie";

export function alertMessage(status, origin, state, scope = "local") {
  const last = when(status.lastSuccess?.time);
  const admin = `${origin}/`;
  if (state === "resolved")
    return {
      subject: "WiBo: Sicherung wieder erfolgreich",
      text: `Die automatische Sicherung von WiBo (${origin}) läuft wieder.\n\nLetzte erfolgreiche Sicherung: ${last}.\n\nDen Stand zeigt die Administration unter Systemstatus: ${admin}`,
    };
  if (scope === "offsite")
    return {
      subject: "WiBo: Externe Sicherung fehlgeschlagen",
      text: `${status.error}\n\nInstanz: ${origin}\nLetzte erfolgreiche Übertragung: ${last}.\n\nDie lokalen Sicherungen laufen weiter. Bitte Zugangsdaten und Bucket unter Administration → Externe Sicherung prüfen und dort die Verbindung testen.\n\nSolange das Problem besteht, kommt diese Erinnerung einmal täglich. Sobald die Übertragung wieder gelingt, folgt eine Entwarnung.`,
    };
  const reason = status.error
    ? `Die letzte automatische Sicherung ist fehlgeschlagen:\n${status.error}`
    : "Seit über 26 Stunden wurde keine automatische Sicherung abgeschlossen. Läuft der Container „backup“?";
  return {
    subject: status.error
      ? "WiBo: Sicherung fehlgeschlagen"
      : "WiBo: Sicherung überfällig",
    text: `${reason}\n\nInstanz: ${origin}\nLetzte erfolgreiche Sicherung: ${last}.\n\nBitte das Protokoll des Containers „backup“ prüfen. Den Stand zeigt die Administration unter Systemstatus: ${admin}\n\nSolange das Problem besteht, kommt diese Erinnerung einmal täglich. Sobald wieder eine Sicherung gelingt, folgt eine Entwarnung.`,
  };
}

/**
 * Watches the backup status and mails all active administrators once per
 * incident, a daily reminder while it lasts, and an all-clear afterwards.
 * An incident is identified by the last successful backup it follows, so a
 * restart does not resend and a new failure after recovery alerts again.
 */
export function createBackupAlerts(
  db,
  {
    queue,
    backupDir,
    origin,
    now = Date.now,
    intervalMs = 10 * 60000,
    autoStart = true,
    read = backupStatus,
    offsiteStatus,
  },
) {
  let timer,
    running,
    stopped = false;
  async function check() {
    if (!backupDir) return { sent: 0 };
    let status = await read(backupDir, now());
    // Not configured or the very first run is still in progress: nothing to report.
    if (!status.configured || status.pending) return { sent: 0 };
    let scope = "local";
    if (status.ok && offsiteStatus) {
      const remote = await offsiteStatus();
      if (remote.problem) {
        scope = "offsite";
        status = {
          ok: false,
          error: remote.error
            ? `Die Übertragung in den externen Speicher ist fehlgeschlagen: ${remote.error}`
            : "Die neueste Sicherung wurde seit über sechs Stunden nicht in den externen Speicher übertragen.",
          lastSuccess: remote.lastSuccess
            ? { time: new Date(remote.lastSuccess).toISOString() }
            : null,
        };
      }
    }
    const incident = status.ok
      ? ""
      : `${scope === "offsite" ? "offsite:" : ""}after:${status.lastSuccess?.time || "none"}`;
    const c = await db.connect();
    let sent = 0,
      state;
    try {
      await c.query("BEGIN");
      const current = (
        await c.query(
          "SELECT incident,notified FROM backup_alert_state WHERE id=1 FOR UPDATE",
        )
      ).rows[0] || { incident: "", notified: 0 };
      if (incident) {
        const repeat =
          current.incident === incident &&
          now() - Number(current.notified) < day;
        if (repeat) {
          await c.query("ROLLBACK");
          return { sent: 0 };
        }
        state = "alert";
      } else {
        if (!current.incident) {
          await c.query("ROLLBACK");
          return { sent: 0 };
        }
        state = "resolved";
      }
      const admins = (
        await c.query(
          "SELECT id,email FROM users WHERE admin=true AND disabled=false ORDER BY email",
        )
      ).rows;
      const message = alertMessage(status, origin, state, scope);
      for (const admin of admins) {
        await queue.enqueue(c, {
          kind: "backup",
          recipient: admin.email,
          actor: "WiBo-Sicherung",
          subject: message.subject,
          text: message.text,
          metadata: {
            userId: admin.id,
            incident: (incident || current.incident).slice(0, 100),
            state,
          },
          expires: now() + day,
        });
        sent++;
      }
      await c.query(
        "INSERT INTO backup_alert_state (id,incident,notified) VALUES (1,$1,$2) ON CONFLICT (id) DO UPDATE SET incident=$1,notified=$2",
        [incident, now()],
      );
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      c.release();
    }
    if (sent) queue.wake?.();
    return { sent, state };
  }
  function tick() {
    if (stopped || running) return running;
    running = check()
      .catch((error) => {
        console.error(`Sicherungsmeldung fehlgeschlagen: ${error.message}`);
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  }
  if (autoStart && backupDir) {
    timer = setInterval(() => void tick(), intervalMs);
    timer.unref();
    // Give the database schema and mail settings a moment after startup.
    setTimeout(() => void tick(), 30000).unref();
  }
  return {
    check,
    async close() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
