import { uiText } from "../shared/i18n.mjs";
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
    : uiText("Nur mit Schreibrechten verfügbar.");
  const selected = selection.length ? undefined : uiText("Zuerst Elemente auswählen.");
  const one = active ? undefined : uiText("Genau ein Element auswählen.");
  const unlocked = selection.every(editable)
    ? undefined
    : uiText("Die Auswahl enthält gesperrte Elemente.");
  const groupedLocks = expanded.every(editable)
    ? undefined
    : uiText("Die Gruppe enthält gesperrte Elemente.");
  let gridIssue = write || selected;
  if (!gridIssue) {
    try {
      const draft = gridDraft(
        context.items,
        selection.map((i) => i.id),
      );
      if (draft.units.some((unit) => unit.items.some((i) => i.lock === "all")))
        gridIssue =
          uiText("Die Auswahl oder ihr Rahmeninhalt ist vollständig gesperrt.");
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
    uiText("Board durchsuchen"),
    uiText("Ansicht"),
    uiText("finden suchen navigieren"),
    undefined,
    uiText("Strg/Cmd+F"),
  );
  add("fit", uiText("Alle Objekte anzeigen"), uiText("Ansicht"), uiText("zoom einpassen übersicht"));
  add(
    "focus",
    uiText("Ausgewähltes Element anzeigen"),
    uiText("Ansicht"),
    uiText("zoom einpassen zentrieren"),
    one,
  );
  add("layers", uiText("Ebenen und Objekte"), uiText("Ansicht"), uiText("liste verschachteln gruppen"));
  add(
    "element-link",
    uiText("Link zum ausgewählten Element"),
    uiText("Zusammenarbeit"),
    uiText("teilen kopieren adresse direktlink rahmen"),
    one,
  );
  add(
    "frames",
    uiText("Rahmenübersicht"),
    uiText("Ansicht"),
    uiText("folien reihenfolge agenda workshop ablauf dauer anleitung"),
  );
  add("files", uiText("Dateien"), uiText("Ansicht"), uiText("anhänge bilder pdf dokumente"));
  add(
    "export",
    uiText("Board exportieren"),
    uiText("Ansicht"),
    uiText("png svg bild herunterladen csv text tabelle ergebnisse"),
  );
  add(
    "people",
    uiText("Teilnehmer"),
    uiText("Zusammenarbeit"),
    uiText("personen cursor folgen teilen"),
  );
  add("comments", uiText("Kommentare"), uiText("Zusammenarbeit"), uiText("diskussion antworten"));
  add("timer", uiText("Workshop-Timer"), uiText("Zusammenarbeit"), uiText("zeit pause uhr"));
  add("voting", uiText("Punktabstimmung"), uiText("Zusammenarbeit"), uiText("voting stimmen workshop"));
  add(
    "present",
    uiText("Rahmen präsentieren"),
    uiText("Zusammenarbeit"),
    uiText("präsentation folien vollbild"),
    context.items.some((i) => !i.isDeleted && i.type === "frame")
      ? undefined
      : uiText("Zuerst einen Rahmen anlegen."),
  );

  add(
    "undo",
    uiText("Rückgängig"),
    uiText("Bearbeiten"),
    uiText("undo zurück"),
    write ||
      (!context.undo
        ? uiText("Noch keine eigene Änderung zum Rückgängigmachen.")
        : undefined),
    uiText("Strg/Cmd+Z"),
  );
  add(
    "redo",
    uiText("Wiederholen"),
    uiText("Bearbeiten"),
    uiText("redo wiederherstellen"),
    write || (!context.redo ? uiText("Keine Änderung zum Wiederholen.") : undefined),
    uiText("Strg/Cmd+Umschalt+Z"),
  );
  add(
    "insert-slide",
    uiText("Folie danach einfügen"),
    uiText("Bearbeiten"),
    uiText("präsentation rahmen neue folie rechts daneben zeile thema"),
    write ||
      (active?.type === "frame" ? undefined : uiText("Genau einen Rahmen auswählen.")),
  );
  add(
    "sort-frames",
    uiText("Rahmen nach Anordnung sortieren"),
    uiText("Bearbeiten"),
    uiText("präsentation reihenfolge zeilen links rechts folien ordnen"),
    write ||
      (context.items.filter((i) => !i.isDeleted && i.type === "frame").length >
      1
        ? undefined
        : uiText("Mindestens zwei Rahmen anlegen.")),
  );
  add(
    "duplicate",
    uiText("Auswahl duplizieren"),
    uiText("Bearbeiten"),
    uiText("kopie kopieren"),
    write ||
      selected ||
      (withFrameContents(context.items, selection).every(editable)
        ? undefined
        : uiText("Auswahl oder Rahmeninhalt ist gesperrt.")),
    uiText("Strg/Cmd+D"),
  );
  add(
    "group",
    uiText("Auswahl gruppieren"),
    uiText("Bearbeiten"),
    uiText("gruppierung verschachteln"),
    write ||
      (selection.length < 2
        ? uiText("Mindestens zwei Elemente auswählen.")
        : undefined) ||
      groupedLocks ||
      (expanded.some((i) => (i.groupPath?.length ?? 0) >= 16)
        ? uiText("Maximal 16 verschachtelte Gruppen.")
        : undefined),
  );
  add(
    "item-type",
    uiText("Objekttyp ändern"),
    uiText("Bearbeiten"),
    uiText("form umwandeln notiz text rechteck ellipse raute"),
    write ||
      selected ||
      unlocked ||
      (selection.length > 200
        ? uiText("Höchstens 200 Elemente auswählen.")
        : !selection.every(canChangeType)
          ? uiText("Nur Notizzettel, Text, Rechtecke, Ellipsen und Rauten auswählen.")
          : undefined),
  );
  add(
    "ungroup",
    uiText("Gruppe auflösen"),
    uiText("Bearbeiten"),
    uiText("gruppierung trennen"),
    write ||
      selected ||
      groupedLocks ||
      (!selection.some((i) => i.groupPath?.length)
        ? uiText("Die Auswahl enthält keine Gruppe.")
        : undefined),
  );
  add(
    "grid",
    uiText("Auswahl aufräumen"),
    uiText("Bearbeiten"),
    uiText("raster spalten abstände anordnen"),
    gridIssue,
  );
  const layout = layoutAvailability(context.items, context.selected);
  for (const [action, title] of Object.entries(layoutActions))
    add(
      `layout:${action}`,
      title,
      uiText("Anordnen"),
      uiText("ausrichten verteilen abstand position gruppe rahmen"),
      write ||
        (action === "horizontal" || action === "vertical"
          ? layout.distributeReason
          : layout.alignReason),
    );
  for (const [action, title] of Object.entries(stackActions))
    add(
      `stack:${action}`,
      title,
      uiText("Anordnen"),
      uiText("ebene stapeln über unter reihenfolge"),
      write || selected || unlocked,
    );
  add(
    "replace",
    uiText("Suchen und Ersetzen"),
    uiText("Bearbeiten"),
    uiText("text umbenennen ersetzen"),
    write,
  );
  add(
    "fit-text",
    uiText("Höhe an Text anpassen"),
    uiText("Bearbeiten"),
    uiText("textgröße automatisch inhalt"),
    write ||
      selected ||
      (!selection.some(canStyleText)
        ? uiText("Texttragende Notizen oder Formen auswählen.")
        : undefined) ||
      (selection.filter(canStyleText).every(editable)
        ? undefined
        : uiText("Ein betroffenes Textelement ist gesperrt.")),
  );
  add(
    "text",
    uiText("Text bearbeiten"),
    uiText("Bearbeiten"),
    uiText("beschriftung titel bildbeschreibung"),
    write ||
      one ||
      unlocked ||
      (active?.type === "pen"
        ? uiText("Freihand hat keine Textbeschriftung.")
        : undefined),
  );
  add(
    "link",
    uiText("Link am Element"),
    uiText("Bearbeiten"),
    uiText("url webadresse verlinken öffnen"),
    one || (!active?.link ? write || unlocked : undefined),
  );
  add(
    "lock-all",
    uiText("Vollständig sperren"),
    uiText("Bearbeiten"),
    uiText("sperre schützen fixieren"),
    write || selected,
  );
  add(
    "lock-position",
    uiText("Nur Verschieben erlauben"),
    uiText("Bearbeiten"),
    uiText("sperre inhalt schützen"),
    write || selected,
  );
  add(
    "unlock",
    uiText("Auswahl entsperren"),
    uiText("Bearbeiten"),
    uiText("sperre lösen freigeben"),
    write || selected,
  );
  add(
    "notes",
    uiText("Notizen aus Text"),
    uiText("Werkzeuge"),
    uiText("import liste tabelle einfügen csv tsv datei excel"),
    write,
  );
  const tools = [
    ["select", uiText("Auswahlwerkzeug"), "markieren", "V"],
    ["hand", uiText("Board verschieben"), uiText("hand bewegen schwenken"), "H"],
    ["note", uiText("Notizzettel zeichnen"), uiText("sticky idee"), "N"],
    ["text", uiText("Textfeld zeichnen"), uiText("beschriften schreiben"), ""],
    ["shape", uiText("Ellipse zeichnen"), uiText("kreis form"), ""],
    ["box", uiText("Rechteck zeichnen"), uiText("quadrat form"), ""],
    ["diamond", uiText("Raute zeichnen"), uiText("diagramm form"), ""],
    ["pen", uiText("Freihand zeichnen"), uiText("stift malen"), "P"],
    ["eraser", uiText("Strichradierer"), uiText("radieren freihand entfernen"), "E"],
    ["line", uiText("Linie zeichnen"), uiText("verbindung diagramm"), ""],
    ["arrow", uiText("Pfeil zeichnen"), uiText("verbindung diagramm"), ""],
    ["frame", uiText("Rahmen zeichnen"), uiText("folie bereich"), "F"],
  ];
  for (const [id, title, words, shortcut] of tools)
    add(
      `tool:${id}`,
      title,
      uiText("Werkzeuge"),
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
