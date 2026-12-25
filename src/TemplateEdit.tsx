import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import type { TemplateInfo } from "../shared/templates.mjs";
import {
  templateMetadataInput,
  type TemplateMetadataInput,
} from "../shared/template-metadata.mjs";

export function TemplateEdit({
  initial,
  current,
  onSave,
  onRefresh,
  onClose,
  onBusy,
}: {
  initial: TemplateInfo;
  current: TemplateInfo | undefined;
  onSave: (input: TemplateMetadataInput) => Promise<void>;
  onRefresh: () => Promise<TemplateInfo | undefined>;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [baseline, setBaseline] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const running = useRef(false),
    alive = useRef(true),
    name = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (
        running.current ||
        title !== baseline.title ||
        description !== baseline.description
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [title, description, baseline]);
  const stale =
    conflicted || !current || current.revision !== baseline.revision;
  const valid = templateMetadataInput.safeParse({
    title,
    description,
    revision: baseline.revision,
  }).success;
  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message);
        if ((e as { status?: number }).status === 409) setConflicted(true);
      }
    } finally {
      running.current = false;
      onBusy(false);
      if (alive.current) setBusy(false);
    }
  }
  return (
    <Dialog title={uiText("Vorlagendetails bearbeiten")} busy={busy} onClose={onClose}>
      <form
        className="template-edit"
        onSubmit={(e) => {
          e.preventDefault();
          if (!stale && valid)
            void perform(() =>
              onSave({ title, description, revision: baseline.revision }),
            );
        }}
      >
        <p>
          {uiText("Name und Beschreibung helfen eurem Team, den passenden Ablauf zu finden. Objekte und Bilder der Vorlage bleiben erhalten.")}
        </p>
        <label>
          {uiText("Vorlagenname")}
          <input
            ref={name}
            value={title}
            required
            maxLength={120}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          {uiText("Beschreibung")}
          <textarea
            value={description}
            rows={5}
            maxLength={500}
            disabled={busy}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <small>
          {description.length}{uiText("/500 Zeichen ·")}{" "}
          {baseline.archived ? uiText("Archivierte Vorlage") : uiText("Verfügbare Vorlage")}
        </small>
        {stale && (
          <div className="library-conflict" role="status">
            <p>
              {uiText("Diese Vorlage wurde inzwischen geändert oder ist nicht mehr verfügbar. Dein Entwurf bleibt erhalten. Lade den aktuellen Stand, bevor du erneut speicherst.")}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  const next = await onRefresh();
                  if (!alive.current) return;
                  if (!next)
                    throw new Error(uiText("Die Vorlage ist nicht mehr verfügbar."));
                  setBaseline(next);
                  setTitle(next.title);
                  setDescription(next.description);
                  setConflicted(false);
                  name.current?.focus();
                })
              }
            >
              {uiText("Aktuellen Stand laden und Entwurf ersetzen")}
            </button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>
            {uiText("Abbrechen")}
          </button>
          <button className="primary" disabled={busy || stale || !valid}>
            {busy ? uiText("Bitte warten …") : uiText("Änderungen speichern")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
