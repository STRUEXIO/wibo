import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import type { Scene } from "./model";
import type { TemplateInfo, TemplateVersion } from "../shared/templates.mjs";

const when = (ms: number) =>
  new Date(ms).toLocaleString(uiLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** Version line, update dialog and history of one team template. */
export function TemplateVersions({
  base,
  template,
  canEdit,
  boards,
  busy,
  error,
  act,
  onChanged,
  preview,
  onPreview,
}: {
  base: string;
  template: TemplateInfo;
  canEdit: boolean;
  boards: { id: string; title: string }[];
  busy: boolean;
  error: string;
  act: (task: () => Promise<void>) => Promise<void>;
  onChanged: () => Promise<void>;
  preview?: number;
  onPreview: (version?: { version: number; scene: Scene }) => void;
}) {
  const [open, setOpen] = useState(false),
    [versions, setVersions] = useState<TemplateVersion[]>(),
    [updating, setUpdating] = useState(false),
    [loadError, setLoadError] = useState("");
  const path = `${base}/${encodeURIComponent(template.id)}`;
  const load = () =>
    api<TemplateVersion[]>(`${path}/versions`)
      .then((rows) => {
        setVersions(rows);
        setLoadError("");
      })
      .catch((e) => setLoadError((e as Error).message));
  useEffect(() => {
    if (open) void load();
  }, [open, template.id, template.version]);
  const editable = canEdit && !template.archived;
  return (
    <div className="template-versions">
      <p className="template-version-line">
        <strong>Version {template.version ?? 1}</strong>
        {template.versionCreated ? ` · ${when(template.versionCreated)}` : ""}
        {template.versionBy ? ` · ${template.versionBy}` : ""}
        {template.versionNote && (
          <>
            <br />
            <span className="muted">„{template.versionNote}“</span>
          </>
        )}
      </p>
      <div className="system-actions">
        {editable && (
          <button
            disabled={busy || !boards.length}
            onClick={() => setUpdating(true)}
          >
            <RefreshCw size={16} aria-hidden="true" /> {uiText("Aus Board aktualisieren")}
          </button>
        )}
        <button
          aria-expanded={open}
          disabled={busy}
          onClick={() => {
            setOpen(!open);
            if (open) onPreview(undefined);
          }}
        >
          <History size={16} aria-hidden="true" />{" "}
          {open ? uiText("Versionen ausblenden") : uiText("Versionen")}
        </button>
      </div>
      {open && (
        <div className="template-history" aria-label={uiText("Versionen der Vorlage")}>
          {loadError && (
            <p className="error" role="alert">
              {loadError}
            </p>
          )}
          {!versions && !loadError && <p role="status">{uiText("Wird geladen …")}</p>}
          <ol>
            {versions?.map((v) => (
              <li
                key={v.version}
                aria-current={
                  (preview ?? template.version) === v.version
                    ? "true"
                    : undefined
                }
              >
                <div>
                  <strong>
                    Version {v.version}
                    {v.current ? uiText(" (aktuell)") : ""}
                  </strong>
                  <small className="muted">
                    {when(v.created)}
                    {v.createdBy ? ` · ${v.createdBy}` : ""} · {v.objectCount}{" "}
                    {uiText("Objekte")}
                    {v.boards
                      ? uiText(" · {0} {1} daraus erstellt", v.boards, v.boards === 1 ? "Board" : "Boards")
                      : ""}
                  </small>
                  {v.note && <span>„{v.note}“</span>}
                </div>
                <div className="template-history-actions">
                  <button
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        if (v.current) return onPreview(undefined);
                        const detail = await api<{ scene: Scene }>(
                          `${path}/versions/${v.version}`,
                        );
                        onPreview({ version: v.version, scene: detail.scene });
                      })
                    }
                  >
                    {uiText("Ansehen")}
                  </button>
                  {editable && !v.current && (
                    <button
                      disabled={busy}
                      title={uiText("Legt den Stand dieser Version als neue aktuelle Version an. Nichts geht verloren.")}
                      onClick={() =>
                        void act(async () => {
                          await api(
                            `${path}/versions/${v.version}/restore`,
                            "POST",
                            { revision: template.revision },
                          );
                          onPreview(undefined);
                          await onChanged();
                          await load();
                        })
                      }
                    >
                      {uiText("Wiederherstellen")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <small className="muted">
            {uiText("Die letzten 20 Versionen bleiben erhalten. Wiederherstellen legt eine neue Version an; bestehende Boards ändern sich nie.")}
          </small>
        </div>
      )}
      {updating && (
        <Dialog
          title={uiText("Vorlage aus Board aktualisieren")}
          busy={busy}
          onClose={() => setUpdating(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              void act(async () => {
                await api(`${path}/versions`, "POST", {
                  boardId: data.boardId,
                  note: String(data.note || ""),
                  revision: template.revision,
                });
                setUpdating(false);
                onPreview(undefined);
                await onChanged();
                if (open) await load();
              });
            }}
          >
            <p>
              {uiText("Der aktuelle Stand des gewählten Boards wird Version")}{" "}
              {(template.version ?? 1) + 1} {uiText("dieser Vorlage. Die bisherige Version bleibt im Verlauf; bereits erstellte Boards bleiben unverändert.")}
            </p>
            <label>
              {uiText("Quellboard")}
              <select name="boardId" required disabled={busy}>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {uiText("Was hat sich geändert? (optional)")}
              <textarea
                name="note"
                maxLength={300}
                rows={3}
                disabled={busy}
                placeholder={uiText("z. B. Fragen geschärft, Zeitplan angepasst")}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => setUpdating(false)}
              >
                {uiText("Abbrechen")}
              </button>
              <button className="primary" disabled={busy}>
                {busy ? uiText("Wird gespeichert …") : uiText("Neue Version speichern")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
