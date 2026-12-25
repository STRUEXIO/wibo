import { uiText } from "../shared/i18n.mjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import {
  cleanAccountGuard,
  type AccountDraftGuard,
} from "./account-management";
import {
  resourceDraft,
  resourceDirty,
  resourcePayload,
  type ResourceKind,
} from "./resource-draft";
import type { Project } from "../shared/organization.mjs";

export function CreateResourceDialog({
  kind,
  projects,
  initialProject,
  onCreate,
  onClose,
  onDraftChange,
}: {
  kind: ResourceKind;
  projects: Project[];
  initialProject: string;
  onCreate: (payload: ReturnType<typeof resourcePayload>) => Promise<void>;
  onClose: () => void;
  onDraftChange: (guard: AccountDraftGuard) => void;
}) {
  const [draft, setDraft] = useState(() => resourceDraft(initialProject));
  const [busy, setBusy] = useState(false),
    [discard, setDiscard] = useState(false),
    [error, setError] = useState(""),
    [uncertain, setUncertain] = useState(false);
  const pending = useRef(false),
    alive = useRef(true),
    field = useRef<HTMLInputElement>(null),
    keep = useRef<HTMLButtonElement>(null);
  const dirty = resourceDirty(kind, draft, initialProject);
  useLayoutEffect(
    () => onDraftChange({ dirty, busy }),
    [dirty, busy, onDraftChange],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onDraftChange(cleanAccountGuard);
    };
  }, []);
  useEffect(() => {
    if (discard) keep.current?.focus();
    else field.current?.focus();
  }, [discard]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", unload);
    return () => removeEventListener("beforeunload", unload);
  }, [dirty, busy]);
  function close() {
    if (!pending.current) dirty ? setDiscard(true) : onClose();
  }
  return (
    <Dialog
      title={
        discard
          ? uiText("Eingaben verwerfen?")
          : kind === "user"
            ? uiText("Konto anlegen")
            : kind === "team"
              ? uiText("Neues Team")
              : uiText("Neues Board")
      }
      busy={busy}
      onClose={discard ? () => setDiscard(false) : close}
    >
      {discard ? (
        <>
          <p>
            {uiText("Die Eingaben in diesem Dialog gehen verloren. Andere offene Einstellungsentwürfe bleiben erhalten.")}
          </p>
          <div className="actions">
            <button
              ref={keep}
              disabled={busy}
              onClick={() => setDiscard(false)}
            >
              {uiText("Weiter bearbeiten")}
            </button>
            <button disabled={busy} onClick={onClose}>
              {uiText("Verwerfen und schließen")}
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (pending.current || uncertain || !draft.name.trim()) return;
            pending.current = true;
            setBusy(true);
            setError("");
            try {
              await onCreate(resourcePayload(kind, draft));
            } catch (e) {
              if (alive.current) {
                const status = (e as { status?: number }).status;
                const unknown = !status || status >= 500;
                setUncertain(unknown);
                setError(
                  unknown
                    ? uiText("Die Anlage konnte nicht bestätigt werden. Bitte schließe den Dialog und prüfe die Liste, bevor du erneut anlegst.")
                    : (e as Error).message,
                );
              }
            } finally {
              pending.current = false;
              if (alive.current) setBusy(false);
            }
          }}
        >
          <p>
            {kind === "user"
              ? uiText("Das neue Konto erhält die Instanzrolle Mitglied. Teamzugriff wird anschließend über die Teammitglieder vergeben. Es wird keine Einladungsmail versendet.")
              : kind === "team"
                ? uiText("Du wirst Besitzer des neuen Teams und kannst anschließend Mitglieder hinzufügen.")
                : uiText("Alle Teammitglieder erhalten entsprechend ihrer Teamrolle Zugriff auf dieses Board.")}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <fieldset className="settings-fields" disabled={busy || uncertain}>
            <label>
              {kind === "board" ? uiText("Board-Titel") : uiText("Name")}
              <input
                ref={field}
                value={draft.name}
                required
                maxLength={120}
                autoComplete={kind === "user" ? "off" : undefined}
                placeholder={
                  kind === "board"
                    ? uiText("z. B. Ideen für unser Sommerfest")
                    : undefined
                }
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            {kind === "board" && (
              <label>
                {uiText("Projekt")}
                <select
                  value={draft.projectId}
                  onChange={(e) =>
                    setDraft({ ...draft, projectId: e.target.value })
                  }
                >
                  <option value="">{uiText("Ohne Projekt")}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <small>
                  {uiText("Projekte ordnen Boards und ändern keine Zugriffsrechte.")}
                </small>
              </label>
            )}
            {kind === "user" && (
              <>
                <label>
                  {uiText("E-Mail")}
                  <input
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="off"
                    value={draft.email}
                    onChange={(e) =>
                      setDraft({ ...draft, email: e.target.value })
                    }
                  />
                </label>
                <label>
                  {uiText("Startpasswort")}
                  <input
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    value={draft.password}
                    onChange={(e) =>
                      setDraft({ ...draft, password: e.target.value })
                    }
                  />
                  <small>
                    {uiText("12 bis 128 Zeichen. Das Konto kann das Passwort unter „Mein Konto“ ändern.")}
                  </small>
                </label>
              </>
            )}
          </fieldset>
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={uncertain ? onClose : close}
            >
              {uncertain ? uiText("Schließen und Liste prüfen") : uiText("Abbrechen")}
            </button>
            <button
              className="primary"
              disabled={busy || uncertain || !draft.name.trim()}
            >
              {busy
                ? uiText("Wird angelegt …")
                : kind === "user"
                  ? uiText("Konto anlegen")
                  : kind === "team"
                    ? uiText("Team anlegen")
                    : uiText("Board anlegen")}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
