'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { INTRO_END } from './motion/hero-timeline';
import copy from '@/data/ai-page.json';

/**
 * "Get in touch" pinned to the bottom-right of the screen. It shows up when the hero copy
 * fades in (the same point the hero used to show its own button) and stays while you scroll,
 * stepping aside once the contact footer is on screen.
 */
export default function FloatingContact() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      const hero = document.getElementById('top');
      const contact = document.getElementById('contact');
      let pastIntro = true;
      if (hero && !reduced) {
        const total = Math.max(1, hero.offsetHeight - window.innerHeight);
        pastIntro = -hero.getBoundingClientRect().top / total > 0.92 * INTRO_END;
      }
      const atContact = contact ? contact.getBoundingClientRect().top < window.innerHeight * 0.8 : false;
      setVisible(pastIntro && !atContact);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <a
      href="#contact"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={cn(
        'tone-dark ai-float group fixed bottom-6 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-paper px-5 py-3 text-sm text-ink shadow-lg shadow-black/20 transition-[opacity,transform,background-color] duration-500 hover:bg-flame md:bottom-8 md:right-8',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      )}
    >
      {copy.hero.cta}
      <span className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>
    </a>
  );
}
