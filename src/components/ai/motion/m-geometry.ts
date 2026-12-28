import { M_DEPTH, M_FOCAL, M_OUTLINE } from './hero-timeline';

export type V3 = [number, number, number];

/** turn a point round the vertical axis, then tip it, in radians (y up, z away from the viewer) */
export function turn([x, y, z]: V3, ry: number, rx: number): V3 {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
}

/** to the screen, y down */
export function project([x, y, z]: V3): [number, number] {
  const k = M_FOCAL / (M_FOCAL + z);
  return [x * k, -y * k];
}

type P2 = [number, number];

/** the M's outline moved inward by d (y up, centred) */
function inset(d: number): P2[] {
  const pts = M_OUTLINE.map(([x, y]): P2 => [x - 50, 50 - y]);
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n];
    const b = pts[(i + 1) % n];
    // inward normals of the two edges that meet here (the outline runs clockwise)
    const nrm = (s: P2, e: P2): P2 => {
      const l = Math.hypot(e[0] - s[0], e[1] - s[1]);
      return [(e[1] - s[1]) / l, -(e[0] - s[0]) / l];
    };
    const n1 = nrm(a, p);
    const n2 = nrm(p, b);
    const k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

/** corner numbers of the triangles that fill the M (ear clipping) */
function triangles(pts: P2[]): [number, number, number][] {
  const cross = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const left = pts.map((_, i) => i);
  const out: [number, number, number][] = [];
  while (left.length > 3) {
    const at = left.findIndex((_, i) => {
      const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]];
      if (cross(pts[a], pts[b], pts[c]) >= 0) return false; // clockwise: a corner that points out turns right
      return !left.some(
        (o) =>
          o !== a && o !== b && o !== c &&
          cross(pts[a], pts[b], pts[o]) <= 0 && cross(pts[b], pts[c], pts[o]) <= 0 && cross(pts[c], pts[a], pts[o]) <= 0
      );
    });
    if (at < 0) break;
    out.push([left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]]);
    left.splice(at, 1);
  }
  out.push([left[0], left[1], left[2]]);
  return out;
}

/** The solid M with rounded edges: position + normal for each corner of each triangle. */
export function solidM(bevel = 3, steps = 5) {
  const data: number[] = [];
  const h = M_DEPTH / 2;
  const n = M_OUTLINE.length;
  const outer = inset(0);
  const side = outer.map((p, i): P2 => {
    const q = outer[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; // outward
  });
  // rings from the front face, round the edge, along the side and round the back edge
  const rings: { pts: P2[]; z: number; out: number; nz: number }[] = [];
  for (let s = 0; s <= steps; s++) {
    const a = (s / steps) * (Math.PI / 2);
    rings.push({ pts: inset(bevel * (1 - Math.sin(a))), z: -h + bevel * (1 - Math.cos(a)), out: Math.sin(a), nz: -Math.cos(a) });
  }
  for (const r of [...rings].reverse()) rings.push({ pts: r.pts, z: -r.z, out: r.out, nz: -r.nz });
  const put = (p: P2, z: number, nx: number, ny: number, nz: number) => data.push(p[0], p[1], z, nx, ny, nz);
  for (let r = 0; r < rings.length - 1; r++) {
    const A = rings[r];
    const B = rings[r + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [sx, sy] = side[i];
      const a = () => put(A.pts[i], A.z, sx * A.out, sy * A.out, A.nz);
      const b = () => put(A.pts[j], A.z, sx * A.out, sy * A.out, A.nz);
      const c = () => put(B.pts[j], B.z, sx * B.out, sy * B.out, B.nz);
      const d = () => put(B.pts[i], B.z, sx * B.out, sy * B.out, B.nz);
      a(); b(); c();
      a(); c(); d();
    }
  }
  const cap = inset(bevel);
  for (const t of triangles(cap)) {
    for (const i of t) put(cap[i], -h, 0, 0, -1);
    for (const i of t) put(cap[i], h, 0, 0, 1);
  }
  return new Float32Array(data);
}
