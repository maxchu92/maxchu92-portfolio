'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';
import { clamp, emitFrame, reducedMotion } from './ticker';

let lenis: Lenis | null = null;

/** Scroll the page to a position in px (through Lenis when it is running). */
export function scrollPageTo(y: number) {
  if (lenis) lenis.scrollTo(y, { duration: 1.1 });
  else window.scrollTo(0, y);
}

/** Move the page to a position in px at once, without gliding. */
export function jumpPageTo(y: number) {
  if (lenis) {
    lenis.resize();
    lenis.scrollTo(y, { immediate: true, force: true });
  } else window.scrollTo({ top: y, behavior: 'instant' });
}

/** Lenis smooth scrolling for the AI site. With "reduce motion" on, the page scrolls as the browser does it. */
export default function SmoothScroll() {
  useEffect(() => {
    if (reducedMotion()) return;
    const l = new Lenis({
      lerp: 0.1,
      // menu links glide to their section: always about the same time, however far away it is
      anchors: { duration: 1.8, easing: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2) },
      stopInertiaOnNavigate: true,
      // the "crash" into the game has taken over the screen: leave the page where it is
      virtualScroll: () => !document.documentElement.classList.contains('to-game'),
    });
    lenis = l;
    let raf = 0;
    let last = performance.now();
    let v = 0;
    const loop = (t: number) => {
      l.raf(t);
      const dt = Math.min(50, t - last);
      last = t;
      v += (clamp(l.velocity / 70, -1, 1) - v) * (1 - Math.exp(-dt / 90));
      if (Math.abs(v) < 0.0005) v = 0;
      emitFrame({ y: window.scrollY, v, vw: document.documentElement.clientWidth, vh: window.innerHeight, t, dt });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      l.destroy();
      lenis = null;
    };
  }, []);
  return null;
}
