'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import copy from '@/data/ai-page.json';

const t = copy.nav.theme;
const OPTIONS = [
  { value: 'system', label: t.system, Icon: Monitor },
  { value: 'light', label: t.light, Icon: Sun },
  { value: 'dark', label: t.dark, Icon: Moon },
] as const;

/**
 * Compact theme menu for the AI site: one icon button that opens System / Light / Dark.
 * Shares next-themes with the classic site, so the choice carries over.
 */
export default function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // nothing theme-specific until mounted, so server and client markup match
  const current = mounted ? (theme ?? 'system') : null;
  const CurrentIcon = OPTIONS.find((o) => o.value === current)?.Icon;

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t.label}
        title={t.label}
        className="grid h-8 w-8 place-items-center rounded-full opacity-70 transition hover:opacity-100"
      >
        {CurrentIcon ? <CurrentIcon className="h-4 w-4" /> : <span className="h-4 w-4" />}
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-full mt-2 min-w-36 rounded-xl border border-ink-line bg-ink p-1 text-sm text-paper shadow-xl shadow-black/30"
        >
          {OPTIONS.map(({ value, label, Icon }) => (
            <li key={value}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={current === value}
                onClick={() => {
                  setTheme(value);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-paper/10"
              >
                <Icon className="h-4 w-4 opacity-70" />
                <span className="flex-1">{label}</span>
                {current === value && <Check className="h-3.5 w-3.5" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
