import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { guestRoleName, type GuestLink } from "./guest-library";
import { GuestLinkReload } from "./GuestLinkReload";

const descriptions = {
  get viewer() { return uiText("Board und Dateien ansehen. Keine Kommentare oder Änderungen."); },
  get commenter() { return uiText("Zusätzlich kommentieren, antworten und eigene Beiträge bearbeiten. Keine Änderungen an Boardinhalten oder Dateien."); },
  get editor() { return uiText("Zusätzlich Boardinhalte und Dateien bearbeiten sowie Workshops steuern."); },
};

export function GuestAccessDialog({
  invite: initialInvite,
  boardId,
  admin = false,
  context,
  onClose,
  onSaved,
  onBusyChange,
}: {
  invite: GuestLink;
  boardId: string;
  admin?: boolean;
  context?: string;
  onClose: () => void;
  onSaved: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [invite, setInvite] = useState(initialInvite),
    [role, setRole] = useState(initialInvite.role),
    [saving, setBusy] = useState(false),
    [reloading, setReloading] = useState(false),
    [reloaded, setReloaded] = useState(false),
    [expired, setExpired] = useState(false),
    [review, setReview] = useState(false),
    [error, setError] = useState(""),
    [stale, setStale] = useState(false);
  const busy = saving || reloading;
  const alive = useRef(true),
    pending = useRef(false),
    field = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  useEffect(() => {
    if (reloaded && !busy && !stale) field.current?.focus();
  }, [reloaded, busy, stale]);
  return (
    <div className="guest-access-dialog" onKeyDown={(e) => e.stopPropagation()}>
      <Dialog title={uiText("Gastrechte ändern")} busy={busy} onClose={onClose}>
        <p>
          <strong>{invite.label}</strong>
          {context && (
            <>
              <br />
              {context}
            </>
          )}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || pending.current || stale || role === invite.role)
              return;
            if (!review) {
              setReview(true);
              return;
            }
            pending.current = true;
            setBusy(true);
            setError("");
            void requestWithDeadline((signal) =>
              api(
                `${admin ? "/admin" : ""}/boards/${boardId}/invites/${invite.id}/access`,
                "PATCH",
                { revision: invite.revision, role },
                { signal },
              ),
            )
              .then(() => {
                if (alive.current) onSaved();
              })
              .catch((reason) => {
                if (alive.current) {
                  setError(reason.message);
                  setReloaded(false);
                  setStale([401, 403, 404, 409].includes(reason.status));
                }
              })
              .finally(() => {
                pending.current = false;
                if (alive.current) setBusy(false);
              });
          }}
        >
          <p>
            {uiText("Bisher:")} <strong>{guestRoleName(invite.role)}</strong>
          </p>
          <label>
            {uiText("Neuer Gastzugriff")}
            <select
              ref={field}
              value={role}
              disabled={busy || review || stale}
              onChange={(e) => setRole(e.target.value as GuestLink["role"])}
            >
              {(["viewer", "commenter", "editor"] as const).map((value) => (
                <option key={value} value={value}>
                  {guestRoleName(value)}
                </option>
              ))}
            </select>
          </label>
          <p>{descriptions[role]}</p>
          {review && (
            <p className="guest-replacement-summary">
              <strong>
                {guestRoleName(invite.role)} → {guestRoleName(role)}
              </strong>
              <br />
              {uiText("Diese Änderung gilt für alle Personen mit diesem Link, auch bereits verbundene Gäste. Ihre Ansicht verbindet sich neu und übernimmt die neuen Rechte.")}
            </p>
          )}
          <p>
            {uiText("Der Link bleibt derselbe und gilt weiterhin bis")}{" "}
            {new Date(invite.expires).toLocaleString(uiLocale())}.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {reloaded && (
            <p role="status">
              {expired
                ? uiText("Dieser Gastlink ist abgelaufen. Seine Rechte können nicht mehr geändert werden.")
                : role === invite.role
                  ? uiText("Aktueller Stand geladen. Deine Auswahl entspricht bereits den gespeicherten Rechten.")
                  : uiText("Aktueller Stand geladen. Deine Auswahl bleibt erhalten; bitte die Änderung erneut prüfen.")}
            </p>
          )}
          {(stale || error) && (
            <GuestLinkReload
              boardId={boardId}
              inviteId={invite.id}
              admin={admin}
              disabled={busy}
              onBusyChange={setReloading}
              onUnavailable={() => {
                setStale(true);
                setReview(false);
                setReloaded(false);
              }}
              onLoaded={(next, now) => {
                setReloading(false);
                setInvite(next);
                setExpired(next.expires <= now);
                setStale(next.expires <= now);
                setReview(false);
                setError("");
                setReloaded(true);
              }}
            />
          )}
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={review && !stale ? () => setReview(false) : onClose}
            >
              {review && !stale ? uiText("Zurück") : uiText("Schließen")}
            </button>
            <button
              className="primary"
              disabled={busy || stale || role === invite.role}
            >
              {review ? uiText("Rechte speichern") : uiText("Änderung prüfen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
