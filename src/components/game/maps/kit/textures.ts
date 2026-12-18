/*
 * The kit's procedural textures, in a PS2-era style: small canvases (512 px or less), drawn once, cached and shared by
 * every building that uses them. No image downloads. Plus a few tiny shader hooks the materials share (ground
 * shading at the foot of walls, an LED grid over screens, a texture cell per window).
 *
 * Wall-type textures are drawn in light greys so the buildings' own colours (vertex or instance colours) tint them.
 */
import * as THREE from 'three';

const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

/** a small seeded random, so every texture comes out the same each time */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function texture(c: HTMLCanvasElement, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** fine grain: per-pixel brightness jitter of ±amp around the current pixels */
function grain(g: CanvasRenderingContext2D, w: number, h: number, amp: number, seed: number) {
  const r = rng(seed);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 2 * amp;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
}

/* ------------------------------------------------------------- walls */

/** how a glass curtain tile is laid out: panes across, floors up (one tile is GLASS_PANES panes by GLASS_FLOORS floors) */
export const GLASS_PANES = 4;
export const GLASS_FLOORS = 2;

/** the floor band (spandrel) at the top of each storey of a glass tile, as a share of the storey height */
export const GLASS_SPANDREL = 30 / 256;

/**
 * A see-through glass curtain wall, 512 px for 4 panes by 2 floors: opaque metal mullions and floor spandrels
 * (where the floor slabs sit behind), clear teal-tinted glass between them with a soft pale reflection fading down
 * each pane. Three maps that line up:
 * - map: the glass tint and the frames;
 * - alpha: the frames solid, the glass mostly clear (about 25%), so the lit floors inside show through;
 * - rough: glass glossy (0.15), the metal frames rough (0.6).
 */
export const glassCurtainTextures = () =>
  cached('glassCurtain', () => {
    const S = 512;
    const PW = S / GLASS_PANES;
    const FH = S / GLASS_FLOORS;
    const SPANDREL = GLASS_SPANDREL * FH;
    const M = 7; // mullion width
    const a = canvas(S);
    const al = canvas(S);
    const ro = canvas(S);
    const r = rng(4242);
    const A = a.g;
    const AL = al.g;
    const R = ro.g;
    AL.fillStyle = 'rgb(62,62,62)'; // the glass: about a quarter opaque
    AL.fillRect(0, 0, S, S);
    R.fillStyle = 'rgb(38,38,38)'; // glass 0.15
    R.fillRect(0, 0, S, S);
    for (let f = 0; f < GLASS_FLOORS; f++)
      for (let i = 0; i < GLASS_PANES; i++) {
        const x0 = i * PW + M / 2;
        const y0 = f * FH + SPANDREL;
        const w = PW - M;
        const h = FH - SPANDREL;
        const gl = A.createLinearGradient(0, y0, 0, y0 + h);
        gl.addColorStop(0, '#3a7f98');
        gl.addColorStop(0.5, '#1a455a');
        gl.addColorStop(1, '#0e2a3d');
        A.fillStyle = gl;
        A.fillRect(x0, y0, w, h);
        // a reflection: a pale diagonal streak, a little more solid where it is brightest
        const k = 0.5 + r() * 0.5;
        for (const [G, col] of [
          [A, '170,220,240'],
          [AL, '255,255,255'],
        ] as const) {
          G.save();
          G.globalAlpha = (G === A ? 0.22 : 0.12) * k;
          const rf = G.createLinearGradient(x0, y0, x0 + w, y0 + h);
          rf.addColorStop(0, `rgba(${col},0)`);
          rf.addColorStop(0.32, `rgba(${col},1)`);
          rf.addColorStop(0.46, `rgba(${col},0)`);
          G.fillStyle = rf;
          G.fillRect(x0, y0, w, h);
          G.restore();
        }
      }
    // the frame, solid: floor spandrels (dark metal with a lit edge line) and the mullions
    for (let f = 0; f < GLASS_FLOORS; f++) {
      const y = f * FH;
      A.fillStyle = '#18222b';
      A.fillRect(0, y, S, SPANDREL);
      A.fillStyle = '#3a4c5a';
      A.fillRect(0, y + SPANDREL - 4, S, 3);
      A.fillStyle = '#0c1218';
      A.fillRect(0, y, S, 2);
      AL.fillStyle = '#fff';
      AL.fillRect(0, y, S, SPANDREL);
      R.fillStyle = 'rgb(153,153,153)';
      R.fillRect(0, y, S, SPANDREL);
    }
    for (let i = 0; i <= GLASS_PANES; i++) {
      const x = i * PW - M / 2;
      A.fillStyle = '#1c2630';
      A.fillRect(x, 0, M, S);
      A.fillStyle = '#3a4a56';
      A.fillRect(x + 1, 0, 1, S);
      AL.fillStyle = '#fff';
      AL.fillRect(x, 0, M, S);
      R.fillStyle = 'rgb(153,153,153)';
      R.fillRect(x, 0, M, S);
    }
    grain(A, S, S, 4, 77);
    return { map: texture(a.c), alpha: texture(al.c, { srgb: false }), rough: texture(ro.c, { srgb: false }) };
  });

/** a tech-panel tile covers this many metres along the wall, and two storeys up */
export const TECH_TILE = 8;

/**
 * Futuristic metal cladding, 512 px for 8 m of wall by two storeys: dark gunmetal panels, each a slightly different
 * shade, with recessed seams (a dark groove and a lit lip), brushed grain, hexagonal vent grilles, rows of LED status
 * dots and thin light lines running in the seams. Two maps:
 * - map: the panels, drawn light enough that the scene's light models them;
 * - emissive: only the light lines (cyan, some amber) and the LEDs.
 */
export const techPanelTextures = () =>
  cached('techPanel', () => {
    const S = 512;
    const a = canvas(S);
    const e = canvas(S);
    const A = a.g;
    const E = e.g;
    const r = rng(9001);
    E.fillStyle = '#000';
    E.fillRect(0, 0, S, S);
    // panels: 4 across, 4 down (2 per storey), each with its own shade
    const PW = S / 4;
    const PH = S / 4;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const v = 48 + Math.floor(r() * 18);
        A.fillStyle = `rgb(${v - 6},${v + 2},${v + 14})`;
        A.fillRect(i * PW, j * PH, PW, PH);
        // a faint bevel: lighter top-left edge, darker bottom-right
        A.fillStyle = 'rgba(255,255,255,0.07)';
        A.fillRect(i * PW + 3, j * PH + 3, PW - 6, 3);
        A.fillStyle = 'rgba(0,0,0,0.25)';
        A.fillRect(i * PW + 3, j * PH + PH - 6, PW - 6, 3);
      }
    // brushed grain, horizontal
    for (let k = 0; k < 900; k++) {
      A.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.04})`;
      A.fillRect(r() * S, r() * S, 20 + r() * 60, 1);
    }
    // recessed seams between panels
    for (let k = 0; k <= 4; k++) {
      A.fillStyle = '#0d1117';
      A.fillRect(k * PW - 3, 0, 6, S);
      A.fillRect(0, k * PH - 3, S, 6);
      A.fillStyle = '#4a5666';
      A.fillRect(k * PW + 3, 0, 1, S);
      A.fillRect(0, k * PH + 3, S, 1);
    }
    // light lines in the seams: one full horizontal line per storey (cyan), and short vertical runs
    const line = (x: number, y: number, w: number, h: number, col: string) => {
      E.fillStyle = col;
      E.fillRect(x, y, w, h);
      A.fillStyle = '#cfefff';
      A.fillRect(x, y, w, h);
    };
    for (const y of [PH * 2, 0]) line(0, y - 1, S, 3, 'rgb(40,230,255)');
    for (let k = 0; k < 4; k++) {
      const x = Math.floor(r() * 5) * PW;
      const y0 = Math.floor(r() * 4) * PH;
      line(x - 1, y0 + 10, 3, PH - 20, r() < 0.8 ? 'rgb(40,230,255)' : 'rgb(255,170,60)');
    }
    // hexagonal vent grilles on a few panels
    const hex = (cx: number, cy: number, rad: number) => {
      A.beginPath();
      for (let k = 0; k < 6; k++) {
        const t = (Math.PI / 3) * k + Math.PI / 6;
        A.lineTo(cx + Math.cos(t) * rad, cy + Math.sin(t) * rad);
      }
      A.closePath();
      A.fill();
    };
    for (let n = 0; n < 3; n++) {
      const i = Math.floor(r() * 4);
      const j = Math.floor(r() * 4);
      const x0 = i * PW + 18;
      const y0 = j * PH + 30;
      A.fillStyle = '#121820';
      A.fillRect(x0 - 6, y0 - 10, PW - 24, PH - 48);
      A.fillStyle = '#05080c';
      for (let yy = 0; yy < 5; yy++) for (let xx = 0; xx < 7; xx++) hex(x0 + xx * 13 + (yy % 2) * 6.5, y0 + yy * 11, 5);
    }
    // LED status dots: a short row on some panels, mostly cyan, now and then amber or red
    for (let n = 0; n < 7; n++) {
      const x0 = Math.floor(r() * 4) * PW + 14;
      const y0 = Math.floor(r() * 4) * PH + PH - 22;
      A.fillStyle = '#0a0e13';
      A.fillRect(x0 - 4, y0 - 4, 62, 11);
      for (let k = 0; k < 6; k++) {
        const c = r();
        const col = c < 0.7 ? 'rgb(60,240,255)' : c < 0.9 ? 'rgb(255,176,60)' : 'rgb(255,60,70)';
        if (r() < 0.8) {
          E.fillStyle = col;
          E.fillRect(x0 + k * 10, y0, 5, 3);
          A.fillStyle = '#9fdcea';
          A.fillRect(x0 + k * 10, y0, 5, 3);
        }
      }
    }
    // small stencilled codes
    A.fillStyle = 'rgba(200,220,235,0.35)';
    A.font = 'bold 11px monospace';
    for (let n = 0; n < 6; n++) A.fillText(['SBY-0' + Math.floor(r() * 9), 'NX-' + Math.floor(r() * 90 + 10), 'PWR', 'GRID 7', 'Δ-04', 'SEC'][n], Math.floor(r() * 4) * PW + 12, Math.floor(r() * 4) * PH + 20);
    grain(A, S, S, 4, 313);
    return { map: texture(a.c), emissive: texture(e.c) };
  });

/**
 * Plain brushed-metal panels for trim (ledges, cornices, pillars, sign housings), 256 px per 6 m by one storey:
 * light grey so each part's own colour tints it, with recessed seams and fine horizontal brushing. No lights.
 */
export const metalTrimTexture = () =>
  cached('metalTrim', () => {
    const S = 256;
    const { c, g } = canvas(S);
    const r = rng(5150);
    const PW = S / 4;
    const PH = S / 2;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 4; i++) {
        const v = 168 + Math.floor(r() * 22);
        g.fillStyle = `rgb(${v - 4},${v},${v + 8})`;
        g.fillRect(i * PW, j * PH, PW, PH);
      }
    for (let k = 0; k < 600; k++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + r() * 0.05})`;
      g.fillRect(r() * S, r() * S, 12 + r() * 40, 1);
    }
    for (let k = 0; k <= 4; k++) {
      g.fillStyle = 'rgb(70,76,86)';
      g.fillRect(k * PW - 2, 0, 4, S);
      g.fillStyle = 'rgb(220,228,236)';
      g.fillRect(k * PW + 2, 0, 1, S);
    }
    for (let k = 0; k <= 2; k++) {
      g.fillStyle = 'rgb(70,76,86)';
      g.fillRect(0, k * PH - 2, S, 4);
      g.fillStyle = 'rgb(220,228,236)';
      g.fillRect(0, k * PH + 2, S, 1);
    }
    grain(g, S, S, 5, 515);
    return texture(c);
  });

