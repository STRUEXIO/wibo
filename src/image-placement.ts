import { uiText } from "../shared/i18n.mjs";
import { imageItem, type ImageAsset } from "./images.ts";
import type { BoardFile } from "./file-library.ts";
import type { Item } from "./model.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export type ImagePlacementDraft = {
  order: string[];
  selected: string[];
  columns: number;
};

/** Keep deliberate ordering/deselection when returning from the upload list. */
export function placementDraft(
  ids: string[],
  initiallySelected: boolean,
  previous?: ImagePlacementDraft,
): ImagePlacementDraft {
  const available = [...new Set(ids)],
    retained = (previous?.order ?? []).filter((id) => available.includes(id)),
    added = available.filter((id) => !retained.includes(id)),
    order = [...retained, ...added],
    selected = order
      .filter((id) =>
        previous?.order.includes(id)
          ? previous.selected.includes(id)
          : initiallySelected,
      )
      .slice(0, 20);
  return { order, selected, columns: previous?.columns ?? 3 };
}

/** Move among selected neighbours; unselected files keep their slots. */
export function movePlacementImage(
  order: string[],
  selected: string[],
  id: string,
  direction: -1 | 1,
) {
  const chosen = order.filter((entry) => selected.includes(entry)),
    index = chosen.indexOf(id),
    target = chosen[index + direction];
  if (index < 0 || !target || (direction !== -1 && direction !== 1))
    return order;
  const next = [...order],
    from = order.indexOf(id),
    to = order.indexOf(target);
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function placementAssets(
  ids: string[],
  files: BoardFile[],
): ImageAsset[] {
  if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
    throw new Error(uiText("Bitte 1 bis 20 verschiedene Boardbilder auswählen."));
  return ids.map((id) => {
    const file = files.find((file) => file.id === id);
    if (
      !file ||
      file.media_type !== "image/webp" ||
      !Number.isFinite(file.width) ||
      !Number.isFinite(file.height) ||
      file.width === null ||
      file.height === null ||
      file.width < 1 ||
      file.height < 1 ||
      file.width > 4096 ||
      file.height > 4096
    )
      throw new Error(
        uiText("Ein ausgewähltes Boardbild ist nicht mehr verfügbar. Bitte die Dateiliste aktualisieren."),
      );
    return {
      id: file.id,
      name: file.name,
      width: file.width,
      height: file.height,
      media_type: file.media_type,
    };
  });
}

export function planImagePlacement(assets: ImageAsset[], columns: number) {
  if (
    !assets.length ||
    assets.length > 20 ||
    new Set(assets.map((a) => a.id)).size !== assets.length
  )
    throw new Error(uiText("Bitte 1 bis 20 verschiedene Boardbilder auswählen."));
  if (!Number.isInteger(columns) || columns < 1 || columns > 5)
    throw new Error(uiText("Bitte 1 bis 5 Spalten wählen."));
  if (
    assets.some(
      (a) =>
        !Number.isFinite(a.width) ||
        !Number.isFinite(a.height) ||
        a.width < 1 ||
        a.height < 1 ||
        a.width > 4096 ||
        a.height > 4096,
    )
  )
    throw new Error(uiText("Ungültige Bildabmessungen."));
  const sizes = assets.map((a) => {
    const scale = Math.max(
      1 / Math.min(a.width, a.height),
      Math.min(1, 480 / Math.max(a.width, a.height)),
    );
    return {
      width: Math.max(1, a.width * scale),
      height: Math.max(1, a.height * scale),
    };
  });
  const cols = Math.min(columns, assets.length),
    cellWidth = Math.max(...sizes.map((s) => s.width)),
    cellHeight = Math.max(...sizes.map((s) => s.height));
  const positions = sizes.map((s, index) => ({
    ...s,
    x: (index % cols) * (cellWidth + 32) + (cellWidth - s.width) / 2,
    y:
      Math.floor(index / cols) * (cellHeight + 32) +
      (cellHeight - s.height) / 2,
  }));
  const left = Math.min(...positions.map((p) => p.x)),
    top = Math.min(...positions.map((p) => p.y));
  const width = Math.max(...positions.map((p) => p.x + p.width)) - left,
    height = Math.max(...positions.map((p) => p.y + p.height)) - top;
  return {
    width,
    height,
    positions: positions.map((p) => ({ ...p, x: p.x - left, y: p.y - top })),
  };
}

export function imagePlacementItems(
  assets: ImageAsset[],
  columns: number,
  center: { x: number; y: number },
  existing: Item[],
) {
  const plan = planImagePlacement(assets, columns);
  if (existing.length + assets.length > 10000)
    throw new Error(
      uiText("Das Board hat nicht mehr genug Platz (maximal 10.000 Objekte einschließlich Verlauf)."),
    );
  const topZ = Math.max(0, ...existing.map((item) => item.z ?? 0));
  if (![center.x, center.y, topZ].every(Number.isFinite))
    throw new Error(uiText("Ungültige Platzierung."));
  const items = assets.map((asset, index) => ({
    ...imageItem(asset, { x: 0, y: 0 }),
    ...plan.positions[index],
    x: center.x - plan.width / 2 + plan.positions[index].x,
    y: center.y - plan.height / 2 + plan.positions[index].y,
    z: topZ + index + 1,
  }));
  if (!sceneSchema.safeParse({ elements: items, files: {} }).success)
    throw new Error(
      uiText("Die Bilder können hier nicht eingefügt werden. Bitte näher zur Boardmitte navigieren."),
    );
  return items;
}
