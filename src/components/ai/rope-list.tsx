'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import activities from '@/data/activities.json';
import copy from '@/data/ai-page.json';
import { cn } from '@/lib/utils';
import Headline from './motion/headline';
import Reveal from './reveal';
import { clamp, onFrame, reducedMotion } from './motion/ticker';

const list = activities as { event: string; year: string; position: string; description: string; image_url?: string }[];
const ROPE_W = 56;

/**
 * Off the clock: a climbing rope hangs down the list. A carabiner slides down it as you scroll and clips in at each
 * activity, which lights up; the rope swings with your scroll speed. Photos show beside the list on wide screens.
 */
export default function RopeList() {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const clip = useRef<SVGGElement>(null);
  // how many activities have been reached (all of them without the effect)
  const [reached, setReached] = useState(list.length);
  const at = Math.max(0, reached - 1);

  useEffect(() => {
    const el = wrap.current;
    const s = svg.current;
    const c = clip.current;
    if (!el || !s || !c || reducedMotion()) return;
    const ropes = Array.from(s.querySelectorAll<SVGPathElement>('[data-rope]'));
    const slack = s.querySelector<SVGPathElement>('[data-slack]')!;
    const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-stop]'));
    let swing = 0;
    let push = 0;
    let count = -1;
    let pos = 0;
    const off = onFrame(({ v, vh, t, dt }) => {
      const r = el.getBoundingClientRect();
      if (r.top > vh || r.bottom < 0) return;
      const H = r.height;
      // a damped spring, kicked by scrolling
      const k = dt / 1000;
      push += (-swing * 60 - push * 4.5 + v * 1500) * k;
      swing = clamp(swing + push * k, -20, 20);
      pos += (clamp(vh * 0.55 - r.top, 0, H) - pos) * (1 - Math.exp(-dt / 70));
      const x = (y: number) => {
        const near = Math.exp(-((y - pos) ** 2) / 90000);
        return ROPE_W / 2 + Math.sin(y / 130 + t / 1400) * 2.5 + Math.sin(y / 210 - t / 260) * swing * near;
      };
      const path = (from: number, to: number) => {
        let d = `M${x(from).toFixed(1)} ${from.toFixed(1)}`;
        for (let y = from + 14; y < to; y += 14) d += `L${x(y).toFixed(1)} ${y.toFixed(1)}`;
        return `${d}L${x(to).toFixed(1)} ${to.toFixed(1)}`;
      };
      const d = path(0, Math.max(1, pos));
      ropes.forEach((p) => p.setAttribute('d', d));
      slack.setAttribute('d', path(pos, H));
      const lean = (Math.atan2(x(pos + 8) - x(pos - 8), 16) * -180) / Math.PI;
      c.setAttribute('transform', `translate(${x(pos).toFixed(1)} ${pos.toFixed(1)}) rotate(${(lean + swing * 1.2).toFixed(1)})`);
      const n = rows.filter((row) => row.getBoundingClientRect().top - r.top < pos).length;
      if (n !== count) setReached((count = n));
    });
    return off;
  }, []);

  return (
    <div className="mt-28 grid gap-10 md:mt-40 md:grid-cols-12">
      <div className="md:col-span-4">
        <div className="md:sticky md:top-28">
          <Reveal>
            <p className="eyebrow mb-6 text-ink/50">{copy.stats.activities.eyebrow}</p>
            <Headline
              text={copy.stats.activities.title}
              accentClassName="text-ink/35"
              className="display text-[clamp(2.75rem,5vw,4.5rem)]"
            />
          </Reveal>
          {/* the activity you are at: its photo, or its year */}
          <div aria-hidden className="relative mt-12 hidden aspect-[4/3] max-w-sm md:motion-safe:block">
            {list.map((a, i) => (
              <div key={a.event} className={cn('polaroid', i === at && 'is-on')} style={{ '--tilt': `${i % 2 ? 4 : -4}deg` } as React.CSSProperties}>
                {a.image_url ? (
                  <Image src={a.image_url} alt="" fill sizes="24rem" className="object-cover" />
                ) : (
                  <span className="display marquee-outline absolute bottom-0 left-0 text-[8.5rem] tabular-nums">{a.year}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div ref={wrap} className="relative pl-14 md:col-span-7 md:col-start-6 md:pl-20">
        <svg ref={svg} aria-hidden className="absolute left-0 top-0 h-full overflow-visible motion-reduce:hidden" width={ROPE_W}>
          <path data-slack className="rope-slack" />
          <path data-rope className="rope-core" />
          <path data-rope className="rope-braid" />
          <g ref={clip} className="rope-clip">
            <path d="M-9 -13 a9 9 0 0 1 18 0 l-2.5 24 a6.5 6.5 0 0 1 -13 0 z" />
            <path d="M9 -11 l-2 18" className="rope-gate" />
          </g>
        </svg>
        <ul>
          {list.map((a, i) => (
            <li key={a.event} data-stop className={cn('rope-row border-t border-paper-line py-7', i < reached && 'is-on')}>
              <div className="grid gap-x-4 md:grid-cols-[4rem_1fr_7rem]">
                <span className="text-sm tabular-nums text-ink/50">{a.year}</span>
                <div>
                  <h3 className="text-xl leading-snug tracking-tight md:text-2xl">{a.event}</h3>
                  <p className="mt-2 text-sm text-ink/60">{a.description}</p>
                  {a.image_url && (
                    <div className="relative mt-4 aspect-[3/2] overflow-hidden rounded-md md:motion-safe:hidden">
                      <Image src={a.image_url} alt={a.event} fill sizes="(min-width: 768px) 40vw, 90vw" className="object-cover" />
                    </div>
                  )}
                </div>
                <span className="mt-2 text-xs text-flame md:mt-1 md:text-right">{a.position}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
