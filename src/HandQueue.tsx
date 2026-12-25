import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Hand, Check, LocateFixed, X, CircleAlert } from "lucide-react";
import { handQueue } from "../shared/hands.mjs";
import { handEntries, ownHandPage } from "./hand-navigation";
import type { usePresence } from "./usePresence";

export function HandQueue({
  presence,
  canModerate,
}: {
  presence: ReturnType<typeof usePresence>;
  canModerate: boolean;
}) {
  const open = presence.feedbackPanel === "hands";
  const queue = handQueue(presence.peers);
  const own = queue.findIndex((peer) => peer.id === presence.self);
  const connected =
    !!presence.self && presence.peers.some((peer) => peer.id === presence.self);
  const [limit, setLimit] = useState(20);
  const [query, setQuery] = useState("");
  const [locating, setLocating] = useState(false);
  const [searchShown, setSearchShown] = useState(false);
  useEffect(() => {
    if (!open) setSearchShown(false);
    else if (queue.length > 5) setSearchShown(true);
  }, [open, queue.length]);
  const entries = handEntries(presence.peers, query);
  const ownPage = ownHandPage(presence.peers, presence.self);
  const ownRow = useRef<HTMLLIElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const completing = useRef<string | undefined>(undefined);
  const requesting = useRef(false);
  useEffect(() => {
    if (!open) {
      requesting.current = false;
      return;
    }
    if (!requesting.current || presence.handPending) return;
    requesting.current = false;
    // Disabling the pending action may have sent focus to the document body.
    if (document.activeElement === document.body)
      (action.current?.disabled ? heading.current : action.current)?.focus();
  }, [open, presence.handPending, presence.handNotice, own]);
  useEffect(() => {
    if (!locating || !open) return;
    if (!ownPage) {
      setLocating(false);
      heading.current?.focus();
      return;
    }
    if (query) {
      setQuery("");
      return;
    }
    if (limit < ownPage.limit) {
      setLimit(ownPage.limit);
      return;
    }
    ownRow.current?.focus({ preventScroll: true });
    ownRow.current?.scrollIntoView({ block: "nearest" });
    setLocating(false);
  }, [locating, open, query, limit, ownPage?.handId, ownPage?.limit]);
  useEffect(() => {
    if (!open || !completing.current || presence.handCompletionPending) return;
    if (!queue.some((peer) => peer.hand?.id === completing.current)) {
      completing.current = undefined;
      if (document.activeElement === document.body) heading.current?.focus();
    }
  }, [open, queue, presence.handCompletionPending]);
  useEffect(() => {
    if (open)
      (action.current?.disabled ? heading.current : action.current)?.focus();
  }, [open]);
  return (
    <div
      className="hand-queue"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          presence.setFeedbackPanel(null);
          toggle.current?.focus();
        } else if (e.key !== "Tab" && e.key !== "Escape") e.stopPropagation();
      }}
    >
      {open && (
        <section
          className="hand-popover"
          aria-label={uiText("Wortmeldungen im Workshop")}
        >
          <h3 ref={heading} tabIndex={-1}>
            {uiText("Wortmeldungen")}
          </h3>
          <div className="hand-position">
            <p role="status">
              {queue.length}{" "}
              {queue.length === 1 ? uiText("Hand gehoben") : uiText("Hände gehoben")}
              {own >= 0 ? uiText(" · Deine Position: {0}", own + 1) : ""}
            </p>
            {own >= 0 && (
              <button
                aria-label={uiText("Eigene Wortmeldung anzeigen")}
                title={uiText("Suche zurücksetzen und eigene Position anzeigen")}
                onClick={() => setLocating(true)}
              >
                <LocateFixed size={18} />
              </button>
            )}
          </div>
          {!connected && (
            <p>{uiText("Offline. Nach Wiederverbindung bitte erneut melden.")}</p>
          )}
          {presence.handInterrupted && (
            <div className="hand-interruption">
              <p role="status">
                {uiText("Deine Wortmeldung wurde durch einen Verbindungsabbruch unterbrochen. Wenn du noch sprechen möchtest, hebe nach der Wiederverbindung die Hand erneut.")}
              </p>
              <button
                aria-label={uiText("Hinweis zur unterbrochenen Wortmeldung schließen")}
                title={uiText("Hinweis schließen")}
                onClick={() => {
                  presence.dismissHandInterruption();
                  (action.current?.disabled
                    ? heading.current
                    : action.current
                  )?.focus();
                }}
              >
                <X size={18} />
              </button>
            </div>
          )}
          <button
            ref={action}
            className={own >= 0 ? "" : "primary"}
            disabled={!connected || presence.handPending}
            aria-pressed={own >= 0}
            onClick={() => {
              requesting.current = true;
              presence.hand(own < 0);
            }}
          >
            {presence.handPending
              ? uiText("Wird bestätigt …")
              : own >= 0
                ? uiText("Hand senken")
                : uiText("Hand heben")}
          </button>
          {presence.handNotice && (
            <p role="alert" className="error">
              {presence.handNotice}
            </p>
          )}
          {presence.handModeratedNotice && (
            <p role="status">{presence.handModeratedNotice}</p>
          )}
          {presence.handCompletionNotice && (
            <p role="status">{presence.handCompletionNotice}</p>
          )}
          {(searchShown || query) && (
            <div className="hand-search">
              <input
                ref={search}
                type="search"
                aria-label={uiText("Wortmeldungen suchen")}
                placeholder={uiText("Name oder Position suchen")}
                maxLength={200}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(20);
                }}
              />
              {query && (
                <button
                  aria-label={uiText("Wortmeldungssuche zurücksetzen")}
                  onClick={() => {
                    setQuery("");
                    setLimit(20);
                    search.current?.focus();
                  }}
                >
                  <X size={18} />
                </button>
              )}
            </div>
          )}
          {query && (
            <p role="status">
              {entries.length} {uiText("Treffer · Positionen in der gesamten Warteschlange.")}
            </p>
          )}
          <ol className="hand-list" aria-label={uiText("Reihenfolge der Wortmeldungen")}>
            {entries.slice(0, limit).map(({ peer, position }) => (
              <li
                key={peer.hand!.id}
                value={position}
                ref={peer.id === presence.self ? ownRow : undefined}
                tabIndex={-1}
                aria-label={`Position ${position}: ${peer.name}${peer.id === presence.self ? " (du)" : ""}`}
              >
                <span aria-hidden="true">{position}.</span>
                <strong>
                  {peer.name}
                  {peer.id === presence.self ? " (du)" : ""}
                </strong>
                {canModerate && peer.id !== presence.self && (
                  <button
                    aria-label={uiText("Wortmeldung von {0} abschließen", peer.name)}
                    title={uiText("Wortmeldung abschließen und Hand senken")}
                    disabled={!connected || !!presence.handCompletionPending}
                    onClick={() => {
                      completing.current = peer.hand!.id;
                      presence.completeHand(peer.id, peer.hand!.id);
                    }}
                  >
                    <Check size={18} />
                  </button>
                )}
              </li>
            ))}
          </ol>
          {!queue.length && <p>{uiText("Noch keine Wortmeldung.")}</p>}
          {!!queue.length && !entries.length && (
            <p>
              {uiText("Keine passende Wortmeldung. Die übrigen Hände bleiben in der Warteschlange.")}
            </p>
          )}
          {entries.length > limit && (
            <button onClick={() => setLimit((n) => n + 20)}>
              {uiText("Weitere Wortmeldungen anzeigen")}
            </button>
          )}
          <small>
            {uiText("Die Reihenfolge gilt pro Verbindung. Deine Hand bleibt oben, bis du sie senkst, die Moderation sie abschließt oder du die Verbindung verlässt. Neu verbinden heißt erneut melden. Alle einschließlich Gäste können sich melden.")}
          </small>
        </section>
      )}
      <button
        ref={toggle}
        className={own >= 0 ? "hand-raised" : ""}
        aria-label={uiText("Wortmeldungen ({0}){1}", queue.length, presence.handInterrupted ? uiText(" · Hinweis zum Verbindungsabbruch") : "")}
        aria-expanded={open}
        onClick={() => {
          presence.setFeedbackPanel(open ? null : "hands");
          setLimit(20);
          setQuery("");
          setLocating(false);
        }}
      >
        <Hand size={18} />
        <span>{uiText("Wortmeldungen")}</span>
        {queue.length > 0 && <span className="hand-count">{queue.length}</span>}
        {presence.handInterrupted && (
          <CircleAlert size={18} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
