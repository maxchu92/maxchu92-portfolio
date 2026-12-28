import copy from '@/data/ai-page.json';
import { M_BOX, M_DEPTH, M_OUTLINE } from './motion/hero-timeline';
import { project, turn, type V3 } from './motion/m-geometry';
import { clamp, smooth } from './motion/ticker';

/*
 * The M as someone would draw it on paper: guide lines first, then every edge with two loose pencil strokes, a wrong
 * first try crossed out, measurements and notes. `t` (0..1) is how much has been drawn.
 */

const N = M_OUTLINE.length;
const H = M_DEPTH / 2;
const at = (x: number, y: number, z = -H): V3 => [x - 50, 50 - y, z];

type Edge = { a: V3; b: V3; w: number };
const EDGES: Edge[] = [
  ...M_OUTLINE.map((p, i): Edge => ({ a: at(...p), b: at(...M_OUTLINE[(i + 1) % N]), w: 1 })),
  ...M_OUTLINE.map((p): Edge => ({ a: at(...p), b: at(...p, H), w: 0.62 })),
  ...M_OUTLINE.map((p, i): Edge => ({ a: at(...p, H), b: at(...M_OUTLINE[(i + 1) % N], H), w: 0.42 })),
];
const GUIDES: [V3, V3][] = [
  [at(-22, 0), at(122, 0)], [at(-22, 100), at(122, 100)],
  [at(0, -18), at(0, 118)], [at(100, -18), at(100, 118)],
  [at(24, -12), at(24, 112)], [at(76, -12), at(76, 112)], [at(50, -20), at(50, 118)],
];
/** the first try at the middle of the M: too shallow, so it was crossed out */
const WRONG: V3[] = [at(24, 0), at(50, 22), at(76, 0)];

const rnd = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/** a loose stroke: overshoots both corners a little and bows on the way */
function stroke([x1, y1]: number[], [x2, y2]: number[], seed: number, loose = 1) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const j = (k: number) => rnd(seed * 7 + k) * loose;
  const over = Math.min(len * 0.1, 3.2) * loose;
  const bow = j(1) * Math.min(3.4, len * 0.07);
  const f = (v: number) => v.toFixed(2);
  const s = [x1 - ux * over * (0.5 + j(2)) + j(3) * 0.9, y1 - uy * over * (0.5 + j(2)) + j(4) * 0.9];
  const e = [x2 + ux * over * (0.5 + j(5)) + j(6) * 0.9, y2 + uy * over * (0.5 + j(5)) + j(7) * 0.9];
  const c = [(x1 + x2) / 2 - uy * bow * 2, (y1 + y2) / 2 + ux * bow * 2];
  return `M${f(s[0])} ${f(s[1])}Q${f(c[0])} ${f(c[1])} ${f(e[0])} ${f(e[1])}`;
}

