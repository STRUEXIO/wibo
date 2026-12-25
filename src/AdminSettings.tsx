import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAppearance, contrastText } from "./Appearance";
import { Dialog } from "./Dialog";
import {
  acceptSettingsSave,
  cleanSettingsGuard,
  settingsChanges,
  type Settings,
  type SettingsGuard,
  type SettingsSection,
} from "./settings-draft";
export function AdminSettings({
  email,
  section,
  onGuardChange,
}: {
  email: string;
  section: SettingsSection;
  onGuardChange: (guard: SettingsGuard) => void;
}) {
  const { setAppearance } = useAppearance();
  const pending = useRef(false),
    alive = useRef(true),
    requests = useRef(new Set<AbortController>()),
    readerRef = useRef<FileReader | null>(null);
  const [data, setData] = useState<Settings>(),
    [saved, setSaved] = useState<Settings>(),
    [loading, setLoading] = useState(true),
    [confirm, setConfirm] = useState<"reload" | SettingsSection | null>(null),
    [password, setPassword] = useState(""),
    [clearPassword, setClearPassword] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [recipient, setRecipient] = useState(email);
  const dirty = settingsChanges(data, saved, password, clearPassword);
  async function request<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
    const controller = new AbortController();
    requests.current.add(controller);
    const timer = setTimeout(
      () => controller.abort(),
      path.endsWith("/test") ? 60000 : 20000,
    );
    try {
      return await api<T>(path, method, body, { signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error(
          method === "GET"
            ? "Einstellungen konnten nicht rechtzeitig geladen werden. Bitte erneut versuchen."
            : path.endsWith("/test")
              ? "Keine Versandbestätigung erhalten. Bitte vor einem erneuten Test den Posteingang prüfen."
              : "Speichern konnte nicht bestätigt werden. Bitte den gespeicherten Stand laden und vergleichen.",
        );
      throw error;
    } finally {
      clearTimeout(timer);
      requests.current.delete(controller);
    }
  }
  useLayoutEffect(() => {
    onGuardChange({ ...dirty, busy });
  }, [dirty.appearance, dirty.smtp, busy, onGuardChange]);
  useEffect(() => {
    if (!dirty.appearance && !dirty.smtp && !busy) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    addEventListener("beforeunload", beforeUnload);
    return () => removeEventListener("beforeunload", beforeUnload);
  }, [dirty.appearance, dirty.smtp, busy]);
  async function load() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const next = await request<Settings>("/admin/settings");
      if (!alive.current) return;
      setData(next);
      setSaved(next);
      setAppearance(next.appearance);
      setPassword("");
      setClearPassword(false);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      pending.current = false;
      if (alive.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      for (const controller of requests.current) controller.abort();
      readerRef.current?.abort();
      onGuardChange(cleanSettingsGuard);
    };
  }, []);
  useEffect(() => {
    setNotice("");
  }, [section]);
  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <section className="admin-settings">
      <span className="eyebrow">ADMINISTRATION</span>
      <h1>{section === "smtp" ? "Mailversand" : "Gestaltung"}</h1>
      <p>
        {section === "smtp"
          ? "SMTP-Verbindung und Absender für eure Instanz einrichten."
          : "Logo, Farben und Darstellung für eure Instanz anpassen."}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button
            disabled={busy}
            onClick={() =>
              dirty.appearance || dirty.smtp
                ? setConfirm("reload")
                : void load()
            }
          >
            Gespeicherten Stand laden
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="library-notice">
          {notice}
        </p>
      )}
      {data && (
        <div className="settings-draft-status" role="status">
          <span>
            {busy
              ? loading
                ? "Einstellungen werden geladen …"
                : "Vorgang läuft …"
              : dirty[section]
                ? "Ungespeicherte Änderungen"
                : "Alle Änderungen gespeichert"}
          </span>
          <button
            type="button"
            disabled={busy || !dirty[section]}
            onClick={() => setConfirm(section)}
          >
            Änderungen verwerfen
          </button>
        </div>
      )}
      {!data ? (
        loading ? (
          <p role="status">Einstellungen werden geladen …</p>
        ) : (
          <p>
            Einstellungen konnten nicht geladen werden. Bitte versuche es
            erneut.
          </p>
        )
      ) : section === "appearance" ? (
        <form
          className="settings-card"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const next = await request<Settings>("/admin/appearance", "PUT", {
                ...data.appearance,
                revision: data.revision,
              });
              if (!alive.current) return;
              setData(
                (current) =>
                  current && acceptSettingsSave(current, next, "appearance"),
              );
              setSaved(next);
              setAppearance(next.appearance);
              setNotice("Gestaltung gespeichert.");
            });
          }}
        >
          <fieldset disabled={busy} className="settings-fields">
            <h2>Logo & Farben</h2>
            <div
              className="brand-preview"
              style={{
                background: data.appearance.accent,
                color: contrastText(data.appearance.accent),
              }}
            >
              {data.appearance.logo && (
                <img src={data.appearance.logo} alt="Logo-Vorschau" />
              )}
              <strong>{data.appearance.name}</strong>
              <span
                style={{
                  background: data.appearance.primary,
                  color: contrastText(data.appearance.primary),
                }}
              >
                Gemeinsam gestalten
              </span>
            </div>
            <label>
              Name der Instanz
              <input
                value={data.appearance.name}
                maxLength={60}
                required
                onChange={(e) =>
                  setData({
                    ...data,
                    appearance: { ...data.appearance, name: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Logo hochladen · PNG, JPEG oder WebP, maximal 500 KB
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 512000) {
                    setError("Logo maximal 500 KB.");
                    return;
                  }
                  if (pending.current) return;
                  pending.current = true;
                  setBusy(true);
                  const reader = new FileReader();
                  readerRef.current = reader;
                  reader.onload = () => {
                    if (!alive.current) return;
                    setData(
                      (current) =>
                        current && {
                          ...current,
                          appearance: {
                            ...current.appearance,
                            logo: String(reader.result),
                          },
                        },
                    );
                  };
                  reader.onerror = () => {
                    if (alive.current)
                      setError("Logo konnte nicht gelesen werden.");
                  };
                  reader.onloadend = () => {
                    readerRef.current = null;
                    pending.current = false;
                    if (alive.current) setBusy(false);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {data.appearance.logo && (
              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    appearance: { ...data.appearance, logo: "" },
                  })
                }
              >
                Logo entfernen
              </button>
            )}
            <div className="settings-grid">
              {(
                [
                  ["primary", "Hauptfarbe"],
                  ["accent", "Akzentfläche"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="color"
                    value={data.appearance[key]}
                    onChange={(e) =>
                      setData({
                        ...data,
                        appearance: {
                          ...data.appearance,
                          [key]: e.target.value,
                        },
                      })
                    }
                  />
                </label>
              ))}
              <label>
                Standarddarstellung
                <select
                  value={data.appearance.theme}
                  onChange={(e) =>
                    setData({
                      ...data,
                      appearance: { ...data.appearance, theme: e.target.value },
                    })
                  }
                >
                  <option value="system">Wie das Gerät</option>
                  <option value="light">Hell</option>
                  <option value="dark">Dunkel</option>
                </select>
              </label>
            </div>
            <p>
              Die persönliche Auswahl im Profilmenü hat Vorrang. Farben der
              Boardobjekte bleiben erhalten; die Zeichenfläche bleibt für
              unveränderte Kontraste hell.
            </p>
            <button className="primary" disabled={busy || !dirty.appearance}>
              Gestaltung speichern
            </button>
          </fieldset>
        </form>
      ) : (
        <>
          <form
            className="settings-card"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const { hasPassword, ...smtp } = data.smtp;
                const next = await request<Settings>("/admin/smtp", "PUT", {
                  ...smtp,
                  revision: data.revision,
                  password,
                  clearPassword,
                });
                if (!alive.current) return;
                setData(
                  (current) =>
                    current && acceptSettingsSave(current, next, "smtp"),
                );
                setSaved(next);
                setPassword("");
                setClearPassword(false);
                setNotice("Mailversand gespeichert.");
              });
            }}
          >
            <fieldset disabled={busy} className="settings-fields">
              <h2>SMTP-Verbindung</h2>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={data.smtp.enabled}
                  onChange={(e) =>
                    setData({
                      ...data,
                      smtp: { ...data.smtp, enabled: e.target.checked },
                    })
                  }
                />{" "}
                Mailversand aktivieren
              </label>
              <div className="settings-grid">
                {(
                  [
                    ["host", "SMTP-Server"],
                    ["user", "Benutzername"],
                    ["from", "Absenderadresse"],
                    ["fromName", "Absendername"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      value={data.smtp[key]}
                      type={key === "from" ? "email" : "text"}
                      autoComplete="off"
                      onChange={(e) =>
                        setData({
                          ...data,
                          smtp: { ...data.smtp, [key]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Port
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={data.smtp.port}
                    onChange={(e) =>
                      setData({
                        ...data,
                        smtp: { ...data.smtp, port: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label>
                  Verschlüsselung
                  <select
                    value={data.smtp.security}
                    onChange={(e) =>
                      setData({
                        ...data,
                        smtp: { ...data.smtp, security: e.target.value },
                      })
                    }
                  >
                    <option value="starttls">STARTTLS · meist Port 587</option>
                    <option value="tls">TLS · meist Port 465</option>
                    <option value="none">Ohne TLS · nur internes Relay</option>
                  </select>
                </label>
              </div>
              <label>
                SMTP-Passwort
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  placeholder={
                    data.smtp.hasPassword
                      ? "Gespeichert · leer lassen zum Beibehalten"
                      : "Passwort"
                  }
                  disabled={clearPassword}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  disabled={!saved?.smtp.hasPassword}
                  checked={clearPassword}
                  onChange={(e) => {
                    setClearPassword(e.target.checked);
                    if (e.target.checked) setPassword("");
                  }}
                />{" "}
                Gespeichertes Passwort entfernen
              </label>
              {data.smtp.security === "none" && (
                <p>
                  Ohne TLS werden Nachricht und Zugangsdaten unverschlüsselt an
                  das Relay übertragen.
                </p>
              )}
              <button className="primary" disabled={busy || !dirty.smtp}>
                SMTP speichern
              </button>
            </fieldset>
          </form>
          <form
            className="settings-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (dirty.smtp || !saved?.smtp.enabled) return;
              void act(async () => {
                await request("/admin/smtp/test", "POST", { to: recipient });
                if (!alive.current) return;
                setNotice(
                  "Testmail vom SMTP-Server angenommen. Bitte Posteingang prüfen.",
                );
              });
            }}
          >
            <fieldset disabled={busy} className="settings-fields">
              <h2>Verbindung testen</h2>
              <p>Der Test verwendet die zuletzt gespeicherten Einstellungen.</p>
              {dirty.smtp && (
                <p>
                  Bitte die Änderungen am Mailversand zuerst speichern oder
                  verwerfen.
                </p>
              )}
              <label>
                Empfänger
                <input
                  type="email"
                  required
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </label>
              <button disabled={busy || dirty.smtp || !saved?.smtp.enabled}>
                Testmail senden
              </button>
            </fieldset>
          </form>
        </>
      )}
      {confirm && (
        <Dialog
          title={
            confirm === "reload"
              ? "Gespeicherten Stand laden?"
              : "Änderungen verwerfen?"
          }
          busy={busy}
          onClose={() => setConfirm(null)}
        >
          <p>
            {confirm === "reload"
              ? "Ungespeicherte Änderungen an Gestaltung und Mailversand werden durch den aktuellen Serverstand ersetzt."
              : `Ungespeicherte Änderungen an ${confirm === "appearance" ? "der Gestaltung" : "dem Mailversand"} werden verworfen. Entwürfe im anderen Bereich bleiben erhalten.`}
          </p>
          <div className="settings-actions">
            <button onClick={() => setConfirm(null)} disabled={busy}>
              Weiter bearbeiten
            </button>
            <button
              onClick={() => {
                if (pending.current) return;
                if (confirm === "reload") void load();
                else if (saved) {
                  setData(
                    (current) =>
                      current && { ...current, [confirm]: saved[confirm] },
                  );
                  if (confirm === "smtp") {
                    setPassword("");
                    setClearPassword(false);
                  }
                  setError("");
                  setNotice("Änderungen verworfen.");
                }
                setConfirm(null);
              }}
              disabled={busy}
            >
              {confirm === "reload"
                ? "Entwürfe ersetzen und laden"
                : "Änderungen verwerfen"}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
