'use client';

import { useEffect, useRef, useState } from 'react';
import awards from '@/data/awards.json';
import { cn } from '@/lib/utils';
import copy from '@/data/ai-page.json';
import { fill } from './rich-text';
import AwardPhoto, { type AwardPhotoHandle } from './award-photo';
import { confetti } from './motion/confetti';
import { scrollPageTo } from './motion/smooth-scroll';
import { clamp, isWide, onFrame } from './motion/ticker';

const n = awards.length;
const isWin = (position: string) => /^(champion|winner|1st)/i.test(position);
const pad = (v: number) => String(v).padStart(2, '0');
/** screens of scrolling from one award to the next */
const STEP = 0.9;
/** a window too short to hold a whole award, or "reduce motion", gets a plain list */
const CAN_PIN =
  '(prefers-reduced-motion: no-preference) and (min-width: 768px) and (min-height: 34rem), (prefers-reduced-motion: no-preference) and (min-height: 38rem)';

/** a year whose digits roll, like a mileage counter, from the year of the award before */
function RollingYear({ year, from }: { year: string; from: string }) {
  return (
    <span className="roll" role="text" aria-label={year}>
      {year.split('').map((d, i) => (
        <span
          key={i}
          aria-hidden
          className="roll-col"
          style={{ '--from': `${-Number(from[i]) * 10}%`, '--to': `${-Number(d) * 10}%`, transitionDelay: `${i * 90}ms` } as React.CSSProperties}
        >
          {Array.from({ length: 10 }, (_, k) => (
            <span key={k}>{k}</span>
          ))}
        </span>
      ))}
    </span>
  );
}

/**
 * The section stays on screen while scrolling goes through every award: the photo turns over slat by slat with the
 * scroll, and the words of one award rise away as the next one's come in. Without pinning they are a plain list.
 */
