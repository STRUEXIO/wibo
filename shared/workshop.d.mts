import type { ZodType } from "zod";
/** Laser pointer as fraction of the shown area and audience blanking. */
export type SharedStage = {
  pointer?: { x: number; y: number };
  blank?: "black" | "white";
};
export type SharedView =
  | ({
      kind: "canvas";
      x: number;
      y: number;
      width: number;
      height: number;
    } & SharedStage)
  | ({ kind: "frame"; frameId: string } & SharedStage);
export const sharedViewSchema: ZodType<SharedView>;
export function cameraView(
  camera: { x: number; y: number; z: number },
  size: { width: number; height: number },
): SharedView | null;
export function visibleSharedView(
  peer: {
    canShare?: boolean;
    role: string;
    updatedAt: number;
    view?: SharedView | null;
  },
  now: number,
): SharedView | null;
