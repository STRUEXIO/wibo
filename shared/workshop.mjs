import { z } from "zod";

const coordinate = z.number().min(-2000000).max(2000000);
// Laser pointer as fraction of the shown area; screen blanking for audiences.
const stage = {
  pointer: z
    .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
    .strict()
    .optional(),
  blank: z.enum(["black", "white"]).optional(),
};
export const sharedViewSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("canvas"),
      x: coordinate,
      y: coordinate,
      width: z.number().min(1).max(1000000),
      height: z.number().min(1).max(1000000),
      ...stage,
    })
    .strict(),
  z
    .object({
      kind: z.literal("frame"),
      frameId: z.string().min(1).max(120),
      ...stage,
    })
    .strict(),
]);

/** Screen-space camera to a device-independent visible board rectangle. */
export function cameraView(camera, size) {
  if (!Number.isFinite(camera.z) || camera.z <= 0) return null;
  const result = sharedViewSchema.safeParse({
    kind: "canvas",
    x: -camera.x / camera.z,
    y: -camera.y / camera.z,
    width: size.width / camera.z,
    height: size.height / camera.z,
  });
  return result.success ? result.data : null;
}

export function visibleSharedView(peer, now) {
  return (peer.canShare ?? ["owner", "editor"].includes(peer.role)) &&
    now - peer.updatedAt < 10000
    ? (peer.view ?? null)
    : null;
}
