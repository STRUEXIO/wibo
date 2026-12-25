import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { type Item, type Scene } from "./model.ts";
import { bounds, duplicate, editable, expandGroups } from "./editor.ts";
import { layoutUnits } from "./layout.ts";
import { renderBox } from "./geometry.ts";
import { appendFrameOrders } from "./frame-order.ts";

const MAX_BYTES = 2 * 1024 * 1024;
const envelope = z.object({
  format: z.literal("wibo/clipboard"),
  version: z.literal(1),
  sourceBoard: z.string().uuid(),
  origin: z.string().max(300),
  scene: sceneSchema,
});
export type BoardClipboard = z.infer<typeof envelope>;
// Session fallback for browsers without clipboard permission. No credentials.
let memory = "";
export const rememberClipboard = (value: string) => {
  memory = value;
};
export const rememberedClipboard = () => memory;

export function parseClipboard(text: string): BoardClipboard {
  if (
    text.length > MAX_BYTES ||
    new TextEncoder().encode(text).length > MAX_BYTES
  )
    throw new Error(
      uiText("Die Auswahl ist zu groß für die Zwischenablage (maximal 2 MB)."),
    );
  let result: BoardClipboard;
  try {
    result = envelope.parse(JSON.parse(text));
  } catch {
    throw new Error(uiText("Die Zwischenablage enthält keine gültige WiBo-Auswahl."));
  }
  const items = result.scene.elements;
  if (
    !items.length ||
    items.length > 500 ||
    items.some((i) => i.isDeleted) ||
    new Set(items.map((i) => i.id)).size !== items.length
  )
    throw new Error(
      uiText("Bitte eine Auswahl mit 1 bis 500 eindeutigen Objekten kopieren."),
    );
  if (new Set(items.filter((i) => i.assetId).map((i) => i.assetId)).size > 20)
    throw new Error(uiText("Maximal 20 unterschiedliche Dateien je Kopiervorgang."));
  return result;
}

export function copyObjects(
  scene: Item[],
  ids: string[],
  sourceBoard: string,
  origin: string,
) {
  // Units include complete groups and frame contents. A selected bound line on
  // its own still needs to be copyable, although it is not a layout unit.
  const includedIds = new Set([
    ...expandGroups(scene, ids).map((i) => i.id),
    ...layoutUnits(scene, ids).flatMap((u) => u.items.map((i) => i.id)),
  ]);
  const items = scene.filter((i) => !i.isDeleted && includedIds.has(i.id));
  if (items.some((i) => !editable(i)))
    throw new Error(
      uiText("Gesperrte Elemente können nicht kopiert oder ausgeschnitten werden."),
    );
  const snapshot = duplicate(items, scene).map((i) => ({
    ...i,
    x: i.x - 30,
    y: i.y - 30,
  }));
  const text = JSON.stringify({
    format: "wibo/clipboard",
    version: 1,
    sourceBoard,
    origin,
    scene: { elements: snapshot, files: {} },
  });
  parseClipboard(text);
  return { text, items };
}

export function pasteObjects(
  payload: BoardClipboard,
  center: { x: number; y: number },
  scene: Scene,
  assets: Map<string, string> = new Map(),
): Item[] {
  if (scene.elements.length + payload.scene.elements.length > 10000)
    throw new Error(
      uiText("Das Board hat nicht mehr genug Platz für diese Auswahl (maximal 10.000 Objekte einschließlich Verlauf)."),
    );
  const copies = duplicate(payload.scene.elements, payload.scene.elements);
  const box = bounds(copies.map((i) => renderBox(i, copies)));
  const dx = center.x - box.x - box.width / 2,
    dy = center.y - box.y - box.height / 2;
  const groups = new Map<string, string>();
  const top = Math.max(0, ...scene.elements.map((i) => i.z ?? 0));
  const result = appendFrameOrders(
    copies.map((i, n) => ({
      ...i,
      x: i.x + dx,
      y: i.y + dy,
      z: top + n + 1,
      ...(i.assetId ? { assetId: assets.get(i.assetId) ?? i.assetId } : {}),
      groupPath: (i.groupPath ?? []).map((g) => {
        if (!groups.has(g)) groups.set(g, crypto.randomUUID());
        return groups.get(g)!;
      }),
    })),
    payload.scene.elements,
    scene.elements,
  );
  // Reject coordinates/geometry outside the same contract used by the server.
  if (!sceneSchema.safeParse({ elements: result, files: {} }).success)
    throw new Error(
      uiText("Die Auswahl kann an dieser Position nicht eingefügt werden."),
    );
  return result;
}
