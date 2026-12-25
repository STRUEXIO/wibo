import { uiText } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { LogIn, Copy } from "lucide-react";
import { api } from "./api";

type Provider = "entra" | "google" | "authentik" | "keycloak" | "other";
type Oidc = {
  enabled: boolean;
  provider: Provider;
  label: string;
  issuer: string;
  clientId: string;
  scopes: string;
  autoCreate: boolean;
  allowedDomains: string[];
  trustEmail: boolean;
  hidePassword: boolean;
};
type View = {
  oidc: Oidc;
  hasSecret: boolean;
  revision: number;
  redirectUri: string;
};

// Presets only fill in typical values; every field stays editable.
const templates: Record<
  Provider,
  { name: string; label: string; issuer: string; hint: string }
> = {
  entra: {
    name: "Microsoft 365 / Entra ID",
    get label() { return uiText("Mit Microsoft anmelden"); },
    issuer: "https://login.microsoftonline.com/<Verzeichnis-ID>/v2.0",
    get hint() { return uiText("Entra Admin Center → App-Registrierungen → Neue Registrierung (Web). Die Verzeichnis-ID (Tenant) steht in der Übersicht. Bitte die mandantenspezifische Adresse verwenden, nicht „common“."); },
  },
  google: {
    name: "Google Workspace",
    get label() { return uiText("Mit Google anmelden"); },
    issuer: "https://accounts.google.com",
    get hint() { return uiText("Google Cloud Console → APIs & Dienste → Anmeldedaten → OAuth-Client-ID (Webanwendung). Zugelassene Domains unten eintragen, sonst kann sich jedes Google-Konto melden, sofern Konten automatisch angelegt werden."); },
  },
  authentik: {
    name: "Authentik",
    get label() { return uiText("Mit Authentik anmelden"); },
    issuer: "https://auth.example.de/application/o/<slug>/",
    get hint() { return uiText("Authentik → Anwendungen → Provider „OAuth2/OpenID“ (vertraulich). Der Slug ist der Kurzname der Anwendung."); },
  },
  keycloak: {
    name: "Keycloak",
    get label() { return uiText("Mit Keycloak anmelden"); },
    issuer: "https://sso.example.de/realms/<realm>",
    get hint() { return uiText("Keycloak → Realm → Clients → Client erstellen (OpenID Connect, Client-Authentifizierung an)."); },
  },
  other: {
    get name() { return uiText("Anderer OpenID-Connect-Dienst"); },
    get label() { return uiText("Mit Single Sign-on anmelden"); },
    issuer: "",
    get hint() { return uiText("Jeder Dienst mit OpenID-Connect-Discovery (/.well-known/openid-configuration) funktioniert."); },
  },
};

