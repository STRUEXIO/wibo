import { uiText } from "../shared/i18n.mjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import {
  accountChanges,
  accountInput,
  accountSessionsEnd,
  cleanAccountGuard,
  type Account,
  type AccountInput,
  type AccountDraftGuard,
} from "./account-management";

export function AccountEdit({
  initial,
  currentId,
  onSave,
  onRefresh,
  onClose,
  onDraftChange,
}: {
  initial: Account;
  currentId: string;
  onSave: (input: AccountInput) => Promise<void>;
  onRefresh: () => Promise<Account | undefined>;
  onClose: () => void;
  onDraftChange: (guard: AccountDraftGuard) => void;
}) {
  const [baseline, setBaseline] = useState(initial),
    [draft, setDraft] = useState<AccountInput>(accountInput(initial));
  const [mode, setMode] = useState<"edit" | "review" | "discard" | "reload">(
    "edit",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false);
  const alive = useRef(true),
    pending = useRef(false),
    firstField = useRef<HTMLInputElement>(null),
    backButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (mode === "edit") firstField.current?.focus();
    else backButton.current?.focus();
  }, [mode]);
  const changes = accountChanges(baseline, draft),
    dirty = changes.length > 0;
  const endsSessions = accountSessionsEnd(baseline, draft),
    own = baseline.id === currentId;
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
    if (!dirty && !busy) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", unload);
    return () => removeEventListener("beforeunload", unload);
  }, [dirty, busy]);
  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (alive.current) {
        setError(
          (e as Error).name === "TimeoutError"
            ? uiText("Keine Bestätigung erhalten. Bitte den aktuellen Stand laden und vergleichen.")
            : (e as Error).message,
        );
        if ((e as { conflictId?: string }).conflictId) setConflict(true);
        setMode("edit");
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function close() {
    if (!pending.current) dirty ? setMode("discard") : onClose();
  }
  return (
    <Dialog
      title={
        mode === "review"
          ? uiText("Änderungen prüfen")
          : mode === "discard"
            ? uiText("Änderungen verwerfen?")
            : mode === "reload"
              ? uiText("Aktuellen Stand laden?")
              : uiText("Konto bearbeiten")
      }
      busy={busy}
      onClose={
        mode === "discard" || mode === "reload" ? () => setMode("edit") : close
      }
    >
      <p className="account-edit-identity">
        <strong>
          {baseline.name}
          {own ? " (du)" : ""}
        </strong>
        <br />
        {baseline.email}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {mode === "discard" || mode === "reload" ? (
        <>
          <p>
            {mode === "discard"
              ? uiText("Deine ungespeicherten Kontoänderungen gehen verloren.")
              : uiText("Der aktuelle Serverstand ersetzt deinen Entwurf. Die Änderungen werden nicht gespeichert.")}
          </p>
          <div className="actions">
            <button
              ref={backButton}
              disabled={busy}
              onClick={() => setMode("edit")}
            >
              {uiText("Weiter bearbeiten")}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (mode === "discard") onClose();
                else
                  void act(async () => {
                    const next = await onRefresh();
                    if (!alive.current) return;
                    if (!next)
                      throw new Error(uiText("Dieses Konto ist nicht mehr verfügbar."));
                    setBaseline(next);
                    setDraft(accountInput(next));
                    setConflict(false);
                    setMode("edit");
                  });
              }}
            >
              {mode === "discard"
                ? uiText("Verwerfen und schließen")
                : uiText("Entwurf ersetzen und laden")}
            </button>
          </div>
        </>
      ) : mode === "review" ? (
        <>
          <div className="account-change-list">
            {changes.map((change) => (
              <div className="account-change" key={change.field}>
                <strong>{change.field}</strong>
                <span>
                  <small>{uiText("Bisher")}</small>
                  {change.before}
                </span>
                <span>
                  <small>{uiText("Neu")}</small>
                  {change.after}
                </span>
              </div>
            ))}
          </div>
          {draft.admin && !baseline.admin && (
            <p>
              {uiText("Administration erlaubt die Verwaltung dieser Instanz und ihrer Konten. Teamzugriff wird dadurch nicht automatisch erteilt.")}
            </p>
          )}
          {draft.disabled && !baseline.disabled && (
            <p>
              {uiText("Das Konto kann sich nicht mehr anmelden. Teammitgliedschaften und Boardinhalte bleiben erhalten; unabhängige Gastlinks bleiben gültig.")}
            </p>
          )}
          {!draft.disabled && baseline.disabled && (
            <p>
              {uiText("Das Konto kann sich wieder anmelden. Bisherige Teammitgliedschaften bleiben erhalten.")}
            </p>
          )}
          {endsSessions && (
            <p role="status">
              {uiText("Bestehende Kontositzungen werden beendet.")}
              {own
                ? uiText(" Auch du musst dich anschließend neu anmelden.")
                : uiText(" Die Person muss sich anschließend neu anmelden, sofern ihr Konto aktiv bleibt.")}
            </p>
          )}
          <div className="actions">
            <button
              ref={backButton}
              disabled={busy}
              onClick={() => setMode("edit")}
            >
              {uiText("Zurück zur Bearbeitung")}
            </button>
            <button
              className="primary"
              disabled={busy || conflict || !dirty}
              onClick={() => void act(() => onSave(accountInput(draft)))}
            >
              {busy ? uiText("Wird gespeichert …") : uiText("Änderungen bestätigen")}
            </button>
          </div>
        </>
      ) : (
        <>
          {conflict && (
            <p role="status">
              {uiText("Dein Entwurf bleibt erhalten. Neuladen ersetzt ihn erst nach deiner Bestätigung.")}
            </p>
          )}
          {(conflict || error) && (
            <button disabled={busy} onClick={() => setMode("reload")}>
              {uiText("Aktuellen Stand laden")}
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !conflict && dirty) setMode("review");
            }}
          >
            <label>
              {uiText("Name")}
              <input
                ref={firstField}
                required
                maxLength={120}
                value={draft.name}
                disabled={busy}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              {uiText("E-Mail")}
              <input
                type="email"
                required
                maxLength={254}
                value={draft.email}
                disabled={busy}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
            </label>
            <label>
              {uiText("Instanzrolle")}
              <select
                value={String(draft.admin)}
                disabled={busy}
                onChange={(e) =>
                  setDraft({ ...draft, admin: e.target.value === "true" })
                }
              >
                <option value="false">{uiText("Mitglied")}</option>
                <option value="true">Administration</option>
              </select>
            </label>
            <label>
              {uiText("Kontostatus")}
              <select
                value={String(draft.disabled)}
                disabled={busy || own}
                onChange={(e) =>
                  setDraft({ ...draft, disabled: e.target.value === "true" })
                }
              >
                <option value="false">{uiText("Aktiv")}</option>
                <option value="true">{uiText("Deaktiviert")}</option>
              </select>
            </label>
            <small>
              {own
                ? uiText("Das eigene Konto kann hier nicht deaktiviert werden. ")
                : ""}
              {uiText("Mindestens eine aktive Administration muss erhalten bleiben. Änderungen an E-Mail, Rolle oder Status beenden bestehende Sitzungen.")}
            </small>
            <div className="actions">
              <button type="button" disabled={busy} onClick={close}>
                {uiText("Abbrechen")}
              </button>
              <button
                className="primary"
                disabled={busy || conflict || !dirty || !draft.name.trim()}
              >
                {uiText("Änderungen prüfen")}
              </button>
            </div>
          </form>
        </>
      )}
    </Dialog>
  );
}
