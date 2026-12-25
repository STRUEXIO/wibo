import type { Item } from "./model.ts";
import { editable, expandGroups } from "./editor.ts";
import { withFrameContents } from "./frames.ts";
import { canStyleText } from "../shared/text-style.mjs";
import { normalizeSearch } from "./navigation.ts";
import { gridDraft } from "./grid-layout.ts";
import { canChangeType } from "./item-type.ts";
import { layoutActions, layoutAvailability } from "./layout.ts";
import { stackActions } from "./stack-order.ts";

export type BoardCommand = {
  id: string;
  title: string;
  section: string;
  keywords: string;
  shortcut?: string;
  disabledReason?: string;
};
export type CommandContext = {
  writable: boolean;
  items: Item[];
  selected: string[];
  undo: boolean;
  redo: boolean;
};

export function boardCommands(context: CommandContext): BoardCommand[] {
  const selection = context.items.filter(
    (i) => !i.isDeleted && context.selected.includes(i.id),
  );
  const expanded = expandGroups(
    context.items,
    selection.map((i) => i.id),
  );
  const active = selection.length === 1 ? selection[0] : undefined;
  const write = context.writable
    ? undefined
    : "Nur mit Schreibrechten verfügbar.";
  const selected = selection.length ? undefined : "Zuerst Elemente auswählen.";
  const one = active ? undefined : "Genau ein Element auswählen.";
  const unlocked = selection.every(editable)
    ? undefined
    : "Die Auswahl enthält gesperrte Elemente.";
  const groupedLocks = expanded.every(editable)
    ? undefined
    : "Die Gruppe enthält gesperrte Elemente.";
  let gridIssue = write || selected;
  if (!gridIssue) {
    try {
      const draft = gridDraft(
        context.items,
        selection.map((i) => i.id),
      );
      if (draft.units.some((unit) => unit.items.some((i) => i.lock === "all")))
        gridIssue =
          "Die Auswahl oder ihr Rahmeninhalt ist vollständig gesperrt.";
    } catch (error) {
      gridIssue = (error as Error).message;
    }
  }
  const result: BoardCommand[] = [];
  const add = (
    id: string,
    title: string,
    section: string,
    keywords = "",
    disabledReason?: string,
    shortcut?: string,
  ) => result.push({ id, title, section, keywords, disabledReason, shortcut });

  add(
    "search",
    "Board durchsuchen",
    "Ansicht",
    "finden suchen navigieren",
    undefined,
    "Strg/Cmd+F",
  );
  add("fit", "Alle Objekte anzeigen", "Ansicht", "zoom einpassen übersicht");
  add(
    "focus",
    "Ausgewähltes Element anzeigen",
    "Ansicht",
    "zoom einpassen zentrieren",
    one,
  );
  add("layers", "Ebenen und Objekte", "Ansicht", "liste verschachteln gruppen");
  add(
    "element-link",
    "Link zum ausgewählten Element",
    "Zusammenarbeit",
    "teilen kopieren adresse direktlink rahmen",
    one,
  );
  add(
    "frames",
    "Rahmenübersicht",
    "Ansicht",
    "folien reihenfolge agenda workshop ablauf dauer anleitung",
  );
  add("files", "Dateien", "Ansicht", "anhänge bilder pdf dokumente");
  add(
    "export",
    "Board exportieren",
    "Ansicht",
    "png svg bild herunterladen csv text tabelle ergebnisse",
  );
  add(
    "people",
    "Teilnehmer",
    "Zusammenarbeit",
    "personen cursor folgen teilen",
  );
  add("comments", "Kommentare", "Zusammenarbeit", "diskussion antworten");
  add("timer", "Workshop-Timer", "Zusammenarbeit", "zeit pause uhr");
  add("voting", "Punktabstimmung", "Zusammenarbeit", "voting stimmen workshop");
  add(
    "present",
    "Rahmen präsentieren",
    "Zusammenarbeit",
    "präsentation folien vollbild",
    context.items.some((i) => !i.isDeleted && i.type === "frame")
      ? undefined
      : "Zuerst einen Rahmen anlegen.",
  );

  add(
    "undo",
    "Rückgängig",
    "Bearbeiten",
    "undo zurück",
    write ||
      (!context.undo
        ? "Noch keine eigene Änderung zum Rückgängigmachen."
        : undefined),
    "Strg/Cmd+Z",
  );
  add(
    "redo",
    "Wiederholen",
    "Bearbeiten",
    "redo wiederherstellen",
    write || (!context.redo ? "Keine Änderung zum Wiederholen." : undefined),
    "Strg/Cmd+Umschalt+Z",
  );
  add(
    "insert-slide",
    "Folie danach einfügen",
    "Bearbeiten",
    "präsentation rahmen neue folie rechts daneben zeile thema",
    write ||
      (active?.type === "frame" ? undefined : "Genau einen Rahmen auswählen."),
  );
  add(
    "sort-frames",
    "Rahmen nach Anordnung sortieren",
    "Bearbeiten",
    "präsentation reihenfolge zeilen links rechts folien ordnen",
    write ||
      (context.items.filter((i) => !i.isDeleted && i.type === "frame").length >
      1
        ? undefined
        : "Mindestens zwei Rahmen anlegen."),
  );
  add(
    "duplicate",
    "Auswahl duplizieren",
    "Bearbeiten",
    "kopie kopieren",
    write ||
      selected ||
      (withFrameContents(context.items, selection).every(editable)
        ? undefined
        : "Auswahl oder Rahmeninhalt ist gesperrt."),
    "Strg/Cmd+D",
  );
  add(
    "group",
    "Auswahl gruppieren",
    "Bearbeiten",
    "gruppierung verschachteln",
    write ||
      (selection.length < 2
        ? "Mindestens zwei Elemente auswählen."
        : undefined) ||
      groupedLocks ||
      (expanded.some((i) => (i.groupPath?.length ?? 0) >= 16)
        ? "Maximal 16 verschachtelte Gruppen."
        : undefined),
  );
  add(
    "item-type",
    "Objekttyp ändern",
    "Bearbeiten",
    "form umwandeln notiz text rechteck ellipse raute",
    write ||
      selected ||
      unlocked ||
      (selection.length > 200
        ? "Höchstens 200 Elemente auswählen."
        : !selection.every(canChangeType)
          ? "Nur Notizzettel, Text, Rechtecke, Ellipsen und Rauten auswählen."
          : undefined),
  );
  add(
    "ungroup",
    "Gruppe auflösen",
    "Bearbeiten",
    "gruppierung trennen",
    write ||
      selected ||
      groupedLocks ||
      (!selection.some((i) => i.groupPath?.length)
        ? "Die Auswahl enthält keine Gruppe."
        : undefined),
  );
  add(
    "grid",
    "Auswahl aufräumen",
    "Bearbeiten",
    "raster spalten abstände anordnen",
    gridIssue,
  );
  const layout = layoutAvailability(context.items, context.selected);
  for (const [action, title] of Object.entries(layoutActions))
    add(
      `layout:${action}`,
      title,
      "Anordnen",
      "ausrichten verteilen abstand position gruppe rahmen",
      write ||
        (action === "horizontal" || action === "vertical"
          ? layout.distributeReason
          : layout.alignReason),
    );
  for (const [action, title] of Object.entries(stackActions))
    add(
      `stack:${action}`,
      title,
      "Anordnen",
      "ebene stapeln über unter reihenfolge",
      write || selected || unlocked,
    );
  add(
    "replace",
    "Suchen und Ersetzen",
    "Bearbeiten",
    "text umbenennen ersetzen",
    write,
  );
  add(
    "fit-text",
    "Höhe an Text anpassen",
    "Bearbeiten",
    "textgröße automatisch inhalt",
    write ||
      selected ||
      (!selection.some(canStyleText)
        ? "Texttragende Notizen oder Formen auswählen."
        : undefined) ||
      (selection.filter(canStyleText).every(editable)
        ? undefined
        : "Ein betroffenes Textelement ist gesperrt."),
  );
  add(
    "text",
    "Text bearbeiten",
    "Bearbeiten",
    "beschriftung titel bildbeschreibung",
    write ||
      one ||
      unlocked ||
      (active?.type === "pen"
        ? "Freihand hat keine Textbeschriftung."
        : undefined),
  );
  add(
    "link",
    "Link am Element",
    "Bearbeiten",
    "url webadresse verlinken öffnen",
    one || (!active?.link ? write || unlocked : undefined),
  );
  add(
    "lock-all",
    "Vollständig sperren",
    "Bearbeiten",
    "sperre schützen fixieren",
    write || selected,
  );
  add(
    "lock-position",
    "Nur Verschieben erlauben",
    "Bearbeiten",
    "sperre inhalt schützen",
    write || selected,
  );
  add(
    "unlock",
    "Auswahl entsperren",
    "Bearbeiten",
    "sperre lösen freigeben",
    write || selected,
  );
  add(
    "notes",
    "Notizen aus Text",
    "Werkzeuge",
    "import liste tabelle einfügen csv tsv datei excel",
    write,
  );
  const tools = [
    ["select", "Auswahlwerkzeug", "markieren", "V"],
    ["hand", "Board verschieben", "hand bewegen schwenken", "H"],
    ["note", "Notizzettel zeichnen", "sticky idee", "N"],
    ["text", "Textfeld zeichnen", "beschriften schreiben", ""],
    ["shape", "Ellipse zeichnen", "kreis form", ""],
    ["box", "Rechteck zeichnen", "quadrat form", ""],
    ["diamond", "Raute zeichnen", "diagramm form", ""],
    ["pen", "Freihand zeichnen", "stift malen", "P"],
    ["eraser", "Strichradierer", "radieren freihand entfernen", "E"],
    ["line", "Linie zeichnen", "verbindung diagramm", ""],
    ["arrow", "Pfeil zeichnen", "verbindung diagramm", ""],
    ["frame", "Rahmen zeichnen", "folie bereich", "F"],
  ];
  for (const [id, title, words, shortcut] of tools)
    add(
      `tool:${id}`,
      title,
      "Werkzeuge",
      words,
      ["select", "hand"].includes(id) ? undefined : write,
      shortcut || undefined,
    );
  return result;
}

export function findCommands(commands: BoardCommand[], query: string) {
  const normalized = normalizeSearch(query.trim()).replace(/\s+/g, " ");
  const exact = commands.filter(
    (command) => normalizeSearch(command.title) === normalized,
  );
  // A named but unavailable command must not silently select a related action.
  if (exact.length) return exact;
  const words = normalized.split(" ").filter(Boolean);
  return commands.filter((c) => {
    const text = normalizeSearch(`${c.title} ${c.section} ${c.keywords}`);
    return words.every((word) => text.includes(word));
  });
}

export function stepCommand(
  commands: BoardCommand[],
  current: string | undefined,
  direction: -1 | 1,
) {
  const enabled = commands.filter((c) => !c.disabledReason);
  if (!enabled.length) return undefined;
  const index = enabled.findIndex((c) => c.id === current);
  return enabled[
    index < 0
      ? direction === 1
        ? 0
        : enabled.length - 1
      : (index + direction + enabled.length) % enabled.length
  ].id;
}
