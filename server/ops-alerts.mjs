import { uiText, uiLocale } from "../shared/i18n.mjs";
const day = 24 * 3600000;

const size = (bytes) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: unit ? 1 : 0 }).format(bytes)} ${units[unit]}`;
};

/**
 * Disk space is low when less than 10 % of the volume or less than twice the
 * upload reserve is free (default reserve 1 GB → warning below 2 GB).
 */
export function diskState(capacity, reserveBytes = 0) {
  if (!capacity?.totalBytes) return { known: false, low: false };
  const threshold = Math.max(
    capacity.totalBytes * 0.1,
    (reserveBytes || 0) * 2,
  );
  return {
    known: true,
    low: capacity.freeBytes < threshold,
    freeBytes: capacity.freeBytes,
    totalBytes: capacity.totalBytes,
    thresholdBytes: Math.round(threshold),
  };
}

export function diskMessage(disk, origin, state) {
  if (state === "resolved")
    return {
      subject: uiText("WiBo: Speicherplatz wieder ausreichend"),
      text: uiText("Auf dem Datenträger der WiBo-Instanz {0} ist wieder genug Platz frei ({1} von {2}).", origin, size(disk.freeBytes), size(disk.totalBytes)),
    };
  return {
    subject: uiText("WiBo: Speicherplatz wird knapp"),
    text: uiText("Auf dem Datenträger der WiBo-Instanz {0} sind nur noch {1} von {2} frei (Warnschwelle {3}).\n\nWird der Platz knapp, nimmt WiBo keine Uploads mehr an; Datenbank und Sicherungen können ausfallen.\n\nMöglichkeiten: Datenträger vergrößern, unter Administration → Systemstatus ungenutzte Dateien aufräumen, Teamkontingente setzen oder alte Sicherungen extern auslagern.\n\nSolange der Platz knapp bleibt, kommt diese Erinnerung einmal täglich.", origin, size(disk.freeBytes), size(disk.totalBytes), size(disk.thresholdBytes)),
  };
}

/**
 * Operational alerts besides backups (backup-alerts.mjs). Mails active
 * administrators once per incident, daily while it lasts, and once on recovery.
 */
export function createOpsAlerts(
  db,
  {
    queue,
    origin,
    readCapacity,
    reserveBytes = 0,
    now = Date.now,
    intervalMs = 10 * 60000,
    autoStart = true,
  },
) {
  let timer,
    running,
    stopped = false;
  async function notify(name, incident, message, state) {
    const c = await db.connect();
    let sent = 0;
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO ops_alert_state (name) VALUES ($1) ON CONFLICT DO NOTHING",
        [name],
      );
      const current = (
        await c.query(
          "SELECT incident,notified FROM ops_alert_state WHERE name=$1 FOR UPDATE",
          [name],
        )
      ).rows[0];
      const skip = incident
        ? current.incident === incident &&
          now() - Number(current.notified) < day
        : !current.incident;
      if (skip) {
        await c.query("ROLLBACK");
        return 0;
      }
      const admins = (
        await c.query(
          "SELECT id,email FROM users WHERE admin=true AND disabled=false ORDER BY email",
        )
      ).rows;
      const text = message(incident ? "alert" : "resolved");
      for (const admin of admins) {
        await queue.enqueue(c, {
          kind: "ops",
          recipient: admin.email,
          actor: "WiBo-Betrieb",
          subject: text.subject,
          text: text.text,
          metadata: {
            userId: admin.id,
            topic: name,
            state: incident ? "alert" : "resolved",
          },
          expires: now() + day,
        });
        sent++;
      }
      await c.query(
        "UPDATE ops_alert_state SET incident=$2,notified=$3 WHERE name=$1",
        [name, incident, now()],
      );
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      c.release();
    }
    if (sent) queue.wake?.();
    return sent;
  }
  async function check() {
    const results = {};
    const capacity = await readCapacity().catch(() => null);
    const disk = diskState(capacity, reserveBytes);
    if (disk.known)
      results.disk = await notify(
        "disk",
        disk.low ? "low" : "",
        (state) => diskMessage(disk, origin, state),
        disk.low ? "alert" : "resolved",
      );
    return results;
  }
  function tick() {
    if (stopped || running) return running;
    running = check()
      .catch((error) =>
        console.error(uiText("Betriebsmeldung fehlgeschlagen: {0}", error.message)),
      )
      .finally(() => {
        running = undefined;
      });
    return running;
  }
  if (autoStart) {
    timer = setInterval(() => void tick(), intervalMs);
    timer.unref();
    setTimeout(() => void tick(), 60000).unref();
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
