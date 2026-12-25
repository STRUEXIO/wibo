import type { Item, Scene } from "./model.ts";
import { labels } from "./geometry.ts";
import { orderedFrames } from "./frame-order.ts";
import { textStyleDefaults } from "../shared/text-style.mjs";
import { defaultStrokeWidth } from "../shared/stroke-style.mjs";
import { textRuns, type TextRun } from "../shared/rich-text.mjs";

export type ChangeKind = "added" | "removed" | "changed" | "unchanged";
export const changeLabels: Record<ChangeKind, string> = {
  added: "Hinzugefügt",
  removed: "Entfernt",
  changed: "Geändert",
  unchanged: "Unverändert",
};
export type FieldChange = { label: string; before: string; after: string };
export type VersionChange = {
  id: string;
  number: number;
  kind: ChangeKind;
  before?: Item;
  after?: Item;
  fields: FieldChange[];
};
const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("de-DE");
export function findVersionChanges(
  rows: VersionChange[],
  query: string,
  kind: ChangeKind | "all" | "differences",
) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter(
    (row) =>
      (kind === "all" ||
        (kind === "differences"
          ? row.kind !== "unchanged"
          : row.kind === kind)) &&
      terms.every((term) =>
        normalize(
          [
            row.before?.text,
            row.after?.text,
            row.before ? labels[row.before.type] : "",
            row.after ? labels[row.after.type] : "",
            changeLabels[row.kind],
            ...row.fields.map((field) => field.label),
          ].join(" "),
        ).includes(term),
      ),
  );
}
const display = (value: unknown): string => {
  if (value === undefined || value === null || value === "") return "—";
  if (Array.isArray(value))
    return value.length ? value.map(display).join(" › ") : "—";
  return String(value);
};
const words: Record<string, string> = {
  none: "Ohne",
  all: "Vollständig gesperrt",
  position: "Nur verschieben",
  solid: "Durchgezogen / gefüllt",
  dashed: "Gestrichelt",
  dotted: "Gepunktet",
  auto: "Automatisch",
  arrow: "Pfeil",
  circle: "Kreis",
  diamond: "Raute",
  straight: "Gerade",
  orthogonal: "Rechtwinklig",
  normal: "Normal",
  italic: "Kursiv",
  left: "Links",
  right: "Rechts",
  center: "Zentriert",
  top: "Oben",
  middle: "Mittig",
  bottom: "Unten",
};
const valueLabel = (value: unknown) =>
  typeof value === "string" ? words[value] || display(value) : display(value);
const order = (items: Item[]) =>
  [...items].sort(
    (a, b) =>
      (a.z ?? 0) - (b.z ?? 0) ||
      a.index.localeCompare(b.index) ||
      a.id.localeCompare(b.id),
  );

