type Point = { x: number; y: number };
type Box = Point & { width: number; height: number; rotation?: number };
export function canRotate(item: {
  type: string;
  mindmapRoot?: boolean;
  mindmapParent?: string;
}): boolean;
export function normalizeAngle(angle: number): number;
export function rotatePoint(
  point: Point,
  center: Point,
  degrees: number,
): Point;
export function centerOf(box: Box): Point;
export function visualBox(box: Box): Box;
export function localRotation(item: Box): string | undefined;
