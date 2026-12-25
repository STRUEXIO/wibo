/**
 * Pure helpers for the presentation stage: free camera ("kurz aufs Board"),
 * laser pointer positions, slide jumps and viewer links.
 */
import type { Box } from "./presentation-camera.ts";

export type Blank = "black" | "white";
export type Pointer = { x: number; y: number };

export const MIN_FREE_WIDTH = 40;
export const MAX_FREE_WIDTH = 1000000;
export const PROGRESS_STORAGE_KEY = "wibo:presentation-progress";
export const CHROME_IDLE_MS = 2500;
export const SLIDE_JUMP_TIMEOUT_MS = 2500;

/** Zoom a board box around a point given as fraction of the box (0..1). */
export function zoomBox(
  box: Box,
  factor: number,
  at: Pointer = { x: 0.5, y: 0.5 },
): Box {
  if (!Number.isFinite(factor) || factor <= 0) return box;
  const width = clamp(box.width / factor, MIN_FREE_WIDTH, MAX_FREE_WIDTH),
    scale = width / box.width,
    height = box.height * scale,
    fx = clamp(at.x, 0, 1),
    fy = clamp(at.y, 0, 1);
  return {
    x: box.x + (box.width - width) * fx,
    y: box.y + (box.height - height) * fy,
    width,
    height,
  };
}

/** Move a board box by a screen distance given as fraction of the stage. */
export function panBox(box: Box, dxFraction: number, dyFraction: number): Box {
  if (!Number.isFinite(dxFraction) || !Number.isFinite(dyFraction)) return box;
  return {
    ...box,
    x: box.x - dxFraction * box.width,
    y: box.y - dyFraction * box.height,
  };
}

/** Wheel delta to zoom factor; trackpads send many small deltas. */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;
  const pixels =
    deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-clamp(pixels, -200, 200) / 300);
}

/** Board point to fraction of a box; null when outside. */
export function pointerIn(box: Box, point: Pointer | null): Pointer | null {
  if (!point || !box.width || !box.height) return null;
  const x = (point.x - box.x) / box.width,
    y = (point.y - box.y) / box.height;
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  return { x: round(x), y: round(y) };
}

/** Fraction of a box back to a board point. */
export function pointerAt(box: Box, pointer: Pointer): Pointer {
  return {
    x: box.x + pointer.x * box.width,
    y: box.y + pointer.y * box.height,
  };
}

/**
 * Collect typed digits for "Zahl + Enter". Returns the new buffer and,
 * when Enter completes a valid number, the 0-based slide index.
 */
export function slideJump(
  buffer: string,
  key: string,
  count: number,
): { buffer: string; index?: number; handled: boolean } {
  if (/^[0-9]$/.test(key)) {
    if (!buffer && key === "0") return { buffer, handled: false };
    const next = (buffer + key).slice(0, 4);
    return { buffer: next, handled: true };
  }
  if (!buffer) return { buffer, handled: false };
  if (key === "Backspace")
    return { buffer: buffer.slice(0, -1), handled: true };
  if (key === "Enter") {
    const n = Number(buffer);
    return n >= 1 && n <= count
      ? { buffer: "", index: n - 1, handled: true }
      : { buffer: "", handled: true };
  }
  if (key === "Escape") return { buffer: "", handled: true };
  return { buffer, handled: false };
}

/** B / W toggles; pressing the same key again shows the slide again. */
export function toggleBlank(
  current: Blank | null,
  key: string,
): Blank | null | undefined {
  const k = key.toLowerCase();
  if (k === "b" || k === ".") return current === "black" ? null : "black";
  if (k === "w" || k === ",") return current === "white" ? null : "white";
  return undefined;
}

/** Link that opens the board and follows the shared presentation. */
export function viewerLink(
  origin: string,
  boardId: string,
  guestToken?: string,
): string {
  const base = `${origin}/?board=${encodeURIComponent(boardId)}&follow=1`;
  return guestToken ? `${base}#guest=${encodeURIComponent(guestToken)}` : base;
}

/** Remove the one-time follow request from the address after use. */
export function withoutFollowParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("follow");
  return url.pathname + url.search + url.hash;
}

export function wantsAutoFollow(search: string): boolean {
  return new URLSearchParams(search).get("follow") === "1";
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
function round(n: number) {
  return Math.round(n * 10000) / 10000;
}
