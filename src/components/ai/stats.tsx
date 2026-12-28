'use client';

import { useEffect, useState } from 'react';
import { useInView } from 'react-intersection-observer';
import RopeList from './rope-list';
import copy from '@/data/ai-page.json';
import { fill } from './rich-text';

function Counter({ to, suffix = '' }: { to: number; suffix?: string }) {
  const { ref, inView } = useInView({ triggerOnce: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setN(to);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1400);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to]);
  return (
    <span ref={ref} className="tabular-nums">
      {n}
      {suffix && <span className="text-flame">{suffix}</span>}
    </span>
  );
}

export default function Stats({
  years,
  since,
  projects,
  awards,
  languages,
}: {
  years: number;
  since: number;
  projects: number;
  awards: number;
  languages: string[];
}) {
  const values: Record<string, number> = { years, projects, awards, languages: languages.length };
  const vars = { since, languages: languages.join(', ') };
  const stats = copy.stats.items.map((s) => ({
    value: values[s.metric] ?? 0,
    suffix: 'suffix' in s ? s.suffix : undefined,
    label: s.label,
    note: fill(s.note, vars),
  }));

  return (
    <section className="tone-light overflow-x-clip bg-paper px-4 pb-28 text-ink md:px-8 md:pb-40">
      <div className="grid grid-cols-2 border-t border-paper-line md:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="border-b border-paper-line py-8 pr-4 md:border-b-0 md:border-r md:px-6 md:py-12 md:first:pl-0 md:last:border-r-0"
          >
            <p className="display text-[clamp(3.5rem,8vw,7rem)]">
              <Counter to={s.value} suffix={s.suffix} />
            </p>
            <p className="mt-4 text-sm">{s.label}</p>
            <p className="text-xs text-ink/50">{s.note}</p>
          </div>
        ))}
      </div>

      <RopeList />
    </section>
  );
}
