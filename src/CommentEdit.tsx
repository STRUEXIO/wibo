import { uiText } from "../shared/i18n.mjs";
import { MentionPicker } from "./MentionPicker";
import { useRef, useState } from "react";
import { Dialog } from "./Dialog";
import type { Comments } from "./useComments";

export function CommentEdit({
  comments,
  writable,
  connected,
  onClose,
  signedIn = false,
}: {
  comments: Comments;
  writable: boolean;
  connected: boolean;
  onClose: () => void;
  signedIn?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const draft = comments.editing;
  if (!draft) return null;
  const message = comments.state.threads
    .find((t) => t.id === draft.threadId)
    ?.messages.find((m) => m.id === draft.messageId);
  const stale = !message || message.version !== draft.version;
  const allowed =
    writable && !!comments.actorKey && message?.authorKey === comments.actorKey;
  const busy = comments.busy || loading;
  return (
    <div
      onKeyDown={(event) => event.stopPropagation()}
      onCopy={(event) => event.stopPropagation()}
      onCut={(event) => event.stopPropagation()}
      onPaste={(event) => event.stopPropagation()}
    >
      <Dialog title={uiText("Beitrag bearbeiten")} busy={busy} onClose={onClose}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && !stale && allowed && connected)
              void comments.saveEdit();
          }}
        >
          <p>
            {uiText("Änderungen werden für alle Teilnehmenden sichtbar und als bearbeitet gekennzeichnet.")}
          </p>
          <label>
            {uiText("Beitrag")}
            <textarea
              ref={input}
              rows={7}
              maxLength={2000}
              value={draft.body}
              disabled={busy}
              onChange={(event) => comments.changeEditBody(event.target.value)}
            />
          </label>
          {signedIn && (
            <MentionPicker
              boardId={comments.boardId}
              body={draft.body}
              mentions={draft.mentions}
              onChange={(body, ids) => {
                comments.changeEditBody(body);
                comments.changeEditMentions(ids);
              }}
              disabled={busy}
            />
          )}
          <small>{draft.body.length} {uiText("/ 2.000 Zeichen")}</small>
          {comments.error && (
            <p role="alert" className="error">
              {comments.error}
            </p>
          )}
          {stale && (
            <p role="status">
              {uiText("Dieser Beitrag wurde inzwischen geändert. Dein Entwurf bleibt erhalten. Lade den aktuellen Stand, um ihn zu übernehmen.")}
            </p>
          )}
          {!allowed && (
            <p role="status">
              {uiText("Dieser Beitrag kann mit deinem aktuellen Zugang nicht bearbeitet werden.")}
            </p>
          )}
          {!connected && (
            <p role="status">
              {uiText("Verbindung unterbrochen. Dein Entwurf bleibt erhalten.")}
            </p>
          )}
          {stale && (
            <button
              type="button"
              disabled={busy || !connected || !allowed}
              onClick={async () => {
                setLoading(true);
                try {
                  await comments.reloadEdit();
                } finally {
                  setLoading(false);
                  requestAnimationFrame(() => input.current?.focus());
                }
              }}
            >
              {uiText("Aktuellen Stand laden und Entwurf ersetzen")}
            </button>
          )}
          <div className="form-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              className="primary"
              disabled={
                busy ||
                !connected ||
                !allowed ||
                stale ||
                !draft.body.trim() ||
                (draft.body.trim() === draft.originalBody &&
                  JSON.stringify(draft.mentions) ===
                    JSON.stringify(draft.originalMentions))
              }
            >
              {uiText("Änderungen speichern")}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
