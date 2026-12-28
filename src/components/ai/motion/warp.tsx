'use client';

import { useEffect, useRef } from 'react';
import { clamp, onFrame } from './ticker';

/** A picture frame that bends with scroll speed while the picture inside drifts slower than the page. */
export default function Warp({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const inner = el.firstElementChild as HTMLElement;
    const io = new IntersectionObserver(([e]) => (near.current = e.isIntersecting), { rootMargin: '10% 0px' });
    io.observe(el);
    const off = onFrame(({ v, vh }) => {
      if (!near.current) return;
      const r = el.getBoundingClientRect();
      const k = clamp((r.top + r.height / 2) / vh, -0.2, 1.2) - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-v * 16).toFixed(2)}deg) skewY(${(v * 5).toFixed(2)}deg) scale(${(1 - Math.abs(v) * 0.06).toFixed(3)})`;
      inner.style.transform = `translate3d(0,${(k * -9).toFixed(2)}%,0) scale(1.14)`;
    });
    return () => {
      off();
      io.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      <div className="absolute inset-0">{children}</div>
    </div>
  );
}
