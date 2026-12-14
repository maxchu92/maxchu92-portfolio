'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { openSheet, SHEET_MS } from '@/components/blueprint-transition';

const FLAG = 'ai-transition';
const GROW_MS = 1300;

/* Three stacked rings: a crisp edge, a mid bloom and a wide soft glow. */
function EdgeGlow({
  on,
  veil = false,
  duration,
}: {
  on: boolean;
  veil?: boolean;
  duration: number;
}) {
  const style = (ring: number) =>
    ({
      '--ring': on ? `${ring}px` : '0px',
      '--glow-dur': `${duration}ms`,
      opacity: on ? 1 : 0,
    }) as React.CSSProperties;

  return createPortal(
    <div className="edge-glow" aria-hidden>
      <div className="edge-glow__veil" style={{ opacity: veil ? 1 : 0, pointerEvents: veil ? 'auto' : 'none' }} />
      {/* blur sits on a wrapper so it softens the ring after the edge mask is applied */}
      <div className="edge-glow__blur edge-glow__blur--soft">
        <div className="edge-glow__ring" style={style(70)} />
      </div>
      <div className="edge-glow__blur edge-glow__blur--mid">
        <div className="edge-glow__ring" style={style(18)} />
      </div>
      <div className="edge-glow__ring" style={style(4)} />
    </div>,
    document.body
  );
}

/** Classic site: the button that wraps the screen in a rainbow glow, then opens /ai. */
export function AiifyButton({ className }: { className?: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<'idle' | 'mount' | 'glow' | 'veil'>('idle');

  useEffect(() => {
    router.prefetch('/ai');
  }, [router]);

  useEffect(() => {
    if (phase === 'mount') {
      // let the rings mount at 0px, then grow them on the next frame
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setPhase('glow')));
      return () => cancelAnimationFrame(id);
    }
    if (phase === 'glow') {
      const id = setTimeout(() => setPhase('veil'), GROW_MS);
      return () => clearTimeout(id);
    }
    if (phase === 'veil') {
      // the glow has wrapped the screen: lay the drafting sheet under it, then move to /ai,
      // where the sheet drafts the AI page and fades it in (BlueprintArrival)
      openSheet('ai', '/ai');
      const id = setTimeout(() => {
        try {
          sessionStorage.setItem(FLAG, '1');
        } catch {}
        router.push('/ai');
      }, SHEET_MS);
      return () => clearTimeout(id);
    }
  }, [phase, router]);

  const start = () => {
    if (phase !== 'idle') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      router.push('/ai');
      return;
    }
    setPhase('mount');
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        className={cn(
          'ai-ify-btn group relative rounded-full p-[1.5px] shadow-2xl transition-transform hover:scale-105 active:scale-100',
          className
        )}
      >
        {/* soft halo behind the pill */}
        <span aria-hidden className="ai-ify-btn absolute inset-0 -z-10 rounded-full opacity-60 blur-lg transition-opacity group-hover:opacity-90" />
        <span className="flex items-center gap-2 whitespace-nowrap rounded-full bg-background px-5 py-2.5 text-sm font-medium md:px-6 md:py-3 md:text-base">
          <span aria-hidden className="ai-ify-text">✦</span>
          <span className="ai-ify-text">AI-ified this portfolio</span>
        </span>
      </button>
      {phase !== 'idle' && <EdgeGlow on={phase !== 'mount'} duration={GROW_MS} />}
    </>
  );
}

/** AI site: after the button's glow (transition out), let it recede while the page drafts itself in. */
export function AiArrivalGlow() {
  const [phase, setPhase] = useState<'none' | 'full' | 'out'>('none');

  useEffect(() => {
    try {
      if (sessionStorage.getItem(FLAG) === '1') {
        sessionStorage.removeItem(FLAG);
        setPhase('full');
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (phase === 'full') {
      const id = setTimeout(() => setPhase('out'), 250);
      return () => clearTimeout(id);
    }
    if (phase === 'out') {
      const id = setTimeout(() => setPhase('none'), 1400);
      return () => clearTimeout(id);
    }
  }, [phase]);

  if (phase === 'none') return null;
  return <EdgeGlow on={phase === 'full'} duration={GROW_MS} />;
}
