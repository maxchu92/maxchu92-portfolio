'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { clamp, isWide, onFrame } from './motion/ticker';
import { heroTimeline } from './motion/hero-timeline';

/** same `sizes` as the project scroller below, so both use the same downloaded files */
export const SCREEN_SIZES = '(min-width: 768px) 62rem, 90vw';

export type Screen = { key: string; preview: string };

const EYE = 1000; // px from the viewer to the screen
const FAR = 7200;
const LIFE = 0.42; // how much of the flight each one takes from far away to gone

/**
 * The end of the hero: real project screens stream out of the middle of the M and pass on both sides.
 * They come in the scroller's order, last one first, so the newest project is the last you see before it.
 */
export default function FlightScreens({ screens }: { screens: Screen[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    const top = document.getElementById('top');
    if (!root || !top) return;
    const cards = Array.from(root.children) as HTMLElement[];
    const n = cards.length;
    let live = true;

    return onFrame(({ v, vw, vh }) => {
      const r = top.getBoundingClientRect();
      const { fly } = heroTimeline(clamp(-r.top / Math.max(1, r.height - vh)));
      const on = fly > 0 && fly < 1;
      if (!on && !live) return;
      live = on;
      const wide = isWide();
      cards.forEach((card, i) => {
        const t = (fly - 0.04 - (i / Math.max(1, n - 1)) * (0.97 - LIFE)) / LIFE;
        const show = on && t > 0 && t < 1;
        card.style.visibility = show ? 'visible' : 'hidden';
        if (!show) return;
        const side = i % 2 ? 1 : -1;
        // steady growth on screen: distance shrinks by the same share every step
        const dist = FAR * Math.pow(170 / FAR, t);
        const near = clamp((1500 - dist) / 1300);
        // the newest project comes last, nearly up the middle
        const mid = i === n - 1 ? 0.12 : 1;
        const x = side * vw * (wide ? 0.3 : 0.26) * (1 + near * 0.35) * mid;
        const y = vh * (wide ? 0.25 : 0.27) * Math.sin(i * 2.4 + 0.6) * mid;
        card.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${(EYE - dist).toFixed(1)}px) rotateY(${(side * (-14 - near * 26) * mid).toFixed(2)}deg) rotateZ(${(side * (6 - t * 9)).toFixed(2)}deg) rotateX(${(-v * 8).toFixed(2)}deg)`;
        card.style.opacity = String(clamp(t * 7) * clamp((1 - t) * 9));
      });
    });
  }, [screens.length]);

  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ perspective: EYE }}>
      {screens.map((s, i) => (
        <div
          key={s.key}
          className="absolute left-1/2 top-1/2 aspect-[16/9] w-[62vw] overflow-hidden rounded-lg bg-paper-2 shadow-2xl shadow-black/50 ring-1 ring-flame/50 will-change-transform md:w-[min(40vw,72vh)]"
          style={{ visibility: 'hidden', zIndex: screens.length - i }}
        >
          <Image src={s.preview} alt="" fill loading="eager" fetchPriority="low" sizes={SCREEN_SIZES} className="object-cover" />
        </div>
      ))}
    </div>
  );
}
