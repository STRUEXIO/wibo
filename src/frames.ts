import { uiText } from "../shared/i18n.mjs";
import { visualBox } from "../shared/rotation.mjs";
import { newItem, update, type Item } from "./model.ts";
import { bounds, expandGroups, movable } from "./editor.ts";
import { isConnector, renderBox } from "./geometry.ts";

/** Spatial membership is evaluated at the start of an action, not persisted. */
export function frameContents(frame: Item, scene: Item[]): Item[] {
  const contained = scene.filter((i) => {
    if (i.isDeleted || i.id === frame.id) return false;
    const b = visualBox(renderBox(i, scene));
    return (
      b.x >= frame.x &&
      b.y >= frame.y + 32 &&
      b.x + b.width <= frame.x + frame.width &&
      b.y + b.height <= frame.y + frame.height
    );
  });
  const ids = new Set(contained.map((i) => i.id));
  // A group crossing a frame edge must never be torn apart by a frame movement.
  return contained.filter(
    (i) =>
      !i.groupPath?.length ||
      expandGroups(scene, [i.id]).every((peer) => ids.has(peer.id)),
  );
}
export function withFrameContents(scene: Item[], selection: Item[]): Item[] {
  const ids = new Set(selection.map((i) => i.id));
  for (const frame of selection.filter((i) => i.type === "frame"))
    for (const i of frameContents(frame, scene)) ids.add(i.id);
  return scene.filter((i) => !i.isDeleted && ids.has(i.id));
}
export function frameAround(selection: Item[], scene: Item[]): Item {
  const b = bounds(selection.map((i) => renderBox(i, scene)));
  return {
    ...newItem("frame", b.x - 32, b.y - 64, "#ffffff"),
    width: b.width + 64,
    height: b.height + 96,
    z:
      Math.min(0, ...scene.filter((i) => !i.isDeleted).map((i) => i.z ?? 0)) -
      1,
  };
}
/** Apply frame movement to its contents once, including nested/overlapping selections. */
export function carryFrameContents(scene: Item[], proposed: Item[]): Item[] {
  const originals = new Map(scene.map((i) => [i.id, i]));
  const frames = proposed
    .filter((i) => {
      const old = originals.get(i.id);
      return i.type === "frame" && old && (i.x !== old.x || i.y !== old.y);
    })
    .sort(
      (a, b) =>
        a.width * a.height - b.width * b.height || a.id.localeCompare(b.id),
    );
  const changes = new Map(proposed.map((i) => [i.id, i]));
  for (const frame of frames) {
    const old = originals.get(frame.id)!;
    for (const item of frameContents(old, scene)) {
      if (!movable(item))
        throw new Error(
          uiText("Der Rahmen enthält vollständig gesperrte Elemente. Bitte zuerst entsperren."),
        );
      if (
        !changes.has(item.id) &&
        !(isConnector(item) && (item.startBinding || item.endBinding))
      )
        changes.set(
          item.id,
          update(item, {
            x: item.x + frame.x - old.x,
            y: item.y + frame.y - old.y,
          }),
        );
    }
  }
  return [...changes.values()];
}
