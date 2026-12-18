"""Fix the draw order of buildings in built Pocket City pages; run after every build.py (before or after city_nav.py):

    python3 pocket-city/fix_order.py public/pocket-city/bukit-bintang.html

The kit paints whole buildings back to front. For two buildings that overlap on screen it looks at one line across
them (the middle of their overlap, in the reader's view direction) and compares the middle of each footprint's
crossings with that line. For an L-, U- or C-shaped footprint (a podium with a tower, a mall round a courtyard) the
crossings belong to different wings, so the middle can land far from either and the farther building gets painted
over the nearer one: walls, signs and roofs show through each other in jagged slivers.

This replaces that test. It looks along seven lines across the overlap; on each, if one footprint lies wholly behind
the other (seen from the reader), that line votes for that order. Buildings are upright prisms and the camera is
orthographic, so a line where they don't interleave settles which one is in front there. Only when no line decides
(footprints that really overlap) does it fall back: the lower one first where they share floor area (a tower on its
podium, as the kit's planOrder does), otherwise the kit's own middle test.

It also fixes the walls inside one building. The kit paints a building's walls sorted by the depth of each wall's
first corner; on an L- or U-shaped building a far wing's wall can then be painted over a nearer wall. segOrder() orders
the walls properly: two walls are compared only where they share screen columns, at the same column, and sorted
topologically (ties: farther first).

And it splits L-, U- and C-shaped buildings. A building whose footprint wraps round a neighbour (a tower in the notch
of a mall) is in front of it in one place and behind it in another, which no order of whole buildings can draw. Such
a footprint is cut into convex pieces (triangulated, then merged while convex); each piece is sorted as its own block
and, at its turn, paints the building's one cached drawing clipped to that piece's outline on screen (widened 1.5 m
along the building's outer walls, so signs and eaves are kept, but not along the cuts). Every pixel of the building
is painted, at the latest, at its own piece's turn, so the near wing ends up over the neighbour and the neighbour over
the far wing. Running the script again changes nothing.
"""
import sys

OLD = """    const pm = (lo + hi) / 2, ga = gAt(A.pg, pm), gb = gAt(B.pg, pm);
    if (Math.abs(ga - gb) < 1e-6) continue;
    if (ga < gb){ after[i].push(j); indeg[j]++; } else { after[j].push(i); indeg[i]++; }"""
NEW = """    /* fix_order.py: vote along seven lines across the overlap; a line where one footprint lies wholly behind the other decides it */
    let vote = 0, nested = false;
    for (let k = 1; k <= 7; k++){ const pm = lo + (hi - lo) * k / 8, a = gSpan(A.pg, pm), b = gSpan(B.pg, pm);
      if (!a || !b) continue;
      if (a[1] <= b[0] + .4) vote--; else if (b[1] <= a[0] + .4) vote++; else nested = true; }   /* .4 m: walls shared by neighbours, mapped a little over each other */
    let aFirst;
    if (vote) aFirst = vote < 0;
    else if (nested && A.z1 !== B.z1) aFirst = A.z1 < B.z1;   /* one stands on or in the other (a tower on its podium): lower first */
    else { const pm = (lo + hi) / 2, ga = gAt(A.pg, pm), gb = gAt(B.pg, pm); if (Math.abs(ga - gb) < 1e-6) continue; aFirst = ga < gb; }
    if (aFirst){ after[i].push(j); indeg[j]++; } else { after[j].push(i); indeg[i]++; }"""
# the nearest and farthest crossing of a footprint with the line p = pm, or null if the line misses it
SPAN_ANCHOR = "  const after = Array.from({ length: N }, () => []), indeg = new Array(N).fill(0);"
SPAN = """  const gSpan = (pg, pm) => { let lo = 1e9, hi = -1e9;
    for (let i = 0; i < pg.length; i++){ const [p1, g1] = pg[i], [p2, g2] = pg[(i+1) % pg.length];
      if ((p1 - pm)*(p2 - pm) <= 0 && p1 !== p2){ const gg = g1 + (g2 - g1)*(pm - p1)/(p2 - p1); lo = Math.min(lo, gg); hi = Math.max(hi, gg); } }
    return lo > hi ? null : [lo, hi]; };
"""

