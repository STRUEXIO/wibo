import type {
  GuestAuditDetails as Details,
  GuestAuditState,
} from "../shared/audit.mjs";
import { guestRoleName } from "./guest-library";
export function GuestAuditDetails({
  details,
  expanded = false,
}: {
  details: Details | null;
  expanded?: boolean;
}) {
  if (!details)
    return (
      <small>
        Boardzuordnung und Vergleich wurden für diesen älteren Eintrag noch
        nicht erfasst.
      </small>
    );
  const state = (value: GuestAuditState | undefined, missing: string) =>
    value ? (
      <>
        <span>{value.label}</span>
        <span>{guestRoleName(value.role)}</span>
        <span>
          Gültig bis {new Date(value.expires).toLocaleString("de-DE")}
        </span>
      </>
    ) : (
      <span>{missing}</span>
    );
  return (
    <div className="guest-audit-details">
      <p>
        {details.teamName} · {details.boardTitle}
      </p>
      <details open={expanded}>
        <summary>Änderungsdetails</summary>
        <div className="guest-audit-comparison">
          <div>
            <strong>Vorher</strong>
            {state(details.before, "Noch nicht angelegt")}
          </div>
          <div>
            <strong>Nachher</strong>
            {state(details.after, "Widerrufen")}
          </div>
        </div>
      </details>
    </div>
  );
}