export default function Awards() {
  const ref = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const photos = useRef<(AwardPhotoHandle | null)[]>([]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const root = ref.current;
    const host = stage.current;
    if (!root || !host) return;
    const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-award]'));
    const parts = panels.map((p) => Array.from(p.querySelectorAll<HTMLElement>('[data-depth]')));
    const bars = Array.from(root.querySelectorAll<HTMLElement>('[data-bar]'));
    const cheered = new Set<number>(); // each win gets its confetti once
    let cheer: ReturnType<typeof setTimeout> | undefined;
    let on = -1;

    const draw = ({ v, vh }: { v: number; vh: number }) => {
      const r = root.getBoundingClientRect();
      if (r.top > vh || r.bottom < 0) return;
      const p = clamp(-r.top / Math.max(1, r.height - host.offsetHeight)) * (n - 1);
      // linger on each award, hurry between them
      const i = Math.min(n - 1, Math.floor(p));
      const f = clamp((p - i - 0.22) / 0.56);
      const at = i + f * f * (3 - 2 * f);

      panels.forEach((panel, k) => {
        const d = k - at; // 0: on show, 1: next, -1: gone by
        const show = Math.abs(d) < 1;
        panel.style.visibility = show ? 'visible' : 'hidden';
        if (!show) return;
        const seen = clamp(1.15 - Math.abs(d) * 4.5);
        for (const part of parts[k]) {
          // words spread apart both ways: the title leads in and also leads out
          const depth = Number(part.dataset.depth);
          part.style.transform = `translateY(${(d * (d > 0 ? depth : 0.95 - depth) * vh).toFixed(1)}px)`;
          part.style.opacity = seen.toFixed(3);
        }
        photos.current[k]?.draw(k === 0 ? 1 : clamp(1 - d), v);
      });
      bars.forEach((bar, k) => {
        const start = k === 0 ? 0 : k - 0.5;
        const end = k === n - 1 ? n - 1 : k + 0.5;
        bar.style.transform = `scaleX(${clamp((p - start) / (end - start)).toFixed(4)})`;
      });

      if (r.top > vh * 0.5) return;
      const now = Math.round(at);
      if (now === on) return;
      on = now;
      panels.forEach((panel, k) => panel.classList.toggle('is-on', k === now));
      setIdx(now);
      clearTimeout(cheer);
      if (isWin(awards[now].position) && !cheered.has(now))
        cheer = setTimeout(() => {
          cheered.add(now);
          confetti(host, isWide() ? { x: 0.72, y: 0.55 } : { x: 0.5, y: 0.45 });
        }, 350);
    };

    let off: (() => void) | undefined;
    const unpin = () => {
      off?.();
      off = undefined;
      on = -1;
      clearTimeout(cheer);
      root.classList.remove('is-pinned');
      panels.forEach((panel, k) => {
        panel.style.visibility = '';
        parts[k].forEach((part) => part.removeAttribute('style'));
        photos.current[k]?.draw(1, 0);
      });
    };
    const set = () => {
      if (!window.matchMedia(CAN_PIN).matches) return unpin();
      if (off) return;
      root.classList.add('is-pinned');
      off = onFrame(draw);
    };
    set();
    // a phone's address bar changes only the height as you scroll: that must not switch layouts halfway through
    let width = window.innerWidth;
    const onResize = () => {
      if (isWide() || window.innerWidth !== width) set();
      width = window.innerWidth;
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      unpin();
    };
  }, []);

  const goTo = (i: number) => {
    const root = ref.current;
    if (!root || !stage.current) return;
    const r = root.getBoundingClientRect();
    scrollPageTo(window.scrollY + r.top + (i / (n - 1)) * (r.height - stage.current.offsetHeight));
  };

  return (
    <section
      ref={ref}
      id="awards"
      className="awards tone-light relative bg-paper text-ink"
      style={{ '--awards-h': `${(n - 1) * STEP * 100}vh` } as React.CSSProperties}
    >
      <div ref={stage} className="awards-stage">
        <p className="eyebrow text-ink/50">{copy.awards.eyebrow}</p>

        <ol className="awards-list">
          {awards.map((a, i) => (
            <li key={a.event} data-award className="award">
              <div className="award-words">
                <div data-depth="0.35">
                  <span className="award-year display block text-flame">
                    <RollingYear year={a.year} from={awards[Math.max(0, i - 1)].year} />
                  </span>
                  <h2 aria-label={`${a.position}.`} className="award-place display mt-2 [perspective:900px]">
                    {`${a.position}.`.split(' ').map((word, w) => (
                      <span key={w} aria-hidden className="inline-block whitespace-nowrap pr-[0.22em]">
                        {word.split('').map((ch, c) => (
                          <span key={c} className="flip-letter" style={{ animationDelay: `${(w * 3 + c) * 45}ms` }}>
                            {ch}
                          </span>
                        ))}
                      </span>
                    ))}
                  </h2>
                </div>
                <div data-depth="0.6" className="max-w-md">
                  <p className="text-sm leading-relaxed text-ink/80 md:text-lg">{a.description}</p>
                  <div className="mt-3 flex items-center gap-3 border-t border-paper-line pt-3 md:mt-6 md:pt-6">
                    <span className="grid h-9 w-9 shrink-0 place-items-center max-md:hidden rounded-full bg-ink text-sm text-paper">{a.position[0]}</span>
                    <span className="text-xs md:text-sm">{a.event}</span>
                  </div>
                </div>
              </div>
              <AwardPhoto
                src={a.image_url}
                alt={a.event}
                handle={(h) => {
                  photos.current[i] = h;
                }}
              />
            </li>
          ))}
        </ol>

        <div className="awards-nav">
          {awards.map((w, i) => (
            <button
              key={w.event}
              type="button"
              onClick={() => goTo(i)}
              className="group text-left"
              aria-label={fill(copy.awards.showLabel, { position: w.position, event: w.event })}
              aria-current={i === idx}
            >
              <span className="block h-0.5 w-full overflow-hidden bg-paper-line">
                <span data-bar className="block h-full origin-left scale-x-0 bg-flame" />
              </span>
              <span className="mt-3 flex items-baseline gap-2 text-sm">
                <span className="text-xs tabular-nums text-ink/45">
                  {pad(i + 1)}
                  <span className="max-md:hidden"> / {pad(n)}</span>
                </span>
                <span className={cn('truncate transition-colors max-md:hidden', i === idx ? 'text-ink' : 'text-ink/45 group-hover:text-ink')}>
                  {w.position}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
