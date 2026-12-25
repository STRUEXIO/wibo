import { uiText } from "../shared/i18n.mjs";
/**
 * Camera movement between presentation frames.
 *
 * A camera view is described by its centre and the visible board width. The
 * visible height follows from the stage aspect ratio (width / height). The
 * flight uses the smooth zoom path by van Wijk & Nuij (2003): near targets
 * glide almost straight, distant targets zoom out a little, travel and zoom
 * back in, like the camera in other whiteboards.
 */

export type Box = { x: number; y: number; width: number; height: number };
export type CameraView = { cx: number; cy: number; w: number };
export type TransitionMode = "glide" | "fade" | "jump";

export const TRANSITION_MODES: { value: TransitionMode; label: string }[] = [
  { value: "glide", get label() { return uiText("Gleiten"); } },
  { value: "fade", get label() { return uiText("Überblenden"); } },
  { value: "jump", get label() { return uiText("Springen"); } },
];
export const TRANSITION_STORAGE_KEY = "wibo:presentation-transition";

const RHO = 1.3;
const EPSILON = 1e-6;

export function isTransitionMode(value: unknown): value is TransitionMode {
  return value === "glide" || value === "fade" || value === "jump";
}

/** Reduced motion keeps a calm crossfade instead of a camera flight. */
export function effectiveTransition(
  mode: TransitionMode,
  reducedMotion: boolean,
): TransitionMode {
  return reducedMotion && mode === "glide" ? "fade" : mode;
}

/** The view that shows the whole box, like SVG `preserveAspectRatio="meet"`. */
export function fitView(box: Box, aspect: number): CameraView {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  return {
    cx: box.x + box.width / 2,
    cy: box.y + box.height / 2,
    w: Math.max(box.width, box.height * ratio, EPSILON),
  };
}

export function viewBox(view: CameraView, aspect: number): Box {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const h = view.w / ratio;
  return {
    x: view.cx - view.w / 2,
    y: view.cy - h / 2,
    width: view.w,
    height: h,
  };
}

export type CameraPath = {
  /** Relative path length; 0 when both views are equal. */
  length: number;
  at: (t: number) => CameraView;
};

export function cameraPath(from: CameraView, to: CameraView): CameraPath {
  const dx = to.cx - from.cx,
    dy = to.cy - from.cy,
    d2 = dx * dx + dy * dy,
    w0 = Math.max(from.w, EPSILON),
    w1 = Math.max(to.w, EPSILON),
    rho2 = RHO * RHO,
    rho4 = rho2 * rho2;
  const clamp = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t);
  if (d2 < EPSILON * Math.max(w0, w1)) {
    const S = Math.log(w1 / w0) / RHO;
    return {
      length: Math.abs(S),
      at: (t) => {
        t = clamp(t);
        return {
          cx: from.cx + t * dx,
          cy: from.cy + t * dy,
          w: w0 * Math.exp(RHO * t * S),
        };
      },
    };
  }
  const d1 = Math.sqrt(d2),
    b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1),
    b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1),
    r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0),
    r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1),
    S = (r1 - r0) / RHO,
    coshr0 = Math.cosh(r0),
    sinhr0 = Math.sinh(r0);
  return {
    length: Math.abs(S),
    at: (t) => {
      t = clamp(t);
      if (t === 1) return { ...to, w: w1 };
      const s = t * S,
        u = (w0 / (rho2 * d1)) * (coshr0 * Math.tanh(RHO * s + r0) - sinhr0);
      return {
        cx: from.cx + u * dx,
        cy: from.cy + u * dy,
        w: (w0 * coshr0) / Math.cosh(RHO * s + r0),
      };
    },
  };
}

/** Short hops stay brisk, long journeys get more time but never drag. */
export function flightDuration(length: number): number {
  if (!Number.isFinite(length) || length <= 0) return 0;
  return Math.round(Math.min(1300, Math.max(450, 320 + length * 380)));
}

export function easeInOutCubic(t: number): number {
  t = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Board region the camera passes over, to render only what can appear. */
export function pathBounds(
  path: CameraPath,
  aspect: number,
  samples = 16,
): Box {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let n = 0; n <= samples; n++) {
    const b = viewBox(path.at(n / samples), aspect);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
