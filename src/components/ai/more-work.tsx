'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import copy from '@/data/ai-page.json';
import { fill } from './rich-text';
import { jumpPageTo } from './motion/smooth-scroll';

const labels = copy.work.labels;

/** Older projects, folded away behind a button so you can carry on to the next section. */
export default function MoreWork({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // where the button was on screen when pressed
  const from = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (from.current === null || !button.current) return;
    // opening: the list unfolds where the button was. Closing: keep the button under the pointer.
    if (open) list.current?.focus({ preventScroll: true });
    else jumpPageTo(window.scrollY + button.current.getBoundingClientRect().top - from.current);
    from.current = null;
  }, [open]);

  return (
    <div className="more-work">
      <div ref={list} id="more-work" tabIndex={-1} hidden={!open} className="mb-10 outline-none">
        {children}
      </div>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="more-work"
        onClick={(e) => {
          from.current = e.currentTarget.getBoundingClientRect().top;
          setOpen(!open);
        }}
        className="group flex w-full items-center justify-between gap-6 border-y border-paper-line py-8 text-left transition-colors hover:border-flame md:py-10"
      >
        <span className="display text-[clamp(2.2rem,5vw,4.75rem)] transition-transform duration-500 group-hover:translate-x-3">
          {open ? labels.less : labels.more}
        </span>
        <span className="flex shrink-0 items-center gap-4 text-sm text-ink/60">
          <span className="hidden md:inline">{fill(labels.moreCount, { count })}</span>
          <span
            aria-hidden
            className="relative grid h-12 w-12 place-items-center rounded-full bg-flame text-[#0d0d0c] transition-transform duration-500 group-hover:rotate-90"
          >
            <span className="absolute h-0.5 w-4 bg-current" />
            {!open && <span className="absolute h-4 w-0.5 bg-current" />}
          </span>
        </span>
      </button>
    </div>
  );
}
