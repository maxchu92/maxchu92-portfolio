/* Shibuya Center-gai landmarks.
   QFRONT (OSM w136691386, on the crossing corner): 8 storeys above ground, 41.69 m, finished 1999, street
   screens built into a double-skin glass curtain wall; since 2013 a 13 x 7.7 m main screen inside a 19 x 23.9 m one
   (ja.wikipedia.org/wiki/QFRONT). The diagonal bracing behind the glass on the low floors, the white frame and the
   screen's position on the curved corner are read from Wikimedia Commons photographs (2014, 2020).
   Center-gai gate: two silver posts that curve over at the top, each carrying a vertical 渋谷センター街 sign, with a
   banner between them (Commons photographs 2014, 2020). Height and spacing are read from those photographs; the
   banner's colours are illustrative. */
const SCREEN_BLDG = 'w136691386', H = 41.69;
// the curved corner that faces the crossing, east to west (plot metres, from the map outline)
const CORNER = [[52.39, 44.47], [47.52, 41.28], [42.11, 38.27], [36.31, 36.96]];
const SCREEN_LIT = ['#ffc069', '#ffe7a8', '#ff8a3d', '#fff3c4', '#f6c445', '#ffb85c'];

function screenBuilding() {
  const b = findBuilding(SCREEN_BLDG); if (!b) return null;
  const ring = ccw(b.ring), c = b.obb.c;
  // a point on the corner at arc length s (0..len), pushed out from the wall by d
  const segs = [];
  let len = 0;
  for (let i = 0; i < CORNER.length - 1; i++) {
    const a = CORNER[i], q = CORNER[i + 1], L = Math.hypot(q[0] - a[0], q[1] - a[1]);
    let n = [(q[1] - a[1]) / L, -(q[0] - a[0]) / L];
    const mid = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
    if ((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];   // outward, away from the middle
    segs.push({ a, q, L, n, s0: len }); len += L;
  }
  const at = (s, d, z) => {
    const g = segs.find(k => s <= k.s0 + k.L + 1e-6) || segs[segs.length - 1], t = (s - g.s0) / g.L;
    return [g.a[0] + (g.q[0] - g.a[0]) * t + g.n[0] * d, g.a[1] + (g.q[1] - g.a[1]) * t + g.n[1] * d, z];
  };
  // a panel from arc length s0 to s1, heights z0..z1, standing d off the wall: one flat face per corner segment
  const panel = (s0, s1, z0, z1, d, col, ink = .3) => {
    let out = '';
    for (const g of segs) {
      const a = Math.max(s0, g.s0), q = Math.min(s1, g.s0 + g.L); if (q - a < .05) continue;
      const pts = [at(q, d, z0), at(a, d, z0), at(a, d, z1), at(q, d, z1)];   // wound so the face points out of the wall
      if (!vis(vNewell(pts))) continue;
      out += shape(pts, col, ink);
    }
    return out;
  };
  const draw = () => {
    const body = block(ring, 0, H, { facade: 'glass', wall: '#dde2e5', glass: ['#a8bcc7', '#9db2be'], frame: '#f1f2f1',
      trim: '#f4f4f2', floor: H / 8, bay: 3.0, shop: 'none', parapet: .9 });
    let s = body.draw();
    // the low floors: white columns and diagonal braces behind the glass, round the whole corner
    for (const g of segs) {
      const p0 = at(g.s0, .25, 5.2), p1 = at(g.s0 + g.L, .25, 5.2), p2 = at(g.s0 + g.L, .25, 13), p3 = at(g.s0, .25, 13);
      if (!vis(vNewell([p1, p0, p3, p2]))) continue;
      s += edge(p0, p2, '#f2f2f0', .22) + edge(p1, p3, '#f2f2f0', .22) + edge(at(g.s0, .25, 0), at(g.s0, .25, 13.4), '#f4f4f2', .35);
    }
    // the screens: a 19 x 23.9 m frame of panels with the 13 x 7.7 m main screen in its middle (pictures illustrative)
    const mid = len / 2, outer = [Math.max(0, mid - 9.5), Math.min(len, mid + 9.5)], z0 = 14.2, z1 = z0 + 23.9;
    s += panel(outer[0] - .3, outer[1] + .3, z0 - .4, z1 + .4, .45, '#2a2c31', .45);           // the black surround
    const rows = 6, h = 23.9 / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4, w = (outer[1] - outer[0]) / cols;
      for (let k = 0; k < cols; k++) {
        const col = SCREEN_LIT[(r * 3 + k * 5 + Math.floor(r / 2)) % SCREEN_LIT.length];
        s += panel(outer[0] + k * w + .08, outer[0] + (k + 1) * w - .08, z0 + r * h + .08, z0 + (r + 1) * h - .08, .55, col, 0);
      }
    }
    const mz0 = z0 + (23.9 - 7.7) / 2;
    s += panel(mid - 6.8, mid + 6.8, mz0 - .35, mz0 + 7.7 + .35, .65, '#2a2c31', .4);
    s += panel(mid - 6.5, mid + 6.5, mz0, mz0 + 7.7, .75, '#fff8e0', 0);
    s += panel(mid - 6.5, mid - 1.2, mz0 + .6, mz0 + 5.4, .8, '#ffb85c', 0) + panel(mid + .6, mid + 6.0, mz0 + 2.2, mz0 + 7.1, .8, '#f26a2e', 0);
    return s;
  };
  return obj(ring, H + 1, draw);
}

