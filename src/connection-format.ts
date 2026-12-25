import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";
import {
  canStyleConnection,
  connectionStyle,
  connectionStyleSchema,
  type ConnectionStyle,
} from "../shared/connection-style.mjs";
export type ConnectionPatch = Partial<ConnectionStyle>;
export function validateConnectionPatch(patch: ConnectionPatch) {
  const result = connectionStyleSchema.safeParse(patch);
  if (
    !result.success ||
    Object.values(patch).some((value) => value === undefined)
  )
    throw new Error(
      uiText("Bitte eine Linienbreite von 1 bis 12 in 0,5-Schritten und gültige Linien- und Endsymbole wählen."),
    );
  return result.data;
}
export function formatConnections(
  scene: Item[],
  originals: Item[],
  patch: ConnectionPatch,
): Item[] {
  validateConnectionPatch(patch);
  const keys = Object.keys(patch) as (keyof ConnectionStyle)[];
  if (!keys.length) return [];
  const current = new Map(scene.map((item) => [item.id, item]));
  const changed = originals
    .map((original) => {
      const item = current.get(original.id);
      if (
        !item ||
        item.isDeleted ||
        item.type !== original.type ||
        !canStyleConnection(item) ||
        !editable(item)
      )
        throw new Error(
          uiText("Eine Verbindung wurde entfernt, geändert oder gesperrt. Bitte den Dialog erneut öffnen."),
        );
      const before = connectionStyle(original),
        now = connectionStyle(item);
      if (keys.some((key) => before[key] !== now[key]))
        throw new Error(
          uiText("Die Liniengestaltung wurde inzwischen geändert. Bitte den Dialog mit dem aktuellen Stand erneut öffnen."),
        );
      return keys.some((key) => now[key] !== patch[key])
        ? update(item, patch)
        : undefined;
    })
    .filter((item): item is Item => !!item);
  if (!sceneSchema.safeParse({ elements: changed, files: {} }).success)
    throw new Error(uiText("Die Liniengestaltung konnte nicht übernommen werden."));
  return changed;
}
