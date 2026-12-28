'use client';

import Image from 'next/image';
import { useImperativeHandle, useRef } from 'react';
import { clamp, easeOut } from './motion/ticker';

const SLATS = 9;
/** how much the slats wait for each other: 0 all at once, near 1 one by one */
const STAGGER = 0.6;

export type AwardPhotoHandle = {
  /** `turned`: 0 edge-on (what is behind shows through) to 1 the whole photo; `v`: scroll speed, -1 to 1 */
  draw: (turned: number, v: number) => void;
};

/**
 * An award's photo as a card you can tilt with the pointer, with a foil shine. It turns into view in slats, like the
 * board in a stadium, as far as `draw` says.
 */
export default function AwardPhoto({ src, alt, handle }: { src: string; alt: string; handle: React.Ref<AwardPhotoHandle> }) {
  const card = useRef<HTMLDivElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const slats = useRef<(HTMLDivElement | null)[]>([]);
  const sizes = '(min-width: 768px) 46vw, 90vw';

  useImperativeHandle(handle, () => ({
    draw(turned, v) {
      const turning = turned > 0 && turned < 1;
      if (whole.current) whole.current.style.visibility = turned >= 1 ? '' : 'hidden';
      card.current?.classList.toggle('is-turning', turned < 1);
      card.current?.style.setProperty('--lean', `${(v * -14).toFixed(2)}deg`);
      slats.current.forEach((el, i) => {
        if (!el) return;
        el.style.visibility = turning ? 'visible' : 'hidden';
        if (!turning) return;
        const q = easeOut(clamp((turned - (i / (SLATS - 1)) * STAGGER) / (1 - STAGGER)));
        el.style.transform = `perspective(700px) rotateY(${((1 - q) * -92).toFixed(2)}deg)`;
        el.style.filter = q < 1 ? `brightness(${(1 + (1 - q) * 1.2).toFixed(2)})` : '';
      });
    },
  }));

  const onMove = (e: React.PointerEvent) => {
    const el = card.current;
    if (!el || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${(0.5 - y) * 16}deg`);
    el.style.setProperty('--ry', `${(x - 0.5) * 22}deg`);
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
    el.style.setProperty('--foil', '1');
  };
  const onLeave = () => ['--rx', '--ry', '--foil'].forEach((p) => card.current?.style.removeProperty(p));

  return (
    <div className="award-photo" onPointerMove={onMove} onPointerLeave={onLeave}>
      <div ref={card} className="award-card">
        <div ref={whole} className="absolute inset-0">
          <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
        </div>
        {Array.from({ length: SLATS }, (_, i) => (
          <div
            key={i}
            ref={(el) => {
              slats.current[i] = el;
            }}
            aria-hidden
            className="award-slat"
            style={{
              clipPath: `inset(0 ${100 - ((i + 1) * 100) / SLATS - 0.05}% 0 ${(i * 100) / SLATS}%)`,
              transformOrigin: `${((i + 0.5) * 100) / SLATS}% 50%`,
            }}
          >
            <Image src={src} alt="" fill sizes={sizes} className="object-cover" />
          </div>
        ))}
        <div aria-hidden className="award-foil" />
      </div>
    </div>
  );
}
