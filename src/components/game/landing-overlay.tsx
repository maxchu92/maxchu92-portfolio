'use client';

/*
 * Over the view during the superhero landing: a white-cyan flash at the impact, then lightning crackling up
 * from the bottom of the screen and round its edges (electricity round your body), fading out.
 */
import { useEffect, useRef } from 'react';
import { game } from './state';

const ZAP_S = 2.6;

export default function LandingOverlay() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    let lastDraw = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = window.innerWidth * dpr;
      c.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const bolt = (x0: number, y0: number, x1: number, y1: number, w: number, col: string, depth = 0) => {
      const pts: [number, number][] = [[x0, y0]];
      const n = 10;
      const len = Math.hypot(x1 - x0, y1 - y0);
      const nx = -(y1 - y0) / len;
      const ny = (x1 - x0) / len;
      for (let i = 1; i < n; i++) {
        const f = i / n;
        const j = (Math.random() - 0.5) * len * 0.22 * Math.sin(f * Math.PI);
        pts.push([x0 + (x1 - x0) * f + nx * j, y0 + (y1 - y0) * f + ny * j]);
      }
      pts.push([x1, y1]);
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      // a fork off the side now and then
      if (depth < 1 && Math.random() < 0.6) {
        const [bx, by] = pts[3 + Math.floor(Math.random() * 5)];
        const a = Math.atan2(y1 - y0, x1 - x0) + (Math.random() - 0.5) * 1.6;
        const l = len * (0.2 + Math.random() * 0.3);
        bolt(bx, by, bx + Math.cos(a) * l, by + Math.sin(a) * l, w * 0.6, col, depth + 1);
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const t = game.land.t;
      const W = window.innerWidth;
      const H = window.innerHeight;
      if (flash.current) flash.current.style.opacity = t >= 0 && t < 0.45 ? String((1 - t / 0.45) ** 2 * 0.85) : '0';
      if (t < 0 || t > ZAP_S) {
        if (lastDraw) {
          ctx.clearRect(0, 0, W, H);
          lastDraw = 0;
        }
        return;
      }
      if (now - lastDraw < 50) return; // lightning flickers, it doesn't glide
      lastDraw = now;
      ctx.clearRect(0, 0, W, H);
      const zap = 1 - Math.max(0, (t - ZAP_S * 0.45) / (ZAP_S * 0.55));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#5ef6ff';
      ctx.shadowBlur = 18;
      ctx.globalCompositeOperation = 'lighter';
      const count = Math.round(2 + zap * 6);
      for (let i = 0; i < count; i++) {
        if (Math.random() > 0.35 + zap * 0.65) continue;
        const col = Math.random() < 0.25 ? 'rgba(200,170,255,0.9)' : Math.random() < 0.5 ? 'rgba(255,255,255,0.95)' : 'rgba(110,248,255,0.95)';
        const side = Math.random();
        if (side < 0.5) {
          // up from the bottom edge (your body below the view)
          const x = W * (0.15 + Math.random() * 0.7);
          bolt(x, H + 10, x + (Math.random() - 0.5) * W * 0.3, H * (0.55 + Math.random() * 0.3), 2.4 * zap + 1, col);
        } else {
          // along the left or right edge
          const left = side < 0.75;
          const x = left ? -10 : W + 10;
          const y = H * (0.45 + Math.random() * 0.55);
          bolt(x, y, x + (left ? 1 : -1) * W * (0.08 + Math.random() * 0.18), y - H * (0.05 + Math.random() * 0.25), 2 * zap + 1, col);
        }
      }
      // a cyan glow round the edges of the view
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      const g = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(94,246,255,0)');
      g.addColorStop(1, `rgba(94,246,255,${0.22 * zap * (0.7 + Math.random() * 0.3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);
  return (
    <>
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <div ref={flash} aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_70%,#ffffff,#a8fbff_40%,rgba(94,246,255,0.4))] opacity-0" />
    </>
  );
}
