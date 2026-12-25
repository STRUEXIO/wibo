import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Plus, Shield, Trash2 } from "lucide-react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import type { Item } from "./model";

export type BoardPrivacyState = {
  revision: number;
  active: boolean;
  restricted: boolean;
  canManage: boolean;
  canCollect: boolean;
  hiddenFrames: string[];
  session: string | null;
};
type Note = { id: string; text: string };
type Draft = BoardPrivacyState & { draftRevision: number; notes: Note[] };

export function BoardPrivacy({
  boardId,
  state,
  frames,
  beforeChange,
  onChange,
  onOpenChange,
}: {
  boardId: string;
  state: BoardPrivacyState;
  frames: Item[];
  beforeChange: () => Promise<void>;
  onChange: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>(),
    [notes, setNotes] = useState<Note[]>([]);
  const [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    if (open && !busy && !dirty && draft && draft.session !== state.session)
      void load();
  }, [state.session]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function load() {
    setBusy(true);
    setError("");
    try {
      const d = await api<Draft>(`/boards/${boardId}/privacy`);
      if (active.current) {
        setDraft(d);
        setNotes(d.notes);
        setDirty(false);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function show() {
    setOpen(true);
    onOpenChange(true);
    setConfirmReveal(false);
    setConfirmCancel(false);
    void load();
  }
  function close() {
    if (dirty) {
      setError(
        uiText("Deine Änderungen sind noch nicht gespeichert. Bitte speichern oder Änderungen verwerfen."),
      );
      return;
    }
    setOpen(false);
    onOpenChange(false);
  }
  const expired = !!draft?.active && draft.session !== state.session;
  async function save() {
    if (!draft?.session) return;
    setBusy(true);
    setError("");
    try {
      const clean = notes.filter((n) => n.text.trim());
      const r = await api<{ revision: number }>(
        `/boards/${boardId}/privacy/notes`,
        "PUT",
        { session: draft.session, revision: draft.draftRevision, notes: clean },
      );
      setDraft({ ...draft, draftRevision: r.revision, notes: clean });
      setNotes(clean);
      setDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function command(
    action: "start" | "reveal" | "hide" | "show" | "cancel",
    frameId?: string,
  ) {
    setBusy(true);
    setError("");
    try {
      await beforeChange();
      await api(`/boards/${boardId}/privacy`, "POST", {
        action,
        revision: state.revision,
        ...(frameId ? { frameId } : {}),
      });
      await onChange();
      setConfirmReveal(false);
      setConfirmCancel(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
      await onChange().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  if (!open && !state.canManage && !state.active && !state.restricted)
    return null;
  return (
    <>
      <button
        aria-label={uiText("Privatmodus und verdeckte Rahmen")}
        title={uiText("Privatmodus und verdeckte Rahmen")}
        aria-expanded={open}
        className={state.restricted ? "active" : ""}
        onClick={show}
      >
        <Shield size={18} />
      </button>
      {open &&
        createPortal(
          <div
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Dialog
              title={uiText("Privatmodus und verdeckte Rahmen")}
              busy={busy}
              onClose={close}
            >
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {expired && (
                <p role="status">
                  {uiText("Die Sammelphase ist beendet. Ungespeicherte Texte bleiben hier zum Markieren und Kopieren erhalten.")}
                </p>
              )}
              {state.active || expired ? (
                <>
                  <h3>{uiText("Meine privaten Notizen")}</h3>
                  <p>
                    {uiText("Bis zum gemeinsamen Aufdecken sieht jede Person nur ihre eigenen gespeicherten Notizen – auch die Moderation. Das gemeinsame Board pausiert währenddessen.")}
                  </p>
                  {state.canCollect || expired ? (
                    <>
                      <div className="private-notes">
                        {notes.map((n, index) => (
                          <div className="private-note" key={n.id}>
                            <label htmlFor={`private-${n.id}`}>
                              {uiText("Notiz")} {index + 1}
                            </label>
                            <textarea
                              id={`private-${n.id}`}
                              maxLength={2000}
                              value={n.text}
                              disabled={busy}
                              onChange={(e) => {
                                setNotes(
                                  notes.map((v) =>
                                    v.id === n.id
                                      ? { ...v, text: e.target.value }
                                      : v,
                                  ),
                                );
                                setDirty(true);
                              }}
                            />
                            <button
                              aria-label={uiText("Notiz {0} entfernen", index + 1)}
                              disabled={busy || expired}
                              onClick={() => {
                                setNotes(notes.filter((v) => v.id !== n.id));
                                setDirty(true);
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="privacy-actions">
                        <button
                          disabled={
                            busy || expired || !draft || notes.length >= 50
                          }
                          onClick={() => {
                            setNotes([
                              ...notes,
                              { id: crypto.randomUUID(), text: "" },
                            ]);
                            setDirty(true);
                          }}
                        >
                          <Plus size={16} />
                          {uiText("Notiz hinzufügen")}
                        </button>
                        <button
                          className="primary"
                          disabled={busy || expired || !dirty}
                          onClick={() => void save()}
                        >
                          {uiText("Meine Notizen speichern")}
                        </button>
                      </div>
                      <small role="status">
                        {dirty
                          ? uiText("Noch nicht gespeichert")
                          : draft
                            ? uiText("{0} private Notizen gespeichert", draft.notes.length)
                            : uiText("Notizen werden geladen …")}
                      </small>
                    </>
                  ) : (
                    <p>
                      {uiText("Du hast Leserechte. Nach dem Aufdecken siehst du die gesammelten Ideen.")}
                    </p>
                  )}
                  {dirty && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        setNotes(draft?.notes || []);
                        setDirty(false);
                        setError("");
                      }}
                    >
                      {uiText("Änderungen verwerfen")}
                    </button>
                  )}
                  {state.canManage && state.active && (
                    <div className="privacy-section">
                      <h3>{uiText("Gemeinsam aufdecken")}</h3>
                      <p>
                        {uiText("Alle gespeicherten Notizen werden als normale Notizzettel unterhalb des bisherigen Boardinhalts eingefügt. Bitte vorher alle Teilnehmenden bitten, ihre Notizen zu speichern.")}
                      </p>
                      {confirmReveal ? (
                        <div className="privacy-actions">
                          <button
                            className="primary"
                            disabled={busy || dirty}
                            onClick={() => void command("reveal")}
                          >
                            {uiText("Jetzt alle gespeicherten Notizen aufdecken")}
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => setConfirmReveal(false)}
                          >
                            {uiText("Abbrechen")}
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={busy || dirty}
                          onClick={() => setConfirmReveal(true)}
                        >
                          <Eye size={16} />
                          {uiText("Aufdecken …")}
                        </button>
                      )}
                      <details className="privacy-section">
                        <summary>{uiText("Phase ohne Veröffentlichung beenden")}</summary>
                        <p>
                          {uiText("Alle gespeicherten privaten Notizen dieser Phase werden unwiderruflich gelöscht. Das gemeinsame Board bleibt erhalten. Dies ist auch möglich, wenn das Board zum Aufdecken zu voll ist.")}
                        </p>
                        {confirmCancel ? (
                          <div className="privacy-actions">
                            <button
                              disabled={busy || dirty}
                              onClick={() => void command("cancel")}
                            >
                              {uiText("Alle privaten Notizen verwerfen und Phase beenden")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => setConfirmCancel(false)}
                            >
                              {uiText("Abbrechen")}
                            </button>
                          </div>
                        ) : (
                          <button
                            disabled={busy || dirty}
                            onClick={() => setConfirmCancel(true)}
                          >
                            {uiText("Notizen verwerfen …")}
                          </button>
                        )}
                      </details>
                    </div>
                  )}
                </>
              ) : state.canManage ? (
                <>
                  <h3>{uiText("Privat Ideen sammeln")}</h3>
                  <p>
                    {uiText("Teilnehmende mit Bearbeitungsrechten sammeln zunächst eigene Notizen. Anschließend deckst du alle gespeicherten Ideen gemeinsam auf.")}
                  </p>
                  <button
                    className="primary"
                    disabled={busy || state.hiddenFrames.length > 0}
                    onClick={() => void command("start")}
                  >
                    <Shield size={16} />
                    {uiText("Sammelphase starten")}
                  </button>
                  <div className="privacy-section">
                    <h3>{uiText("Verdeckte Rahmen")}</h3>
                    <p>
                      {uiText("Nur Team-Besitzer sehen verdeckte Inhalte. Andere sehen eine neutrale Abdeckung. Bereits gesehene oder heruntergeladene Inhalte bleiben bekannt. Auch überlappende, gruppierte und verbundene Elemente können mitverdeckt werden.")}
                    </p>
                    {frames.length === 0 && (
                      <p>{uiText("Lege zuerst einen Rahmen auf dem Board an.")}</p>
                    )}
                    <div className="privacy-frames">
                      {frames.map((f) => {
                        const hidden = state.hiddenFrames.includes(f.id);
                        return (
                          <div key={f.id}>
                            <span>{f.text || uiText("Unbenannter Rahmen")}</span>
                            <button
                              disabled={busy}
                              onClick={() =>
                                void command(hidden ? "show" : "hide", f.id)
                              }
                              aria-label={`${hidden ? uiText("Aufdecken") : uiText("Verdecken")}: ${f.text || uiText("Unbenannter Rahmen")}`}
                            >
                              {hidden ? (
                                <Eye size={16} />
                              ) : (
                                <EyeOff size={16} />
                              )}{" "}
                              {hidden ? uiText("Aufdecken") : uiText("Verdecken")}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <p>
                  {uiText("Rahmeninhalte sind verdeckt. Die Team-Besitzer können sie gemeinsam aufdecken.")}
                </p>
              )}
              <p className="privacy-footnote">
                {uiText("Während geschützter Phasen pausieren Boardbearbeitung, Kommentare, Dateien, Export, Versionen und Workshopsteuerung. Schutz gilt innerhalb der App; Administratoren mit Zugriff auf Datenbank oder Sicherungen können die gespeicherten Daten lesen.")}
              </p>
            </Dialog>
          </div>,
          document.body,
        )}
    </>
  );
}
