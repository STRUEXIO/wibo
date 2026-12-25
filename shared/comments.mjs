import { uiText } from "./i18n.mjs";
import { z } from "zod";
const body = z.string().trim().min(1).max(2000);
const id = z.uuid();
const mentions = z
  .array(z.string().min(1).max(100))
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length)
  .optional();
export const commentCommand = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      id,
      objectId: z.string().min(1).max(120).nullable(),
      body,
      mentions,
    })
    .strict(),
  z
    .object({ action: z.literal("reply"), threadId: id, id, body, mentions })
    .strict(),
  z
    .object({
      action: z.literal("edit"),
      threadId: id,
      messageId: id,
      version: z.number().int().positive(),
      body,
      mentions,
    })
    .strict(),
  z
    .object({
      action: z.literal("resolve"),
      threadId: id,
      version: z.number().int().positive(),
      resolved: z.boolean(),
    })
    .strict(),
]);
export const emptyComments = () => ({ revision: 0, threads: [] });
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
export function changeComments(state, input, items, now, author, authorKey) {
  const authorship = authorKey ? { authorKey, version: 1 } : {};
  const command = commentCommand.parse(input);
  const existing =
    command.action === "create"
      ? state.threads.find((t) => t.id === command.id)
      : state.threads.find((t) => t.id === command.threadId);
  if (command.action === "create" && existing) {
    if (
      existing.objectId === command.objectId &&
      existing.messages[0].body === command.body &&
      JSON.stringify(existing.messages[0].mentions || []) ===
        JSON.stringify(command.mentions || []) &&
      (!existing.messages[0].authorKey ||
        existing.messages[0].authorKey === authorKey)
    )
      return state;
    fail(
      uiText("Dieser Kommentar wurde bereits gespeichert. Bitte den aktuellen Stand laden."),
    );
  }
  let next;
  if (command.action === "create") {
    if (state.threads.length >= 200)
      fail(uiText("Maximal 200 Diskussionen pro Board."), 422);
    const object = command.objectId
      ? items.find((i) => i.id === command.objectId && !i.isDeleted)
      : null;
    if (command.objectId && !object)
      fail(uiText("Das Objekt ist noch nicht gespeichert oder wurde entfernt."));
    const thread = {
      id: command.id,
      objectId: command.objectId,
      anchor: object ? { x: object.x + object.width, y: object.y } : null,
      version: 1,
      resolved: false,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: command.id,
          body: command.body,
          ...(command.mentions?.length
            ? { mentions: [...new Set(command.mentions)] }
            : {}),
          author,
          createdAt: now,
          ...authorship,
        },
      ],
    };
    next = {
      revision: state.revision + 1,
      threads: [...state.threads, thread],
    };
  } else {
    if (!existing) fail(uiText("Diskussion nicht gefunden."), 404);
    let thread;
    if (command.action === "reply") {
      const duplicate = existing.messages.find((m) => m.id === command.id);
      if (duplicate) {
        if (
          duplicate.body === command.body &&
          JSON.stringify(duplicate.mentions || []) ===
            JSON.stringify(command.mentions || []) &&
          (!duplicate.authorKey || duplicate.authorKey === authorKey)
        )
          return state;
        fail(uiText("Diese Antwort wurde bereits gespeichert."));
      }
      if (existing.resolved)
        fail(uiText("Die Diskussion wurde erledigt. Bitte zuerst wieder öffnen."));
      if (existing.messages.length >= 100)
        fail(uiText("Maximal 100 Beiträge pro Diskussion."), 422);
      thread = {
        ...existing,
        version: existing.version + 1,
        updatedAt: now,
        messages: [
          ...existing.messages,
          {
            id: command.id,
            body: command.body,
            ...(command.mentions?.length
              ? { mentions: [...new Set(command.mentions)] }
              : {}),
            author,
            createdAt: now,
            ...authorship,
          },
        ],
      };
    } else if (command.action === "edit") {
      const message = existing.messages.find((m) => m.id === command.messageId);
      if (!message) fail(uiText("Beitrag nicht gefunden."), 404);
      if (!authorKey || message.authorKey !== authorKey)
        fail(
          uiText("Nur eigene, eindeutig zugeordnete Beiträge können bearbeitet werden."),
          403,
        );
      if (message.version !== command.version)
        fail(
          uiText("Der Beitrag wurde inzwischen geändert. Bitte den aktuellen Stand prüfen."),
        );
      if (
        message.body === command.body &&
        JSON.stringify(message.mentions || []) ===
          JSON.stringify(command.mentions || [])
      )
        return state;
      thread = {
        ...existing,
        version: existing.version + 1,
        updatedAt: now,
        messages: existing.messages.map((m) =>
          m.id === message.id
            ? {
                ...m,
                ...(m.mentions || command.mentions?.length
                  ? { mentions: command.mentions || [] }
                  : {}),
                body: command.body,
                ...(command.mentions?.length
                  ? { mentions: [...new Set(command.mentions)] }
                  : {}),
                version: m.version + 1,
                editedAt: now,
              }
            : m,
        ),
      };
    } else {
      if (existing.version !== command.version)
        fail(
          uiText("Die Diskussion wurde inzwischen geändert. Bitte den aktuellen Stand prüfen."),
        );
      thread = {
        ...existing,
        version: existing.version + 1,
        resolved: command.resolved,
        updatedAt: now,
      };
    }
    next = {
      revision: state.revision + 1,
      threads: state.threads.map((t) => (t.id === thread.id ? thread : t)),
    };
  }
  if (new TextEncoder().encode(JSON.stringify(next)).length > 2000000)
    fail(uiText("Das Kommentarlimit dieses Boards ist erreicht."), 422);
  return next;
}
