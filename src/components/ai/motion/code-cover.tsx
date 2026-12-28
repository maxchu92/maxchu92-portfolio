'use client';

import { useEffect, useRef } from 'react';
import { clamp } from './ticker';

export type CodeCoverHandle = { draw: (progress: number) => void };

const CELL = 46;
const LINE = 19;

/** a screenful of made-up source, written around the project's own name and tools */
function source(name: string, stack: string[], rows: number) {
  const id = name.replace(/\W/g, '');
  const block = [
    `import { ${id} } from './${id.toLowerCase()}'`,
    ...stack.map((s) => `import ${s.replace(/\W/g, '')} from '${s.toLowerCase().replace(/\s+/g, '-')}'`),
    '',
    `// prompt: "make ${name} feel native"`,
    `export async function build(idea: Idea) {`,
    `  const plan = await claude.think(idea)`,
    `  const app = new ${id}({ plan, polish: true })`,
    `  for (const step of plan.steps) {`,
    `    const draft = await claude.write(step)`,
    `    if (!review(draft)) continue`,
    `    app.apply(draft)`,
    `  }`,
    `  await app.test({ until: 'green' })`,
    `  return app.ship()`,
    `}`,
    '',
  ];
  return Array.from({ length: rows }, (_, i) => block[i % block.length]);
}

/** Source code that covers a picture and breaks away tile by tile as `draw(0..1)` advances. */
export default function CodeCover({
  name,
  stack,
  handle,
}: {
  name: string;
  stack: string[];
  handle: (h: CodeCoverHandle | null) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    const page = document.createElement('canvas');
    const pg = page.getContext('2d')!;
    let W = 0;
    let H = 0;
    let last = -1;
    let order: number[] = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const write = () => {
      W = cv.clientWidth;
      H = cv.clientHeight;
      if (!W || !H) return;
      for (const c of [cv, page]) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
      pg.setTransform(dpr, 0, 0, dpr, 0, 0);
      pg.fillStyle = '#0f1012';
      pg.fillRect(0, 0, W, H);
      pg.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      source(name, stack, Math.ceil(H / LINE)).forEach((line, i) => {
        const y = 22 + i * LINE;
        pg.fillStyle = '#4b4d52';
        pg.fillText(String(i + 1).padStart(3), 10, y);
        let x = 46;
        for (const word of line.split(/(\s+|[(){}'",.:])/)) {
          pg.fillStyle = /^(import|from|export|async|function|const|await|for|of|if|return|new|continue)$/.test(word)
            ? '#ff8a4c'
            : line.trim().startsWith('//')
              ? '#6f7278'
              : /^[A-Z]/.test(word)
                ? '#8fd3ff'
                : '#cfccc4';
          pg.fillText(word, x, y);
          x += pg.measureText(word).width;
        }
      });
      const n = Math.ceil(W / CELL) * Math.ceil(H / CELL);
      // from the top left, loosely
      order = Array.from({ length: n }, (_, i) => {
        const cx = (i % Math.ceil(W / CELL)) / Math.ceil(W / CELL);
        const cy = Math.floor(i / Math.ceil(W / CELL)) / Math.ceil(H / CELL);
        return clamp((cx + cy) * 0.3 + Math.random() * 0.4);
      });
      last = -1;
    };

    const draw = (p: number) => {
      if (!W) write();
      if (!W || Math.abs(p - last) < 0.0005) return;
      last = p;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      if (p >= 1) return;
      const cols = Math.ceil(W / CELL);
      const s = CELL * dpr;
      order.forEach((o, i) => {
        const k = clamp((p - o * 0.72) / 0.28);
        if (k >= 1) return;
        const x = (i % cols) * s;
        const y = Math.floor(i / cols) * s;
        const size = s * (1 - k * k);
        const off = (s - size) / 2;
        g.globalAlpha = 1 - k * 0.6;
        g.drawImage(page, x, y, s, s, x + off, y + off - k * s * 0.5, size, size);
        if (k > 0) {
          g.globalAlpha = Math.sin(k * Math.PI) * 0.85;
          g.fillStyle = '#f2601c';
          g.fillRect(x + off, y + off - k * s * 0.5, size, size);
        }
      });
      g.globalAlpha = 1;
    };

    const ro = new ResizeObserver(() => {
      const p = Math.max(0, last);
      write();
      draw(p);
    });
    ro.observe(cv);
    handle({ draw });
    return () => {
      ro.disconnect();
      handle(null);
    };
  }, [name, stack, handle]);

  return <canvas ref={ref} aria-hidden className="code-cover pointer-events-none absolute inset-0 h-full w-full" />;
}