export default function SketchM({ yaw, tilt, t }: { yaw: number; tilt: number; t: number }) {
  const ry = (yaw * Math.PI) / 180;
  const rx = (tilt * Math.PI) / 180;
  const P = (v: V3) => project(turn(v, ry, rx));
  // the hand never draws the same line twice: the wobble changes a little as the M turns
  const boil = Math.round(yaw / 5);
  const step = (a: number, b: number) => clamp((t - a) / (b - a));
  const drawn = (k: number) => ({ pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - k, visibility: k > 0 ? undefined : ('hidden' as const) });

  // edges one after another, each starting before the last is done
  const pen = step(0.14, 0.82) * (EDGES.length + 2);
  const at01 = (i: number) => smooth(clamp((pen - i) / 2.4));
  const now = Math.min(EDGES.length - 1, Math.floor(pen));
  const tipK = at01(now);
  const [ta, tb] = [P(EDGES[now].a), P(EDGES[now].b)];
  const tip = [ta[0] + (tb[0] - ta[0]) * tipK, ta[1] + (tb[1] - ta[1]) * tipK];
  const pencil = clamp(pen * 2) * (1 - step(0.82, 0.88));

  const wrong = step(0.1, 0.26);
  const cross = step(0.3, 0.4);
  const [w0, w1, w2] = WRONG.map(P);
  const size = step(0.72, 0.9);
  const notes = step(0.84, 1);
  const line = 'rgb(var(--paper))';
  const s = copy.hero.sketch;

  const wide = [P(at(0, 114)), P(at(100, 114))];
  const tall = [P(at(-14, 0)), P(at(-14, 100))];
  const mid = (p: number[][]) => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
  const wideAt = mid(wide);
  const tallAt = mid(tall);

  return (
    <svg
      viewBox={`${-M_BOX / 2} ${-M_BOX / 2} ${M_BOX} ${M_BOX}`}
      className="h-full w-full overflow-visible font-script"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      stroke={line}
      aria-hidden
      data-blueprint
    >
      <g strokeWidth={0.22} strokeOpacity={0.34}>
        {GUIDES.map(([a, b], i) => (
          <path key={i} d={stroke(P(a), P(b), i + 90, 0.5)} {...drawn(smooth(step(i * 0.018, 0.1 + i * 0.018)))} />
        ))}
      </g>

      {/* shading on the sides that face away from the light */}
      <g strokeWidth={0.3} strokeOpacity={0.4 * step(0.6, 0.85)}>
        {M_OUTLINE.map((p, i) => {
          const q = M_OUTLINE[(i + 1) % N];
          const [a, b, c] = [P(at(...p)), P(at(...q)), P(at(...q, H))];
          // sides turned toward the viewer only
          if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > -30) return null;
          const n = Math.max(3, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5));
          return Array.from({ length: n }, (_, k) => {
            const m = (k + 0.5) / n;
            const x = p[0] + (q[0] - p[0]) * m;
            const y = p[1] + (q[1] - p[1]) * m;
            return <path key={`${i}-${k}`} d={stroke(P(at(x, y)), P(at(x, y, H * 0.7)), i * 40 + k, 0.7)} />;
          });
        })}
      </g>

      {EDGES.map((e, i) => {
        const k = at01(i);
        if (k <= 0) return null;
        const [a, b] = [P(e.a), P(e.b)];
        return (
          <g key={i} strokeOpacity={0.9 * e.w}>
            <path d={stroke(a, b, i + boil)} strokeWidth={0.62} {...drawn(k)} />
            <path d={stroke(b, a, i + 50 + boil, 1.25)} strokeWidth={0.34} {...drawn(clamp(k * 1.6 - 0.6))} />
          </g>
        );
      })}

      {/* the wrong first try */}
      <g strokeWidth={0.45} strokeOpacity={0.55 - 0.2 * cross}>
        <path d={stroke(w0, w1, 11)} {...drawn(clamp(wrong * 2))} />
        <path d={stroke(w1, w2, 12)} {...drawn(clamp(wrong * 2 - 1))} />
      </g>
      <path
        d={`M${w1[0] - 7} ${w1[1] - 7}l5 6l1 -8l4 9l2 -9l4 8l2 -7`}
        stroke="#f2601c"
        strokeWidth={0.7}
        {...drawn(cross)}
      />

      {/* measurements */}
      <g strokeWidth={0.4} strokeOpacity={0.75}>
        {[wide, tall].map((p, i) => {
          const a = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]);
          const head = (q: number[], dir: number) =>
            [0.45, -0.45].map((o) => `M${q[0]} ${q[1]}l${Math.cos(a + o) * 3.4 * dir} ${Math.sin(a + o) * 3.4 * dir}`).join('');
          return (
            <g key={i}>
              <path d={stroke(p[0], p[1], 30 + i, 0.15)} {...drawn(size)} />
              <path d={head(p[0], 1) + head(p[1], -1)} opacity={size > 0.95 ? 1 : 0} />
            </g>
          );
        })}
      </g>
      <g fill={line} stroke="none" fontSize={7} textAnchor="middle">
        <text x={wideAt[0]} y={wideAt[1] + 7.5} opacity={size * 0.85}>{s.width}</text>
        <text x={tallAt[0] - 5} y={tallAt[1] + 2} textAnchor="end" opacity={size * 0.85}>{s.height}</text>
        <g fill="#f2601c" opacity={notes}>
          <text x={w1[0] + 13} y={w1[1] - 27} textAnchor="start" fontSize={7.5} transform={`rotate(-6 ${w1[0] + 13} ${w1[1] - 27})`}>{s.note}</text>
        </g>
      </g>
      <path
        d={`M${w1[0] + 14} ${w1[1] - 24}q-9 4 -11 15m-2.4 -3.4l2.2 3.8l3.6 -2.4`}
        stroke="#f2601c"
        strokeWidth={0.5}
        {...drawn(notes)}
      />

      {/* the pencil */}
      <g transform={`translate(${tip[0].toFixed(2)} ${tip[1].toFixed(2)}) rotate(38)`} opacity={pencil} stroke="none">
        <path d="M0 0L-1.9 -5.4L1.9 -5.4Z" fill="#e9cfa6" />
        <path d="M0 0L-0.75 -2.1L0.75 -2.1Z" fill="#1b1b19" />
        <path d="M-1.9 -5.4h3.8v-24h-3.8z" fill="#f2601c" />
        <path d="M-0.6 -5.4h1.2v-24h-1.2z" fill="#ff8a4d" />
        <path d="M-1.9 -29.4h3.8v-2.2h-3.8z" fill="#b9b5ab" />
        <path d="M-1.9 -31.6h3.8v-2.4q0 -1.2 -1.2 -1.2h-1.4q-1.2 0 -1.2 1.2z" fill="#e58f86" />
      </g>
    </svg>
  );
}
