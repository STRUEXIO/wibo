import { columnsOf, kanbanCards } from "./kanban.ts";
import { tableMarkdown, tableText } from "./table.ts";
import type { Scene } from "./model.ts";
import { exportItems } from "./export.ts";
import { labels, renderBox } from "./geometry.ts";
import { csvCell } from "./csv.ts";

export type ContentOptions = {
  scope: "board" | "selection";
  kind: "all" | "notes";
  order: "position" | "layer";
  includeEmpty: boolean;
  format: "csv" | "text";
};
export function contentSnapshot(
  title: string,
  scene: Scene,
  selected: string[],
  now = Date.now(),
) {
  return structuredClone({ title, scene, selected, capturedAt: now });
}
export type ContentSnapshot = ReturnType<typeof contentSnapshot>;

export function contentExport(
  snapshot: ContentSnapshot,
  options: ContentOptions,
) {
  const all = exportItems(
    snapshot.scene.elements,
    options.scope === "selection" ? snapshot.selected : undefined,
  );
  const entries = all
    .filter(
      (item) =>
        (options.kind !== "notes" || item.type === "rectangle") &&
        (options.includeEmpty ||
          item.text.trim() ||
          tableText(item) ||
          (item.type === "frame" && item.frameDescription?.trim())),
    )
    .map((item, index) => ({
      item,
      index,
      box:
        options.order === "position"
          ? renderBox(item, snapshot.scene.elements)
          : undefined,
    }));
  if (options.order === "position")
    entries.sort(
      (a, b) => a.box!.y - b.box!.y || a.box!.x - b.box!.x || a.index - b.index,
    );
  const scope =
    options.scope === "board"
      ? "Gesamtes Board"
      : "Erfasste Auswahl einschließlich Gruppen und Rahmeninhalten";
  const kind =
    options.kind === "notes" ? "Nur Haftnotizen" : "Alle Objekttypen";
  const order =
    options.order === "position"
      ? "Oben nach unten, dann links nach rechts"
      : "Ebenenreihenfolge von hinten nach vorne";
  const time = new Date(snapshot.capturedAt).toISOString();
  const lock = (value: string | undefined) =>
    value === "all"
      ? "Vollständig gesperrt"
      : value === "position"
        ? "Nur verschieben"
        : "Entsperrt";
  let text: string;
  if (options.format === "csv") {
    const rows = [
      [
        "Board",
        "Erfasst (UTC)",
        "Umfang",
        "Nummer",
        "Objekttyp",
        "Text",
        "Rahmenanleitung",
        "Farbe",
        "Sperre",
        "Objekt-ID",
      ],
    ];
    entries.forEach(({ item }, index) =>
      rows.push([
        snapshot.title,
        time,
        scope,
        String(index + 1),
        labels[item.type],
        item.type === "table" ? tableText(item, "\n") : item.text,
        item.type === "frame" ? item.frameDescription || "" : "",
        item.color,
        lock(item.lock),
        item.id,
      ]),
    );
    text =
      "\uFEFF" +
      rows.map((row) => row.map(csvCell).join(";")).join("\r\n") +
      "\r\n";
  } else {
    text = [
      snapshot.title,
      `Erfasst (UTC): ${time}`,
      `Umfang: ${scope}`,
      `Objekte: ${kind}`,
      `Reihenfolge: ${order}`,
      `Anzahl: ${entries.length}`,
      "",
      ...entries.flatMap(({ item }, index) => [
        `--- ${index + 1} · ${labels[item.type]} ---`,
        item.type === "table" ? tableMarkdown(item) : item.text,
        ...(item.type === "frame" && item.frameDescription
          ? ["", "Rahmenanleitung:", item.frameDescription]
          : []),
        ...(item.type === "frame" && columnsOf(item).length
          ? [
              "",
              item.timeline ? "Zeitleiste:" : "Spalten:",
              ...kanbanCards(item, snapshot.scene.elements).flatMap(
                (cards, index) => [
                  `${columnsOf(item)[index].title || "Spalte"} (${cards.length})`,
                  ...cards.map(
                    (card) =>
                      `  - ${card.text.replace(/\s*\n\s*/g, " ").trim() || labels[card.type]}`,
                  ),
                ],
              ),
            ]
          : []),
        "",
      ]),
    ].join("\n");
  }
  const base =
    snapshot.title
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
      .replace(/[. ]+$/, "")
      .slice(0, 100) || "Board";
  return {
    text,
    count: entries.length,
    expandedCount: all.length,
    name: `${base} - ${options.scope === "selection" ? "Auswahl" : "Inhalte"}.${options.format === "csv" ? "csv" : "txt"}`,
    mime:
      options.format === "csv"
        ? "text/csv;charset=utf-8"
        : "text/plain;charset=utf-8",
  };
}
