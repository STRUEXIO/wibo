import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UserRound } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { requestWithDeadline } from "./save-status";

export type GuestProfile = { name: string; customName: string };
export function GuestProfileButton({
  boardId,
  profile,
  onChange,
}: {
  boardId: string;
  profile: GuestProfile;
  onChange: (value: GuestProfile) => void;
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const alive = useRef(true),
    pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <>
      <button
        aria-label={uiText("Gastname ändern: {0}", profile.name)}
        title={uiText("Dein Gastname: {0}", profile.name)}
        onClick={() => {
          setName(profile.customName);
          setError("");
          setOpen(true);
        }}
      >
        <UserRound size={17} />
      </button>
      {open &&
        createPortal(
          <div onKeyDown={(e) => e.stopPropagation()}>
            <Dialog
              title={uiText("Dein Gastname")}
              busy={busy}
              onClose={() => setOpen(false)}
            >
              <p>
                {uiText("Du bist als")} <strong>{profile.name}</strong> {uiText("dabei. Ein eigener Name ist freiwillig.")}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pending.current) return;
                  pending.current = true;
                  setBusy(true);
                  setError("");
                  void requestWithDeadline((signal) =>
                    api<GuestProfile>(
                      `/boards/${boardId}/guest-profile`,
                      "PUT",
                      { name },
                      { signal },
                    ),
                  )
                    .then((value) => {
                      if (alive.current) {
                        onChange(value);
                        setOpen(false);
                      }
                    })
                    .catch((reason) => {
                      if (alive.current) setError(reason.message);
                    })
                    .finally(() => {
                      pending.current = false;
                      if (alive.current) setBusy(false);
                    });
                }}
              >
                <label>
                  {uiText("Anzeigename (freiwillig)")}
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                    disabled={busy}
                    placeholder={uiText("Leer lassen für einen Zufallsnamen")}
                  />
                </label>
                <p>
                  {uiText("Leer lassen, um deinen Zufallsnamen zu verwenden. Andere sehen diesen Namen an deinem Cursor und bei neuen Beiträgen. Er ist kein verifizierter Kontoname.")}
                </p>
                <small>
                  {uiText("Dieser Browser merkt sich deinen Gastzugang bis zu 30 Tage. Auf anderen Geräten, im privaten Fenster oder nach dem Löschen der Browserdaten erhältst du eine neue Gastidentität. Der Gastlink muss weiterhin gültig sein.")}
                </small>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <div className="actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setOpen(false)}
                  >
                    {uiText("Abbrechen")}
                  </button>
                  <button className="primary" disabled={busy}>
                    {uiText("Namen speichern")}
                  </button>
                </div>
              </form>
            </Dialog>
          </div>,
          document.body,
        )}
    </>
  );
}
