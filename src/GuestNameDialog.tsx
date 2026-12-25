import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import { guestRoleName, type GuestLink } from "./guest-library";
import { GuestLinkReload } from "./GuestLinkReload";

export function GuestNameDialog({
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
    [name, setName] = useState(initialInvite.label),
    [saving, setSaving] = useState(false),
    [reloading, setReloading] = useState(false),
    [review, setReview] = useState(false),
    [stale, setStale] = useState(false),
    [reloaded, setReloaded] = useState(false),
    [error, setError] = useState("");
  const busy = saving || reloading,
    label = name.trim(),
    changed = label !== invite.label,
    valid = label.length > 0 && label.length <= 100;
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
  async function save() {
    if (busy || pending.current || stale || !valid || !changed) return;
    if (!review) {
      setReview(true);
      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await requestWithDeadline((signal) =>
        api(
          `${admin ? "/admin" : ""}/boards/${boardId}/invites/${invite.id}/name`,
          "PATCH",
          { revision: invite.revision, label },
          { signal },
        ),
      );
      if (alive.current) onSaved();
    } catch (reason) {
      if (alive.current) {
        setError((reason as Error).message);
        setReloaded(false);
        setStale(
          [401, 403, 404, 409].includes((reason as { status: number }).status),
        );
      }
    } finally {
      pending.current = false;
      if (alive.current) setSaving(false);
    }
  }
  return (
    <div className="guest-access-dialog" onKeyDown={(e) => e.stopPropagation()}>
      <Dialog title={uiText("Gastlink umbenennen")} busy={busy} onClose={onClose}>
        {context && <p>{context}</p>}
        <p>
          {guestRoleName(invite.role)} {uiText("· Bis")}{" "}
          {new Date(invite.expires).toLocaleString(uiLocale())}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p>
            {uiText("Bisher:")} <strong>{invite.label}</strong>
          </p>
          <label>
            {uiText("Neuer Name")}
            <input
              ref={field}
              value={name}
              maxLength={100}
              required
              disabled={busy || review || stale}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p>
            {uiText("Der Name hilft beim Wiederfinden dieser Freigabe. Link, Rechte und Ablauf bleiben erhalten. Ein abgelaufener Link bleibt abgelaufen.")}
          </p>
          {review && (
            <p className="guest-replacement-summary">
              {uiText("Neuer Name:")} <strong>{label}</strong>
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {reloaded && (
            <p role="status">
              {changed
                ? uiText("Aktueller Stand geladen. Dein Name bleibt erhalten; bitte die Änderung erneut prüfen.")
                : uiText("Aktueller Stand geladen. Dein Entwurf entspricht bereits dem gespeicherten Namen.")}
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
              onLoaded={(next) => {
                setReloading(false);
                setInvite(next);
                setStale(false);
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
              disabled={busy || stale || !valid || !changed}
            >
              {review ? uiText("Name speichern") : uiText("Änderung prüfen")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
