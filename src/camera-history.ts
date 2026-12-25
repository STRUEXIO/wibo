import { centerCamera, type Camera } from "./navigation.ts";

type Size = { width: number; height: number };
type Place = { x: number; y: number; z: number };
function place(view: Camera, size: Size): Place | undefined {
  if (
    ![view.x, view.y, view.z, size.width, size.height].every(Number.isFinite) ||
    view.z <= 0 ||
    size.width <= 0 ||
    size.height <= 0
  )
    return;
  return {
    x: (size.width / 2 - view.x) / view.z,
    y: (size.height / 2 - view.y) / view.z,
    z: view.z,
  };
}
const same = (a: Place, b: Place) =>
  Math.abs(a.x - b.x) < 0.01 &&
  Math.abs(a.y - b.y) < 0.01 &&
  Math.abs(a.z - b.z) < 0.0001;

/** Local navigation only; stores world centres so returning also works after resizing. */
export class CameraHistory {
  private entries: Place[] = [];
  get length() {
    return this.entries.length;
  }
  remember(current: Camera, destination: Camera, size: Size) {
    const from = place(current, size),
      to = place(destination, size);
    if (!from || !to || same(from, to)) return;
    const last = this.entries.at(-1);
    if (!last || !same(last, from)) this.entries.push(from);
    this.entries = this.entries.slice(-20);
  }
  back(current: Camera, size: Size): Camera | undefined {
    const now = place(current, size);
    if (!now) return;
    while (this.entries.length) {
      const previous = this.entries.pop()!;
      if (!same(previous, now))
        return centerCamera(previous, { ...current, z: previous.z }, size);
    }
  }
}

export function zoomCamera(current: Camera, size: Size, zoom: number): Camera {
  const center = place(current, size);
  if (!center || !Number.isFinite(zoom)) return current;
  return centerCamera(
    center,
    { ...current, z: Math.max(0.15, Math.min(3, zoom)) },
    size,
  );
}