/** a plaster tile covers this many metres along the wall, and one storey up */
export const PLASTER_TILE = 4;

/**
 * Painted render for apartment blocks, 256 px per 4 m by one storey: light grey so each building's colour tints it,
 * a slab line at each floor, faint streaks of grime running down from it, and soft blotches.
 */
export const plasterTexture = () =>
  cached('plaster', () => {
    const S = 256;
    const { c, g } = canvas(S);
    const r = rng(4242);
    g.fillStyle = 'rgb(206,206,210)';
    g.fillRect(0, 0, S, S);
    for (let k = 0; k < 40; k++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '90,90,100'},${0.04 + r() * 0.05})`;
      g.beginPath();
      g.arc(r() * S, r() * S, 10 + r() * 30, 0, Math.PI * 2);
      g.fill();
    }
    // the floor slab: a slightly darker band with a shadow line under it
    g.fillStyle = 'rgb(176,176,184)';
    g.fillRect(0, 0, S, 14);
    g.fillStyle = 'rgba(40,40,50,0.35)';
    g.fillRect(0, 14, S, 3);
    // grime streaks running down from the slab
    for (let k = 0; k < 14; k++) {
      const x = r() * S;
      const grad = g.createLinearGradient(0, 17, 0, 17 + 40 + r() * 90);
      grad.addColorStop(0, 'rgba(60,60,70,0.22)');
      grad.addColorStop(1, 'rgba(60,60,70,0)');
      g.fillStyle = grad;
      g.fillRect(x, 17, 2 + r() * 5, 140);
    }
    grain(g, S, S, 7, 4243);
    return texture(c);
  });

/** one room bay of an office floor, in metres: the ceiling and floor tiles behind the glass repeat at this size */
export const ROOM_BAY = 3.6;

/**
 * The inside of a glass tower's floors, one tile per room bay (ROOM_BAY m square), 128 px:
 * - ceiling: dark tiles with two long fluorescent panels; its glow map is just the panels and a soft wash round them;
 * - floor: dark carpet with a faint pool of light under the panels (its glow map), so lit rooms read from below too.
 * Glow maps are neutral: roomLights tints each room.
 */
export const roomTextures = () =>
  cached('rooms', () => {
    const S = 128;
    const cm = canvas(S);
    const ce = canvas(S);
    const fm = canvas(S);
    const fe = canvas(S);
    cm.g.fillStyle = '#2a323a';
    cm.g.fillRect(0, 0, S, S);
    cm.g.strokeStyle = '#1c2228';
    cm.g.lineWidth = 2;
    for (let k = 0; k <= S; k += 32) {
      cm.g.beginPath();
      cm.g.moveTo(k, 0);
      cm.g.lineTo(k, S);
      cm.g.moveTo(0, k);
      cm.g.lineTo(S, k);
      cm.g.stroke();
    }
    ce.g.fillStyle = '#000';
    ce.g.fillRect(0, 0, S, S);
    for (const x of [36, 92]) {
      const wash = ce.g.createRadialGradient(x, S / 2, 4, x, S / 2, 46);
      wash.addColorStop(0, 'rgba(120,120,120,1)');
      wash.addColorStop(1, 'rgba(0,0,0,0)');
      ce.g.fillStyle = wash;
      ce.g.fillRect(0, 0, S, S);
      ce.g.fillStyle = '#fff';
      ce.g.fillRect(x - 5, 14, 10, S - 28);
      cm.g.fillStyle = '#e8eef2';
      cm.g.fillRect(x - 5, 14, 10, S - 28);
    }
    fm.g.fillStyle = '#20262d';
    fm.g.fillRect(0, 0, S, S);
    grain(fm.g, S, S, 6, 91);
    fe.g.fillStyle = '#000';
    fe.g.fillRect(0, 0, S, S);
    const pool = fe.g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S * 0.55);
    pool.addColorStop(0, 'rgb(95,95,95)');
    pool.addColorStop(1, 'rgb(10,10,10)');
    fe.g.fillStyle = pool;
    fe.g.fillRect(0, 0, S, S);
    return { ceilMap: texture(cm.c), ceilGlow: texture(ce.c), floorMap: texture(fm.c), floorGlow: texture(fe.c) };
  });

/** tar and gravel for flat roofs, with patched seams */
export const roofTexture = () =>
  cached('roof', () => {
    const S = 128;
    const { c, g } = canvas(S);
    const r = rng(17);
    g.fillStyle = '#b4b4b4';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(30,30,34,${0.08 + r() * 0.12})`;
      g.fillRect(r() * S, r() * S, 10 + r() * 40, 8 + r() * 30);
    }
    g.strokeStyle = 'rgba(25,25,30,0.45)';
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(0, r() * S);
      g.lineTo(S, r() * S);
      g.stroke();
    }
    grain(g, S, S, 26, 3);
    return texture(c);
  });

