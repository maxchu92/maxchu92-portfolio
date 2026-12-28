'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import copy from '@/data/ai-page.json';
import { clamp, isWide, onFrame, reducedMotion } from './motion/ticker';
import { scrollPageTo } from './motion/smooth-scroll';
import { SCREEN_SIZES } from './flight-screens';
import Roles from './roles';
import WorkLinks from './work-links';
import type { WorkItem } from './selected-work';

const pad = (n: number) => String(n).padStart(2, '0');
const STEP_VH = 0.8; // scrolling per project, in screens

/**
 * The newest projects, flown through: scrolling moves a camera down a corridor and each project swings in from
 * the side, stops square in front of you, then passes. With "reduce motion" on (or no JavaScript) it is a plain
 * stack of the same cards.
 */
export default function ProjectFlight({ items }: { items: WorkItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = items.length;

  useEffect(() => {
    const root = ref.current;
    if (!root || reducedMotion()) return;
    root.classList.add('is-flying');
    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-card]'));
    const count = root.querySelector<HTMLElement>('[data-count]')!;
    const bar = root.querySelector<HTMLElement>('[data-bar]')!;
    const lines = root.querySelector<HTMLElement>('[data-lines]')!;
    let shown = -1;

    const off = onFrame(({ v, vw, vh }) => {
      const r = root.getBoundingClientRect();
      if (r.top > vh || r.bottom < 0) return;
      const p = clamp(-r.top / Math.max(1, r.height - vh)) * (n - 1);
      // linger on each project, hurry between them
      const i = Math.min(n - 1, Math.floor(p));
      const f = clamp((p - i - 0.2) / 0.6);
      const at = i + f * f * f * (f * (f * 6 - 15) + 10);
      const wide = isWide();

      cards.forEach((card, k) => {
        const d = k - at; // 0: in front of you, 1: next, -1: gone by
        const show = d > -0.95 && d < 3.4;
        card.style.visibility = show ? 'visible' : 'hidden';
        card.style.pointerEvents = Math.abs(d) < 0.25 ? 'auto' : 'none';
        if (!show) return;
        const side = k % 2 ? 1 : -1;
        const ahead = Math.max(0, d);
        const gone = Math.max(0, -d);
        const x = side * (ahead * vw * (wide ? 0.62 : 0.5) + gone * vw * 0.5);
        const y = ahead * vh * -0.1 + gone * vh * 0.12;
        const z = -ahead * 1150 + gone * 620;
        const ry = side * (clamp(ahead) * -34 + gone * 40);
        card.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateZ(${(side * clamp(ahead) * 4).toFixed(2)}deg) rotateX(${(-v * 10).toFixed(2)}deg)`;
        card.style.opacity = String(d >= 0 ? clamp(1.25 - ahead * 0.36) : clamp(1 - gone * 1.5));
        card.style.zIndex = String(100 - Math.round(d * 10));
        // the words belong to the project in front
        card.style.setProperty('--words', String(clamp(1 - Math.abs(d) * 3)));
      });

      lines.style.transform = `scale(${1 + (at % 1) * 0.55})`;
      const now = Math.round(at);
      if (now !== shown) count.textContent = pad((shown = now) + 1);
      bar.style.transform = `scaleX(${p / Math.max(1, n - 1)})`;
    });
    return () => {
      off();
      root.classList.remove('is-flying');
    };
  }, [n]);

  // tabbing to a link in a project that is still far away flies there first
  const onFocus = (k: number) => {
    const root = ref.current;
    if (!root?.classList.contains('is-flying') || !root.querySelector(':focus-visible')) return;
    const r = root.getBoundingClientRect();
    scrollPageTo(window.scrollY + r.top + ((r.height - window.innerHeight) * k) / Math.max(1, n - 1));
  };

  return (
    <div ref={ref} className="flight" style={{ '--flight-h': `${(1 + (n - 1) * STEP_VH) * 100}vh` } as React.CSSProperties}>
      <div className="flight-view">
        <div data-lines aria-hidden className="flight-lines">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
        <ol className="flight-cards">
          {items.map((item, k) => (
            <li key={item.key} data-card className="flight-card" onFocus={() => onFocus(k)}>
              <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-paper-2 shadow-2xl shadow-black/40">
                <Image
                  src={item.preview}
                  alt={`${item.name} screenshot`}
                  fill
                  loading="eager"
                  fetchPriority="low"
                  sizes={SCREEN_SIZES}
                  className="object-cover"
                />
              </div>
              <div className="flight-words mt-5 grid gap-x-10 gap-y-3 md:grid-cols-[1.2fr_1fr]">
                <div>
                  <p className="text-sm text-ink/50">
                    {item.kind} · {item.years}
                  </p>
                  {/* long names are set smaller, to stay on two lines */}
                  <h3
                    className={cn(
                      'display mt-2 text-ink',
                      item.name.length > 26 ? 'text-[clamp(1.6rem,3vw,2.75rem)]' : 'text-[clamp(1.9rem,4.4vw,4rem)]'
                    )}
                  >
                    {item.name}
                  </h3>
                </div>
                <div className="text-sm">
                  <p className="text-ink/80">{item.description}</p>
                  <p className="mt-2 text-xs text-ink/45">{item.stack.join(' · ')}</p>
                  <WorkLinks item={item} />
                </div>
                <Roles roles={item.roles} className="md:col-span-2" />
              </div>
            </li>
          ))}
        </ol>
        <div aria-hidden className="flight-hud text-xs tabular-nums text-ink/50">
          <span>
            <span data-count className="text-flame">01</span> / {pad(n)}
          </span>
          <span className="h-px flex-1 bg-paper-line">
            <span data-bar className="block h-full origin-left scale-x-0 bg-flame" />
          </span>
          <span>{copy.work.labels.latest}</span>
        </div>
      </div>
    </div>
  );
}
