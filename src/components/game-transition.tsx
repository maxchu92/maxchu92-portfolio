'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import copy from '@/data/ai-page.json';
import { prefetchAudio, sfx, unlockAudio } from '@/lib/sfx';

/*
 * AI site -> game, transition out: the page gets zapped (glitch, RGB split, lightning across the screen),
 * crashes to a blue "fatal error" screen that counts up, then reboots into the game, whose boot terminal
 * takes over. The crash screen is plain DOM on <body>, so it survives the route change; the game's boot
 * terminal fades it away once it is up (see dismissCrashScreen).
 */

export const TO_GAME = 'to-game';
const ZAP_MS = 650;
const CRASH_MS = 1900;
const CRASH_ID = 'crash-screen';
const C = copy.nav.crash;

/** lightning bolts and white flashes drawn over the page while it glitches */
function zap(ms: number) {
  const cv = document.createElement('canvas');
  cv.className = 'zap-canvas';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = window.innerWidth * dpr;
  cv.height = window.innerHeight * dpr;
  document.body.appendChild(cv);
  const g = cv.getContext('2d')!;
  g.scale(dpr, dpr);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const bolt = (x: number, y: number, ang: number, len: number, width: number, depth: number) => {
    g.beginPath();
    g.moveTo(x, y);
    let cx = x;
    let cy = y;
    const steps = 10 + Math.floor(Math.random() * 8);
    for (let i = 0; i < steps; i++) {
      const a = ang + (Math.random() - 0.5) * 1.3;
      cx += Math.cos(a) * (len / steps);
      cy += Math.sin(a) * (len / steps);
      g.lineTo(cx, cy);
      if (depth < 2 && Math.random() < 0.18) bolt(cx, cy, a + (Math.random() - 0.5) * 1.6, len * 0.4, width * 0.55, depth + 1);
    }
    g.lineWidth = width;
    g.stroke();
  };
  const t0 = performance.now();
  let raf = 0;
  const frame = () => {
    const t = performance.now() - t0;
    g.clearRect(0, 0, W, H);
    if (t > ms) {
      cv.remove();
      return;
    }
    // flash
    if (Math.random() < 0.35) {
      g.fillStyle = `rgba(200, 250, 255, ${0.15 + Math.random() * 0.35})`;
      g.fillRect(0, 0, W, H);
    }
    const n = 2 + Math.floor((t / ms) * 5);
    for (let i = 0; i < n; i++) {
      const fromLeft = Math.random() < 0.5;
      const x = fromLeft ? 0 : W;
      const y = Math.random() * H;
      const ang = (fromLeft ? 0 : Math.PI) + (Math.random() - 0.5) * 0.9;
      g.strokeStyle = Math.random() < 0.5 ? '#8ff8ff' : '#ffffff';
      g.shadowColor = '#5ef6ff';
      g.shadowBlur = 18;
      bolt(x, y, ang, W * (0.5 + Math.random() * 0.6), 2.4, 0);
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

function crashScreen() {
  document.getElementById(CRASH_ID)?.remove();
  const el = document.createElement('div');
  el.id = CRASH_ID;
  el.setAttribute('role', 'alert');
  el.innerHTML = `
    <div class="crash-inner">
      <p class="crash-face" aria-hidden="true">${C.face}</p>
      <p class="crash-title">${C.title}</p>
      <p class="crash-body">${C.body}</p>
      <p class="crash-progress"></p>
      <div class="crash-foot">
        <div class="crash-qr" aria-hidden="true">${Array.from({ length: 49 }, (_, i) => `<i style="opacity:${[0, 6, 42, 48, 8, 12, 36, 40].includes(i) || Math.random() < 0.5 ? 1 : 0}"></i>`).join('')}</div>
        <div><p>${C.hint}</p><p class="crash-code">${C.code}</p></div>
      </div>
    </div>`;
  document.body.appendChild(el);
  const prog = el.querySelector('.crash-progress') as HTMLElement;
  const t0 = performance.now();
  const tick = () => {
    if (!el.isConnected) return;
    const k = Math.min(1, (performance.now() - t0) / (CRASH_MS * 0.9));
    prog.textContent = C.progress.replace('{n}', String(Math.floor(k * 100)));
    if (k < 1) requestAnimationFrame(tick);
  };
  tick();
}

/** called by the game's boot terminal once it is on screen */
export function dismissCrashScreen() {
  const el = document.getElementById(CRASH_ID);
  if (!el) return;
  el.classList.add('crash-off');
  window.setTimeout(() => el.remove(), 380);
}

export function GameLink({
  className,
  title,
  children,
  onNavigate,
}: {
  className?: string;
  title?: string;
  children: React.ReactNode;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  return (
    <Link
      href="/game"
      prefetch
      title={title}
      className={className}
      onPointerEnter={() => prefetchAudio()}
      onFocus={() => prefetchAudio()}
      onTouchStart={() => prefetchAudio()}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate?.();
        const html = document.documentElement;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || html.classList.contains(TO_GAME)) {
          router.push('/game');
          return;
        }
        html.classList.add(TO_GAME);
        unlockAudio();
        sfx.crash(); // the glitch runs through the zap and the blue screen
        zap(ZAP_MS);
        window.setTimeout(crashScreen, ZAP_MS - 40);
        window.setTimeout(() => router.push('/game'), ZAP_MS + CRASH_MS);
      }}
    >
      {children}
    </Link>
  );
}