// the Center-gai gate, across the street where it leaves the crossing, beside the screen building's south-west corner
const GATE = { c: [34.27, 30.85], u: [-0.900, 0.435], half: 4.6 };
function centerGaiGate() {
  const { c, u, half } = GATE, n = [-u[1], u[0]];   // n points across the street (towards the screen building)
  const P = (along, across, z) => [c[0] + u[0] * along + n[0] * across, c[1] + u[1] * along + n[1] * across, z];
  const SILVER = '#d9dcdf', TOP = 8.6, R = 1.3;
  const fp = [P(-1, -half - .8, 0), P(1, -half - .8, 0), P(1, half + .8, 0), P(-1, half + .8, 0)];
  const draw = () => {
    const parts = [];
    for (const side of [-1, 1]) {
      const x = side * half;
      let s = stick(P(0, x, 0), P(0, x, .5), .32, '#8f9398') + stick(P(0, x, .5), P(0, x, TOP), .2, SILVER);
      // the crook: a quarter circle bending in over the street, ending in a lamp hood
      let prev = P(0, x, TOP);
      for (let k = 1; k <= 6; k++) {
        const a = k / 6 * Math.PI * .75, p = P(0, x - side * R * (1 - Math.cos(a)), TOP + R * Math.sin(a));
        s += stick(prev, p, .19, SILVER); prev = p;
      }
      s += ball(prev, .26, soft(SEASON.night ? '#fff3c4' : '#eceeef'), .3);
      // the vertical name sign on the post, facing the crossing, dark strokes for the characters
      const sx = x - side * .45, plaque = [P(.25, sx - .38, 4.9), P(.25, sx + .38, 4.9), P(.25, sx + .38, 8.3), P(.25, sx - .38, 8.3)];
      s += shape(plaque, '#f3f3f0', .4);
      for (let k = 0; k < 6; k++) { const z = 7.9 - k * .52; s += shape([P(.27, sx - .2, z - .3), P(.27, sx + .2, z - .3), P(.27, sx + .2, z), P(.27, sx - .2, z)], '#3b3f48', 0); }
      parts.push({ fp: rect(P(0, x, 0)[0], P(0, x, 0)[1], .8, .8), z1: TOP + R, svg: s });
    }
    // the banner hung between the posts (colours illustrative)
    const bz0 = 5.7, bz1 = 7.5, bx = half - .35;
    let b = shape([P(.1, -bx, bz0), P(.1, 0, bz0), P(.1, 0, bz1), P(.1, -bx, bz1)], '#f2c230', .4)
          + shape([P(.1, 0, bz0), P(.1, bx, bz0), P(.1, bx, bz1), P(.1, 0, bz1)], '#2b2b2b', .4)
          + edge(P(.1, -half, bz1), P(.1, half, bz1), '#8f9398', .08);
    parts.push({ fp: [P(-.1, -bx, 0), P(.3, -bx, 0), P(.3, bx, 0), P(-.1, bx, 0)], z1: bz1, svg: b });
    return planSort(parts);
  };
  return obj(fp, TOP + R + .5, draw);
}

