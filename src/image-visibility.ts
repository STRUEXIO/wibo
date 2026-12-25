import { visualBox } from "../shared/rotation.mjs";
import type { Camera } from "./navigation.ts";

/** Start just before entering the viewport; the margin is in screen pixels at every zoom. */
export function imageNearViewport(
  box: { x: number; y: number; width: number; height: number },
  camera: Camera,
  size: { width: number; height: number },
) {
  if (
    ![
      box.x,
      box.y,
      box.width,
      box.height,
      camera.x,
      camera.y,
      camera.z,
      size.width,
      size.height,
    ].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0 ||
    camera.z <= 0 ||
    size.width <= 0 ||
    size.height <= 0
  )
    return false;
  box = visualBox(box);
  const margin = 200;
  const left = box.x * camera.z + camera.x;
  const top = box.y * camera.z + camera.y;
  const right = left + box.width * camera.z;
  const bottom = top + box.height * camera.z;
  return (
    right >= -margin &&
    bottom >= -margin &&
    left <= size.width + margin &&
    top <= size.height + margin
  );
}
