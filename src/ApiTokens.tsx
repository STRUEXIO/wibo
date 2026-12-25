import { useEffect, useState } from "react";
import { Copy, KeySquare, Trash2 } from "lucide-react";
import { api } from "./api";

type Token = {
  id: string;
  name: string;
  scope: "read" | "write";
  created: number;
  expires: number | null;
  lastUsed: number | null;
};
const date = (t: number | null, empty = "noch nie") =>
  t ? new Date(t).toLocaleDateString("de-DE") : empty;

/** Profile section: personal API tokens for scripts and integrations. */
export function ApiTokens() {
  const [tokens, setTokens] = useState<Token[]>([]),
    [enabled, setEnabled] = useState(true),
    [name, setName] = useState(""),
    [scope, setScope] = useState<"read" | "write">("read"),
    [days, setDays] = useState("90"),
    [created, setCreated] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function load() {
    const data = await api<{ enabled: boolean; tokens: Token[] }>(
      "/account/tokens",
    );
    setEnabled(data.enabled);
    setTokens(data.tokens);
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
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card">
      <h2>
        <KeySquare size={20} aria-hidden="true" /> API-Zugänge
      </h2>
      <p>
        Für Skripte und Anbindungen an andere Systeme. Ein Zugang handelt mit
        deinen Rechten in deinen Teams und Boards, kommt aber nicht an
        Kontoeinstellungen und Administration. Beschreibung der Schnittstelle in{" "}
        <code>docs/API.md</code>.
      </p>
      {!enabled && (
        <p className="muted">
          API-Zugänge sind auf dieser Instanz von der Administration
          abgeschaltet.
        </p>
      )}
      {created && (
        <div className="token-created" role="status">
          <strong>
            Neuer Zugang – jetzt kopieren, er wird nur einmal angezeigt:
          </strong>
          <span className="copy-field">
            <input readOnly value={created} aria-label="Neuer API-Zugang" />
            <button
              type="button"
              aria-label="API-Zugang kopieren"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(created)
                  .then(() => setNotice("In die Zwischenablage kopiert."))
              }
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          </span>
          <button type="button" onClick={() => setCreated(undefined)}>
            Fertig
          </button>
        </div>
      )}
      {tokens.length > 0 && (
        <ul className="passkey-list">
          {tokens.map((token) => (
            <li key={token.id}>
              <span>
                <strong>
                  {token.name} ·{" "}
                  {token.scope === "write"
                    ? "Lesen und Schreiben"
                    : "Nur lesen"}
                </strong>
                <small>
                  angelegt {date(token.created)} · gültig bis{" "}
                  {date(token.expires, "unbegrenzt")} · zuletzt genutzt{" "}
                  {date(token.lastUsed)}
                  {token.expires && token.expires < Date.now()
                    ? " · abgelaufen"
                    : ""}
                </small>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`API-Zugang ${token.name} widerrufen`}
                onClick={() =>
                  run(async () => {
                    await api(
                      `/account/tokens/${encodeURIComponent(token.id)}`,
                      "DELETE",
                    );
                    await load();
                    setNotice(`„${token.name}“ widerrufen.`);
                  })
                }
              >
                <Trash2 size={16} aria-hidden="true" /> Widerrufen
              </button>
            </li>
          ))}
        </ul>
      )}
      {enabled && (
        <form
          className="token-add"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const result = await api<Token & { token: string }>(
                "/account/tokens",
                "POST",
                {
                  name: name.trim() || "API-Zugang",
                  scope,
                  days: days ? Number(days) : null,
                },
              );
              setCreated(result.token);
              setName("");
              await load();
            });
          }}
        >
          <label>
            Bezeichnung
            <input
              value={name}
              maxLength={60}
              placeholder="z. B. Auswertungsskript"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Rechte
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as "read" | "write")}
            >
              <option value="read">Nur lesen</option>
              <option value="write">Lesen und Schreiben</option>
            </select>
          </label>
          <label>
            Gültigkeit
            <select value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="30">30 Tage</option>
              <option value="90">90 Tage</option>
              <option value="365">1 Jahr</option>
              <option value="">Unbegrenzt</option>
            </select>
          </label>
          <button className="primary" disabled={busy}>
            Zugang erstellen
          </button>
        </form>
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
