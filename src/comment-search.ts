import { uiText } from "../shared/i18n.mjs";
import type { CommentThread } from "../shared/comments.mjs";
import type { Item } from "./model.ts";
import { normalizeSearch } from "./navigation.ts";

export type CommentScope = "all" | "board" | "selection";
export type CommentStatus = "all" | "open" | "resolved";
export function commentExcerpt(text: string, words: string[], limit = 180) {
  const normalized = normalizeSearch(text);
  const positions = words
    .map((word) => normalized.indexOf(word))
    .filter((n) => n >= 0);
  const start = positions.length ? Math.max(0, Math.min(...positions) - 50) : 0;
  return `${start ? "…" : ""}${text.slice(start, start + limit)}${text.length > start + limit ? "…" : ""}`;
}

/** Search only the authorized snapshot; never mutate threads, drafts or objects. */
export function findComments(
  threads: CommentThread[],
  items: Item[],
  query: string,
  scope: CommentScope,
  selectedId?: string,
) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  const objects = new Map(
    items.filter((item) => !item.isDeleted).map((item) => [item.id, item]),
  );
  return threads
    .flatMap((thread) => {
      if (scope === "board" && thread.objectId !== null) return [];
      if (
        scope === "selection" &&
        (!selectedId || thread.objectId !== selectedId)
      )
        return [];
      const object = thread.objectId ? objects.get(thread.objectId) : undefined;
      const targetLabel = thread.objectId
        ? object
          ? object.text || uiText("Objekt")
          : uiText("Objekt entfernt")
        : uiText("Gesamtes Board");
      const messages = thread.messages.map((message) => ({
        message,
        text: normalizeSearch(`${message.author}\n${message.body}`),
      }));
      const target = normalizeSearch(targetLabel);
      if (
        !words.every(
          (word) =>
            target.includes(word) ||
            messages.some((m) => m.text.includes(word)),
        )
      )
        return [];
      const matched = words.length
        ? messages.filter((m) => words.some((word) => m.text.includes(word)))
        : [];
      const preview = matched[0]?.message ?? thread.messages[0];
      return [
        {
          thread,
          targetLabel,
          matchedMessageIds: matched.map((m) => m.message.id),
          targetMatch:
            words.length > 0 && words.some((word) => target.includes(word)),
          preview: preview
            ? commentExcerpt(preview.body, words)
            : uiText("Keine Beiträge"),
          previewAuthor: preview?.author ?? "",
          previewReply: !!preview && preview.id !== thread.messages[0]?.id,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.thread.updatedAt - a.thread.updatedAt ||
        a.thread.id.localeCompare(b.thread.id),
    );
}