/* Shibuya 109 (OSM w55895868, 8 storeys, 33.6 m in OSM), at the fork of Dōgenzaka and Bunkamura-dōri: a round
   elevator tower clad in square aluminium panels fills the sharp corner and rises above the body, with a dark seam
   band near its top and the red name on the drum; three stepped slot windows and a tall poster down its front; a steel
   truss canopy over the corner entrance; on the Dōgenzaka side a tall glass atrium behind a white truss frame under a
   cantilevered box, on the Bunkamura-dōri side a white-framed glass column under another box (ja.wikipedia SHIBUYA109;
   Commons photos "Jpn shibuya 109.jpg", "Shibuya 109 - 1.jpg"). The tower's centre and radius are fitted to the rounded
   corner of the map outline; the small triangle OSM maps in the notch on the north side (w671085515) is part of the
   same block, so the outline is closed there. The poster is illustrative. */
const O_RING = [[1.000,0.500],[0.905,0.794],[0.655,0.976],[0.345,0.976],[0.095,0.794],[0.000,0.500],[0.095,0.206],[0.345,0.024],[0.655,0.024],[0.905,0.206],[1.000,0.500]];
const GLYPHS = {
  S: [[[1, 1], [0, 1], [0, .5], [1, .5], [1, 0], [0, 0]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, .5], [1, .5]]],
  I: [[[.5, 0], [.5, 1]]], B: [[[0, 0], [0, 1], [.75, 1], [1, .8], [.75, .55], [0, .55]], [[.75, .55], [1, .3], [.75, 0], [0, 0]]],
  U: [[[0, 1], [0, 0], [1, 0], [1, 1]]], Y: [[[0, 1], [.5, .5], [1, 1]], [[.5, .5], [.5, 0]]], A: [[[0, 0], [.5, 1], [1, 0]], [[.25, .5], [.75, .5]]],
  1: [[[.15, .75], [.55, 1], [.55, 0]]], 0: [O_RING.map(([x, y]) => [x, y])], 9: [[[1, .55], [0, .55], [0, 1], [1, 1], [1, 0], [.1, 0]]],
};
const CYL_BLDG = 'w55895868', CYL_PART = 'w671085515', CYL = { c: [-63.79, -24.57], r: 5.85, body: 33.6, top: 44, front: 16.5 };
// the body outline: the map's, with the notch closed and the tower's disc cut out
const CYL_BODY = [[-91.34,-14.15],[-64.24,-16.3],[-64.31,-18.68],[-64.08,-18.73],[-64.93,-18.83],[-65.67,-19.03],[-66.38,-19.32],[-67.04,-19.71],[-67.65,-20.17],[-68.19,-20.71],[-68.76,-21.48],[-69.12,-22.16],[-69.53,-23.43],[-69.64,-24.57],[-69.53,-25.71],[-69.12,-26.98],[-68.43,-28.13],[-67.5,-29.09],[-66.38,-29.82],[-65.12,-30.27],[-64.36,-30.39],[-63.6,-30.42],[-62.84,-30.34],[-61.91,-30.11],[-61.2,-29.82],[-60.54,-29.43],[-59.93,-28.97],[-59.35,-28.37],[-58.42,-29.34],[-95.4,-57.73],[-100.54,-51.34],[-105.64,-46.44],[-119.97,-35.31],[-119.13,-29.75],[-122.97,-29.3],[-122.3,-22.21],[-120.14,-22.41],[-119.33,-13.49],[-117.75,-11.76]];
function cylinderBuilding() {
  if (!findBuilding(CYL_BLDG)) return null;
  const { c, r } = CYL, ALU = '#d3d7db', JOINT = '#aeb3b9', N = 32;
  const pt = (deg, z, rr = r) => { const a = deg * Math.PI / 180; return [c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, z]; };
  const add = (p, u, t, n = [0, 0], k = 0, z = 0) => [p[0] + u[0] * t + n[0] * k, p[1] + u[1] * t + n[1] * k, z];
  const face = (pts, col, w = .3) => vis(vNewell(pts)) ? shape(pts, col, w) : '';
  // a rectangle on a wall: from t0 to t1 along u, k out along n, z0 to z1
  const panel = (o, u, n, t0, t1, k, z0, z1, col, w = .3) => face([add(o, u, t0, n, k, z0), add(o, u, t1, n, k, z0), add(o, u, t1, n, k, z1), add(o, u, t0, n, k, z1)], col, w);
  // the two street walls next to the tower
  const S0 = [-58.42, -29.34], uS = [-0.793, -0.609], nS = [0.609, -0.793];      // Dōgenzaka side
  const N0 = [-64.24, -16.3], uN = [-0.997, 0.079], nN = [0.079, 0.997];         // Bunkamura-dōri side
  const box = (o, u, n, t0, t1, out, z0, z1) => block([add(o, u, t0), add(o, u, t1), add(o, u, t1, n, out), add(o, u, t0, n, out)].map(q => [q[0], q[1]]), z0, z1,
    { facade: 'plain', wall: ['#dfe2e5'], top: '#c9cdd1', shop: 'none' });
  const drumFace = (p, q, z0, z1, rr = r) => [pt(p, z0, rr), pt(q, z0, rr), pt(q, z1, rr), pt(p, z1, rr)];

  const body = () => {
    let s = block(ccw(CYL_BODY), 0, CYL.body, { facade: 'plain', wall: ['#d6d9dc'], trim: '#e6e8ea', shop: 'none', bay: 3.4, floor: CYL.body / 8 }).draw();
    // Dōgenzaka side: the glass atrium and its white truss frame
    if (vis([...nS, 0])) {
      s += panel(S0, uS, nS, 1, 13, .05, 0, 24, '#2c3d66', .35);
      for (let t = 1; t <= 13.01; t += 2) s += edge(add(S0, uS, t, nS, .06, 0), add(S0, uS, t, nS, .06, 24), '#566a96', .06);
      for (let z = 2; z < 24; z += 2) s += edge(add(S0, uS, 1, nS, .06, z), add(S0, uS, 13, nS, .06, z), '#566a96', .06);
      for (let t = 1.5; t <= 12.6; t += 2.8) s += stick(add(S0, uS, t, nS, 1.4, 0), add(S0, uS, t, nS, 1.4, 21), .16, '#eef0f2');
      for (let z = 3; z <= 21; z += 3) {
        s += edge(add(S0, uS, 1.5, nS, 1.4, z), add(S0, uS, 12.7, nS, 1.4, z), '#eef0f2', .14);
        for (let t = 1.5; t < 12.6; t += 2.8) s += edge(add(S0, uS, t, nS, 1.4, z - 3), add(S0, uS, t + 2.8, nS, 1.4, z), '#e3e6e9', .07);
      }
    }
    // Bunkamura-dōri side: a white-framed glass column
    if (vis([...nN, 0])) {
      s += panel(N0, uN, nN, 1, 6.5, .3, 0, 27, '#a9c3d8', .35);
      for (let z = 1.7; z < 27; z += 1.7) s += edge(add(N0, uN, 1, nN, .32, z), add(N0, uN, 6.5, nN, .32, z), '#f4f5f6', .12);
      for (let t = 1; t <= 6.51; t += 1.1) s += edge(add(N0, uN, t, nN, .32, 0), add(N0, uN, t, nN, .32, 27), '#f4f5f6', .12);
    }
    return s;
  };
  const tower = () => {
    let s = '';
    for (let i = 0; i < N; i++) {
      const p = i * 360 / N, q = (i + 1) * 360 / N, out = ((p + 180) % 360) - 180 >= -45 && ((q + 180) % 360 || 360) - 180 <= 96, f = drumFace(p, q, out ? 0 : CYL.body, CYL.top);
      if (!vis(vNewell(f))) continue;
      s += shape(f, tone(vNewell(f), soft(ALU)), .35);
      for (let z = out ? 1.7 : CYL.body + 1.7; z < CYL.top - .3; z += 1.7) s += edge(pt(p, z), pt(q, z), JOINT, .04);
      // the dark seam band near the top
      s += shape(drumFace(p, q, CYL.top - 6.6, CYL.top - 6.1, r + .03), '#3f444b', 0);
    }
    s += shape(Array.from({ length: N }, (_, i) => pt(i * 360 / N, CYL.top)), '#bcc1c6', .35);
    // the poster down the front (illustrative colours) and the three stepped slot windows under it
    const F = CYL.front;
    for (let i = 0; i < 8; i++) {
      const p = F - 40 + i * 10, q = p + 10, f = drumFace(p, q, 19, 31, r + .06);
      if (vis(vNewell(f))) s += shape(f, ['#f3d9e3', '#e7a6c0', '#d9487f', '#c22f6b', '#d9487f', '#f0b9cf', '#f7e3ea', '#e7a6c0'][i], .12);
    }
    for (const z of [7, 11, 15]) for (const [p, q, z0, z1] of [[F - 7, F + 7, z, z + 1], [F - 11, F - 7, z + .2, z + .8], [F + 7, F + 11, z + .2, z + .8]]) {
      const f = drumFace(p, q, z0, z1, r + .04);
      if (vis(vNewell(f))) s += shape(f, '#39424e', .1);
    }
    // the name on the drum, in red, on the side facing the crossing: stroke letters wrapped round the drum
    if (vis([Math.cos(F * Math.PI / 180), Math.sin(F * Math.PI / 180), 0])) {
      const at = (x, z) => pt(F + x / r * 180 / Math.PI, z, r + .12);
      const word = (str, z0, h, w, gap, width) => {
        const total = str.length * w + (str.length - 1) * gap;
        [...str].forEach((ch, i) => {
          const x0 = -total / 2 + i * (w + gap);
          for (const line of GLYPHS[ch] || []) for (let k = 0; k < line.length - 1; k++)
            s += edge(at(x0 + line[k][0] * w, z0 + line[k][1] * h), at(x0 + line[k + 1][0] * w, z0 + line[k + 1][1] * h), '#d1263f', width);
        });
      };
      word('109', CYL.top - 5.6, 3, 1.9, .6, .38);
      word('SHIBUYA', CYL.top - 2.1, 1.1, .7, .3, .16);
    }
    return s;
  };
  // the steel truss canopy over the corner entrance
  const F = CYL.front * Math.PI / 180, fd = [Math.cos(F), Math.sin(F)], sd = [-fd[1], fd[0]];
  const cp = (a, b2) => [c[0] + fd[0] * a + sd[0] * b2, c[1] + fd[1] * a + sd[1] * b2];
  const canFp = [cp(r - 1, -4), cp(r + 3.5, -4), cp(r + 3.5, 4), cp(r - 1, 4)];
  const canopy = () => {
    const z = 4.6, q = canFp.map(p => [...p, z]);
    let s = shape(q, '#c3c8cd', .3);
    for (let k = -4; k <= 4; k += 1) s += edge([...cp(r - 1, k), z + .05], [...cp(r + 3.5, k), z + .05], '#8e949b', .05);
    s += edge([...cp(r + 3.5, -4), z + .8], [...cp(r + 3.5, 4), z + .8], '#8e949b', .08);
    for (let k = -4; k < 4; k += 1) s += edge([...cp(r + 3.5, k), z], [...cp(r + 3.5, k + 1), z + .8], '#8e949b', .05);
    for (const k of [-3.6, 3.6]) s += stick([...cp(r + 3.2, k), 0], [...cp(r + 3.2, k), z], .1, '#9aa0a6');
    return s;
  };
  const draw = () => planOrder([
    { fp: CYL_BODY, z1: CYL.body, svg: body() },
    { fp: Array.from({ length: N }, (_, i) => pt(i * 360 / N, 0).slice(0, 2)), z1: CYL.top, svg: tower() },
    { fp: [add(S0, uS, 1).slice(0, 2), add(S0, uS, 13).slice(0, 2), add(S0, uS, 13, nS, 2).slice(0, 2), add(S0, uS, 1, nS, 2).slice(0, 2)], z1: CYL.body, svg: box(S0, uS, nS, 1, 13, 2, 24, CYL.body).draw() },
    { fp: [add(N0, uN, .5).slice(0, 2), add(N0, uN, 7).slice(0, 2), add(N0, uN, 7, nN, 1.6).slice(0, 2), add(N0, uN, .5, nN, 1.6).slice(0, 2)], z1: CYL.body, svg: box(N0, uN, nN, .5, 7, 1.6, 27, CYL.body).draw() },
    { fp: canFp, z1: 5.4, svg: canopy() },
  ]);
  return obj(CYL_BODY, CYL.top + .5, draw);
}

