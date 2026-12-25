import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { visiblePolling } from "./visible-polling";
import { requestWithDeadline } from "./save-status";
import {
  emptyComments,
  type CommentState,
  type CommentCommand,
  type CommentThread,
  type CommentMessage,
} from "../shared/comments.mjs";

export function useComments(boardId: string) {
  const [actorKey, setActorKey] = useState("");
  const [editing, setEditing] = useState<{
    threadId: string;
    messageId: string;
    version: number;
    body: string;
    originalBody: string;
    mentions: string[];
    originalMentions: string[];
  }>();
  const [mentionDrafts, setMentionDrafts] = useState<Record<string, string[]>>(
    {},
  );
  const editDirty = useRef(false);
  const editTrigger = useRef<HTMLElement | null>(null);
  const refreshing = useRef<Promise<CommentState | undefined> | null>(null);
  editDirty.current =
    !!editing &&
    (editing.body !== editing.originalBody ||
      JSON.stringify(editing.mentions) !==
        JSON.stringify(editing.originalMentions));
  const [state, setState] = useState<CommentState>(emptyComments),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({}),
    [focused, focus] = useState<string>(),
    [target, setTarget] = useState<string | null>(null);
  const current = useRef(state),
    mounted = useRef(true),
    currentId = useRef(boardId),
    sending = useRef(false),
    retry = useRef<{ key: string; id: string } | null>(null),
    draftRef = useRef(drafts);
  currentId.current = boardId;
  draftRef.current = drafts;
  function receive(next: CommentState) {
    if (
      !mounted.current ||
      currentId.current !== boardId ||
      next.revision < current.current.revision
    )
      return;
    current.current = next;
    setState(next);
    setLoaded(true);
  }
  function refresh(keepError = false): Promise<CommentState | undefined> {
    if (refreshing.current) return refreshing.current;
    const pending = loadComments(keepError).finally(() => {
      if (refreshing.current === pending) refreshing.current = null;
    });
    refreshing.current = pending;
    return pending;
  }
  async function loadComments(keepError = false) {
    try {
      const author = await requestWithDeadline((signal) =>
        api<{ actorKey: string }>(
          `/boards/${boardId}/comment-author`,
          "GET",
          undefined,
          { signal },
        ),
      );
      if (!mounted.current || currentId.current !== boardId) return;
      setActorKey(author.actorKey);
      receive(
        await requestWithDeadline((signal) =>
          api<CommentState>(`/boards/${boardId}/comments`, "GET", undefined, {
            signal,
          }),
        ),
      );
      if (!keepError && mounted.current && currentId.current === boardId)
        setError("");
      return current.current;
    } catch (e) {
      if (mounted.current && currentId.current === boardId)
        setError((e as Error).message);
    }
  }
  useEffect(() => {
    mounted.current = true;
    current.current = emptyComments();
    setState(current.current);
    setLoaded(false);
    setActorKey("");
    refreshing.current = null;
    setEditing(undefined);
    const stopPolling = visiblePolling(() => refresh());
    const unload = (e: BeforeUnloadEvent) => {
      if (
        sending.current ||
        editDirty.current ||
        Object.values(draftRef.current).some((s) => s.trim())
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      mounted.current = false;
      stopPolling();
      window.removeEventListener("beforeunload", unload);
    };
  }, [boardId]);
  async function send(command: CommentCommand) {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      receive(
        await api<CommentState>(`/boards/${boardId}/comments`, "POST", command),
      );
      retry.current = null;
      return true;
    } catch (e) {
      if (mounted.current && currentId.current === boardId) {
        setError((e as Error).message);
        await refresh(true);
      }
      return false;
    } finally {
      sending.current = false;
      if (mounted.current && currentId.current === boardId) setBusy(false);
    }
  }
  function messageId(key: string) {
    if (retry.current?.key !== key)
      retry.current = { key, id: crypto.randomUUID() };
    return retry.current.id;
  }
  function closeEdit() {
    if (sending.current) return;
    setEditing(undefined);
    requestAnimationFrame(() => {
      if (editTrigger.current?.isConnected) editTrigger.current.focus();
    });
  }
  return {
    boardId,
    mentionDrafts,
    mentionDraft(key: string, ids: string[]) {
      setMentionDrafts((previous) => ({ ...previous, [key]: ids }));
    },
    state,
    loaded: loaded && !!actorKey,
    actorKey,
    editing,
    hasDrafts: editDirty.current || Object.values(drafts).some((s) => s.trim()),
    beginEdit(threadId: string, message: CommentMessage) {
      if (
        sending.current ||
        !actorKey ||
        message.authorKey !== actorKey ||
        !message.version
      )
        return;
      setError("");
      editTrigger.current = document.activeElement as HTMLElement | null;
      setEditing({
        threadId,
        messageId: message.id,
        version: message.version,
        body: message.body,
        originalBody: message.body,
        mentions: message.mentions || [],
        originalMentions: message.mentions || [],
      });
    },
    changeEditBody(body: string) {
      setEditing((previous) => (previous ? { ...previous, body } : previous));
    },
    changeEditMentions(mentions: string[]) {
      setEditing((previous) =>
        previous ? { ...previous, mentions } : previous,
      );
    },
    closeEdit,
    async reloadEdit() {
      if (!editing || sending.current) return;
      const next = await refresh();
      const message = next?.threads
        .find((t) => t.id === editing.threadId)
        ?.messages.find((m) => m.id === editing.messageId);
      if (message?.version && message.authorKey === actorKey)
        setEditing((previous) =>
          previous?.messageId === message.id
            ? {
                ...previous,
                version: message.version!,
                body: message.body,
                originalBody: message.body,
                mentions: message.mentions || [],
                originalMentions: message.mentions || [],
              }
            : previous,
        );
    },
    async saveEdit() {
      if (!editing) return false;
      const ok = await send({
        action: "edit",
        threadId: editing.threadId,
        messageId: editing.messageId,
        version: editing.version,
        body: editing.body,
        mentions: editing.mentions,
      });
      if (ok) closeEdit();
      return ok;
    },
    busy,
    error,
    drafts,
    focused,
    target,
    focus,
    refresh,
    receive,
    draft(key: string, value: string) {
      setDrafts((previous) => ({ ...previous, [key]: value }));
    },
    discardDrafts() {
      setDrafts({});
      setMentionDrafts({});
    },
    begin(objectId: string | null) {
      setTarget(objectId);
      focus(undefined);
      setError("");
    },
    async create(
      objectId: string | null,
      body: string,
      mentions: string[] = [],
    ) {
      const id = messageId(
        JSON.stringify(["create", objectId, body, mentions]),
      );
      const ok = await send({ action: "create", id, objectId, body, mentions });
      if (ok) focus(id);
      return ok;
    },
    reply(threadId: string, body: string, mentions: string[] = []) {
      return send({
        action: "reply",
        id: messageId(JSON.stringify(["reply", threadId, body, mentions])),
        threadId,
        body,
        mentions,
      });
    },
    resolve(thread: CommentThread) {
      return send({
        action: "resolve",
        threadId: thread.id,
        version: thread.version,
        resolved: !thread.resolved,
      });
    },
  };
}
export type Comments = ReturnType<typeof useComments>;
