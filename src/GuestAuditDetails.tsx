import { uiText, uiLocale } from "../shared/i18n.mjs";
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
        {uiText("Boardzuordnung und Vergleich wurden für diesen älteren Eintrag noch nicht erfasst.")}
      </small>
    );
  const state = (value: GuestAuditState | undefined, missing: string) =>
    value ? (
      <>
        <span>{value.label}</span>
        <span>{guestRoleName(value.role)}</span>
        <span>
          {uiText("Gültig bis")} {new Date(value.expires).toLocaleString(uiLocale())}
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
        <summary>{uiText("Änderungsdetails")}</summary>
        <div className="guest-audit-comparison">
          <div>
            <strong>{uiText("Vorher")}</strong>
            {state(details.before, uiText("Noch nicht angelegt"))}
          </div>
          <div>
            <strong>{uiText("Nachher")}</strong>
            {state(details.after, uiText("Widerrufen"))}
          </div>
        </div>
      </details>
    </div>
  );
}
