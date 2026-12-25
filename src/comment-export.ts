import { uiText } from "../shared/i18n.mjs";
import type { CommentThread } from "../shared/comments.mjs";
import type { Item } from "./model.ts";
import { findComments } from "./comment-search.ts";
import { csvCell as discussionCsvCell } from "./csv.ts";
export { csvCell as discussionCsvCell } from "./csv.ts";

export type DiscussionExportScope = "filtered" | "all" | "current";
export type DiscussionExportFormat = "markdown" | "csv";
export function discussionSnapshot(
  title: string,
  threads: CommentThread[],
  items: Item[],
  filteredIds: string[],
  currentId: string | undefined,
  revision: number,
  filterDescription: string,
  now = Date.now(),
) {
  return structuredClone({
    title,
    entries: findComments(threads, items, "", "all").map((hit) => ({
      thread: hit.thread,
      target: hit.targetLabel,
    })),
    filteredIds,
    currentId,
    revision,
    filterDescription,
    capturedAt: now,
  });
}
export type DiscussionSnapshot = ReturnType<typeof discussionSnapshot>;
export function discussionEntries(
  snapshot: DiscussionSnapshot,
  scope: DiscussionExportScope,
) {
  const ids = new Set(snapshot.filteredIds);
  return snapshot.entries.filter(({ thread }) =>
    scope === "all"
      ? true
      : scope === "current"
        ? thread.id === snapshot.currentId
        : ids.has(thread.id),
  );
}
function inline(value: string) {
  return value
    .replace(/\r\n|[\r\n]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_{}[\]()#+.!|~-]/g, "\\$&");
}
function literal(value: string) {
  const fence = "`".repeat(
    Math.max(3, ...Array.from(value.matchAll(/`+/g), (m) => m[0].length + 1)),
  );
  return `${fence}text\n${value}\n${fence}`;
}
export function discussionExport(
  snapshot: DiscussionSnapshot,
  scope: DiscussionExportScope,
  format: DiscussionExportFormat,
) {
  const entries = discussionEntries(snapshot, scope);
  const scopeLabel =
    scope === "all"
      ? uiText("Alle Diskussionen")
      : scope === "current"
        ? uiText("Geöffnete Diskussion")
        : uiText("Gefilterte Diskussionen: {0}", snapshot.filterDescription);
  const iso = (time: number) => new Date(time).toISOString();
  const messages = entries.reduce(
    (count, entry) => count + entry.thread.messages.length,
    0,
  );
  let text: string;
  if (format === "csv") {
    const rows = [
      [
        "Board",
        uiText("Exportiert (UTC)"),
        uiText("Umfang"),
        uiText("Diskussion-ID"),
        "Status",
        uiText("Bezug"),
        uiText("Objekt-ID"),
        uiText("Beitrag-ID"),
        uiText("Art"),
        uiText("Autor"),
        uiText("Erstellt (UTC)"),
        uiText("Text"),
        uiText("Bearbeitet (UTC)"),
      ],
    ];
    for (const { thread, target } of entries)
      thread.messages.forEach((message, index) =>
        rows.push([
          snapshot.title,
          iso(snapshot.capturedAt),
          scopeLabel,
          thread.id,
          thread.resolved ? uiText("Erledigt") : uiText("Offen"),
          target,
          thread.objectId || "",
          message.id,
          index ? uiText("Antwort") : uiText("Kommentar"),
          message.author,
          iso(message.createdAt),
          message.body,
          message.editedAt ? iso(message.editedAt) : "",
        ]),
      );
    text =
      "\ufeff" +
      rows.map((row) => row.map(discussionCsvCell).join(";")).join("\r\n") +
      "\r\n";
  } else {
    const lines = [
      "# Diskussionsprotokoll",
      "",
      `Board: ${inline(snapshot.title)}`,
      uiText("Stand (UTC): {0}", iso(snapshot.capturedAt)),
      uiText("Umfang: {0}", inline(scopeLabel)),
      uiText("{0} Diskussionen · {1} Beiträge", entries.length, messages),
      "",
    ];
    entries.forEach(({ thread, target }, index) => {
      lines.push(
        `## ${index + 1}. ${thread.resolved ? uiText("Erledigt") : uiText("Offen")}`,
        "",
        uiText("Bezug: {0}", inline(target)),
        uiText("Diskussion: {0}", inline(thread.id)),
      );
      if (thread.objectId) lines.push(uiText("Objekt: {0}", inline(thread.objectId)));
      thread.messages.forEach((message, i) =>
        lines.push(
          "",
          `### ${i ? uiText("Antwort") : uiText("Kommentar")} · ${inline(message.author)}`,
          "",
          uiText("Erstellt (UTC): {0}", iso(message.createdAt)),
          ...(message.editedAt
            ? [uiText("Bearbeitet (UTC): {0}", iso(message.editedAt))]
            : []),
          "",
          literal(message.body),
        ),
      );
      lines.push("");
    });
    text = lines.join("\n");
  }
  const name =
    snapshot.title
      .replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/g, "_")
      .trim()
      .slice(0, 80)
      .replace(/[. ]+$/g, "") || "Board";
  return {
    text,
    name: uiText("WiBo-{0}-Diskussionen-{1}.{2}", name, iso(snapshot.capturedAt).slice(0, 10), format === "csv" ? "csv" : "md"),
    mime:
      format === "csv"
        ? "text/csv;charset=utf-8"
        : "text/markdown;charset=utf-8",
    discussions: entries.length,
    messages,
  };
}