# the walls of one building, back to front (also used by landmarks.js for its own solids)
SEG_ORDER = """/* fix_order.py: walls back to front. Two walls are compared only where they share screen columns, at the same column */
function segOrder(items, seg){
  const gl = Math.hypot(CAM_V[0], CAM_V[1]) || 1, g = [CAM_V[0] / gl, CAM_V[1] / gl], pp = [-g[1], g[0]], N = items.length;
  const S = items.map(it => { const [a, b] = seg(it), A = [a[0]*pp[0] + a[1]*pp[1], a[0]*g[0] + a[1]*g[1]], B = [b[0]*pp[0] + b[1]*pp[1], b[0]*g[0] + b[1]*g[1]];
    return { A, B, p0: Math.min(A[0], B[0]), p1: Math.max(A[0], B[0]), dep: (A[1] + B[1]) / 2 }; });
  const gAt = (s, p) => s.A[1] + (s.B[1] - s.A[1]) * (p - s.A[0]) / (s.B[0] - s.A[0]);
  const after = S.map(() => []), indeg = new Array(N).fill(0);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++){
    const lo = Math.max(S[i].p0, S[j].p0), hi = Math.min(S[i].p1, S[j].p1);
    if (hi - lo < 1e-4) continue;
    const pm = (lo + hi) / 2, gi = gAt(S[i], pm), gj = gAt(S[j], pm);
    if (Math.abs(gi - gj) < 1e-6) continue;
    if (gi < gj){ after[i].push(j); indeg[j]++; } else { after[j].push(i); indeg[i]++; }
  }
  const done = new Array(N).fill(false), out = [];
  for (let n = 0; n < N; n++){
    let best = -1;
    for (let i = 0; i < N; i++) if (!done[i] && !indeg[i] && (best < 0 || S[i].dep < S[best].dep)) best = i;
    if (best < 0) for (let i = 0; i < N; i++) if (!done[i] && (best < 0 || S[i].dep < S[best].dep)) best = i;
    done[best] = true; out.push(items[best]);
    for (const j of after[best]) indeg[j]--;
  }
  return out;
}
"""
WALLS_ANCHOR = "function walls(r,z,h,info){"
WALLS_OLD = "faces.filter(q=>vis(q.n)).sort((a,b)=>depthOf([...a.a,0])-depthOf([...b.a,0])).map("
WALLS_NEW = "segOrder(faces.filter(q=>vis(q.n)),q=>[q.a,q.b]).map("

