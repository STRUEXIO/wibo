import { uiText, uiLocale } from "../shared/i18n.mjs";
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
          aria-label={uiText("{0} offene {1}: {2}", pin.count, pin.count === 1 ? uiText("Diskussion") : uiText("Diskussionen"), pin.label)}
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
      ? object.text || uiText("Objekt")
      : uiText("Objekt entfernt")
    : uiText("Gesamtes Board");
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
          ? uiText("Offen")
          : status === "resolved"
            ? uiText("Erledigt")
            : uiText("Alle Status"),
        scope === "board"
          ? uiText("Gesamtes Board")
          : scope === "selection"
            ? uiText("Ausgewähltes Element")
            : uiText("Alle Bezüge"),
        query.trim() ? uiText("Suche: {0}", query.trim()) : uiText("Ohne Suchtext"),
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
        {uiText("Diskussionen exportieren")}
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
        <div className="comment-drafts" aria-label={uiText("Ungesendete Entwürfe")}>
          <strong>{uiText("Ungesendete Entwürfe")}</strong>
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
                ? uiText("Antwortentwurf öffnen")
                : uiText("Kommentarentwurf öffnen")}
            </button>
          ))}
          <button disabled={comments.busy} onClick={comments.discardDrafts}>
            {uiText("Alle Entwürfe verwerfen")}
          </button>
        </div>
      )}
      {!connected && (
        <p role="status">
          {uiText("Offline. Beiträge können nach Wiederverbindung gesendet werden.")}
        </p>
      )}
      {!comments.loaded && <p role="status">{uiText("Kommentare werden geladen …")}</p>}
      {comments.error && (
        <p className="error" role="alert">
          {comments.error}
        </p>
      )}
      {thread ? (
        <>
          <button onClick={() => comments.focus(undefined)}>
            {uiText("Zurück zur Diskussionsliste")}
          </button>
          <div className="comment-target">
            <strong>{targetLabel}</strong>
            {object && (
              <button onClick={() => onLocate(object)}>{uiText("Objekt anzeigen")}</button>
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
            {thread.resolved ? uiText("Erledigt") : uiText("Offen")} · {thread.messages.length}{" "}
            {thread.messages.length === 1 ? uiText("Beitrag") : uiText("Beiträge")}
          </p>
          {query.trim() && (
            <div className="comment-search-summary">
              <small>
                {uiText("Suche: „")}{query}“ · {focusedMatch?.matchedMessageIds.length || 0}{" "}
                {focusedMatch?.matchedMessageIds.length === 1
                  ? uiText("passender Beitrag")
                  : uiText("passende Beiträge")}
                {focusedMatch?.targetMatch ? uiText(" · Treffer im Objektbezug") : ""}
              </small>
              {!!focusedMatch?.matchedMessageIds.length && (
                <button type="button" onClick={focusMatch}>
                  {uiText("Zum ersten Suchtreffer")}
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
                    {new Date(m.createdAt).toLocaleString(uiLocale(), {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </time>
                </div>
                <p>{m.body}</p>
                {m.editedAt && (
                  <small>
                    {uiText("Bearbeitet:")} {new Date(m.editedAt).toLocaleString(uiLocale())}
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
                      {uiText("Beitrag bearbeiten")}
                    </button>
                  )}
                {focusedMatch?.matchedMessageIds.includes(m.id) && (
                  <small className="comment-hit-label">
                    {uiText("Suchtreffer in Text oder Autorenname")}
                  </small>
                )}
              </li>
            ))}
          </ol>
          {writable && thread.messages.some((m) => !m.authorKey) && (
            <small>
              {uiText("Ältere Beiträge ohne eindeutige Autorenzuordnung lassen sich nicht bearbeiten.")}
            </small>
          )}
          {canResolve && (
            <button
              disabled={disabled}
              onClick={() => void comments.resolve(thread)}
            >
              {thread.resolved ? uiText("Wieder öffnen") : uiText("Als erledigt markieren")}
            </button>
          )}
        </>
      ) : (
        <>
          <label>
            {uiText("Diskussionen durchsuchen")}
            <input
              ref={searchInput}
              type="search"
              maxLength={200}
              value={query}
              placeholder={uiText("Text, Antwort, Name oder Objekt")}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <small>
            {uiText("Alle Suchwörter müssen in derselben Diskussion vorkommen, auch verteilt über mehrere Beiträge oder den Objektbezug.")}
          </small>
          <label>
            {uiText("Diskussionsbezug")}
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as CommentScope)}
            >
              <option value="all">{uiText("Alle Bezüge")}</option>
              <option value="board">{uiText("Zum gesamten Board")}</option>
              <option value="selection">{uiText("Zum ausgewählten Element")}</option>
            </select>
          </label>
          {scope === "selection" && (
            <small>
              {selected
                ? uiText("Auswahl: {0}", selected.text || uiText("Objekt"))
                : uiText("Bitte genau ein Element auf dem Board auswählen.")}
            </small>
          )}
          <div className="comment-filters">
            <button
              aria-pressed={status === "open"}
              onClick={() => setStatus("open")}
            >
              {uiText("Offen (")}{matches.filter((hit) => !hit.thread.resolved).length})
            </button>
            <button
              aria-pressed={status === "resolved"}
              onClick={() => setStatus("resolved")}
            >
              {uiText("Erledigt (")}{matches.filter((hit) => hit.thread.resolved).length})
            </button>
            <button
              aria-pressed={status === "all"}
              onClick={() => setStatus("all")}
            >
              {uiText("Alle (")}{matches.length})
            </button>
          </div>
          {comments.loaded && (
            <p role="status">
              {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length} ·{" "}
              {comments.state.threads.length} {uiText("Diskussionen insgesamt")}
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
              {uiText("Suche und Filter zurücksetzen")}
            </button>
          )}
          <ul className="comment-list" aria-label={uiText("Gefundene Diskussionen")}>
            {results.slice(0, limit).map((hit) => (
              <li key={hit.thread.id}>
                <button onClick={() => comments.focus(hit.thread.id)}>
                  <strong>{hit.preview}</strong>
                  <small>
                    {hit.previewReply ? uiText("Antwort von ") : ""}
                    {hit.previewAuthor} · {hit.thread.messages.length}{" "}
                    {hit.thread.messages.length === 1 ? uiText("Beitrag") : uiText("Beiträge")}{" "}
                    · {hit.thread.resolved ? uiText("Erledigt") : uiText("Offen")}
                  </small>
                  <small>{hit.targetLabel}</small>
                </button>
              </li>
            ))}
          </ul>
          {results.length > limit && (
            <button onClick={() => setLimit((n) => n + 20)}>
              {uiText("Weitere Diskussionen anzeigen")}
            </button>
          )}
          {comments.loaded && !results.length && (
            <p>
              {uiText("Keine passenden Diskussionen. Suchwörter, Bezug oder Status ändern.")}
            </p>
          )}
          {writable && (
            <>
              <h3>{uiText("Neuer Kommentar")}</h3>
              <div className="comment-filters">
                <button
                  aria-pressed={!comments.target}
                  onClick={() => comments.begin(null)}
                >
                  {uiText("Zum Board")}
                </button>
                <button
                  disabled={!selected}
                  aria-pressed={!!selected && comments.target === selected.id}
                  onClick={() => selected && comments.begin(selected.id)}
                >
                  {uiText("Zur Auswahl")}
                </button>
              </div>
              <small>{uiText("Bezug:")} {targetLabel}</small>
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
            {thread ? uiText("Antwort") : uiText("Kommentar")}
            <textarea
              aria-label={thread ? uiText("Antwort") : uiText("Kommentar")}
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
            {body.length}{uiText("/2.000 Zeichen · Entwurf bleibt bis zum Neuladen in diesem Tab.")}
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
              ? uiText("Wird gesendet …")
              : thread
                ? uiText("Antwort senden")
                : uiText("Kommentar senden")}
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
              {uiText("Entwurf verwerfen")}
            </button>
          )}
        </form>
      )}
      {!writable && (
        <p>
          {uiText("Du kannst Diskussionen lesen. Zum Schreiben sind Kommentar- oder Bearbeitungsrechte erforderlich.")}
        </p>
      )}
    </div>
  );
}
