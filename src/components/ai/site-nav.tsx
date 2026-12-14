'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import copy from '@/data/ai-page.json';
import { BackToClassicLink } from '@/components/blueprint-transition';
import ThemeToggle from './theme-toggle';

const nav = copy.nav;
const LINKS = nav.links;

export default function SiteNav() {
  const [past, setPast] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setPast(window.scrollY > window.innerHeight * 2.1);
      setScrolled(window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      {open && (
        <div className="tone-dark fixed inset-0 z-40 flex flex-col justify-end bg-ink px-4 pb-10 lg:hidden">
          <ul id="mobile-menu" className="flex flex-col gap-2 text-5xl tracking-tight text-paper">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setOpen(false)}>
                  {l.label}
                </a>
              </li>
            ))}
            <li className="mt-6 text-xl text-paper/60">
              <BackToClassicLink className="font-script text-3xl" onNavigate={() => setOpen(false)} />
            </li>
          </ul>
        </div>
      )}
    <header
      className={cn(
        'tone-dark fixed inset-x-0 top-0 z-50 text-paper transition-[background-color,border-color,backdrop-filter] duration-300',
        scrolled
          ? 'border-b border-ink-line bg-ink/85 backdrop-blur-md'
          : 'border-b border-transparent'
      )}
    >
      <nav className="flex items-center justify-between px-4 py-5 text-sm lg:grid lg:grid-cols-[1fr_auto_1fr] md:px-8">
        <a href="#top" className="flex items-center gap-2" aria-label={nav.homeLabel}>
          <span className="grid h-7 w-7 place-items-center rounded-full border border-current text-[0.65rem] font-semibold tracking-tight">
            {nav.initials}
          </span>
          <span
            className={cn(
              'flex flex-col leading-tight transition-opacity',
              past ? 'opacity-0 lg:opacity-100' : 'opacity-100'
            )}
          >
            <span>{nav.name}</span>
            <span className="text-[0.7rem] opacity-60">{nav.edition}</span>
          </span>
        </a>

        <ul className="hidden gap-7 lg:flex xl:gap-9">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="hover:opacity-60">
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3 lg:justify-self-end lg:gap-4">
          <BackToClassicLink
            className="hidden whitespace-nowrap font-script text-lg leading-none opacity-80 hover:opacity-100 lg:inline"
            title={nav.classicSiteTitle}
          />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="inline-flex lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
          >
            {open ? nav.close : nav.menu}
          </button>
        </div>
      </nav>
    </header>
    </>
  );
}
