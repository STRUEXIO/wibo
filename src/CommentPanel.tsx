import { MentionPicker } from "./MentionPicker";
import { DiscussionSubscription } from "./DiscussionSubscription";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "./model";
import type { Comments } from "./useComments";
import { commentPins } from "./comment-pins";
import type { CommentThread } from "../shared/comments.mjs";
import { CommentExport } from "./CommentExport";
import { discussionSnapshot, type DiscussionSnapshot } from "./comment-export";
import {
  findComments,
  type CommentScope,
  type CommentStatus,
} from "./comment-search";

export function CommentPins({
  threads,
  items,
  zoom,
  onOpen,
}: {
  threads: CommentThread[];
  items: Item[];
  zoom: number;
  onOpen: (id: string) => void;
}) {
  return (
    <g data-comment-pins="true">
      {commentPins(threads, items).map((pin) => (
        <g
          key={pin.threadId}
          transform={`translate(${pin.x},${pin.y}) scale(${1 / zoom})`}
          role="button"
          tabIndex={0}
          aria-label={`${pin.count} offene ${pin.count === 1 ? "Diskussion" : "Diskussionen"}: ${pin.label}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(pin.threadId);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              onOpen(pin.threadId);
            }
          }}
        >
          <circle r="22" fill="transparent" />
          <circle r="15" fill="#246bce" stroke="white" strokeWidth="2" />
          <text
            textAnchor="middle"
            y="5"
            fill="white"
            fontSize="13"
            fontFamily="system-ui"
            fontWeight="700"
            pointerEvents="none"
          >
            {pin.count}
          </text>
        </g>
      ))}
    </g>
  );
}
export function CommentPanel({
  comments,
  items,
  selected,
  writable,
  canResolve,
  connected,
  onLocate,
  title,
  signedIn = false,
}: {
  comments: Comments;
  items: Item[];
  selected?: Item;
  writable: boolean;
  canResolve: boolean;
  connected: boolean;
  onLocate: (item: Item) => void;
  title: string;
  signedIn?: boolean;
}) {
  const [exporting, setExporting] = useState<DiscussionSnapshot>();
  const [status, setStatus] = useState<CommentStatus>("open");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<CommentScope>("all");
  const [limit, setLimit] = useState(20);
  const searchInput = useRef<HTMLInputElement>(null);
  const messageList = useRef<HTMLOListElement>(null);
  const previousThread = useRef<string | undefined>(undefined);
  const thread = comments.state.threads.find((t) => t.id === comments.focused);
  const matches = useMemo(
    () =>
      findComments(comments.state.threads, items, query, scope, selected?.id),
    [comments.state.threads, items, query, scope, selected?.id],
  );
  const results = matches.filter(
    (hit) =>
      status === "all" || hit.thread.resolved === (status === "resolved"),
  );
  const focusedMatch = thread
    ? findComments([thread], items, query, "all")[0]
    : undefined;
  function focusMatch() {
    const hit = messageList.current?.querySelector<HTMLElement>(
      '[data-search-hit="true"]',
    );
    hit?.focus();
    hit?.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    setLimit(20);
  }, [query, scope, status, selected?.id]);
  useEffect(() => {
    if (thread && previousThread.current !== thread.id) focusMatch();
    if (!thread && previousThread.current) searchInput.current?.focus();
    previousThread.current = thread?.id;
  }, [thread?.id]);
  const key = thread
    ? `reply:${thread.id}`
    : `new:${comments.target || "board"}`;
  const body = comments.drafts[key] || "";
  const otherDrafts = Object.entries(comments.drafts).filter(
    ([draftKey, text]) => draftKey !== key && text.trim(),
  );
  const targetId = thread ? thread.objectId : comments.target;
  const object = targetId
    ? items.find((i) => i.id === targetId && !i.isDeleted)
    : undefined;
  const targetLabel = targetId
    ? object
      ? object.text || "Objekt"
      : "Objekt entfernt"
    : "Gesamtes Board";
  const disabled = comments.busy || !connected || !comments.loaded;
  function captureExport() {
    return discussionSnapshot(
      title,
      comments.state.threads,
      items,
      results.map((hit) => hit.thread.id),
      thread?.id,
      comments.state.revision,
      [
        status === "open"
          ? "Offen"
          : status === "resolved"
            ? "Erledigt"
            : "Alle Status",
        scope === "board"
          ? "Gesamtes Board"
          : scope === "selection"
            ? "Ausgewähltes Element"
            : "Alle Bezüge",
        query.trim() ? `Suche: ${query.trim()}` : "Ohne Suchtext",
      ].join(" · "),
    );
  }
  async function submit() {
    const sent = thread
      ? await comments.reply(thread.id, body, comments.mentionDrafts[key] || [])
      : await comments.create(
          comments.target,
          body,
          comments.mentionDrafts[key] || [],
        );
    if (sent) {
      comments.draft(key, "");
      comments.mentionDraft(key, []);
    }
  }
  return (
    <div className="comments-panel">
      <button
        disabled={!comments.loaded}
        onClick={() => setExporting(captureExport())}
      >
        Diskussionen exportieren
      </button>
      {exporting && (
        <CommentExport
          initial={exporting}
          revision={comments.state.revision}
          connected={connected}
          capture={captureExport}
          onClose={() => setExporting(undefined)}
        />
      )}
      {otherDrafts.length > 0 && (
        <div className="comment-drafts" aria-label="Ungesendete Entwürfe">
          <strong>Ungesendete Entwürfe</strong>
          {otherDrafts.map(([draftKey]) => (
            <button
              key={draftKey}
              onClick={() =>
                draftKey.startsWith("reply:")
                  ? comments.focus(draftKey.slice(6))
                  : comments.begin(
                      draftKey.slice(4) === "board" ? null : draftKey.slice(4),
                    )
              }
            >
              {draftKey.startsWith("reply:")
                ? "Antwortentwurf öffnen"
                : "Kommentarentwurf öffnen"}
            </button>
          ))}
          <button disabled={comments.busy} onClick={comments.discardDrafts}>
            Alle Entwürfe verwerfen
          </button>
        </div>
      )}
      {!connected && (
        <p role="status">
          Offline. Beiträge können nach Wiederverbindung gesendet werden.
        </p>
      )}
      {!comments.loaded && <p role="status">Kommentare werden geladen …</p>}
      {comments.error && (
        <p className="error" role="alert">
          {comments.error}
        </p>
      )}
      {thread ? (
        <>
          <button onClick={() => comments.focus(undefined)}>
            Zurück zur Diskussionsliste
          </button>
          <div className="comment-target">
            <strong>{targetLabel}</strong>
            {object && (
              <button onClick={() => onLocate(object)}>Objekt anzeigen</button>
            )}
          </div>
          {signedIn && (
            <DiscussionSubscription
              key={thread.id}
              boardId={comments.boardId}
              threadId={thread.id}
            />
          )}
          <p role="status">
            {thread.resolved ? "Erledigt" : "Offen"} · {thread.messages.length}{" "}
            {thread.messages.length === 1 ? "Beitrag" : "Beiträge"}
          </p>
          {query.trim() && (
            <div className="comment-search-summary">
              <small>
                Suche: „{query}“ · {focusedMatch?.matchedMessageIds.length || 0}{" "}
                {focusedMatch?.matchedMessageIds.length === 1
                  ? "passender Beitrag"
                  : "passende Beiträge"}
                {focusedMatch?.targetMatch ? " · Treffer im Objektbezug" : ""}
              </small>
              {!!focusedMatch?.matchedMessageIds.length && (
                <button type="button" onClick={focusMatch}>
                  Zum ersten Suchtreffer
                </button>
              )}
            </div>
          )}
          <ol className="comment-messages" ref={messageList}>
            {thread.messages.map((m) => (
              <li
                key={m.id}
                tabIndex={-1}
                data-search-hit={
                  focusedMatch?.matchedMessageIds.includes(m.id)
                    ? "true"
                    : undefined
                }
              >
                <div>
                  <strong>{m.author}</strong>
                  <time dateTime={new Date(m.createdAt).toISOString()}>
                    {new Date(m.createdAt).toLocaleString("de-DE", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </time>
                </div>
                <p>{m.body}</p>
                {m.editedAt && (
                  <small>
                    Bearbeitet: {new Date(m.editedAt).toLocaleString("de-DE")}
                  </small>
                )}
                {writable &&
                  !!comments.actorKey &&
                  m.authorKey === comments.actorKey && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => comments.beginEdit(thread.id, m)}
                    >
                      Beitrag bearbeiten
                    </button>
                  )}
                {focusedMatch?.matchedMessageIds.includes(m.id) && (
                  <small className="comment-hit-label">
                    Suchtreffer in Text oder Autorenname
                  </small>
                )}
              </li>
            ))}
          </ol>
          {writable && thread.messages.some((m) => !m.authorKey) && (
            <small>
              Ältere Beiträge ohne eindeutige Autorenzuordnung lassen sich nicht
              bearbeiten.
            </small>
          )}
          {canResolve && (
            <button
              disabled={disabled}
              onClick={() => void comments.resolve(thread)}
            >
              {thread.resolved ? "Wieder öffnen" : "Als erledigt markieren"}
            </button>
          )}
        </>
      ) : (
        <>
          <label>
            Diskussionen durchsuchen
            <input
              ref={searchInput}
              type="search"
              maxLength={200}
              value={query}
              placeholder="Text, Antwort, Name oder Objekt"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <small>
            Alle Suchwörter müssen in derselben Diskussion vorkommen, auch
            verteilt über mehrere Beiträge oder den Objektbezug.
          </small>
          <label>
            Diskussionsbezug
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as CommentScope)}
            >
              <option value="all">Alle Bezüge</option>
              <option value="board">Zum gesamten Board</option>
              <option value="selection">Zum ausgewählten Element</option>
            </select>
          </label>
          {scope === "selection" && (
            <small>
              {selected
                ? `Auswahl: ${selected.text || "Objekt"}`
                : "Bitte genau ein Element auf dem Board auswählen."}
            </small>
          )}
          <div className="comment-filters">
            <button
              aria-pressed={status === "open"}
              onClick={() => setStatus("open")}
            >
              Offen ({matches.filter((hit) => !hit.thread.resolved).length})
            </button>
            <button
              aria-pressed={status === "resolved"}
              onClick={() => setStatus("resolved")}
            >
              Erledigt ({matches.filter((hit) => hit.thread.resolved).length})
            </button>
            <button
              aria-pressed={status === "all"}
              onClick={() => setStatus("all")}
            >
              Alle ({matches.length})
            </button>
          </div>
          {comments.loaded && (
            <p role="status">
              Angezeigt: {Math.min(limit, results.length)} / {results.length} ·{" "}
              {comments.state.threads.length} Diskussionen insgesamt
            </p>
          )}
          {(query || scope !== "all" || status !== "open") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setScope("all");
                setStatus("open");
              }}
            >
              Suche und Filter zurücksetzen
            </button>
          )}
          <ul className="comment-list" aria-label="Gefundene Diskussionen">
            {results.slice(0, limit).map((hit) => (
              <li key={hit.thread.id}>
                <button onClick={() => comments.focus(hit.thread.id)}>
                  <strong>{hit.preview}</strong>
                  <small>
                    {hit.previewReply ? "Antwort von " : ""}
                    {hit.previewAuthor} · {hit.thread.messages.length}{" "}
                    {hit.thread.messages.length === 1 ? "Beitrag" : "Beiträge"}{" "}
                    · {hit.thread.resolved ? "Erledigt" : "Offen"}
                  </small>
                  <small>{hit.targetLabel}</small>
                </button>
              </li>
            ))}
          </ul>
          {results.length > limit && (
            <button onClick={() => setLimit((n) => n + 20)}>
              Weitere Diskussionen anzeigen
            </button>
          )}
          {comments.loaded && !results.length && (
            <p>
              Keine passenden Diskussionen. Suchwörter, Bezug oder Status
              ändern.
            </p>
          )}
          {writable && (
            <>
              <h3>Neuer Kommentar</h3>
              <div className="comment-filters">
                <button
                  aria-pressed={!comments.target}
                  onClick={() => comments.begin(null)}
                >
                  Zum Board
                </button>
                <button
                  disabled={!selected}
                  aria-pressed={!!selected && comments.target === selected.id}
                  onClick={() => selected && comments.begin(selected.id)}
                >
                  Zur Auswahl
                </button>
              </div>
              <small>Bezug: {targetLabel}</small>
            </>
          )}
        </>
      )}
      {writable && !thread?.resolved && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label>
            {thread ? "Antwort" : "Kommentar"}
            <textarea
              aria-label={thread ? "Antwort" : "Kommentar"}
              rows={4}
              maxLength={2000}
              value={body}
              disabled={comments.busy}
              onChange={(e) => comments.draft(key, e.target.value)}
            />
          </label>
          {signedIn && (
            <MentionPicker
              key={key}
              boardId={comments.boardId}
              body={body}
              mentions={comments.mentionDrafts[key] || []}
              onChange={(text, ids) => {
                comments.draft(key, text);
                comments.mentionDraft(key, ids);
              }}
              disabled={disabled}
            />
          )}
          <small>
            {body.length}/2.000 Zeichen · Entwurf bleibt bis zum Neuladen in
            diesem Tab.
          </small>
          <button
            className="primary"
            disabled={
              disabled ||
              !body.trim() ||
              (!thread && !!comments.target && !object)
            }
          >
            {comments.busy
              ? "Wird gesendet …"
              : thread
                ? "Antwort senden"
                : "Kommentar senden"}
          </button>
          {!!body && (
            <button
              type="button"
              disabled={comments.busy}
              onClick={() => {
                comments.draft(key, "");
                comments.mentionDraft(key, []);
              }}
            >
              Entwurf verwerfen
            </button>
          )}
        </form>
      )}
      {!writable && (
        <p>
          Du kannst Diskussionen lesen. Zum Schreiben sind Kommentar- oder
          Bearbeitungsrechte erforderlich.
        </p>
      )}
    </div>
  );
}
