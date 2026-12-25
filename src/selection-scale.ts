import { uiText } from "../shared/i18n.mjs";
import { type Item, update } from "./model.ts";
import { bounds, editable, expandGroups, type Box } from "./editor.ts";
import { frameContents, withFrameContents } from "./frames.ts";
import { endpoints, isConnector, makeStroke, renderBox } from "./geometry.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { canStyleText, textStyleDefaults } from "../shared/text-style.mjs";

export const scaleAnchors = {
  get nw() { return uiText("Links oben"); },
  get ne() { return uiText("Rechts oben"); },
  get center() { return uiText("Mitte"); },
  get sw() { return uiText("Links unten"); },
  get se() { return uiText("Rechts unten"); },
} as const;
export type ScaleAnchor = keyof typeof scaleAnchors;
export type ScaleDraft = { ids: string[]; items: Item[]; box: Box };
function members(scene: Item[], ids: string[]) {
  return withFrameContents(scene, expandGroups(scene, ids));
}
export function scaleDraft(scene: Item[], ids: string[]): ScaleDraft {
  const items = members(scene, ids);
  if (!items.length) throw new Error(uiText("Bitte zuerst Elemente auswählen."));
  return {
    ids: [...ids],
    items: structuredClone(items),
    box: bounds(items.map((i) => renderBox(i, scene))),
  };
}
const geometryKeys = [
  "rotation",
  "type",
  "x",
  "y",
  "width",
  "height",
  "points",
  "startBinding",
  "endBinding",
  "routing",
  "groupPath",
] as const;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Pure preview. No scene mutation or version increment until the user applies. */
export function scalePreview(
  draft: ScaleDraft,
  percent: number,
  anchor: ScaleAnchor,
  scaleText: boolean,
): Item[] {
  if (
    !Number.isFinite(percent) ||
    percent < 1 ||
    percent > 1000 ||
    !(anchor in scaleAnchors)
  )
    throw new Error(
      uiText("Bitte eine Skalierung zwischen 1 und 1.000 Prozent wählen."),
    );
  const factor = percent / 100,
    b = draft.box;
  const origin = {
    x:
      b.x +
      b.width * (anchor === "center" ? 0.5 : anchor.endsWith("e") ? 1 : 0),
    y:
      b.y +
      b.height * (anchor === "center" ? 0.5 : anchor.startsWith("s") ? 1 : 0),
  };
  const transform = (p: { x: number; y: number }) => ({
    x: origin.x + (p.x - origin.x) * factor,
    y: origin.y + (p.y - origin.y) * factor,
  });
  const ids = new Set(draft.items.map((i) => i.id));
  const result = draft.items.map((item) => {
    if (!editable(item))
      throw new Error(
        uiText("Die Auswahl enthält gesperrte Elemente. Auch „Nur verschieben“ verhindert das Skalieren. Bitte zuerst entsperren."),
      );
    if (
      [item.startBinding, item.endBinding].some(
        (binding) => binding && !ids.has(binding.id),
      )
    )
      throw new Error(
        uiText("Eine ausgewählte Verbindung führt zu einem Element außerhalb der Auswahl. Bitte das Ziel mit auswählen oder die Verbindung lösen."),
      );
    let patch: Partial<Item> = {
      ...transform(item),
      width: item.width * factor,
      height: item.height * factor,
    };
    if (isConnector(item)) {
      const stroke = makeStroke(
        item.type as "arrow" | "line",
        endpoints(item, draft.items).map(transform),
        [],
      );
      patch = {
        x: stroke.x,
        y: stroke.y,
        width: stroke.width,
        height: stroke.height,
        points: stroke.points,
      };
    }
    if (scaleText && canStyleText(item)) {
      const fontSize = Math.round(
        (item.fontSize ?? textStyleDefaults.fontSize) * factor,
      );
      if (fontSize < 8 || fontSize > 96)
        throw new Error(
          uiText("Die skalierte Schrift muss zwischen 8 und 96 liegen. Bitte den Prozentwert ändern oder „Schriftgrößen mitskalieren“ ausschalten."),
        );
      patch.fontSize = fontSize;
    }
    return { ...item, ...patch };
  });
  if (!sceneSchema.safeParse({ elements: result, files: {} }).success)
    throw new Error(
      uiText("Die Skalierung überschreitet die zulässigen Maße (1–10.000) oder Positionen (±1.000.000). Bitte den Prozentwert oder Fixpunkt ändern."),
    );
  // Frame headers keep their fixed height; do not silently push members into them.
  for (const frame of draft.items.filter((i) => i.type === "frame")) {
    const after = result.find((i) => i.id === frame.id)!;
    const contained = new Set(frameContents(after, result).map((i) => i.id));
    if (frameContents(frame, draft.items).some((i) => !contained.has(i.id)))
      throw new Error(
        uiText("Die Verkleinerung würde Rahmeninhalte in den Titelbereich verschieben. Bitte einen größeren Prozentwert wählen."),
      );
  }
  return result;
}

export function scaleSelection(
  scene: Item[],
  draft: ScaleDraft,
  percent: number,
  anchor: ScaleAnchor,
  scaleText: boolean,
): Item[] {
  const current = members(scene, draft.ids),
    originals = new Map(draft.items.map((i) => [i.id, i]));
  const conflict = () =>
    new Error(
      uiText("Die Auswahl, ihre Positionen oder Größen wurden inzwischen geändert. Bitte den Dialog mit dem aktuellen Stand erneut öffnen."),
    );
  if (current.length !== originals.size) throw conflict();
  for (const item of current) {
    const original = originals.get(item.id);
    if (
      !original ||
      geometryKeys.some((key) => !same(item[key], original[key])) ||
      (scaleText &&
        canStyleText(item) &&
        (item.fontSize ?? 18) !== (original.fontSize ?? 18))
    )
      throw conflict();
  }
  const scaled = scalePreview(
    { ...draft, items: current },
    percent,
    anchor,
    scaleText,
  );
  if (percent === 100) return [];
  return scaled.map((item) => update(item, {}));
}
