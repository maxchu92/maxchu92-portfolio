/** One burst of paper confetti over `host` (positioned), from a point given as 0..1 of its size. */
export function confetti(host: HTMLElement, at: { x: number; y: number }) {
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  const W = host.clientWidth;
  const H = host.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  cv.width = W * dpr;
  cv.height = H * dpr;
  host.appendChild(cv);
  const g = cv.getContext('2d');
  if (!g) return () => cv.remove();
  const colours = ['#f2601c', '#ff8a4c', '#ffd27a', '#e9e6df', '#c9a24a'];
  const bits = Array.from({ length: W < 768 ? 90 : 190 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const s = 380 + Math.random() * 900;
    return {
      x: at.x * W, y: at.y * H, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      w: 5 + Math.random() * 7, h: 8 + Math.random() * 10,
      r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 9, f: Math.random() * 6.3, vf: 5 + Math.random() * 9,
      c: colours[i % colours.length],
    };
  });
  let raf = 0;
  let last = performance.now();
  const t0 = last;
  const LIFE = 3600;
  const frame = (t: number) => {
    const dt = Math.min(0.04, (t - last) / 1000);
    last = t;
    const age = t - t0;
    if (age > LIFE) return cv.remove();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, (LIFE - age) / 900);
    for (const b of bits) {
      const drag = Math.exp(-2.1 * dt);
      b.vx *= drag;
      b.vy = b.vy * drag + 620 * dt;
      b.x += (b.vx + Math.sin(b.f) * 40) * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      b.f += b.vf * dt;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.scale(1, Math.cos(b.f)); // tumbling
      g.fillStyle = b.c;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.restore();
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    cv.remove();
  };
}
