import { useEffect, useState } from "react";
import { KeyRound, LogIn } from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import { api } from "./api";

export type AuthMethods = {
  oidc: { label: string; provider: string } | null;
  hidePassword: boolean;
  passkeys: boolean;
};

const loginErrors: Record<string, string> = {
  no_account:
    "Für dieses Konto gibt es hier noch keinen Zugang. Bitte die Administration um eine Einladung bitten.",
  domain:
    "Mit dieser E-Mail-Domain ist keine Anmeldung über Single Sign-on vorgesehen.",
  unverified:
    "Der Anmeldedienst hat die E-Mail-Adresse nicht bestätigt. Bitte die Administration ansprechen.",
  no_email: "Der Anmeldedienst hat keine E-Mail-Adresse übermittelt.",
  disabled: "Dieses Konto ist gesperrt oder Single Sign-on ist abgeschaltet.",
  denied: "Die Anmeldung wurde beim Anmeldedienst abgebrochen.",
  expired: "Die Anmeldung hat zu lange gedauert. Bitte erneut versuchen.",
  provider:
    "Der Anmeldedienst ist gerade nicht erreichbar oder falsch eingerichtet. Bitte später erneut versuchen.",
};

/** Reads and removes a single sign-on error passed back in the address. */
export function takeLoginError() {
  const params = new URLSearchParams(location.search);
  const code = params.get("login_error");
  if (!code) return "";
  params.delete("login_error");
  history.replaceState(
    null,
    "",
    location.pathname + (params.size ? "?" + params : "") + location.hash,
  );
  return loginErrors[code] || "Die Anmeldung ist fehlgeschlagen.";
}

export function useAuthMethods() {
  const [methods, setMethods] = useState<AuthMethods>();
  useEffect(() => {
    api<AuthMethods>("/auth/methods")
      .then(setMethods)
      .catch(() =>
        setMethods({ oidc: null, hidePassword: false, passkeys: true }),
      );
  }, []);
  return methods;
}

export function LoginMethods({
  methods,
  busy,
  onSignedIn,
  onError,
}: {
  methods?: AuthMethods;
  busy: boolean;
  onSignedIn: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [working, setWorking] = useState(false);
  const passkeys =
    methods?.passkeys &&
    typeof window !== "undefined" &&
    "PublicKeyCredential" in window;
  if (!methods?.oidc && !passkeys) return null;
  return (
    <div className="login-methods">
      {methods?.oidc && (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => location.assign("/api/auth/oidc/start")}
        >
          <LogIn size={18} aria-hidden="true" /> {methods.oidc.label}
        </button>
      )}
      {passkeys && (
        <button
          type="button"
          disabled={busy || working}
          onClick={async () => {
            setWorking(true);
            onError("");
            try {
              const options = await api("/auth/passkey/options", "POST", {});
              const response = await startAuthentication({
                optionsJSON: options,
              });
              await api("/auth/passkey", "POST", { response });
              await onSignedIn();
            } catch (e) {
              const name = (e as Error).name;
              onError(
                name === "NotAllowedError" || name === "AbortError"
                  ? "Die Anmeldung mit Passkey wurde abgebrochen."
                  : (e as Error).message,
              );
            } finally {
              setWorking(false);
            }
          }}
        >
          <KeyRound size={18} aria-hidden="true" />{" "}
          {working ? "Passkey wird geprüft …" : "Mit Passkey anmelden"}
        </button>
      )}
    </div>
  );
}
