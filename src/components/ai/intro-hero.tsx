'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameLink } from '@/components/game-transition';
import LocalTime from './local-time';
import copy from '@/data/ai-page.json';
import RichText, { fill } from './rich-text';
import SketchM from './sketch-m';
import FlightScreens, { type Screen } from './flight-screens';
import GlassM from './motion/glass-m';
import { clamp } from './motion/ticker';
import { heroTimeline, HERO_SCREENS, INTRO_END, M_BOX, M_DEPTH, M_OUTLINE } from './motion/hero-timeline';
import { project, turn, type V3 } from './motion/m-geometry';

const N = M_OUTLINE.length;
const CORNERS: V3[] = [-M_DEPTH / 2, M_DEPTH / 2].flatMap((z) => M_OUTLINE.map(([x, y]): V3 => [x - 50, 50 - y, z]));
const LINES = M_OUTLINE.flatMap((_, i) => {
  const j = (i + 1) % N;
  return [[i, j], [i + N, j + N], [i, i + N]];
});

/** the bare outline of the M: what is left of it as you fly through */
function WireM({ yaw, tilt, opacity, plain, thin }: { yaw: number; tilt: number; opacity: number; plain: boolean; thin: number }) {
  const pts = CORNERS.map((v) => project(turn(v, (yaw * Math.PI) / 180, (tilt * Math.PI) / 180)));
  const xy = (i: number) => pts[i].map((n) => n.toFixed(2)).join(' ');
  return (
    <svg
      viewBox={`${-M_BOX / 2} ${-M_BOX / 2} ${M_BOX} ${M_BOX}`}
      className="absolute inset-0 h-full w-full overflow-visible"
      style={{ opacity }}
      aria-hidden
      data-blueprint
    >
      {/* where WebGL is missing, the M is a plain solid shape instead of glass */}
      {plain && <path d={`M${M_OUTLINE.map((_, i) => xy(i)).join('L')}Z`} fill="#f2601c" />}
      <path
        d={LINES.map(([a, b]) => `M${xy(a)}L${xy(b)}`).join('')}
        fill="none"
        stroke="#f2601c"
        strokeWidth={thin}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const heroCopy = copy.hero;
const TAGLINE = heroCopy.tagline;

export default function IntroHero({ projectCount, since, years, screens }: { screens: Screen[]; projectCount: number; since: number; years: number }) {
  const sectionRef = useRef<HTMLElement>(null);
  const [p, setP] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [plain, setPlain] = useState(false);
  const noGlass = useCallback(() => setPlain(true), []);
  // where the right headline is on the screen: the wave uncovers it as it passes
  const rightRef = useRef<HTMLParagraphElement>(null);
  const [box, setBox] = useState({ vw: 1440, left: 900, width: 500 });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    if (mq.matches) {
      setP(1);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = sectionRef.current;
      if (!el) return;
      const total = el.offsetHeight - window.innerHeight;
      setP(clamp(-el.getBoundingClientRect().top / Math.max(1, total)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const measure = () => {
      const el = rightRef.current;
      if (!el) return;
      // offsets, not the drawn box, which moves on the way out
      let left = 0;
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) left += n.offsetLeft;
      setBox({ vw: document.documentElement.clientWidth, left, width: el.offsetWidth });
    };
    const onResize = () => {
      measure();
      onScroll();
    };
    measure();
    document.fonts.ready.then(measure);
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
    };
  }, []);

  // with "reduce motion" the hero is one still screen: the end of the intro, before the exit
  const tl = heroTimeline(reduced ? INTRO_END : p);
  const { name, sketch, left, wave, waveX, deg, hero, scale, yaw, tilt, exit, zoom, portal } = tl;
  const intro = clamp(1 - sketch * 5);
  const typed = Math.round(tl.typed * TAGLINE.length);
  // on the way out the copy parts to both sides and the M rushes past
  const away = clamp(exit / 0.45);
  const copyIn = hero * (1 - away);
  // it loses its glass first, so you fly through a wireframe
  const wire = plain ? clamp(wave * 3) : clamp((exit - 0.02) / 0.1);
  const markOut = 1 - clamp((exit - 0.3) / 0.25);
  const front = waveX * box.vw;
  const waving = wave > 0 && wave < 1;
  const uncovered = wave >= 1 ? 'none' : `inset(-20% ${Math.max(0, box.left + box.width - front)}px -20% -5%)`;

  return (
    <section
      ref={sectionRef}
      id="top"
      className={reduced ? 'tone-dark relative h-dvh text-paper' : 'tone-dark relative text-paper'}
      style={reduced ? undefined : { height: `${HERO_SCREENS * 100}vh` }}
    >
      <div className="sticky top-0 h-dvh overflow-hidden">
        {/* graph paper: everything the wave has not reached yet */}
        {!reduced && sketch > 0 && wave < 1 && (
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ clipPath: `inset(0 0 0 ${Math.max(0, front)}px)` }}>
            <div className="hero-paper absolute inset-0" style={{ opacity: clamp(sketch * 5) }} />
            <div className="absolute left-1/2 top-1/2 aspect-square w-[min(64vw,40dvh)] md:w-[min(34vw,54dvh)]" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
              <SketchM yaw={yaw} tilt={tilt} t={sketch} />
            </div>
          </div>
        )}

        {/* glow behind the glass */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[95vmin] w-[95vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(242,96,28,0.34), rgba(242,96,28,0.1) 38%, transparent 66%)',
            opacity: clamp(wave * 1.6 - 0.6) * (1 - clamp(exit / 0.2)),
          }}
        />

        <GlassM onFail={noGlass} />

        {/* the wireframe left over for the flight, and the count of the turn */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[min(64vw,40dvh)] md:w-[min(34vw,54dvh)]"
          style={{ transform: `translate(-50%, -50%) scale(${scale * zoom})`, opacity: markOut, visibility: markOut ? 'visible' : 'hidden' }}
        >
          {wire > 0 && <WireM yaw={yaw} tilt={tilt} opacity={wire} plain={plain && exit === 0} thin={1.5 / zoom ** 0.75} />}
          <div
            className="absolute -bottom-10 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-sm tabular-nums text-flame md:block"
            style={{ opacity: clamp(wave * 6) }}
          >
            {deg}° · {heroCopy.turn}
          </div>
        </div>

        {/* the wave itself */}
        {waving && (
          <div aria-hidden className="hero-wave" style={{ transform: `translateX(${front}px)`, opacity: clamp(Math.min(wave, 1 - wave) * 14) }} />
        )}

        {/* first screen: the name. The particles behind it take its shape, and carry it off when you scroll */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center" style={{ visibility: intro > 0 && !reduced ? 'visible' : 'hidden' }}>
          <h1>
            <span className="display block whitespace-nowrap text-[23vw] leading-none md:text-[min(23vw,46vh)]" data-hero-name data-blueprint-text style={{ opacity: name }}>
              {heroCopy.name}
            </span>
            <span className="mt-3 block text-sm text-paper/80 md:mt-5 md:text-xl" style={{ opacity: name }}>
              {heroCopy.role} <span className="text-flame">·</span> {heroCopy.company}
            </span>
          </h1>
        </div>
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-4 pb-6 text-xs text-paper/80 md:px-8 md:pb-8 md:text-sm"
          style={{ opacity: reduced ? 0 : intro }}
        >
          <span className="inline-flex items-center gap-3">
            <span className="hero-cue" /> {heroCopy.scroll}
          </span>
          <span className="max-w-[11rem] text-right md:max-w-none" style={{ opacity: clamp(p * 60) }}>
            {TAGLINE.slice(0, typed)}
          </span>
        </div>

        {/* hero copy */}
        <div
          className="absolute inset-0 flex flex-col justify-between px-4 pb-6 pt-24 md:px-8 md:pb-8 md:pt-28"
          style={{
            opacity: 1 - away,
            pointerEvents: copyIn > 0.6 ? 'auto' : 'none',
            visibility: left > 0 && away < 1 ? 'visible' : 'hidden',
          }}
        >
          <div className="flex items-start justify-between text-xs text-paper/70 md:text-sm" style={{ opacity: hero, transform: `translateY(${(1 - hero) * -20}px)` }}>
            <div>
              <p className="text-paper">{heroCopy.title}</p>
              <p>{heroCopy.company}</p>
              <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-flame/40 bg-flame/10 px-3 py-1 text-flame">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-flame opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-flame" />
                </span>
                {heroCopy.status}
              </p>
            </div>
            <p className="text-right">
              {heroCopy.location} · <LocalTime />
            </p>
          </div>

          <div className="mt-4 flex flex-col justify-between gap-[26vh] md:mt-0 md:flex-row md:items-center md:gap-0">
            <p className="display text-[clamp(2.75rem,6.5vw,6.75rem)] text-paper" style={{ opacity: left * (1 - 0.6 * wave), transform: `translateX(${-away * away * 45 - (1 - left) * 4}vw)` }}>
              <RichText text={heroCopy.headlineLeft} />
            </p>
            <p ref={rightRef} className="display text-right text-[clamp(2.75rem,6.5vw,6.75rem)] text-paper" style={{ clipPath: uncovered, transform: `translateX(${away * away * 45}vw)` }}>
              <RichText text={heroCopy.headlineRight} accentClassName="text-flame" />
            </p>
          </div>

          <div className="flex flex-col gap-6 pb-14 md:flex-row md:items-end md:justify-between md:pb-0" style={{ opacity: hero, transform: `translateY(${(1 - hero) * 30}px)` }}>
            {/* "Get in touch" floats bottom-right: see floating-contact.tsx */}
            <div className="max-w-sm">
              <p className="text-sm leading-relaxed text-paper/80 md:text-base">
                {fill(heroCopy.intro, { years })}
              </p>
              <p className="mt-3 text-xs text-paper/45">
                {fill(heroCopy.footnote, { since, projects: projectCount })}
              </p>
              <GameLink className="mt-4 inline-flex items-center gap-2 text-sm text-flame underline-offset-4 hover:underline">
                {heroCopy.game} →
              </GameLink>
            </div>
          </div>
        </div>

        {/* the way out: the next section's paper opens from the middle of the M */}
        {!reduced && portal > 0 && (
          <>
            <div
              aria-hidden
              className="hero-corona"
              style={{ width: `${portal * 150}vmax`, opacity: clamp(portal * 12) }}
            />
            <div aria-hidden className="tone-light absolute inset-0 bg-paper" style={{ clipPath: `circle(${portal * 75}vmax at 50% 50%)` }} />
          </>
        )}

        {/* real projects, flying out of the M and on through the circle */}
        {!reduced && <FlightScreens screens={screens} />}
      </div>
    </section>
  );
}
