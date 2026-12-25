import { uiText } from "../shared/i18n.mjs";
import { useLanguage } from "./language";
import { useState } from "react";
import { api } from "./api";
export function PasswordReset({
  token,
  onBack,
}: {
  token: string;
  onBack: () => void;
}) {
  const { t, message } = useLanguage();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  return (
    <form
      className="reset-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (token && data.get("password") !== data.get("confirm")) {
          setError(uiText("Die Passwörter stimmen nicht überein."));
          return;
        }
        setBusy(true);
        setError("");
        try {
          await api(
            token ? "/password-reset/complete" : "/password-reset/request",
            "POST",
            token
              ? { token, password: data.get("password") }
              : { email: data.get("email") },
          );
          setDone(true);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>{token ? t("Neues Passwort") : t("Passwort vergessen?")}</h2>
      {done ? (
        <p role="status">
          {token
            ? t("Passwort geändert. Bitte erneut anmelden.")
            : t("Falls ein aktives Konto besteht und Mailversand eingerichtet ist, erhältst du einen Link. Bitte auch den Spamordner prüfen.")}
        </p>
      ) : (
        <>
          {token ? (
            <>
              <label>
                {t("Neues Passwort")}
                <input
                  type="password"
                  name="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
              <label>
                {t("Passwort wiederholen")}
                <input
                  type="password"
                  name="confirm"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          ) : (
            <label>
              {t("E-Mail")}
              <input type="email" name="email" autoComplete="email" required />
            </label>
          )}
          <button className="primary" disabled={busy}>
            {token ? t("Passwort speichern") : t("Reset-Link anfordern")}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {message(error)}
        </p>
      )}
      <button type="button" disabled={busy} onClick={onBack}>
        {t("Zur Anmeldung")}
      </button>
    </form>
  );
}
