import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Dialog } from "./Dialog";
import { GuestAuditDetails } from "./GuestAuditDetails";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import {
  auditActions,
  auditRetentionDays,
  type AuditEntry,
  type AuditPage,
} from "../shared/audit.mjs";
export type GuestHistoryTarget = { id: string; name: string };
export function GuestHistoryDialog({
  target,
  onClose,
}: {
  target: GuestHistoryTarget;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<AuditEntry[]>([]),
    [next, setNext] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const generation = useRef(0),
    controller = useRef<AbortController | null>(null);
  async function read(more = false) {
    controller.current?.abort();
    controller.current = new AbortController();
    const ticket = ++generation.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ target: target.id });
    if (more && next) params.set("before", next);
    try {
      const page = await requestWithDeadline(
        (signal) =>
          api<AuditPage>(`/admin/audit?${params}`, "GET", undefined, {
            signal,
          }),
        controller.current.signal,
      );
      if (ticket !== generation.current) return;
      setEntries((previous) =>
        more ? [...previous, ...page.entries] : page.entries,
      );
      setNext(page.next);
    } catch (reason) {
      if (ticket === generation.current) {
        setError((reason as Error).message);
        if ([401, 403].includes((reason as { status: number }).status)) {
          setEntries([]);
          setNext(null);
        }
      }
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    void read();
    return () => {
      ++generation.current;
      controller.current?.abort();
    };
  }, [target.id]);
  return (
    <div
      className="guest-history-dialog"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Gastlinkverlauf")} busy={false} onClose={onClose}>
        <p>
          <strong>{target.name}</strong>
        </p>
        <p>
          {uiText("Erfasste Änderungen der letzten")} {auditRetentionDays} {uiText("Tage. Namen, Team und Board zeigen den Stand zum Zeitpunkt der jeweiligen Änderung.")}
        </p>
        <div className="actions">
          <button disabled={loading} onClick={() => void read()}>
            <RefreshCw size={17} /> {uiText("Verlauf aktualisieren")}
          </button>
          <span role="status">
            {loading
              ? uiText("Verlauf wird geladen …")
              : uiText("{0} Einträge geladen", entries.length)}
          </span>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!loading && !error && !entries.length && (
          <p>
            {uiText("In diesem Zeitraum sind keine Änderungen erfasst. Frühere Aktionen wurden nicht rückwirkend protokolliert.")}
          </p>
        )}
        <ol
          className="guest-history-list"
          aria-label={uiText("Gastlinkänderungen")}
          aria-busy={loading}
        >
          {entries.map((entry) => (
            <li key={entry.id}>
              <time dateTime={new Date(entry.created).toISOString()}>
                {new Date(entry.created).toLocaleString(uiLocale())}
              </time>
              <strong>{auditActions[entry.action] || entry.action}</strong>
              <span>
                {entry.actor_name} · {entry.target_name}
              </span>
              <GuestAuditDetails details={entry.guest_details} expanded />
            </li>
          ))}
        </ol>
        {next && (
          <button disabled={loading} onClick={() => void read(true)}>
            {uiText("Weitere 50 Änderungen laden")}
          </button>
        )}
      </Dialog>
    </div>
  );
}
