import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { Bell, Check, Settings } from "lucide-react";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { Dialog } from "./Dialog";
type Preferences = { mentions: boolean; replies: boolean; email: boolean };
type Notice = {
  id: string;
  boardId: string;
  threadId: string;
  kind: string;
  title: string;
  body: string;
  author: string;
  created: number;
  read: boolean;
};
type Inbox = { items: Notice[]; preferences: Preferences };
export function NotificationButton() {
  const [open, setOpen] = useState(false),
    [settings, setSettings] = useState(false),
    [data, setData] = useState<Inbox>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const stop = visiblePolling(async () => {
      try {
        const next = await api<Inbox>("/account/notifications");
        if (alive) {
          setData(next);
          setError("");
        }
      } catch (e) {
        if (alive) {
          setData(undefined);
          setError((e as Error).message);
        }
      }
    }, 30000);
    return () => {
      alive = false;
      stop();
    };
  }, []);
  async function refresh() {
    setData(await api<Inbox>("/account/notifications"));
  }
  async function action(run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const unread = data?.items.filter((n) => !n.read) || [];
  return (
    <div
      className="notification-control"
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        className="icon notification-bell"
        title="Benachrichtigungen"
        aria-label={`Benachrichtigungen${unread.length ? " – neue Hinweise" : ""}`}
        onClick={() => {
          setOpen(true);
          void action(refresh);
        }}
      >
        <Bell size={19} />
        {unread.length > 0 && <span className="notification-dot" />}
      </button>
      {open &&
        createPortal(
          <div className="notification-dialog">
            <Dialog
              title="Benachrichtigungen"
              busy={busy}
              onClose={() => setOpen(false)}
            >
              <div className="notification-actions">
                <button disabled={busy} onClick={() => void action(refresh)}>
                  Aktualisieren
                </button>
                <button
                  disabled={busy || !unread.length}
                  onClick={() =>
                    void action(() =>
                      api("/account/notifications", "PATCH", {
                        ids: unread.map((n) => n.id),
                        read: true,
                      }),
                    )
                  }
                >
                  <Check size={17} /> Alle angezeigten lesen
                </button>
                <button
                  aria-expanded={settings}
                  onClick={() => setSettings(!settings)}
                >
                  <Settings size={17} /> Einstellungen
                </button>
              </div>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {settings && data && (
                <fieldset className="notification-preferences">
                  <legend>Meine Benachrichtigungen</legend>
                  {(
                    [
                      ["mentions", "Erwähnungen"],
                      ["replies", "Antworten in gefolgten Diskussionen"],
                      ["email", "Zusätzlich per E-Mail (SMTP erforderlich)"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="check-label">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={data.preferences[key]}
                        onChange={(e) =>
                          void action(() =>
                            api("/account/notification-preferences", "PUT", {
                              ...data.preferences,
                              [key]: e.target.checked,
                            }),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                  <small>
                    Eigene Beiträge folgen automatisch der Diskussion. „Nicht
                    mehr folgen“ beendet das Abo. Mails enthalten einen Link,
                    keinen Kommentartext; bereits gelesene Hinweise werden nicht
                    mehr versendet.
                  </small>
                </fieldset>
              )}
              {!data && !error && <p role="status">Wird geladen …</p>}
              {data && !data.items.length && (
                <p>
                  Du bist auf dem aktuellen Stand. Neue Erwähnungen und
                  Antworten erscheinen hier.
                </p>
              )}
              <ol className="notification-list">
                {data?.items.map((n) => (
                  <li key={n.id} className={n.read ? "" : "unread"}>
                    <div>
                      <strong>
                        {n.kind === "mention" ? "Erwähnung" : "Neue Antwort"}
                      </strong>
                      <time>
                        {new Date(n.created).toLocaleString("de-DE", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </time>
                    </div>
                    <strong>{n.title}</strong>
                    <p>
                      <b>{n.author}:</b> {n.body}
                    </p>
                    <div>
                      <a
                        href={`/?board=${encodeURIComponent(n.boardId)}&thread=${encodeURIComponent(n.threadId)}`}
                        onClick={(e) => {
                          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                          e.preventDefault();
                          const href = e.currentTarget.href;
                          void action(async () => {
                            await api("/account/notifications", "PATCH", {
                              ids: [n.id],
                              read: true,
                            });
                            window.location.assign(href);
                          });
                        }}
                      >
                        Diskussion öffnen
                      </a>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void action(() =>
                            api("/account/notifications", "PATCH", {
                              ids: [n.id],
                              read: !n.read,
                            }),
                          )
                        }
                      >
                        {n.read ? "Ungelesen markieren" : "Gelesen markieren"}
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              <small>
                Die letzten 100 Hinweise aus 90 Tagen. Aktualisierung alle 30
                Sekunden, solange der Tab sichtbar ist.
              </small>
            </Dialog>
          </div>,
          document.body,
        )}
    </div>
  );
}
