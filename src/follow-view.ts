import type { SharedView } from "../shared/workshop.mjs";
import type { Item } from "./model.ts";
import { regionObjects, slideObjects } from "./presentation.ts";

/** Resolve the shown location against current data, including paused views. */
export function followedLocation(scene: Item[], shared?: SharedView | null) {
  const frame =
    shared?.kind === "frame"
      ? scene.find(
          (i) => i.id === shared.frameId && i.type === "frame" && !i.isDeleted,
        )
      : undefined;
  const box = shared?.kind === "canvas" ? shared : frame;
  return { frame, box };
}

/** View location may be paused; geometry and content always use the live scene. */
export function followedScene(scene: Item[], shared?: SharedView | null) {
  const { frame, box } = followedLocation(scene, shared);
  const items = !box
    ? []
    : frame
      ? slideObjects(frame, scene)
      : regionObjects(box, scene);
  return { frame, box, items };
}
