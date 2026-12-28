/*
 * One animation loop for the whole AI site. SmoothScroll runs it: Lenis moves the page first, then every
 * effect draws from the same scroll position, so nothing lags behind the page or runs its own loop.
 */
/** the `md:` breakpoint. Like CSS it counts the scrollbar, which `Frame.vw` leaves out */
export const isWide = () => window.innerWidth >= 768;

export type Frame = {
  /** scroll position, px */
  y: number;
  /** smoothed scroll speed, about -1 (fast up) to 1 (fast down) */
  v: number;
  vw: number;
  vh: number;
  /** ms since the page opened, and since the last frame */
  t: number;
  dt: number;
};

const subs = new Set<(f: Frame) => void>();

export function onFrame(fn: (f: Frame) => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function emitFrame(f: Frame) {
  subs.forEach((fn) => fn(f));
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
