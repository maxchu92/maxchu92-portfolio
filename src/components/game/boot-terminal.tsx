'use client';

/*
 * The loading screen for /game: a cyberpunk boot terminal that types out its log while the town loads.
 * The "loading assets" line waits for the 3D scene; when everything is OK the terminal glitches off like a
 * CRT and the drop from the sky begins.
 */
import { useEffect, useState } from 'react';
import { Chakra_Petch, Share_Tech_Mono } from 'next/font/google';
import { dismissCrashScreen } from '@/components/game-transition';
import { audioRunning, prefetchAudio, sfx, unlockAudio } from '@/lib/sfx';
import copy from '@/data/game-page.json';
import { boot } from './boot';

const chakra = Chakra_Petch({ subsets: ['latin'], weight: ['600', '700'], display: 'swap' });
const mono = Share_Tech_Mono({ subsets: ['latin'], weight: ['400'], display: 'swap' });

const B = copy.boot;
const DOTS = 40;
const LINE_MS = 260;
const MIN_MS = 1900;

export default function BootTerminal() {
  const [shown, setShown] = useState(0); // lines typed so far
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<'log' | 'done' | 'off' | 'gone'>('log');
  // opened straight from a link, the browser won't allow sound until the visitor presses something, so
  // the terminal asks for a key first (coming from the AI site, that click has already allowed it)
  const [started, setStarted] = useState<boolean | null>(null);

  useEffect(() => {
    boot.ready = false; // the scene says when it's up (Canvas onCreated), which is always after this
    boot.hold = true;
    unlockAudio();
    const t = window.setTimeout(() => setStarted(audioRunning() || window.matchMedia('(prefers-reduced-motion: reduce)').matches), 180);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (started !== false) return;
    const go = () => {
      unlockAudio();
      setStarted(true);
    };
    window.addEventListener('keydown', go, { once: true });
    window.addEventListener('pointerdown', go, { once: true });
    return () => {
      window.removeEventListener('keydown', go);
      window.removeEventListener('pointerdown', go);
    };
  }, [started]);

  useEffect(() => {
    prefetchAudio();
    // coming from the AI site: the blue crash screen gives way to this terminal
    const t = window.setTimeout(dismissCrashScreen, 250);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    boot.hold = true;
    if (!started) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    let line = 0;
    const id = window.setInterval(
      () => {
        const isReady = boot.ready;
        setReady(isReady);
        // type the next line, but the assets line only finishes once the scene is ready
        const waitIdx = B.lines.findIndex(([, s]) => s === 'WAIT');
        if (line < B.lines.length && (line !== waitIdx + 1 || isReady)) {
          line = reduced ? B.lines.length : line + 1;
          setShown(line);
          sfx.tick();
        }
        if (line >= B.lines.length && isReady && performance.now() - t0 > (reduced ? 0 : MIN_MS)) {
          window.clearInterval(id);
          setPhase('done');
          window.setTimeout(() => {
            setPhase('off');
            sfx.boot();
          }, reduced ? 0 : 450);
          window.setTimeout(
            () => {
              boot.hold = false;
              setPhase('gone');
            },
            reduced ? 0 : 450 + 420
          );
        }
      },
      reduced ? 60 : LINE_MS
    );
    return () => {
      window.clearInterval(id);
      boot.hold = false;
    };
  }, [started]);

  if (phase === 'gone') return null;
  const pct = Math.round((shown / B.lines.length) * (ready ? 100 : 82));
  const bars = 28;
  const filled = Math.round((pct / 100) * bars);

  return (
    <div className={`boot-term fixed inset-0 z-[100] flex items-center justify-center bg-[#03080c] p-6 text-[#9ff7ff] ${phase === 'off' ? 'boot-off' : ''}`} role="status" aria-live="polite" aria-label={B.go}>
      <div className={`${mono.className} relative w-full max-w-xl`}>
        <div className="flex items-end justify-between gap-4 border-b border-[#5ef6ff]/40 pb-3">
          <div>
            <p className={`${chakra.className} boot-glitch text-4xl font-bold tracking-wider text-[#5ef6ff] md:text-5xl`} data-text={B.title}>
              {B.title}
            </p>
            <p className="mt-1 text-xs tracking-[0.3em] text-[#ff5a54]">{B.sub}</p>
          </div>
          <p className="text-right text-[0.65rem] leading-tight text-[#5ef6ff]/60">
            SYS 9.2.0
            <br />
            NODE KL-07
          </p>
        </div>

        <ul className="mt-4 space-y-1 text-[0.8rem] md:text-sm">
          {B.lines.slice(0, Math.min(B.lines.length, shown + 1)).map(([label, status], i) => {
            const typing = i === shown;
            const waiting = status === 'WAIT' && !ready;
            const st = typing || waiting ? '' : status === 'WAIT' ? 'OK' : status;
            return (
              <li key={label} className="flex gap-2 whitespace-nowrap">
                <span className="text-[#ff5a54]">&gt;</span>
                <span className={typing ? 'boot-type overflow-hidden' : 'overflow-hidden'}>{label}</span>
                <span className="min-w-0 flex-1 overflow-hidden text-[#5ef6ff]/30">{'.'.repeat(DOTS)}</span>
                <span className={st ? 'text-[#7dff6a]' : 'text-[#f3e600]'}>{st ? `[${st}]` : typing ? '' : <span className="boot-blink">[··]</span>}</span>
              </li>
            );
          })}
        </ul>

        {started === false && (
          <button type="button" className="boot-blink mt-5 block w-full border border-[#5ef6ff]/50 bg-[#5ef6ff]/10 px-4 py-3 text-left text-sm uppercase tracking-[0.2em] text-[#5ef6ff]">
            <span className="text-[#ff5a54]">&gt;</span> {B.press}
            <span className="mt-1 block text-[0.65rem] tracking-[0.3em] text-[#5ef6ff]/50">{B.pressSub}</span>
          </button>
        )}

        <div className="mt-5 flex items-center gap-3 text-xs">
          <span className="text-[#5ef6ff]/70">SYNC</span>
          <span className="tracking-[-0.05em] text-[#5ef6ff]">
            {'█'.repeat(filled)}
            <span className="text-[#5ef6ff]/20">{'█'.repeat(bars - filled)}</span>
          </span>
          <span className="tabular-nums text-[#f3e600]">{String(pct).padStart(3, '0')}%</span>
        </div>

        <p className={`mt-4 h-5 text-sm ${phase === 'log' ? 'opacity-0' : 'boot-go'} text-[#f3e600]`}>
          {B.done} <span className="text-[#ff5a54]">{`// ${B.go}`}</span>
          <span className="boot-blink">_</span>
        </p>
      </div>
    </div>
  );
}
