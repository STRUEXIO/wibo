import type { Item, Scene } from "./model";

/** Version stamps of objects as the server is known to have them. */
export type ServerStamps = Map<string, readonly [number, number]>;

const newer = (item: Item, stamp?: readonly [number, number]) =>
  !stamp ||
  item.version > stamp[0] ||
  (item.version === stamp[0] && item.versionNonce < stamp[1]);

/** Record server-confirmed object versions (load, save replies, live updates). */
export function confirmScene(
  stamps: ServerStamps,
  scene: Pick<Scene, "elements">,
) {
  for (const item of scene.elements)
    if (newer(item, stamps.get(item.id)))
      stamps.set(item.id, [item.version, item.versionNonce]);
}

/** Objects whose local version the server has not confirmed yet. */
export function unsavedChanges(
  stamps: ServerStamps,
  scene: Pick<Scene, "elements">,
) {
  return scene.elements.filter((item) => {
    const stamp = stamps.get(item.id);
    return (
      !stamp || stamp[0] !== item.version || stamp[1] !== item.versionNonce
    );
  });
}