/* ------------------------------------------------------------- windows */

/** the window sheet: 4 x 4 cells of 64 px. Row 0 dark glass, row 1 dim, row 2 warm lit, row 3 accent lit */
export const WINDOW_CELLS = { dark: [0, 1, 2, 3], dim: [4, 5, 6, 7], warm: [8, 9, 10, 11], accent: [12, 13, 14, 15] };

/**
 * Dark reflective glass, frames, blinds and curtains, and lit rooms in the map's window colours (`lit`: the first
 * four warm, the next four accents). The emissive map is the same sheet with only the light in it, so only lit
 * windows glow.
 */
export const windowAtlas = (glass: string, lit: string[]) =>
  cached(`windows|${glass}|${lit.join()}`, () => {
    const S = 256;
    const C = 64;
    const col = canvas(S);
    const emi = canvas(S);
    const r = rng(41);
    const warm = [0, 1, 2, 3].map((i) => lit[i % lit.length]);
    const accent = [4, 5, 6, 7].map((i) => lit[i % lit.length]);
    const glassC = new THREE.Color(glass);
    const dk = (k: number) => `#${glassC.clone().multiplyScalar(k).getHexString()}`;

    for (let cell = 0; cell < 16; cell++) {
      const x = (cell % 4) * C;
      const y = Math.floor(cell / 4) * C;
      const row = Math.floor(cell / 4);
      const v = cell % 4;
      const g = col.g;
      const e = emi.g;
      e.fillStyle = '#000';
      e.fillRect(x, y, C, C);
      // frame
      g.fillStyle = '#2a2e36';
      g.fillRect(x, y, C, C);
      g.fillStyle = '#3e434d';
      g.fillRect(x + 2, y + 2, C - 4, C - 4);
      const ix = x + 6;
      const iy = y + 6;
      const iw = C - 12;
      const ih = C - 12;
      if (row === 0) {
        // dark glass with a painted reflection: a diagonal sheen and a lighter sky band at the top
        const gr = g.createLinearGradient(ix, iy, ix + iw, iy + ih);
        gr.addColorStop(0, dk(1.6));
        gr.addColorStop(1, dk(0.7));
        g.fillStyle = gr;
        g.fillRect(ix, iy, iw, ih);
        g.fillStyle = 'rgba(160,200,230,0.18)';
        g.beginPath();
        g.moveTo(ix + iw * 0.15, iy);
        g.lineTo(ix + iw * 0.45, iy);
        g.lineTo(ix + iw * 0.05, iy + ih);
        g.lineTo(ix - iw * 0.25, iy + ih);
        g.closePath();
        g.save();
        g.beginPath();
        g.rect(ix, iy, iw, ih);
        g.clip();
        g.fill();
        g.restore();
        if (v === 1) {
          // blinds pulled half down
          g.fillStyle = '#5a5f68';
          g.fillRect(ix, iy, iw, ih * 0.5);
          g.fillStyle = 'rgba(0,0,0,0.35)';
          for (let k = 0; k < ih * 0.5; k += 4) g.fillRect(ix, iy + k, iw, 1);
        } else if (v === 2) {
          // curtains drawn to the sides
          g.fillStyle = '#4a3a44';
          g.fillRect(ix, iy, iw * 0.28, ih);
          g.fillRect(ix + iw * 0.72, iy, iw * 0.28, ih);
        } else if (v === 3) {
          // a mullion cross
          g.fillStyle = '#3e434d';
          g.fillRect(ix + iw / 2 - 2, iy, 4, ih);
          g.fillRect(ix, iy + ih * 0.4, iw, 3);
        }
      } else {
        // lit (or dimly lit) rooms
        const lights = row === 1 ? ['#3a6a9a', '#7a5a3a', '#2d4f6a', '#4a8a9a'] : row === 2 ? warm : accent;
        const light = lights[v];
        const level = row === 1 ? 0.28 : 1;
        const gr = g.createLinearGradient(ix, iy, ix, iy + ih);
        gr.addColorStop(0, light);
        gr.addColorStop(1, `#${new THREE.Color(light).multiplyScalar(0.55).getHexString()}`);
        g.fillStyle = row === 1 ? dk(1) : gr;
        g.fillRect(ix, iy, iw, ih);
        if (row === 1) {
          g.fillStyle = `${light}88`;
          g.fillRect(ix + iw * 0.2, iy + ih * 0.3, iw * 0.6, ih * 0.5);
        }
        e.globalAlpha = level;
        e.fillStyle = gr;
        e.fillRect(ix, iy, iw, ih);
        e.globalAlpha = 1;
        // what's in the room and over the glass, drawn dark on both maps so it reads as a silhouette
        const block = (bx: number, by: number, bw: number, bh: number, a = 0.75) => {
          for (const ctx of [g, e]) {
            ctx.fillStyle = `rgba(12,14,20,${a})`;
            ctx.fillRect(bx, by, bw, bh);
          }
        };
        const kind = (cell * 7 + Math.floor(r() * 3)) % 5;
        if (kind === 0) for (let k = 0; k < ih * 0.6; k += 4) block(ix, iy + k, iw, 2, 0.6); // blinds
        else if (kind === 1) {
          block(ix, iy, iw * 0.25, ih, 0.85); // curtains
          block(ix + iw * 0.75, iy, iw * 0.25, ih, 0.85);
        } else if (kind === 2) {
          block(ix + iw * 0.55, iy + ih * 0.35, 9, ih * 0.65); // someone standing
          block(ix + iw * 0.55 - 1, iy + ih * 0.22, 11, 9);
        } else if (kind === 3) block(ix, iy + ih * 0.7, iw, ih * 0.3, 0.8); // a sofa back / plants
        // the frame bars
        block(ix + iw / 2 - 1, iy, 3, ih, 0.9);
      }
    }
    grain(col.g, S, S, 8, 12);
    const map = texture(col.c, { repeat: false });
    const emissive = texture(emi.c, { repeat: false });
    return { map, emissive };
  });