# convex pieces of a footprint, and the screen outline each piece paints its building into
SPLIT = """/* fix_order.py: concave footprints are cut into convex pieces, each sorted on its own and painting the building clipped to it */
function convexParts(fp){
  let r = fp.map(p => [p[0], p[1]]).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > .05; });
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  for (let k = 0; k < 3; k++) r = r.filter((p, i, a) => Math.abs(cr(a[(i - 1 + a.length) % a.length], p, a[(i + 1) % a.length])) > 1e-3 * Math.hypot(...p.map((v, j) => v - a[(i + 1) % a.length][j])));
  if (r.length < 4) return null;
  if (r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) r = r.slice().reverse();
  const n = r.length, convex = idx => idx.every((v, i) => cr(r[idx[(i - 1 + idx.length) % idx.length]], r[v], r[idx[(i + 1) % idx.length]]) >= -1e-6);
  if (convex(r.map((_, i) => i))) return null;
  const inTri = (p, a, b, c) => cr(a, b, p) > 1e-9 && cr(b, c, p) > 1e-9 && cr(c, a, p) > 1e-9;
  const idx = r.map((_, i) => i), tris = [];
  for (let guard = 0; idx.length > 3 && guard < 4 * n * n; guard++){
    let cut = false;
    for (let k = 0; k < idx.length; k++){
      const a = idx[(k - 1 + idx.length) % idx.length], b = idx[k], c = idx[(k + 1) % idx.length];
      if (cr(r[a], r[b], r[c]) <= 1e-9) continue;
      if (idx.some(v => v !== a && v !== b && v !== c && inTri(r[v], r[a], r[b], r[c]))) continue;
      tris.push([a, b, c]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) return null;
  }
  if (idx.length === 3) tris.push(idx.slice());
  let polys = tris;
  for (let merged = true; merged;){
    merged = false;
    outer: for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++){
      const A = polys[i], B = polys[j];
      for (let x = 0; x < A.length; x++){
        const a0 = A[x], a1 = A[(x + 1) % A.length], y = B.findIndex((v, k) => v === a1 && B[(k + 1) % B.length] === a0);
        if (y < 0) continue;
        const U = [];
        for (let k = 0; k < A.length; k++) U.push(A[(x + 1 + k) % A.length]);
        for (let k = 2; k < B.length; k++) U.push(B[(y + k) % B.length]);
        if (!convex(U)) continue;
        polys[i] = U; polys.splice(j, 1); merged = true; break outer;
      }
    }
  }
  if (polys.length < 2) return null;
  const outerEdge = (a, b) => (b - a + n) % n === 1;
  return polys.map(P => ({ fp: P.map(v => r[v]), outer: P.map((v, k) => outerEdge(v, P[(k + 1) % P.length])) }));
}
/* the piece widened along its outer walls only, projected, as a convex screen outline */
function pieceClip(piece, z0, z1, id){
  const q = piece.fp, m = q.length, W = 1.5, lines = [];
  for (let k = 0; k < m; k++){ const a = q[k], b = q[(k + 1) % m], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, d = piece.outer[k] ? W : .02;
    lines.push({ p: [a[0] + nx * d, a[1] + ny * d], u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] }); }
  const pts = [];
  for (let k = 0; k < m; k++){ const l = lines[(k - 1 + m) % m], o = lines[k], den = l.u[0] * o.u[1] - l.u[1] * o.u[0];
    const lEnd = [q[k][0] + (l.p[0] - q[(k - 1 + m) % m][0]), q[k][1] + (l.p[1] - q[(k - 1 + m) % m][1])];
    pts.push(lEnd, o.p);   /* a bevel at every corner, and the mitre point where it stays near the corner */
    if (Math.abs(den) > 1e-6){ const t = ((o.p[0] - l.p[0]) * o.u[1] - (o.p[1] - l.p[1]) * o.u[0]) / den, x = [l.p[0] + l.u[0] * t, l.p[1] + l.u[1] * t];
      if (Math.hypot(x[0] - q[k][0], x[1] - q[k][1]) < 3 * W) pts.push(x); } }
  const s = pts.flatMap(p => [P(p[0], p[1], z0), P(p[0], p[1], z1)]).map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const h = [], X = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (const p of s){ while (h.length >= 2 && X(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }
  for (let i = s.length - 2, t = h.length + 1; i >= 0; i--){ const p = s[i]; while (h.length >= t && X(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }
  h.pop();
  return '<clipPath id="' + id + '"><path d="M' + h.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z"/></clipPath>';
}
const PIECES = new Map();
"""
SCENE_OLD = "for(const [i,m] of models.entries())if(!offView(m.fp,0,m.h))parts.push({fp:m.fp,z1:m.h,svg:stamp('block'+i,m.draw,m.fp,0,m.h+.3)});"
SCENE_NEW = ("for(const [i,m] of models.entries())if(!offView(m.fp,0,m.h)){const sv=stamp('block'+i,m.draw,m.fp,0,m.h+.3);"
             "if(!PIECES.has(i))PIECES.set(i,convexParts(m.fp));const pcs=PIECES.get(i);"
             "if(!pcs)parts.push({fp:m.fp,z1:m.h,svg:sv});"
             "else pcs.forEach((pc,k)=>parts.push({fp:pc.fp,z1:m.h,svg:pieceClip(pc,0,m.h+3,'pc'+i+'_'+k)+'<g clip-path=\"url(#pc'+i+'_'+k+')\">'+sv+'</g>'}))}")
SCENE_ANCHOR = "function scene(t){"


def fix(path):
    s = open(path, encoding='utf-8').read()
    if 'fix_order.py: vote' in s:
        print(f'fix_order: {path} already fixed')
        return
    if any(s.count(x) != 1 for x in (OLD, SPAN_ANCHOR, WALLS_OLD, WALLS_ANCHOR, SCENE_OLD, SCENE_ANCHOR)):
        sys.exit(f'fix_order: {path}: the kit\'s planSort or walls() has changed; update fix_order.py')
    s = s.replace(SPAN_ANCHOR, SPAN + SPAN_ANCHOR).replace(OLD, NEW)
    s = s.replace(WALLS_ANCHOR, SEG_ORDER + WALLS_ANCHOR).replace(WALLS_OLD, WALLS_NEW)
    s = s.replace(SCENE_ANCHOR, SPLIT + SCENE_ANCHOR).replace(SCENE_OLD, SCENE_NEW)
    open(path, 'w', encoding='utf-8').write(s)
    print(f'fix_order: {path} fixed')


if __name__ == '__main__':
    for p in sys.argv[1:]:
        fix(p)
