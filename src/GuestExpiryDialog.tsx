import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { guestRoleName, type GuestLink } from "./guest-library";
import { maxGuestDays } from "../shared/invite-duration.mjs";
import { GuestLinkReload } from "./GuestLinkReload";
function localDate(value: number) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
export function GuestExpiryDialog({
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
  const [invite, setInvite] = useState(initialInvite);
  const initial = localDate(invite.expires);
  const [value, setValue] = useState(initial),
    [saving, setBusy] = useState(false),
    [reloading, setReloading] = useState(false),
    [reloaded, setReloaded] = useState(false),
    [expired, setExpired] = useState(false),
    [error, setError] = useState(""),
    [review, setReview] = useState(false),
    [stale, setStale] = useState(false);
  const busy = saving || reloading;
  const alive = useRef(true),
    pending = useRef(false),
    field = useRef<HTMLInputElement>(null);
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
  const expires = new Date(value).getTime();
  const valid =
    Number.isFinite(expires) &&
    expires > Date.now() &&
    expires <= Date.now() + maxGuestDays * 86400000;
  return (
    <div onKeyDown={(e) => e.stopPropagation()}>
      <Dialog title={uiText("Laufzeit ändern")} busy={busy} onClose={onClose}>
        <p>
          <strong>{invite.label}</strong>
          {context && (
            <>
              <br />
              {context}
            </>
          )}
          <br />
          {guestRoleName(invite.role)}
        </p>
        <p>
          {uiText("Bisher gültig bis")}{" "}
          <strong>{new Date(invite.expires).toLocaleString(uiLocale())}</strong>.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || pending.current || stale || !valid) return;
            if (!review) {
              setReview(true);
              return;
            }
            pending.current = true;
            setBusy(true);
            setError("");
            void requestWithDeadline((signal) =>
              api(
                `${admin ? "/admin" : ""}/boards/${boardId}/invites/${invite.id}/expiry`,
                "PATCH",
                { revision: invite.revision, expires },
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
          <label>
            {uiText("Neuer Ablauf")}
            <input
              ref={field}
              type="datetime-local"
              required
              value={value}
              disabled={busy || review || stale}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {!review && (
            <div
              className="actions"
              role="group"
              aria-label={uiText("Laufzeit ab jetzt")}
            >
              {[7, 30, 90, 365].map((days) => (
                <button
                  type="button"
                  key={days}
                  disabled={busy || stale}
                  onClick={() =>
                    setValue(localDate(Date.now() + days * 86400000))
                  }
                >
                  {days} {uiText("Tage ab jetzt")}
                </button>
              ))}
            </div>
          )}
          {!review && (
            <small>
              {uiText("Zukünftiges Datum in deiner lokalen Zeitzone wählen, höchstens")}{" "}
              {maxGuestDays.toLocaleString(uiLocale())} {uiText("Tage ab jetzt.")}
            </small>
          )}
          {review && (
            <p>
              {uiText("Neu gültig bis")}{" "}
              <strong>{new Date(expires).toLocaleString(uiLocale())}</strong>{uiText(". Die Laufzeit wird")}{" "}
              {expires > invite.expires ? uiText("verlängert") : uiText("verkürzt")}{uiText(". Der bestehende Link und seine Rechte bleiben erhalten; alle Personen mit diesem Link sind betroffen.")}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {reloaded && (
            <p role="status">
              {expired
                ? uiText("Dieser Gastlink ist abgelaufen. Seine Laufzeit kann nicht mehr geändert werden.")
                : value === initial
                  ? uiText("Aktueller Stand geladen. Dein Entwurf entspricht bereits dem gespeicherten Ablauf.")
                  : uiText("Aktueller Stand geladen. Dein Datum bleibt erhalten; bitte die Änderung erneut prüfen.")}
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
              disabled={busy || stale || !valid || value === initial}
            >
              {review ? uiText("Laufzeit speichern") : uiText("Änderung prüfen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