/* ------------------------------------------------------------- ground */

/** asphalt: grain, cracks, oil stains and patch repairs; the roughness map has smooth wet patches for neon to sheen in */
export const asphaltTextures = () =>
  cached('asphalt', () => {
    const S = 256;
    const { c, g } = canvas(S);
    const rough = canvas(S);
    const r = rng(77);
    g.fillStyle = '#c4c4c4';
    g.fillRect(0, 0, S, S);
    rough.g.fillStyle = '#f0f0f0';
    rough.g.fillRect(0, 0, S, S);
    // patch repairs and oil
    for (let i = 0; i < 10; i++) {
      g.fillStyle = `rgba(20,20,24,${0.06 + r() * 0.1})`;
      g.fillRect(r() * S, r() * S, 20 + r() * 60, 14 + r() * 40);
    }
    for (let i = 0; i < 8; i++) {
      const x = r() * S;
      const y = r() * S;
      const rad = 6 + r() * 16;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(10,10,14,0.3)');
      gr.addColorStop(1, 'rgba(10,10,14,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // cracks
    g.strokeStyle = 'rgba(20,20,24,0.5)';
    g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      let x = r() * S;
      let y = r() * S;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) g.lineTo((x += (r() - 0.5) * 30), (y += (r() - 0.5) * 30));
      g.stroke();
    }
    // wet patches: smoother (darker on the roughness map) and a touch darker on the colour
    for (let i = 0; i < 9; i++) {
      const x = r() * S;
      const y = r() * S;
      const rad = 18 + r() * 40;
      for (const [ctx, a, rgb] of [
        [rough.g, 0.7, '30,30,30'],
        [g, 0.12, '10,14,24'],
      ] as const) {
        const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, `rgba(${rgb},${a})`);
        gr.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
    grain(g, S, S, 22, 4);
    grain(rough.g, S, S, 30, 6);
    return { map: texture(c), rough: texture(rough.c, { srgb: false }) };
  });

/** pavement slabs, 2 x 2 m to the tile in four, with worn joints */
export const pavingTexture = () =>
  cached('paving', () => {
    const S = 128;
    const { c, g } = canvas(S);
    const r = rng(31);
    g.fillStyle = '#c8c8c8';
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.08})`;
        g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      }
    g.fillStyle = 'rgba(30,30,36,0.45)';
    g.fillRect(0, 0, S, 2);
    g.fillRect(0, 64, S, 2);
    g.fillRect(0, 0, 2, S);
    g.fillRect(64, 0, 2, S);
    grain(g, S, S, 18, 8);
    return texture(c);
  });

/* ------------------------------------------------------------- light */

/**
 * a soft round glow, white, for additive halos: an exponential falloff computed per pixel, at zero alpha well before
 * the edge (by 75% of the radius), so it never shows a rim. Linear filtering, no mipmaps: smooth at any size.
 */
export const glowSprite = () =>
  cached('glow', () => {
    const S = 128;
    const { c, g } = canvas(S);
    const img = g.createImageData(S, S);
    const end = Math.exp(-9 * 0.75 * 0.75);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
        const a = r >= 0.75 ? 0 : (Math.exp(-9 * r * r) - end) / (1 - end);
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(a * 255);
      }
    g.putImageData(img, 0, 0);
    const t = texture(c, { repeat: false });
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  });

/** a vending machine's front: rows of lit bottles and a pay panel */
export const vendingTexture = () =>
  cached('vending', () => {
    const { c, g } = canvas(64, 128);
    const r = rng(3);
    g.fillStyle = '#eef6ff';
    g.fillRect(0, 0, 64, 128);
    const cols = ['#e83a3a', '#2b7fe0', '#f2c230', '#3fb56a', '#f07a2a', '#d23ab8', '#ffffff'];
    for (let row = 0; row < 4; row++) {
      g.fillStyle = '#c9d6e4';
      g.fillRect(4, 8 + row * 18 + 13, 56, 2);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(6 + k * 9, 8 + row * 18 + 2, 6, 11);
      }
    }
    g.fillStyle = '#20242c';
    g.fillRect(0, 86, 64, 42);
    g.fillStyle = '#7fe6ff';
    g.fillRect(44, 92, 14, 6);
    g.fillStyle = '#3a3f4a';
    g.fillRect(6, 108, 36, 14);
    return texture(c, { repeat: false });
  });

/**
 * the far skyline's facade: a 4 x 4 grid of windows on dark panels, sparse warm lights; one tile is 16 m by 14 m.
 * The emissive map holds just the lit windows. The top-left corner is plain wall (roof tops sample it).
 */
export const skylineTextures = () =>
  cached('skyline', () => {
    const S = 128;
    const col = canvas(S);
    const emi = canvas(S);
    const r = rng(101);
    col.g.fillStyle = '#9aa0aa';
    col.g.fillRect(0, 0, S, S);
    emi.g.fillStyle = '#000';
    emi.g.fillRect(0, 0, S, S);
    const WARM = ['#ffaa22', '#ffd166', '#ff6a00', '#ffc46b', '#5ef6ff', '#ff3fd1'];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const px = x * 16 + 3;
        const py = y * 16 + 4;
        const lit = r() < 0.2;
        col.g.fillStyle = lit ? '#e0b070' : '#2a3140';
        col.g.fillRect(px, py, 10, 9);
        if (lit) {
          emi.g.fillStyle = WARM[r() < 0.85 ? Math.floor(r() * 4) : 4 + Math.floor(r() * 2)];
          emi.g.fillRect(px, py, 10, 9);
        }
      }
    // keep the corner the roofs sample plain
    col.g.fillStyle = '#9aa0aa';
    col.g.fillRect(0, 0, 3, 3);
    emi.g.fillStyle = '#000';
    emi.g.fillRect(0, 0, 3, 3);
    grain(col.g, S, S, 14, 2);
    return { map: texture(col.c), emissive: texture(emi.c) };
  });

/* ------------------------------------------------------------- shader hooks */

type Hook = (shader: THREE.WebGLProgramParametersWithUniforms) => void;
/** add a compile hook to a material, keeping any it already has; `key` keeps the programs apart */
export function addHook<M extends THREE.Material>(material: M, key: string, hook: Hook): M {
  const prev = material.onBeforeCompile.bind(material);
  const prevKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    hook(shader);
  };
  material.customProgramCacheKey = () => `${prevKey()}|${key}`;
  return material;
}

/**
 * Shade the foot of everything near the street: darker at the ground, full colour from `height` metres up, so
 * buildings and props sit on the pavement instead of floating on it (a cheap stand-in for ambient occlusion).
 */
export function groundShade<M extends THREE.Material>(material: M, darkest = 0.42, height = 2.6): M {
  return addHook(material, `ground${darkest}/${height}`, (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vGroundY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        #ifdef USE_INSTANCING
          vGroundY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;
        #else
          vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGroundY;')
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= mix(${darkest.toFixed(3)}, 1.0, smoothstep(0.0, ${height.toFixed(3)}, vGroundY));`);
  });
}