/** Compare stored object properties, ignoring synchronization counters and tombstones. */
export function compareVersionScenes(
  beforeScene: Scene,
  afterScene: Scene,
): VersionChange[] {
  const before = new Map(
    order(beforeScene.elements.filter((item) => !item.isDeleted)).map(
      (item) => [item.id, item],
    ),
  );
  const after = new Map(
    order(afterScene.elements.filter((item) => !item.isDeleted)).map((item) => [
      item.id,
      item,
    ]),
  );
  const ids = [...new Set([...before.keys(), ...after.keys()])];
  const numbers = new Map(ids.map((id, index) => [id, index + 1]));
  const groups = new Map(
    [
      ...new Set(
        [...before.values(), ...after.values()].flatMap(
          (item) => item.groupPath || [],
        ),
      ),
    ].map((id, n) => [id, `Gruppe ${n + 1}`]),
  );
  const assets = new Map(
    [
      ...new Set(
        [...before.values(), ...after.values()].flatMap((item) =>
          item.assetId ? [item.assetId] : [],
        ),
      ),
    ].map((id, n) => [id, `Bildreferenz ${n + 1}`]),
  );
  const ranks = (items: Item[]) =>
    new Map(
      items
        .filter((item) => before.has(item.id) && after.has(item.id))
        .map((item, n) => [item.id, n + 1]),
    );
  const oldStack = ranks([...before.values()]),
    newStack = ranks([...after.values()]);
  const oldFrames = ranks(orderedFrames([...before.values()])),
    newFrames = ranks(orderedFrames([...after.values()]));
  const binding = (value: Item["startBinding"]) =>
    value
      ? `Objekt ${numbers.get(value.id) || "entfernt"} · ${valueLabel(value.side)}`
      : "—";
  return ids.map((id, index) => {
    const a = before.get(id),
      b = after.get(id),
      fields: FieldChange[] = [];
    if (a && b) {
      const add = (label: string, x: unknown, y: unknown, format = display) => {
        if (JSON.stringify(x) !== JSON.stringify(y))
          fields.push({ label, before: format(x), after: format(y) });
      };
      add("Objekttyp", a.type, b.type, (v) => labels[v as Item["type"]]);
      add("Text / Beschriftung", a.text, b.text);
      for (const [key, label] of [
        ["x", "Position X"],
        ["y", "Position Y"],
        ["width", "Breite"],
        ["height", "Höhe"],
      ] as const)
        add(label, a[key], b[key]);
      add("Farbe", a.color.toLowerCase(), b.color.toLowerCase());
      add(
        "Konturfarbe",
        (a.stroke ?? "#34564c").toLowerCase(),
        (b.stroke ?? "#34564c").toLowerCase(),
      );
      add(
        "Konturbreite",
        a.strokeWidth ?? defaultStrokeWidth(a),
        b.strokeWidth ?? defaultStrokeWidth(b),
      );
      for (const [key, label, fallback] of [
        ["strokeStyle", "Linienmuster", "solid"],
        ["fillStyle", "Füllung", "solid"],
        ["startMarker", "Startsymbol", "auto"],
        ["endMarker", "Endsymbol", "auto"],
        ["routing", "Verbindungsverlauf", "straight"],
        ["lock", "Sperre", "none"],
      ] as const)
        add(label, a[key] ?? fallback, b[key] ?? fallback, valueLabel);
      const textLabels = {
        fontSize: "Schriftgröße",
        fontWeight: "Schriftgewicht",
        fontStyle: "Schriftstil",
        textAlign: "Textausrichtung",
        verticalAlign: "Vertikale Textausrichtung",
        textColor: "Textfarbe",
      };
      for (const key of Object.keys(
        textStyleDefaults,
      ) as (keyof typeof textStyleDefaults)[]) {
        const x = a[key] ?? textStyleDefaults[key],
          y = b[key] ?? textStyleDefaults[key];
        add(
          textLabels[key],
          key === "textColor" ? String(x).toLowerCase() : x,
          key === "textColor" ? String(y).toLowerCase() : y,
          valueLabel,
        );
      }
      add("Drehung", a.rotation || 0, b.rotation || 0, (value) => `${value}°`);
      if (a.richText || b.richText)
        add("Teilformatierung", textRuns(a), textRuns(b), (value) =>
          (value as TextRun[])
            .map((run) => {
              const marks = [
                run.bold === undefined ? "" : run.bold ? "fett" : "normal",
                run.italic === undefined
                  ? ""
                  : run.italic
                    ? "kursiv"
                    : "aufrecht",
                run.underline ? "unterstrichen" : "",
                run.color || "",
              ].filter(Boolean);
              return `„${run.text}“${marks.length ? ` (${marks.join(", ")})` : ""}`;
            })
            .join(" · "),
        );
      add("Gruppierung", a.groupPath || [], b.groupPath || [], (value) =>
        display((value as string[]).map((group) => groups.get(group))),
      );
      add("Weblink", a.link || "", b.link || "");
      add(
        "Bildausschnitt",
        a.crop ?? { x: 0, y: 0, width: 1, height: 1 },
        b.crop ?? { x: 0, y: 0, width: 1, height: 1 },
      );
      add(
        "Bildreferenz",
        a.assetId || "",
        b.assetId || "",
        (value) => assets.get(String(value)) || "—",
      );
      const canonicalBinding = (value: Item["startBinding"]) =>
        value ? { id: value.id, side: value.side } : null;
      add(
        "Verbindungsanfang",
        canonicalBinding(a.startBinding),
        canonicalBinding(b.startBinding),
        (value) => binding(value as Item["startBinding"]),
      );
      add(
        "Verbindungsende",
        canonicalBinding(a.endBinding),
        canonicalBinding(b.endBinding),
        (value) => binding(value as Item["endBinding"]),
      );
      const points = (item: Item) =>
        (item.points || []).map(({ x, y }) => [x, y]);
      add(
        "Freihandpunkte",
        points(a),
        points(b),
        (value) =>
          `${(value as number[][]).length} Punkte: ${(value as number[][]).map((point) => `(${point.join(", ")})`).join(" ")}`,
      );
      add("Geplante Minuten", a.frameMinutes ?? null, b.frameMinutes ?? null);
      add(
        "Rahmenanleitung",
        a.frameDescription || "",
        b.frameDescription || "",
      );
      add(
        "Stapelreihenfolge unter gemeinsamen Objekten",
        oldStack.get(id),
        newStack.get(id),
      );
      add(
        "Agendareihenfolge unter gemeinsamen Rahmen",
        oldFrames.get(id),
        newFrames.get(id),
      );
    }
    return {
      id,
      number: index + 1,
      kind: !a
        ? "added"
        : !b
          ? "removed"
          : fields.length
            ? "changed"
            : "unchanged",
      before: a,
      after: b,
      fields,
    };
  });
}
