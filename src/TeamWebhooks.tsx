import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { Copy, Send, Trash2, Webhook } from "lucide-react";
import { api } from "./api";

type Delivery = {
  id: string;
  event: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  responseCode: number | null;
  error: string | null;
  created: number;
};
type Hook = {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  created: number;
  createdBy: string;
  failures: number;
  lastStatus: string | null;
  lastDelivery: number | null;
  deliveries: Delivery[];
};
const time = (t: number) =>
  new Date(t).toLocaleString(uiLocale(), {
    dateStyle: "short",
    timeStyle: "short",
  });
const statusText = {
  pending: "wartet",
  delivered: "zugestellt",
  get failed() { return uiText("fehlgeschlagen"); },
};

/** Team owners: webhooks that notify other systems about board events. */
export function TeamWebhooks({ teamId }: { teamId: string }) {
  const base = `/teams/${encodeURIComponent(teamId)}/webhooks`;
  const [hooks, setHooks] = useState<Hook[]>([]),
    [events, setEvents] = useState<Record<string, string>>({}),
    [url, setUrl] = useState(""),
    [chosen, setChosen] = useState<string[]>([
      "board.created",
      "comment.created",
    ]),
    [secret, setSecret] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function load() {
    const data = await api<{
      events: Record<string, string>;
      webhooks: Hook[];
    }>(base);
    setEvents(data.events);
    setHooks(data.webhooks);
  }
  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, [teamId]);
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
    <section className="team-webhooks">
      <h2>
        <Webhook size={20} aria-hidden="true" /> Webhooks
      </h2>
      <p className="muted">
        {uiText("WiBo meldet ausgewählte Ereignisse dieses Teams per HTTPS an andere Systeme (z. B. Chat, Automatisierung). Jede Nachricht ist mit dem Geheimnis signiert (Kopfzeile")} <code>X-WiBo-Signature</code>{uiText("); fehlgeschlagene Zustellungen werden bis zu fünfmal wiederholt.")}
      </p>
      {secret && (
        <div className="token-created" role="status">
          <strong>
            {uiText("Signatur-Geheimnis – jetzt kopieren, es wird nur einmal angezeigt:")}
          </strong>
          <span className="copy-field">
            <input readOnly value={secret} aria-label={uiText("Webhook-Geheimnis")} />
            <button
              type="button"
              aria-label={uiText("Geheimnis kopieren")}
              onClick={() =>
                navigator.clipboard
                  ?.writeText(secret)
                  .then(() => setNotice(uiText("In die Zwischenablage kopiert.")))
              }
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          </span>
          <button type="button" onClick={() => setSecret(undefined)}>
            {uiText("Fertig")}
          </button>
        </div>
      )}
      {hooks.map((hook) => (
        <article key={hook.id} className="webhook-card">
          <header>
            <strong>{hook.url}</strong>
            <small className={hook.failures ? "error" : "muted"}>
              {hook.active ? uiText("aktiv") : uiText("pausiert")}
              {hook.lastDelivery
                ? uiText(" · zuletzt {0}: {1}", time(hook.lastDelivery), hook.lastStatus)
                : uiText(" · noch nichts gesendet")}
              {hook.failures ? uiText(" · {0} Fehler in Folge", hook.failures) : ""}
            </small>
          </header>
          <p className="muted">
            {hook.events.map((e) => events[e]?.split(" (")[0] ?? e).join(", ")}
          </p>
          <div className="system-actions">
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await api<{
                    ok: boolean;
                    status?: number;
                    error?: string;
                  }>(`${base}/${hook.id}/test`, "POST", {});
                  await load();
                  setNotice(
                    r.ok
                      ? uiText("Testnachricht zugestellt (HTTP {0}).", r.status)
                      : uiText("Testnachricht nicht zugestellt: {0}", r.error ?? `HTTP ${r.status}`),
                  );
                })
              }
            >
              <Send size={16} aria-hidden="true" /> {uiText("Test senden")}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(`${base}/${hook.id}`, "PATCH", {
                    active: !hook.active,
                  });
                  await load();
                })
              }
            >
              {hook.active ? uiText("Pausieren") : uiText("Fortsetzen")}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await api<{ secret: string }>(
                    `${base}/${hook.id}`,
                    "PATCH",
                    {
                      rotateSecret: true,
                    },
                  );
                  setSecret(r.secret);
                  await load();
                })
              }
            >
              {uiText("Neues Geheimnis")}
            </button>
            <button
              disabled={busy}
              aria-label={uiText("Webhook {0} löschen", hook.url)}
              onClick={() =>
                run(async () => {
                  await api(`${base}/${hook.id}`, "DELETE");
                  await load();
                  setNotice(uiText("Webhook gelöscht."));
                })
              }
            >
              <Trash2 size={16} aria-hidden="true" /> {uiText("Löschen")}
            </button>
          </div>
          {hook.deliveries.length > 0 && (
            <details>
              <summary>{uiText("Letzte Zustellungen")}</summary>
              <ul className="webhook-deliveries">
                {hook.deliveries.map((d) => (
                  <li key={d.id}>
                    {time(d.created)} · {d.event} · {statusText[d.status]}
                    {d.responseCode ? ` · HTTP ${d.responseCode}` : ""}
                    {d.error && d.status !== "delivered" ? ` · ${d.error}` : ""}
                    {d.attempts > 1 ? uiText(" · {0} Versuche", d.attempts) : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </article>
      ))}
      <form
        className="webhook-add"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await api<{ secret: string }>(base, "POST", {
              url: url.trim(),
              events: chosen,
            });
            setSecret(r.secret);
            setUrl("");
            await load();
          });
        }}
      >
        <label>
          {uiText("Zieladresse (https)")}
          <input
            type="url"
            required
            value={url}
            placeholder="https://example.org/wibo-hook"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <fieldset>
          <legend>{uiText("Ereignisse")}</legend>
          {Object.entries(events).map(([key, label]) => (
            <label key={key} className="check-label">
              <input
                type="checkbox"
                checked={chosen.includes(key)}
                onChange={(e) =>
                  setChosen(
                    e.target.checked
                      ? [...chosen, key]
                      : chosen.filter((c) => c !== key),
                  )
                }
              />{" "}
              {label}
            </label>
          ))}
        </fieldset>
        <button className="primary" disabled={busy || !chosen.length}>
          {uiText("Webhook anlegen")}
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
