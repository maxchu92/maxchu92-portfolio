import { clamp, easeOut, isWide, smooth } from './ticker';

/*
 * The hero's timeline, shared by the hero, the glass M and the particles behind them (they all draw the same "M"
 * and must agree on where it is). It runs on `s`, how far the hero has been scrolled in steps of four screens:
 *   0    - 0.2   the name; it breaks into particles, which gather into the M
 *   0.13 - 0.4   the M is drawn by hand: pencil lines, measurements, a corrected mistake   "Built by hand."
 *   0.42 - 0.6   a wave crosses the screen while the M turns 360 degrees: the sketch turns to glass   "Now, with AI."
 *   0.6  - 0.72  hold
 *   0.72 - 1.25  fly through the M, past the project screens that stream out of it; near the end a circle of the
 *                next section's colour opens to fill the screen
 */
const LENGTH = 1.25;
/** height of the hero in screens: five to scroll through, and the one you see */
export const HERO_SCREENS = LENGTH * 4 + 1;
/** as shares of the whole hero, 0 to 1 */
export const INTRO_END = 0.62 / LENGTH;
const EXIT_START = 0.72;

const part = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

/** `scrolled`: how far through the hero, 0 to 1 */
export function heroTimeline(scrolled: number) {
  const p = scrolled * LENGTH;
  const wave = smooth(part(p, 0.42, 0.6));
  const deg = Math.round(wave * 360);
  const exit = part(p, EXIT_START, 1);
  const fly = part(p, EXIT_START, LENGTH);
  return {
    /** the tagline being typed */
    typed: part(p, 0, 0.1),
    /** the name on the first screen: 1 whole, 0 gone */
    name: 1 - part(p, 0.006, 0.035),
    /** its particles letting go */
    scatter: part(p, 0.028, 0.15),
    /** particles gathering into the M */
    form: part(p, 0.07, 0.25),
    /** the pencil drawing it */
    sketch: part(p, 0.13, 0.4),
    /** "Built by hand." */
    left: easeOut(part(p, 0.24, 0.32)),
    /** where the wave is, 0 left edge of the screen, 1 right edge (it starts and ends outside) */
    wave,
    waveX: -0.04 + wave * 1.1,
    deg,
    /** the rest of the hero copy */
    hero: easeOut(part(p, 0.54, 0.62)),
    scale: 0.88 + 0.12 * wave,
    yaw: -38 + 14 * smooth(part(p, 0.13, 0.42)) + wave * 360,
    tilt: -9 - 3 * wave,
    /** the M coming at you and passing */
    exit,
    /** the whole flight, to the end of the hero */
    fly,
    /** the M rushing at the camera */
    zoom: Math.exp(3.2 * smooth(clamp(exit / 0.6))),
    portal: smooth(clamp((fly - 0.74) / 0.26)),
  };
}

/** how far the glass M is leaning just now, in degrees, on top of the timeline: the particles lean with it */
export const lean = { yaw: 0, tilt: 0 };

/**
 * Width and height of the M's box on screen, px. The drawing and the glass get the same size from CSS, as
 * min(64vw,40dvh) and md:min(34vw,54dvh), so this measures the window the way CSS does: with the scrollbar.
 */
export const markSize = () => {
  const { innerWidth: w, innerHeight: h } = window;
  return isWide() ? Math.min(w * 0.34, h * 0.54) : Math.min(w * 0.64, h * 0.4);
};

/* Outline of an angular "M", in a 100 x 100 box (y grows downward). */
export const M_OUTLINE: [number, number][] = [
  [0, 0], [24, 0], [50, 38], [76, 0], [100, 0], [100, 100], [76, 100], [76, 42], [50, 80], [24, 42], [24, 100], [0, 100],
];
export const M_DEPTH = 24;
export const M_FOCAL = 300;
export const M_BOX = 164;