/* Hachikō: the bronze statue of the Akita dog, rebuilt in 1948 by Andō Takeshi; since 1989 it faces east, towards the
   station exit, on a pedestal lowered so people can touch it (ja.wikipedia 忠犬ハチ公). Position from OSM node
   597685675; pedestal and dog proportions read from the Commons photo "Hachiko square 2020-04-19.jpg". */
const HACHI = { c: [89.57, -26.89], f: [0.94, 0.34], k: 3 };   // k: drawn 3x life size so it reads at map scale
function hachiko() {
  const { c, f, k } = HACHI, s_ = [-f[1], f[0]], BR = '#6b5a48', Z = 1.25, K = v => v * k;
  const P = (a, sd, z) => [c[0] + (f[0] * a + s_[0] * sd) * k, c[1] + (f[1] * a + s_[1] * sd) * k, z <= Z ? z : Z + (z - Z) * k];   // pedestal keeps its height, the dog grows
  const ped = [P(-.75, -.48, 0), P(.75, -.48, 0), P(.75, .48, 0), P(-.75, .48, 0)].map(p => [p[0], p[1]]);
  const draw = () => {
    let s = block(ped, 0, Z, { facade: 'plain', wall: '#3d3e42', top: '#47484c', shop: 'none' }).draw();
    s += ball(P(-.3, 0, Z + .32), K(.3), soft(BR), .3);                               // haunches
    s += stick(P(-.15, 0, Z + .4), P(.12, 0, Z + .82), K(.22), BR);                   // chest, sitting up
    for (const sd of [-.12, .12]) s += stick(P(.24, sd, Z), P(.18, sd, Z + .62), K(.06), BR);   // front legs
    s += ball(P(.2, 0, Z + 1.02), K(.17), soft(BR), .3) + stick(P(.28, 0, Z + .98), P(.44, 0, Z + .95), K(.07), BR);   // head, muzzle
    for (const sd of [-.08, .08]) s += stick(P(.17, sd, Z + 1.12), P(.15, sd, Z + 1.27), K(.04), BR);   // ears
    s += ball(P(-.5, 0, Z + .5), K(.1), soft(BR), .2);                                // the curled tail
    return s;
  };
  return obj(ped, Z + 1.4 * k, draw);
}

const LANDMARKS = [
  { name: 'QFRONT', ids: [SCREEN_BLDG], build: screenBuilding },
  { name: 'Center-gai gate', ids: [], build: centerGaiGate },
  { name: 'Shibuya 109', ids: [CYL_BLDG, CYL_PART], build: cylinderBuilding },
  { name: 'Hachiko', ids: [], build: hachiko },
];
