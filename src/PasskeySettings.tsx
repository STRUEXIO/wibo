import { useEffect, useState } from "react";
import { KeyRound, Trash2, LogIn } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { api } from "./api";

type Passkey = {
  id: string;
  name: string;
  created: number;
  lastUsed: number | null;
};
type Identity = { issuer: string; email: string; created: number };
const date = (t: number | null) =>
  t ? new Date(t).toLocaleDateString("de-DE") : "noch nie";

/** Profile section: passkeys of this account and linked sign-in services. */
export function PasskeySettings() {
  const [keys, setKeys] = useState<Passkey[]>([]),
    [identities, setIdentities] = useState<Identity[]>([]),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const supported =
    typeof window !== "undefined" && "PublicKeyCredential" in window;
  async function load() {
    const [k, i] = await Promise.all([
      api<Passkey[]>("/account/passkeys"),
      api<Identity[]>("/account/identities"),
    ]);
    setKeys(k);
    setIdentities(i);
  }
  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, []);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      const n = (e as Error).name;
      setError(
        n === "NotAllowedError" || n === "AbortError"
          ? "Der Vorgang wurde am Gerät abgebrochen."
          : n === "InvalidStateError"
            ? "Dieses Gerät ist bereits als Passkey eingetragen."
            : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card">
      <h2>
        <KeyRound size={20} aria-hidden="true" /> Passkeys
      </h2>
      <p>
        Mit einem Passkey meldest du dich per Fingerabdruck, Gesichtserkennung
        oder Geräte-PIN an – ohne Passwort. Er bleibt auf deinem Gerät bzw. in
        deinem Passwortmanager.
      </p>
      {keys.length > 0 && (
        <ul className="passkey-list">
          {keys.map((key) => (
            <li key={key.id}>
              <span>
                <strong>{key.name}</strong>
                <small>
                  hinzugefügt {date(key.created)} · zuletzt genutzt{" "}
                  {date(key.lastUsed)}
                </small>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Passkey ${key.name} entfernen`}
                onClick={() =>
                  run(async () => {
                    await api(
                      `/account/passkeys/${encodeURIComponent(key.id)}`,
                      "DELETE",
                    );
                    await load();
                    setNotice(`Passkey „${key.name}“ entfernt.`);
                  })
                }
              >
                <Trash2 size={16} aria-hidden="true" /> Entfernen
              </button>
            </li>
          ))}
        </ul>
      )}
      {supported ? (
        <form
          className="passkey-add"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const options = await api(
                "/account/passkeys/options",
                "POST",
                {},
              );
              const response = await startRegistration({
                optionsJSON: options,
              });
              await api("/account/passkeys", "POST", {
                name: name.trim() || "Passkey",
                response,
              });
              setName("");
              await load();
              setNotice(
                "Passkey hinzugefügt. Du kannst dich jetzt damit anmelden.",
              );
            });
          }}
        >
          <label>
            Name des Geräts
            <input
              value={name}
              maxLength={60}
              placeholder="z. B. Laptop, iPhone"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            Passkey hinzufügen
          </button>
        </form>
      ) : (
        <p className="muted">Dieser Browser unterstützt keine Passkeys.</p>
      )}
      {identities.length > 0 && (
        <>
          <h3>
            <LogIn size={18} aria-hidden="true" /> Verknüpfte Anmeldedienste
          </h3>
          <ul className="passkey-list">
            {identities.map((i) => (
              <li key={i.issuer + i.email}>
                <span>
                  <strong>{new URL(i.issuer).hostname}</strong>
                  <small>
                    {i.email} · seit {date(i.created)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