/**
 * An LED screen: a dark grid between the pixels and faint scanlines over a material's map, `cols` x `rows` pixels
 * across the map. The grid fades to an even dimming where the pixels get smaller than the screen's, so it doesn't
 * shimmer in the distance.
 */
export function ledScreen<M extends THREE.Material>(material: M, cols: number, rows: number): M {
  return addHook(material, `led${cols}x${rows}`, (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        vec2 ledP = vMapUv * vec2(${cols.toFixed(1)}, ${rows.toFixed(1)});
        vec2 ledF = fract(ledP);
        vec2 ledW = fwidth(ledP);
        float ledM = step(0.16, ledF.x) * step(0.16, ledF.y);
        float ledNear = clamp(1.6 - 2.0 * max(ledW.x, ledW.y), 0.0, 1.0);
        float scan = 0.9 + 0.1 * sin(ledP.y * 6.2832);
        diffuseColor.rgb *= mix(0.72, mix(0.28, 1.0, ledM) * scan, ledNear);
      }`,
    );
  });
}

/**
 * Windows from the window sheet: each instance shows the cell in its `aCell` attribute (0-15) on both the colour and
 * the emissive map, so one instanced mesh draws every window in the town.
 */
export function windowCells<M extends THREE.Material>(material: M): M {
  return addHook(material, 'windowCells', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell;').replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      {
        vec2 cellOff = vec2(mod(aCell, 4.0), 3.0 - floor(aCell / 4.0)) * 0.25;
        vec2 cellUv = cellOff + (0.03 + uv * 0.94) * 0.25;
        #ifdef USE_MAP
          vMapUv = cellUv;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = cellUv;
        #endif
      }`,
    );
  });
}

