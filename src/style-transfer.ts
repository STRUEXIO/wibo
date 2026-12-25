import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { canStyleText, textStyleDefaults } from "../shared/text-style.mjs";
import {
  canFillShape,
  canStyleStroke,
  contourStyle,
} from "../shared/stroke-style.mjs";
import {
  canStyleConnection,
  connectionStyle,
} from "../shared/connection-style.mjs";

export const styleSections = ["fill", "text", "contour", "markers"] as const;
export type StyleSection = (typeof styleSections)[number];
export const styleSectionLabels: Record<StyleSection, string> = {
  get fill() { return uiText("Füllung"); },
  get text() { return uiText("Textgestaltung"); },
  get contour() { return uiText("Kontur"); },
  get markers() { return uiText("Verbindungssymbole"); },
};
export type StyleSample = {
  sourceType: Item["type"];
  fill?: Pick<Item, "color" | "fillStyle">;
  text?: typeof textStyleDefaults;
  contour?: Pick<Required<Item>, "stroke" | "strokeWidth" | "strokeStyle">;
  markers?: Pick<Required<Item>, "startMarker" | "endMarker">;
};
const canFill = (item: Item) => item.type === "rectangle" || canFillShape(item);
const textStyle = (item: Item) =>
  Object.fromEntries(
    Object.entries(textStyleDefaults).map(([key, value]) => [
      key,
      item[key as keyof Item] ?? value,
    ]),
  ) as typeof textStyleDefaults;

/** Only design properties enter the local clipboard, never text, identity, geometry or assets. */
export function captureStyle(item: Item): StyleSample {
  if (item.isDeleted || !sceneSchema.safeParse({ elements: [item] }).success)
    throw new Error(
      uiText("Bitte ein vorhandenes Element als Gestaltungsvorlage wählen."),
    );
  const sample: StyleSample = { sourceType: item.type };
  if (canFill(item))
    sample.fill = {
      color: item.color,
      ...(canFillShape(item) ? { fillStyle: item.fillStyle ?? "solid" } : {}),
    };
  if (canStyleText(item)) sample.text = textStyle(item);
  if (canStyleStroke(item)) {
    const { stroke, strokeWidth, strokeStyle } = contourStyle(item);
    sample.contour = { stroke, strokeWidth, strokeStyle };
  }
  if (canStyleConnection(item)) {
    const { startMarker, endMarker } = connectionStyle(item);
    sample.markers = { startMarker, endMarker };
  }
  if (!styleSections.some((section) => sample[section]))
    throw new Error(uiText("Dieses Element hat keine übertragbare Gestaltung."));
  return sample;
}

export function stylePatchFor(
  sample: StyleSample,
  item: Item,
  sections: readonly StyleSection[],
): Partial<Item> {
  const patch: Partial<Item> = {};
  for (const section of sections) {
    if (section === "fill" && sample.fill && canFill(item)) {
      patch.color = sample.fill.color;
      // A sticky's fill color does not imply changing a shape's transparency.
      if (canFillShape(item) && sample.fill.fillStyle !== undefined)
        patch.fillStyle = sample.fill.fillStyle;
    }
    if (section === "text" && sample.text && canStyleText(item))
      Object.assign(
        patch,
        Object.fromEntries(
          Object.keys(textStyleDefaults).map((key) => [
            key,
            sample.text![key as keyof typeof textStyleDefaults],
          ]),
        ),
      );
    if (section === "contour" && sample.contour && canStyleStroke(item))
      Object.assign(patch, {
        stroke: sample.contour.stroke,
        strokeWidth: sample.contour.strokeWidth,
        strokeStyle: sample.contour.strokeStyle,
      });
    if (section === "markers" && sample.markers && canStyleConnection(item))
      Object.assign(patch, {
        startMarker: sample.markers.startMarker,
        endMarker: sample.markers.endMarker,
      });
  }
  return patch;
}

function effective(item: Item, key: keyof Item) {
  if (key in textStyleDefaults)
    return textStyle(item)[key as keyof typeof textStyleDefaults];
  if (["stroke", "strokeWidth", "strokeStyle", "fillStyle"].includes(key))
    return contourStyle(item)[key as keyof ReturnType<typeof contourStyle>];
  if (key === "startMarker" || key === "endMarker")
    return connectionStyle(item)[key];
  return item[key];
}

/** A complete command or an error; the input scene and captured sample stay untouched. */
export function transferStyle(
  scene: Item[],
  originals: Item[],
  sample: StyleSample,
  sections: readonly StyleSection[],
): Item[] {
  if (
    !sections.length ||
    sections.some(
      (section) => !styleSections.includes(section) || !sample[section],
    )
  )
    throw new Error(
      uiText("Bitte mindestens einen verfügbaren Gestaltungsbereich wählen."),
    );
  if (originals.length > 200)
    throw new Error(uiText("Bitte höchstens 200 Elemente gleichzeitig gestalten."));
  const current = new Map(scene.map((item) => [item.id, item]));
  const changes: Item[] = [];
  const seen = new Set<string>();
  for (const original of originals) {
    if (seen.has(original.id)) continue;
    seen.add(original.id);
    const patch = stylePatchFor(sample, original, sections),
      keys = Object.keys(patch) as (keyof Item)[];
    if (!keys.length) continue;
    const item = current.get(original.id);
    if (
      !item ||
      item.isDeleted ||
      item.type !== original.type ||
      !editable(item)
    )
      throw new Error(
        uiText("Ein betroffenes Element wurde entfernt, geändert oder gesperrt. Bitte den Dialog erneut öffnen."),
      );
    if (keys.some((key) => effective(item, key) !== effective(original, key)))
      throw new Error(
        uiText("Die Zielgestaltung wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
      );
    // Do not materialize unchanged defaults alongside real edits.
    const changed = Object.fromEntries(
      keys
        .filter((key) => effective(item, key) !== patch[key])
        .map((key) => [key, patch[key]]),
    );
    if (Object.keys(changed).length) changes.push(update(item, changed));
  }
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(
      uiText("Die kopierte Gestaltung ist ungültig. Bitte erneut kopieren."),
    );
  return changes;
}

let remembered: StyleSample | undefined;
export function rememberStyle(sample: StyleSample) {
  remembered = structuredClone(sample);
}
export function rememberedStyle() {
  return remembered ? structuredClone(remembered) : undefined;
}