export function SsoSettings() {
  const [view, setView] = useState<View>();
  const [form, setForm] = useState<Oidc>();
  const [domains, setDomains] = useState("");
  const [secret, setSecret] = useState(""),
    [clearSecret, setClearSecret] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  function apply(next: View) {
    setView(next);
    setForm(next.oidc);
    setDomains(next.oidc.allowedDomains.join(", "));
    setSecret("");
    setClearSecret(false);
  }
  useEffect(() => {
    api<View>("/admin/auth")
      .then(apply)
      .catch((e) => setError((e as Error).message));
  }, []);
  async function action(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!view || !form)
    return (
      <section className="admin-settings">
        <h1>
          <LogIn size={26} /> {uiText("Anmeldung")}
        </h1>
        <p role="status">{error || uiText("Wird geladen …")}</p>
      </section>
    );
  const template = templates[form.provider];
  const allowed = domains
    .split(/[\s,;]+/)
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  const set = (patch: Partial<Oidc>) => setForm({ ...form, ...patch });
  return (
    <section className="admin-settings sso-settings">
      <h1>
        <LogIn size={26} /> {uiText("Anmeldung")}
      </h1>
      <p>
        {uiText("E-Mail und Passwort funktionieren immer. Zusätzlich kann sich jede Person in ihrem Profil Passkeys einrichten. Hier lässt sich die Anmeldung über den Anmeldedienst eurer Organisation (Single Sign-on per OpenID Connect) einschalten – unabhängig vom Anbieter.")}
      </p>
      <form
        className="settings-card"
        onSubmit={(e) => {
          e.preventDefault();
          action(async () => {
            apply(
              await api<View>("/admin/auth", "PUT", {
                ...form,
                allowedDomains: allowed,
                revision: view.revision,
                ...(secret ? { clientSecret: secret } : {}),
                ...(clearSecret ? { clearSecret: true } : {}),
              }),
            );
            setMessage(uiText("Gespeichert."));
          });
        }}
      >
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />{" "}
          {uiText("Single Sign-on aktiv")}
        </label>
        <label>
          {uiText("Vorlage")}
          <select
            value={form.provider}
            onChange={(e) => {
              const next = e.target.value as Provider;
              const t = templates[next];
              set({
                provider: next,
                label: t.label,
                issuer:
                  !form.issuer || form.issuer === template.issuer
                    ? t.issuer
                    : form.issuer,
              });
            }}
          >
            {Object.entries(templates).map(([key, t]) => (
              <option key={key} value={key}>
                {t.name}
              </option>
            ))}
          </select>
          <small>{template.hint}</small>
        </label>
        <label>
          {uiText("Umleitungs-URI (beim Anbieter eintragen)")}
          <span className="copy-field">
            <input readOnly value={view.redirectUri} />
            <button
              type="button"
              aria-label={uiText("Umleitungs-URI kopieren")}
              onClick={() =>
                navigator.clipboard
                  ?.writeText(view.redirectUri)
                  .then(() => setMessage(uiText("Umleitungs-URI kopiert.")))
              }
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          </span>
        </label>
        <div className="settings-grid">
          <label>
            {uiText("Issuer (Adresse des Anmeldedienstes)")}
            <input
              value={form.issuer}
              spellCheck={false}
              onChange={(e) => set({ issuer: e.target.value })}
            />
          </label>
          <label>
            {uiText("Client-ID")}
            <input
              value={form.clientId}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => set({ clientId: e.target.value })}
            />
          </label>
          <label>
            {uiText("Client-Secret")}
            <input
              type="password"
              autoComplete="new-password"
              value={secret}
              disabled={clearSecret}
              placeholder={
                view.hasSecret
                  ? uiText("Gespeichert · leer lassen zum Beibehalten")
                  : uiText("Client-Secret")
              }
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          <label>
            {uiText("Beschriftung der Schaltfläche")}
            <input
              value={form.label}
              maxLength={60}
              onChange={(e) => set({ label: e.target.value })}
            />
          </label>
          <label>
            Scopes
            <input
              value={form.scopes}
              onChange={(e) => set({ scopes: e.target.value })}
            />
          </label>
        </div>
        <h2>{uiText("Wer darf hinein?")}</h2>
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.autoCreate}
            onChange={(e) => set({ autoCreate: e.target.checked })}
          />{" "}
          {uiText("Konten beim ersten Anmelden automatisch anlegen")}
        </label>
        <p className="muted">
          {uiText("Aus: Nur Personen mit vorhandenem WiBo-Konto (gleiche E-Mail) können sich per Single Sign-on anmelden. An: Neue Konten entstehen ohne Teamzugehörigkeit und ohne Administrationsrechte.")}
        </p>
        <label>
          {uiText("Zugelassene E-Mail-Domains (für neue Konten, kommagetrennt)")}
          <input
            value={domains}
            placeholder={uiText("z. B. verband.de, schule.de – leer = alle")}
            onChange={(e) => setDomains(e.target.value)}
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.trustEmail}
            onChange={(e) => set({ trustEmail: e.target.checked })}
          />{" "}
          {uiText("E-Mail-Adressen des Anbieters vertrauen, wenn er keine Bestätigung mitschickt")}
        </label>
        <p className="muted">
          {uiText("Nötig z. B. für Microsoft Entra ID. Nur für den eigenen, mandantenspezifischen Anmeldedienst aktivieren: Bestehende Konten werden über die E-Mail-Adresse verknüpft.")}
        </p>
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.hidePassword}
            onChange={(e) => set({ hidePassword: e.target.checked })}
          />{" "}
          {uiText("Passwortanmeldung auf der Anmeldeseite einklappen")}
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            disabled={!view.hasSecret}
            checked={clearSecret}
            onChange={(e) => {
              setClearSecret(e.target.checked);
              if (e.target.checked) setSecret("");
            }}
          />{" "}
          {uiText("Gespeichertes Client-Secret entfernen")}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <div className="system-actions">
          <button type="submit" className="primary" disabled={busy}>
            {uiText("Speichern")}
          </button>
          <button
            type="button"
            disabled={busy || !form.issuer}
            onClick={() =>
              action(async () => {
                const result = await api<{
                  ok: boolean;
                  error?: string;
                  pkce?: boolean;
                }>("/admin/auth/test", "POST", {
                  issuer: form.issuer,
                  clientId: form.clientId,
                  ...(secret ? { clientSecret: secret } : {}),
                });
                if (!result.ok) throw new Error(result.error);
                setMessage(
                  uiText("Anmeldedienst erreichbar{0}. Zum vollständigen Test nach dem Speichern in einem privaten Fenster anmelden.", result.pkce ? uiText(" (PKCE unterstützt)") : ""),
                );
              })
            }
          >
            {uiText("Prüfen")}
          </button>
        </div>
      </form>
      <ApiSwitch />
    </section>
  );
}

/** Instance switch for personal API tokens. */
function ApiSwitch() {
  const [state, setState] = useState<{ enabled: boolean; tokens: number }>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ enabled: boolean; tokens: number }>("/admin/api")
      .then(setState)
      .catch((e) => setError((e as Error).message));
  }, []);
  if (!state) return error ? <p className="error">{error}</p> : null;
  return (
    <div className="settings-card">
      <h2>{uiText("API-Zugänge")}</h2>
      <p className="muted">
        {uiText("Personen können sich im Profil persönliche API-Zugänge (nur lesen oder lesen und schreiben) anlegen. Sie gelten nie für Administration und Kontoeinstellungen. Abschalten sperrt alle bestehenden Zugänge sofort (")}
        {state.tokens} {uiText("angelegt).")}
      </p>
      <label className="check-label">
        <input
          type="checkbox"
          checked={state.enabled}
          onChange={(e) => {
            const enabled = e.target.checked;
            api<{ enabled: boolean }>("/admin/api", "PUT", { enabled })
              .then((r) => setState({ ...state, enabled: r.enabled }))
              .catch((err) => setError((err as Error).message));
          }}
        />{" "}
        {uiText("Persönliche API-Zugänge erlauben")}
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