/**
 * Map a texture by world position on instanced boxes (the far skyline): walls get `tile` metres of texture along
 * and up, roofs the plain corner; each instance is shifted along the sheet so no two towers repeat. `fogK` thins
 * the fog on them, so their silhouettes still show against the sky.
 */
/**
 * Lights each room of a glass tower on its own: from the room's tile (one per unit of the map's coordinates, which
 * carry a different offset per storey), a hash picks off, warm amber, office white or cool cyan, in loose clusters
 * of neighbouring rooms. Needs the map set (it reads vMapUv). The ceiling and the floor of a storey share their
 * coordinates, so a lit room is lit above and below.
 */
export function roomLights<M extends THREE.Material>(material: M): M {
  return addHook(material, 'roomLights', (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec2 rlP = floor(vMapUv);
        float rlA = fract(sin(dot(rlP, vec2(12.9898, 78.233))) * 43758.5453);
        float rlB = fract(sin(dot(rlP, vec2(39.3468, 11.135))) * 24634.6345);
        float rlC = fract(sin(dot(floor(rlP / 2.0), vec2(7.13, 157.1))) * 9631.17);
        float rlOn = step(0.46, rlA * 0.45 + rlC * 0.55);
        vec3 rlTint = rlB < 0.5 ? vec3(1.0, 0.62, 0.2) : (rlB < 0.82 ? vec3(1.0, 0.9, 0.72) : vec3(0.3, 0.92, 1.0));
        totalEmissiveRadiance *= mix(vec3(0.0), rlTint, rlOn);
      }`,
    );
  });
}

export function worldBoxUV<M extends THREE.Material>(material: M, tile: [number, number], fogK = 1): M {
  return addHook(material, `worldBox${tile.join('x')}|${fogK}`, (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      {
        vec4 wbP = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 wbN = normalize(mat3(instanceMatrix) * normal);
        vec2 wbO = fract(instanceMatrix[3].xz * vec2(0.0731, 0.0517)) * 4.0;
        vec2 wbUv = vec2((abs(wbN.x) > 0.5 ? wbP.z : wbP.x) / ${tile[0].toFixed(2)}, wbP.y / ${tile[1].toFixed(2)}) + wbO;
        if (wbN.y > 0.5) wbUv = vec2(0.005, 0.995);
        #ifdef USE_MAP
          vMapUv = wbUv;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = wbUv;
        #endif
      }`,
    );
    if (fogK !== 1)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp(-fogDensity * fogDensity * ${(fogK * fogK).toFixed(4)} * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar / ${fogK.toFixed(3)}, vFogDepth);
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
        #endif`,
      );
  });
}

/** world-space texture coordinates for a merged mesh: walls `along` x `up` metres per tile, tops `along` square */
export function addWorldUV(geometry: THREE.BufferGeometry, along: number, up: number) {
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const nx = n.getX(i);
    const ny = n.getY(i);
    const nz = n.getZ(i);
    if (Math.abs(ny) > 0.5) {
      uv[i * 2] = x / along;
      uv[i * 2 + 1] = z / along;
    } else {
      // along the wall: the direction to the viewer's right as they face it
      const len = Math.hypot(nx, nz) || 1;
      uv[i * 2] = (x * (nz / len) - z * (nx / len)) / along;
      uv[i * 2 + 1] = y / up;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}
