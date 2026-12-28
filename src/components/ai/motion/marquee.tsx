'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { onFrame } from './ticker';

/** Two bands of giant text sliding opposite ways. They speed up, lean and turn around with your scrolling. */
export default function Marquee({ lines, className }: { lines: string[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-row]'));
    const x = rows.map(() => 0);
    let way = 1;
    return onFrame(({ v, vh, dt }) => {
      const r = el.getBoundingClientRect();
      if (r.top > vh || r.bottom < 0) return;
      if (Math.abs(v) > 0.02) way = Math.sign(v);
      rows.forEach((row, i) => {
        const half = row.scrollWidth / 2;
        x[i] = (x[i] + (way * 0.05 + v * 1.6) * dt + half) % half;
        const shift = i % 2 ? x[i] - half : -x[i];
        row.style.transform = `translate3d(${shift}px,0,0) skewX(${(i % 2 ? 1 : -1) * v * 16}deg)`;
      });
    });
  }, []);

  return (
    <div ref={ref} aria-hidden className={cn('overflow-hidden', className)}>
      {lines.map((line, i) => (
        <div key={line} data-row className="display flex w-max whitespace-nowrap text-[clamp(4rem,13vw,13rem)] will-change-transform">
          {[0, 1].map((half) => (
            <span key={half} className={cn('flex shrink-0', i % 2 && 'marquee-outline')}>
              {[0, 1, 2].map((k) => (
                <span key={k} className="pr-[0.35em]">
                  {line}
                  <span className="pl-[0.35em] text-flame">✦</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
