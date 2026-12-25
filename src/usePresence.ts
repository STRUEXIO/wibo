import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import type { Peer } from "./Presence";
import type { SharedView } from "../shared/workshop.mjs";
import { reactionCooldown, type ReactionKind } from "../shared/reactions.mjs";

export function usePresence(selected: string[], presenting: boolean) {
  const [peers, setPeers] = useState<Peer[]>([]),
    [self, setSelf] = useState(""),
    [clock, setClock] = useState({
      serverNow: Date.now(),
      receivedAt: performance.now(),
    }),
    [reactionAt, setReactionAt] = useState(-Infinity),
    [hideReactions, setHideReactions] = useState(false),
    [compactReactions, setCompactReactions] = useState(false),
    [hideCursors, setHideCursors] = useState(false),
    [feedbackPanel, setFeedbackPanel] = useState<"reactions" | "hands" | null>(
      null,
    ),
    [handPending, setHandPending] = useState(false),
    [handInterrupted, setHandInterrupted] = useState(false),
    [handNotice, setHandNotice] = useState("");
  const ownHandRaised = useRef(false);
  const [handCompletionPending, setHandCompletionPending] = useState<string>();
  const [handCompletionNotice, setHandCompletionNotice] = useState("");
  const [handModeratedNotice, setHandModeratedNotice] = useState("");
  const pendingCompletion = useRef<string | undefined>(undefined);
  const completionTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  function clearCompletion() {
    pendingCompletion.current = undefined;
    clearTimeout(completionTimeout.current);
    setHandCompletionPending(undefined);
  }
  const selfId = useRef("");
  const pendingHand = useRef<boolean | null>(null);
  const handTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  function clearHandRequest() {
    pendingHand.current = null;
    clearTimeout(handTimeout.current);
    setHandPending(false);
  }
  const lastReaction = useRef(-Infinity);
  const socket = useRef<WebSocket | null>(null);
  const cursor = useRef<{ x: number; y: number } | null>(null);
  const shared = useRef<SharedView | null>(null);
  const selection = useRef(selected),
    hidden = useRef(presenting),
    focused = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function send() {
    clearTimeout(timer.current);
    timer.current = undefined;
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 16384)
      return;
    const visible = !hidden.current && focused.current && !document.hidden;
    ws.send(
      JSON.stringify({
        type: "presence",
        cursor: visible ? cursor.current : null,
        selection: visible ? selection.current.slice(0, 20) : [],
        view: shared.current,
      }),
    );
  }
  function schedule() {
    if (!timer.current) timer.current = setTimeout(send, 100);
  }
  function point(value: { x: number; y: number } | null) {
    cursor.current =
      value && Math.abs(value.x) <= 1000000 && Math.abs(value.y) <= 1000000
        ? value
        : null;
    schedule();
  }
  useEffect(() => {
    selection.current = selected;
    hidden.current = presenting;
    if (presenting) cursor.current = null;
    schedule();
  }, [selected, presenting]);
  useEffect(() => {
    const clear = () => {
      focused.current = false;
      cursor.current = null;
      schedule();
    };
    const focus = () => {
      focused.current = true;
      schedule();
    };
    const visibility = () => (document.hidden ? clear() : focus());
    window.addEventListener("blur", clear);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", visibility);
    const heartbeat = setInterval(send, 5000);
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      clearInterval(heartbeat);
      clearTimeout(handTimeout.current);
      clearTimeout(completionTimeout.current);
      window.removeEventListener("blur", clear);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return {
    peers,
    self,
    clock,
    reactionAt,
    hideReactions,
    setHideReactions,
    compactReactions,
    setCompactReactions,
    hideCursors,
    setHideCursors,
    feedbackPanel,
    setFeedbackPanel,
    handPending,
    handInterrupted,
    dismissHandInterruption: () => setHandInterrupted(false),
    handNotice,
    handCompletionPending,
    handCompletionNotice,
    handModeratedNotice,
    completeHand(peerId: string, handId: string) {
      if (pendingCompletion.current) return;
      const ws = socket.current;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        ws.bufferedAmount > 16384
      ) {
        setHandCompletionNotice(
          uiText("Wortmeldung konnte nicht abgeschlossen werden. Bitte Verbindung prüfen."),
        );
        return;
      }
      const requestId = crypto.randomUUID();
      pendingCompletion.current = requestId;
      setHandCompletionPending(handId);
      setHandCompletionNotice("");
      completionTimeout.current = setTimeout(() => {
        clearCompletion();
        setHandCompletionNotice(
          uiText("Keine Bestätigung erhalten. Bitte die aktuelle Wortmeldung prüfen, bevor du es erneut versuchst."),
        );
      }, 5000);
      ws.send(
        JSON.stringify({ type: "complete-hand", requestId, peerId, handId }),
      );
    },
    hand(raised: boolean) {
      const ws = socket.current;
      if (pendingHand.current !== null) return;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        ws.bufferedAmount > 16384
      ) {
        setHandNotice(
          uiText("Wortmeldung konnte nicht gesendet werden. Bitte Verbindung prüfen."),
        );
        return;
      }
      pendingHand.current = raised;
      setHandPending(true);
      setHandNotice("");
      setHandModeratedNotice("");
      handTimeout.current = setTimeout(() => {
        clearHandRequest();
        setHandNotice(
          uiText("Noch keine Bestätigung erhalten. Bitte erneut versuchen."),
        );
      }, 5000);
      ws.send(JSON.stringify({ type: "hand", raised }));
    },
    react(kind: ReactionKind) {
      const ws = socket.current,
        now = performance.now();
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        ws.bufferedAmount > 16384 ||
        now - lastReaction.current < reactionCooldown
      )
        return false;
      lastReaction.current = now;
      setReactionAt(now);
      ws.send(JSON.stringify({ type: "reaction", kind }));
      return true;
    },
    point,
    share(view: SharedView | null) {
      shared.current = view;
      schedule();
    },
    invite() {
      if (!shared.current || socket.current?.readyState !== WebSocket.OPEN)
        return false;
      send();
      socket.current.send(JSON.stringify({ type: "invite-view" }));
      return true;
    },
    bind(ws: WebSocket) {
      socket.current = ws;
      schedule();
    },
    receive(message: {
      type: string;
      id?: string;
      members?: Peer[];
      serverNow?: number;
      requestId?: string;
      status?: string;
      handId?: string;
      by?: string;
    }) {
      if (
        message.type === "hand-completed" &&
        message.requestId &&
        message.requestId === pendingCompletion.current
      ) {
        clearCompletion();
        setHandCompletionNotice(
          message.status === "completed"
            ? uiText("Wortmeldung abgeschlossen.")
            : message.status === "stale"
              ? uiText("Diese Wortmeldung ist nicht mehr aktuell. Eine neu erhobene Hand bleibt erhalten.")
              : message.status === "forbidden"
                ? uiText("Zum Abschließen benötigst du aktuelle Workshoprechte.")
                : uiText("Wortmeldung konnte nicht abgeschlossen werden. Bitte erneut prüfen."),
        );
      }
      if (message.type === "hand-lowered") {
        ownHandRaised.current = false;
        setHandModeratedNotice(
          uiText("{0} hat deine Wortmeldung abgeschlossen. Du kannst dich erneut melden.", message.by || uiText("Die Moderation")),
        );
      }
      if (message.type === "welcome") {
        selfId.current = message.id || "";
        setSelf(selfId.current);
      }
      if (message.type === "presence") {
        setPeers(message.members || []);
        const me = message.members?.find((peer) => peer.id === selfId.current);
        ownHandRaised.current = !!me?.hand;
        if (ownHandRaised.current) setHandInterrupted(false);
        if (
          me &&
          pendingHand.current !== null &&
          !!me.hand === pendingHand.current
        ) {
          clearHandRequest();
          setHandNotice("");
        }
        setClock({
          serverNow: message.serverNow ?? Date.now(),
          receivedAt: performance.now(),
        });
      }
    },
    clear() {
      // Remember only an interrupted request to speak, never re-raise automatically.
      // An intentional pending lowering must not produce a prompt to raise again.
      if (
        pendingHand.current === true ||
        (ownHandRaised.current && pendingHand.current !== false)
      )
        setHandInterrupted(true);
      ownHandRaised.current = false;
      socket.current = null;
      cursor.current = null;
      setPeers([]);
      setSelf("");
      selfId.current = "";
      clearHandRequest();
      setHandNotice("");
      clearCompletion();
      setHandCompletionNotice("");
      setHandModeratedNotice("");
    },
  };
}
