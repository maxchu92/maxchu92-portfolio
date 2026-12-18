'use client';

/*
 * The kit town every map shares: its streets and buildings in a chunky, flat-shaded low-poly style (panelled walls
 * in the map's palette; by default Shibuya's slate, teal and plum), framed windows standing proud of the wall (lit ones glow at night), floor ledges,
 * corner pilasters, parapets, rooftop clutter (AC units, water tanks, vents, antennas), blade and wall neon
 * signs, raised kerbs, lane dashes and street lamps. All geometry is generated here from the map; the
 * signs carry the shop names OpenStreetMap records (the map's pois). A map changes the look through its `style`
 * (../types.ts) and gets the crossing hologram if it gives `holo`.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { env, onEnv } from '../../env';
import { inside, type Pt } from './map-data';
import type { GameMap, TownStyle } from '../types';

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** the default look (Shibuya's): wall panels in slate blues, teal, plum and warm greys, neon signs */
export const DEFAULT_STYLE: TownStyle = {
  walls: ['#3e4f7a', '#2f3d63', '#4a5f8f', '#2f6a78', '#3c7d80', '#5b3f78', '#74507e', '#8a4a5a', '#6e7896', '#9a6a4a', '#283456', '#5a6f9a', '#b07a3c', '#3a8a8a'],
  trim: ['#1c2233', '#9aa6c0', '#181d2b', '#c4ccda', '#2a3350', '#e0b040'],
  glass: '#1c2433',
  pipes: ['#5d6577', '#7a5a4a', '#3f4a5f', '#8a8f9c', '#4f6a6a'],
  awnings: ['#c9302c', '#1d6fb8', '#e8e4da', '#2b2f38', '#3f9a5a', '#e86a1c', '#7a3f8f'],
  lit: ['#ffd98a', '#ffe7a8', '#bfe8ff', '#7ff3ff', '#ff9ee8', '#fff3c4'],
  neon: ['#ff3fd1', '#26e3ff', '#ffc531', '#5dff8a', '#ff6a1f', '#b18cff', '#ff3b3b', '#7ff3ff'],
  road: '#2b303d',
  paving: '#5b6376',
  kerb: '#6f7890',
  grass: '#3f7a56',
};
const styleOf = (g: GameMap): TownStyle => ({ ...DEFAULT_STYLE, ...g.style });

/** the map the town is drawn for, given to every part by <Town> */
const TownMap = createContext<GameMap | null>(null);
const useMap = () => {
  const g = useContext(TownMap);
  if (!g) throw new Error('kit town parts must be inside <Town>');
  return g;
};

const plotArea = (r: Pt[]) =>
  r.reduce((s, p, i) => {
    const q = r[(i + 1) % r.length];
    return s + p[0] * -q[1] - q[0] * -p[1];
  }, 0) / 2;
/** rings anticlockwise on the plot, so (-dz, dx) along an edge points out of the building */
const ccwPlot = (r: Pt[]) => (plotArea(r) < 0 ? r.slice().reverse() : r);

/* ------------------------------------------------------------- mesh building */

type Mesh = { p: number[]; n: number[]; c: number[] };
const newMesh = (): Mesh => ({ p: [], n: [], c: [] });
const _c = new THREE.Color();

/** a box, centred at (x, y, z), sizes along its own x / y / z, turned yaw about y, flat colour */
function box(m: Mesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, col: string | THREE.Color) {
  _c.set(col);
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const T = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs];
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  // each face: its normal (local) and four corners, anticlockwise seen from outside
  const faces: [[number, number, number], [number, number, number][]][] = [
    [[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]],
    [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
    [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]],
    [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
    [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
    [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
  ];
  for (const [nl, q] of faces) {
    const nw = [nl[0] * cs + nl[2] * sn, nl[1], -nl[0] * sn + nl[2] * cs];
    // a little shade on the sides, as baked-in light, the way low-poly packs paint their atlases
    const k = nl[1] > 0 ? 1.08 : nl[1] < 0 ? 0.6 : nl[0] !== 0 ? 0.88 : 1;
    const w = q.map((v) => T(v[0], v[1], v[2]));
    for (const i of [0, 1, 2, 0, 2, 3]) {
      m.p.push(...w[i]);
      m.n.push(...nw);
      m.c.push(_c.r * k, _c.g * k, _c.b * k);
    }
  }
}

function toGeometry(m: Mesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3));
  return g;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const _d = new THREE.Vector3();
type Inst = { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; col?: string; dir?: [number, number, number] };

/** fill an instanced mesh from a list */
function useInstances(ref: RefObject<THREE.InstancedMesh | null>, list: Inst[]) {
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    list.forEach((it, i) => {
      if (it.dir) q.setFromUnitVectors(X_AXIS, _d.set(...it.dir).normalize());
      else q.setFromAxisAngle(up, it.yaw);
      m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx, it.sy, it.sz));
      mesh.setMatrixAt(i, m);
      if (it.col) mesh.setColorAt(i, c.set(it.col));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ref, list]);
}

/* ------------------------------------------------------------- neon sign atlas */

// shop names come from OpenStreetMap (MAP.pois); each name gets a slot in one 2048 px atlas:
// wall boards 256 x 64 (8 across, 24 rows), blade signs 64 x 256 along the bottom (32 across)
const BOARDS = 192;
const BLADES = 32;

function signAtlas(boards: string[], blades: string[], NEON_COLS: string[]) {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0d14';
  g.fillRect(0, 0, S, S);
  const FONT = '"Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",system-ui,sans-serif';
  const glowText = (t: string, x: number, y: number, size: number, col: string, maxW: number) => {
    g.font = `800 ${size}px ${FONT}`;
    const k = Math.min(1, maxW / Math.max(1, g.measureText(t).width));
    g.save();
    g.translate(x, y);
    g.scale(k, 1);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = col;
    g.shadowBlur = size * 0.3;
    g.fillStyle = col;
    g.fillText(t, 0, 0);
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.55;
    g.fillText(t, 0, 0);
    g.restore();
  };
  const frame = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = '#10131d';
    g.fillRect(x + 2, y + 2, w - 4, h - 4);
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.shadowColor = col;
    g.shadowBlur = 8;
    g.strokeRect(x + 5, y + 5, w - 10, h - 10);
    g.shadowBlur = 0;
  };
  boards.forEach((name, j) => {
    const col = NEON_COLS[Math.floor(hash(name) * NEON_COLS.length)];
    const x = (j % 8) * 256;
    const y = Math.floor(j / 8) * 64;
    frame(x, y, 256, 64, col);
    glowText(name, x + 128, y + 33, 34, col, 230);
  });
  blades.forEach((name, i) => {
    const col = NEON_COLS[Math.floor(hash(name + '|') * NEON_COLS.length)];
    const x = i * 64;
    const y = 1536;
    frame(x, y, 64, 512, col);
    const chars = [...name.replace(/\s+/g, '')].slice(0, 9);
    const step = Math.min(54, 480 / chars.length);
    chars.forEach((ch, k) => glowText(ch, x + 32, y + 16 + step * (k + 0.5), Math.min(46, step * 0.9), col, 52));
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const boardUV = (j: number) => {
  const col = j % 8;
  const row = Math.floor(j / 8);
  const v1 = 1 - (row * 64) / 2048;
  return [col / 8, v1 - 64 / 2048, (col + 1) / 8, v1] as const;
};
const bladeUV = (i: number) => [i / 32, 0, (i + 1) / 32, 512 / 2048] as const;

/** each shop goes on the nearest wall of a building that has shops, with its distance along that wall */
function shopsByWall(MAP: GameMap['data']) {
  const walls = new Map<string, { n: string; t: number }[]>();
  const rings = MAP.buildings.filter((b) => b.min < 0.5 && b.h > 4.5 && !b.noShops).map((b) => ({ id: b.id, ring: ccwPlot(b.r) }));
  for (const p of MAP.pois) {
    let best: { key: string; t: number; d: number } | null = null;
    for (const { id, ring } of rings)
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const q = ring[(i + 1) % ring.length];
        const dx = q[0] - a[0];
        const dz = q[1] - a[1];
        const L2 = dx * dx + dz * dz;
        if (L2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / L2));
        const d = Math.hypot(a[0] + dx * t - p.x, a[1] + dz * t - p.z);
        if (!best || d < best.d) best = { key: `${id}|${i}`, t: t * Math.sqrt(L2), d };
      }
    if (best && best.d < 9) {
      const list = walls.get(best.key) ?? [];
      list.push({ n: p.n, t: best.t });
      walls.set(best.key, list);
    }
  }
  for (const list of walls.values()) list.sort((a, b) => a.t - b.t);
  return walls;
}

type Quads = { p: number[]; uv: number[] };
/** a textured rectangle facing horizontal normal n, centred at (x, y, z), w wide, h tall */
function quad(q: Quads, x: number, y: number, z: number, w: number, h: number, nx: number, nz: number, uv: readonly [number, number, number, number]) {
  const rx = nz; // the viewer's right, looking at the face
  const rz = -nx;
  const bl = [x - rx * w / 2, y - h / 2, z - rz * w / 2];
  const br = [x + rx * w / 2, y - h / 2, z + rz * w / 2];
  const tr = [x + rx * w / 2, y + h / 2, z + rz * w / 2];
  const tl = [x - rx * w / 2, y + h / 2, z - rz * w / 2];
  const [u0, v0, u1, v1] = uv;
  q.p.push(...bl, ...br, ...tr, ...bl, ...tr, ...tl);
  q.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/* ------------------------------------------------------------- the town, generated once */

function buildTown(g: GameMap) {
  const MAP = g.data;
  const FLOOR = MAP.meta.level;
  const { walls: WALLS, trim: TRIM, pipes: PIPE, awnings: AWNING, lit: LIT } = styleOf(g);
  const shell = newMesh(); // walls, ledges, pilasters, parapets, sign frames
  const roofs = newMesh();
  const windowsDark: Inst[] = [];
  const holoSpots: { x: number; z: number; y: number; k: number; size: number }[] = [];
  const windowsLit: Inst[] = [];
  const sills: Inst[] = [];
  const ac: Inst[] = [];
  const tanks: Inst[] = [];
  const masts: Inst[] = [];
  const signs: Quads = { p: [], uv: [] };
  const shops: Quads = { p: [], uv: [] };
  const walls = shopsByWall(MAP);
  const boardNames: string[] = [];
  const bladeNames: string[] = [];
  const boardSlot = (n: string) => {
    let k = boardNames.indexOf(n);
    if (k < 0 && boardNames.length < BOARDS) k = boardNames.push(n) - 1;
    return k;
  };

  for (const b of MAP.buildings) {
    const ring = ccwPlot(b.r);
    if (ring.length < 3) continue;
    const r = rng(Math.floor(hash(b.id) * 1e9));
    const y0 = b.min;
    const y1 = b.h;
    const wall = new THREE.Color(b.c ?? WALLS[Math.floor(r() * WALLS.length)]);
    const trim = TRIM[Math.floor(r() * TRIM.length)];
    const plain = b.t === 'train_station' || b.id === 'w136691386' || b.id === 'w55895868';
    const lifted = y0 > 0.5;
    const tall = y1 - y0;
    const shopsHere = !lifted && y1 > 4.5 && !b.noShops;
    // lit share: more windows lit on taller, office-like buildings
    const litShare = 0.35 + r() * 0.3;
    const winW = 1.1 + r() * 0.9;
    const winStyle = r(); // < .3: ribbon windows, else separate windows

    // the two longest faces carry blade signs
    const byLength = ring
      .map((a, i) => ({ i, L: Math.hypot(ring[(i + 1) % ring.length][0] - a[0], ring[(i + 1) % ring.length][1] - a[1]) }))
      .sort((x, y) => y.L - x.L);
    const bladeFaces = new Set(byLength.slice(0, 2).filter((f) => f.L > 6).map((f) => f.i));

    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const q = ring[(i + 1) % ring.length];
      const dx = q[0] - a[0];
      const dz = q[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 0.05) continue;
      const ux = dx / L;
      const uz = dz / L;
      const nx = -uz; // outward
      const nz = ux;
      const yaw = Math.atan2(-dz, dx); // a box's local x along the edge, local z outward
      const mx = (a[0] + q[0]) / 2;
      const mz = (a[1] + q[1]) / 2;
      // the wall itself, as a thin slab just inside the outline
      box(shell, mx - nx * 0.15, (y0 + y1) / 2, mz - nz * 0.15, L, tall, 0.3, yaw, wall);
      // corner pilaster
      if (!plain && tall > 6) box(shell, a[0] - nx * 0.05, (y0 + y1) / 2, a[1] - nz * 0.05, 0.7, tall, 0.7, yaw, trim);
      if (lifted) continue;
      // ledges: over the shops, every third floor, and a cornice at the top
      const ledges: number[] = [];
      if (shopsHere) ledges.push(4.0);
      for (let f = 3; f * FLOOR < y1 - 2; f += 3) ledges.push(f * FLOOR);
      for (const ly of ledges) box(shell, mx + nx * 0.12, ly, mz + nz * 0.12, L + 0.3, 0.28, 0.55, yaw, trim);
      if (y1 > 3) {
        box(shell, mx + nx * 0.1, y1 - 0.2, mz + nz * 0.1, L + 0.4, 0.4, 0.6, yaw, trim);
        // parapet round the roof
        box(shell, mx - nx * 0.15, y1 + 0.45, mz - nz * 0.15, L, 0.9, 0.3, yaw, wall.clone().multiplyScalar(0.85));
      }
      // windows, floor by floor, from the first floor up
      if (!plain && L > 2.4 && y1 > 6) {
        const n = Math.max(1, Math.floor(L / 3));
        const firstFloor = shopsHere ? 1 : 0;
        for (let f = firstFloor; (f + 1) * FLOOR <= y1 - 0.6; f++) {
          const wy = f * FLOOR + FLOOR * 0.55;
          if (winStyle < 0.3) {
            // a ribbon of glass along the floor
            const lit = r() < litShare;
            const it = { x: mx + nx * 0.04, y: wy, z: mz + nz * 0.04, sx: L - 1.2, sy: FLOOR * 0.5, sz: 0.12, yaw };
            (lit ? windowsLit : windowsDark).push(lit ? { ...it, col: LIT[Math.floor(r() * LIT.length)] } : it);
            sills.push({ x: mx + nx * 0.12, y: wy - FLOOR * 0.27, z: mz + nz * 0.12, sx: L - 1, sy: 0.12, sz: 0.3, yaw });
            continue;
          }
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n;
            const x = a[0] + dx * t;
            const z = a[1] + dz * t;
            const lit = r() < litShare;
            const it = { x: x + nx * 0.06, y: wy, z: z + nz * 0.06, sx: winW, sy: FLOOR * 0.48, sz: 0.14, yaw };
            (lit ? windowsLit : windowsDark).push(lit ? { ...it, col: LIT[Math.floor(r() * LIT.length)] } : it);
            sills.push({ x: x + nx * 0.14, y: wy - FLOOR * 0.27, z: z + nz * 0.14, sx: winW + 0.3, sy: 0.12, sz: 0.3, yaw });
          }
        }
      }
      // services on the wall: a drainpipe by the corner, sometimes a duct along a floor, AC units under windows
      if (!plain && L > 4 && tall > 6) {
        const pc = PIPE[Math.floor(r() * PIPE.length)];
        if (r() < 0.5) {
          const t = r() < 0.5 ? 0.06 : 0.94;
          const px = a[0] + dx * t + nx * 0.3;
          const pz = a[1] + dz * t + nz * 0.3;
          box(shell, px, y1 / 2, pz, 0.22, y1, 0.22, yaw, pc);
          for (let by = 2; by < y1; by += 3) box(shell, px - nx * 0.12, by, pz - nz * 0.12, 0.34, 0.12, 0.2, yaw, '#2a3142');
        }
        if (y1 > 9 && r() < 0.35) {
          const dy = FLOOR * (2 + Math.floor(r() * Math.max(1, y1 / FLOOR - 3))) + 0.15;
          box(shell, mx + nx * 0.4, dy, mz + nz * 0.4, L * (0.5 + r() * 0.4), 0.4, 0.4, yaw, pc);
        }
        const floors = Math.floor(y1 / FLOOR);
        for (let f = shopsHere ? 1 : 0; f < floors - 1; f++)
          if (r() < 0.22) {
            const t = 0.1 + r() * 0.8;
            box(shell, a[0] + dx * t + nx * 0.42, f * FLOOR + 0.42, a[1] + dz * t + nz * 0.42, 0.85, 0.6, 0.5, yaw, '#c4c9d2');
          }
      }
      // shopfront: a lit glass band under the ledge
      if (shopsHere && L > 2.5) {
        const h = 3.2;
        quad(shops, mx + nx * 0.05, 0.15 + h / 2, mz + nz * 0.05, L - 0.4, h, nx, nz, [hash(b.id + i) * 0.8, 0, hash(b.id + i) * 0.8 + Math.min(1, L / 36), 1]);
      }
      // a canopy over the shopfront, in one of the street's colours
      if (shopsHere && L > 3) box(shell, mx + nx * 0.7, 3.75, mz + nz * 0.7, L - 0.6, 0.18, 1.3, yaw, AWNING[Math.floor(r() * AWNING.length)]);
      // a name board over each shop on this wall, as OpenStreetMap names it
      const here = shopsHere ? walls.get(`${b.id}|${i}`) : undefined;
      if (here) {
        here.forEach((p, k) => {
          const slot = boardSlot(p.n);
          if (slot < 0) return;
          const prev = k > 0 ? here[k - 1].t : -Infinity;
          const next = k < here.length - 1 ? here[k + 1].t : Infinity;
          const room = Math.min(p.t - prev, next - p.t, 2 * Math.min(p.t, L - p.t) + 2);
          const w = Math.max(2, Math.min(5.2, room * 0.92, L - 0.4));
          const t = Math.max(w / 2 + 0.2, Math.min(L - w / 2 - 0.2, p.t));
          const bx = a[0] + ux * t + nx * 0.3;
          const bz = a[1] + uz * t + nz * 0.3;
          box(shell, bx - nx * 0.08, 4.9, bz - nz * 0.08, w + 0.2, w / 4 + 0.2, 0.2, yaw, '#151925');
          quad(signs, bx + nx * 0.03, 4.9, bz + nz * 0.03, w, w / 4, nx, nz, boardUV(slot));
        });
      }
      // a blade sign standing out from the wall, high up, on the longest face of taller buildings
      const bladeName = MAP.pois.length ? [...walls.entries()].find(([key, list]) => key.startsWith(b.id + '|') && list.some((p) => !bladeNames.includes(p.n)))?.[1].find((p) => !bladeNames.includes(p.n))?.n : undefined;
      if (bladeFaces.has(i) && y1 > 10 && !plain && bladeName && bladeNames.length < BLADES) {
        const s = 0.2 + r() * 0.6;
        const x = a[0] + dx * s;
        const z = a[1] + dz * s;
        const hgt = Math.min(9, y1 - 6);
        const cy = 5.5 + hgt / 2;
        const out = 1.1;
        const cx = x + nx * out;
        const cz = z + nz * out;
        box(shell, cx, cy, cz, 0.25, hgt + 0.3, 1.5, yaw, '#151925');
        box(shell, x + nx * 0.25, cy + hgt / 2 - 0.3, z + nz * 0.25, 0.15, 0.15, 0.6, yaw, '#5d6577');
        box(shell, x + nx * 0.25, cy - hgt / 2 + 0.3, z + nz * 0.25, 0.15, 0.15, 0.6, yaw, '#5d6577');
        const uv = bladeUV(bladeNames.push(bladeName) - 1);
        quad(signs, cx + ux * 0.14, cy, cz + uz * 0.14, 1.3, hgt, ux, uz, uv);
        quad(signs, cx - ux * 0.14, cy, cz - uz * 0.14, 1.3, hgt, -ux, -uz, uv);
      }
    }

    // roof, and the underside of anything lifted off the ground (sky bridges)
    _c.copy(wall).multiplyScalar(0.55);
    const contour = ring.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const t of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const [p, q2, r2] = t.map((k) => ring[k]);
      const cross = (q2[0] - p[0]) * (r2[1] - p[1]) - (q2[1] - p[1]) * (r2[0] - p[0]);
      const tri = cross < 0 ? [p, q2, r2] : [p, r2, q2];
      for (const v of tri) {
        roofs.p.push(v[0], y1, v[1]);
        roofs.n.push(0, 1, 0);
        roofs.c.push(_c.r, _c.g, _c.b);
      }
      if (lifted)
        for (const v of [tri[0], tri[2], tri[1]]) {
          roofs.p.push(v[0], y0, v[1]);
          roofs.n.push(0, -1, 0);
          roofs.c.push(_c.r * 0.6, _c.g * 0.6, _c.b * 0.6);
        }
    }

    if (!lifted && y1 > 18 && !plain) {
      const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length;
      const cz = ring.reduce((t, p) => t + p[1], 0) / ring.length;
      if (inside(ring, cx, cz) && Math.abs(plotArea(ring)) > 180) holoSpots.push({ x: cx, z: cz, y: y1, k: Math.floor(r() * 8), size: 7 + r() * 5 });
    }
    // rooftop clutter
    if (!lifted && y1 > 6) {
      const area = Math.abs(plotArea(ring));
      const xs = ring.map((p) => p[0]);
      const zs = ring.map((p) => p[1]);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const want = Math.min(10, Math.floor(area / 70));
      let placed = 0;
      for (let tries = 0; tries < want * 6 && placed < want; tries++) {
        const x = x0 + r() * (x1 - x0);
        const z = z0 + r() * (z1 - z0);
        // keep clear of the parapet
        if (!inside(ring, x, z) || !inside(ring, x + 1.5, z) || !inside(ring, x - 1.5, z) || !inside(ring, x, z + 1.5) || !inside(ring, x, z - 1.5)) continue;
        placed++;
        const kind = r();
        const yaw = Math.floor(r() * 4) * (Math.PI / 2) + 0.35 * (r() - 0.5);
        if (kind < 0.55) ac.push({ x, y: y1 + 0.55, z, sx: 1.6, sy: 1.1, sz: 1.1, yaw, col: ['#9aa3b5', '#7d8698', '#b8bfcc'][Math.floor(r() * 3)] });
        else if (kind < 0.8) tanks.push({ x, y: y1 + 1.3, z, sx: 1, sy: 1, sz: 1, yaw, col: ['#c8ccd4', '#5f8ea0', '#8a6f8f'][Math.floor(r() * 3)] });
        else masts.push({ x, y: y1 + 2.5, z, sx: 1, sy: 1, sz: 1, yaw });
      }
    }
  }

  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(signs.p, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(signs.uv, 2));
  const shg = new THREE.BufferGeometry();
  shg.setAttribute('position', new THREE.Float32BufferAttribute(shops.p, 3));
  shg.setAttribute('uv', new THREE.Float32BufferAttribute(shops.uv, 2));
  holoSpots.sort((p, q) => q.y - p.y);
  return { boardNames, bladeNames, holoSpots: holoSpots.slice(0, 14), shell: toGeometry(shell), roofs: toGeometry(roofs), windowsDark, windowsLit, sills, ac, tanks, masts, signs: sg, shops: shg };
}

const townCache = new WeakMap<GameMap, ReturnType<typeof buildTown>>();
/** each map's town is generated once and shared (buildings, holograms) */
const getTown = (g: GameMap) => {
  let t = townCache.get(g);
  if (!t) townCache.set(g, (t = buildTown(g)));
  return t;
};

/** shopfronts: glazed ground floors with fascias and lit interiors, eight to a texture */
function shopTexture() {
  const W = 1024;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(11);
  const FASCIA = ['#ff3fd1', '#26e3ff', '#ffc531', '#e8e4da', '#ff6a1f', '#5dff8a', '#b18cff', '#ffffff'];
  const GLOW = ['#fff3c4', '#ffe7a8', '#ffd98a', '#e9f4ff', '#ffd1f2', '#d6fbff'];
  for (let i = 0; i < 8; i++) {
    const x = i * (W / 8);
    const w = W / 8;
    g.fillStyle = '#1a1e29';
    g.fillRect(x, 0, w, H);
    g.fillStyle = FASCIA[Math.floor(r() * FASCIA.length)];
    g.fillRect(x + 3, 4, w - 6, 20);
    g.fillStyle = GLOW[Math.floor(r() * GLOW.length)];
    g.fillRect(x + 8, 32, w - 16, H - 34);
    g.fillStyle = 'rgba(20,24,34,0.55)';
    for (let k = 0; k < 4; k++) g.fillRect(x + 12 + r() * (w - 34), 50 + r() * 30, 10, H - 60);
    g.fillStyle = '#2a3040';
    g.fillRect(x + w / 2 - 2, 32, 4, H - 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------- streets */

/** raised pavements, lane dashes and street lamps */
function buildStreets(g: GameMap) {
  const MAP = g.data;
  const { onRoad, hitsBuilding } = g.collision;
  const dashes: Inst[] = [];
  const lamps: Inst[] = [];
  let side = 1;
  for (const line of MAP.centerlines) {
    let carry = 0;
    let lampCarry = 10;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 0.1) continue;
      const yaw = Math.atan2(-dz, dx);
      for (let s = carry; s < L; s += 7) {
        const x = a[0] + (dx * s) / L;
        const z = a[1] + (dz * s) / L;
        if (onRoad(x, z)) dashes.push({ x, y: 0.035, z, sx: 3, sy: 0.02, sz: 0.16, yaw });
        carry = s + 7 - L;
      }
      // lamps every 24 m, alternating sides, set on the first pavement found beside the road
      for (let s = lampCarry; s < L; s += 24) {
        const x = a[0] + (dx * s) / L;
        const z = a[1] + (dz * s) / L;
        const nx = -dz / L;
        const nz = dx / L;
        for (let o = 3; o < 14; o += 0.5) {
          const lx = x + nx * o * side;
          const lz = z + nz * o * side;
          if (!onRoad(lx, lz) && !hitsBuilding(lx, lz, 0.6)) {
            // the arm (local x) reaches back over the road
            lamps.push({ x: lx, y: 0.12, z: lz, sx: 1, sy: 1, sz: 1, yaw: Math.atan2(nz * side, -nx * side) });
            break;
          }
        }
        side = -side;
        lampCarry = s + 24 - L;
      }
    }
  }
  return { dashes, lamps };
}

/** an area (polygons with holes) as a slab of thickness h, its top at y */
function slabGeometry(polys: Pt[][][], y: number, h: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (const poly of polys) {
    const shape = new THREE.Shape(poly[0].map((p) => new THREE.Vector2(p[0], -p[1])));
    for (const hole of poly.slice(1)) shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p[0], -p[1]))));
    const g = h > 0 ? new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y - h, 0);
    parts.push(g.index ? g.toNonIndexed() : g.clone());
    g.dispose();
  }
  const out = parts.length ? mergeGeometries(parts) : new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  return out;
}

/* ------------------------------------------------------------- components */

function Many({ list, children, castShadow }: { list: Inst[]; children: ReactNode; castShadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useInstances(ref, list);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, list.length]} castShadow={castShadow} frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

function Buildings({ low }: { low: boolean }) {
  const g = useMap();
  const town = useMemo(() => getTown(g), [g]);
  const S = useMemo(() => styleOf(g), [g]);
  const mats = useMemo(
    () => ({
      shell: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.72, metalness: 0.12 }),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }),
      glass: new THREE.MeshStandardMaterial({ color: S.glass, roughness: 0.18, metalness: 0.6, flatShading: true }),
      lit: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
      sill: new THREE.MeshStandardMaterial({ color: '#2a3142', roughness: 0.6, flatShading: true }),
      signs: new THREE.MeshBasicMaterial({ map: signAtlas(town.boardNames, town.bladeNames, S.neon), toneMapped: false, side: THREE.DoubleSide }),
      shops: new THREE.MeshBasicMaterial({ map: shopTexture(), toneMapped: false }),
      props: new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.6, metalness: 0.25 }),
      mast: new THREE.MeshStandardMaterial({ color: '#7d8698', flatShading: true, roughness: 0.5, metalness: 0.5 }),
      blink: new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false }),
    }),
    [town, S],
  );
  useEffect(
    () =>
      onEnv(() => {
        const n = env.num.litWindows; // ~0.6 at night, small by day
        mats.lit.color.setScalar(0.12 + n * 2.6); // dim tinted glass by day, glowing at night
        mats.signs.color.setScalar(0.55 + env.num.glow * 0.45);
        mats.shops.color.setScalar(0.55 + n * 1.6);
      }),
    [mats],
  );
  // aircraft warning lights on the masts blink
  const red = useMemo(() => new THREE.Color('#ff3b3b'), []);
  useFrame(({ clock }) => mats.blink.color.copy(red).multiplyScalar(Math.sin(clock.elapsedTime * 3) > 0.3 ? 2.5 : 0.15));
  const mast = useMemo(() => {
    const m = newMesh();
    box(m, 0, 0, 0, 0.14, 5, 0.14, 0, '#7d8698');
    box(m, 0.5, -1, 0, 1, 0.08, 0.08, 0, '#7d8698');
    box(m, 0, -2.2, 0, 0.5, 0.5, 0.5, 0, '#4a5262');
    return toGeometry(m);
  }, []);
  return (
    <>
      <mesh geometry={town.shell} material={mats.shell} castShadow receiveShadow />
      <mesh geometry={town.roofs} material={mats.roof} receiveShadow />
      <mesh geometry={town.shops} material={mats.shops} />
      <mesh geometry={town.signs} material={mats.signs} />
      <Many list={town.windowsDark}>
        <boxGeometry />
        <primitive object={mats.glass} attach="material" />
      </Many>
      <Many list={town.windowsLit}>
        <boxGeometry />
        <primitive object={mats.lit} attach="material" />
      </Many>
      {!low && (
        <>
          <Many list={town.sills}>
            <boxGeometry />
            <primitive object={mats.sill} attach="material" />
          </Many>
          <Many list={town.ac} castShadow>
            <boxGeometry />
            <primitive object={mats.props} attach="material" />
          </Many>
          <Many list={town.tanks} castShadow>
            <cylinderGeometry args={[0.9, 0.9, 2, 8]} />
            <primitive object={mats.props} attach="material" />
          </Many>
          <Many list={town.masts}>
            <primitive object={mast} attach="geometry" />
            <primitive object={mats.mast} attach="material" />
          </Many>
          <Many list={town.masts.map((m) => ({ ...m, y: m.y + 2.6, sx: 0.25, sy: 0.25, sz: 0.25 }))}>
            <boxGeometry />
            <primitive object={mats.blink} attach="material" />
          </Many>
        </>
      )}
    </>
  );
}

function Streets({ low }: { low: boolean }) {
  const g = useMap();
  const MAP = g.data;
  const S = useMemo(() => styleOf(g), [g]);
  const { kerbs, lawns, road, paving, kerb, grass, dashes, lamps, lampGeo, bulb } = useMemo(() => {
    const s = buildStreets(g);
    const lg = newMesh();
    // a lamp: square post, an arm reaching out over the road, a flat head
    box(lg, 0, 3.2, 0, 0.18, 6.4, 0.18, 0, '#4a5262');
    box(lg, 0, 0.3, 0, 0.4, 0.6, 0.4, 0, '#353b49');
    box(lg, 0.9, 6.3, 0, 1.9, 0.12, 0.12, 0, '#4a5262');
    box(lg, 1.75, 6.15, 0, 0.8, 0.22, 0.4, 0, '#2c3240');
    return {
      ...s,
      kerbs: slabGeometry(g.data.walk, 0.15, 0.15),
      lawns: slabGeometry(g.data.lawns, 0.25, 0.25),
      road: new THREE.MeshStandardMaterial({ color: S.road, roughness: 0.6, flatShading: true }),
      paving: new THREE.MeshStandardMaterial({ color: S.paving, roughness: 0.8, flatShading: true }),
      kerb: new THREE.MeshStandardMaterial({ color: S.kerb, roughness: 0.75, flatShading: true }),
      grass: new THREE.MeshStandardMaterial({ color: S.grass, roughness: 0.9, flatShading: true }),
      lampGeo: toGeometry(lg),
      bulb: new THREE.MeshBasicMaterial({ color: '#bff6ff', toneMapped: false }),
    };
  }, [g, S]);
  useEffect(
    () =>
      onEnv(() => {
        road.roughness = 0.8 - env.wet * 0.6;
        paving.roughness = 0.9 - env.wet * 0.5;
        kerb.roughness = 0.85 - env.wet * 0.45;
        bulb.color.set('#bff6ff').multiplyScalar(0.4 + env.num.litWindows * 2.6);
      }),
    [road, paving, kerb, bulb],
  );
  const H = MAP.meta.half;
  const lampMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.4 }), []);
  const bulbs = useMemo(
    () =>
      lamps.map((l) => {
        const c = Math.cos(l.yaw);
        const s = Math.sin(l.yaw);
        return { x: l.x + 1.75 * c, y: 6.0, z: l.z - 1.75 * s, sx: 0.7, sy: 0.06, sz: 0.32, yaw: l.yaw };
      }),
    [lamps],
  );
  return (
    <>
      {/* the carriageway is the ground; pavements and plazas stand a kerb's height above it */}
      <mesh rotation-x={-Math.PI / 2} material={road} receiveShadow>
        <planeGeometry args={[H * 2, H * 2]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.05, 0]}>
        <planeGeometry args={[H * 2 + 800, H * 2 + 800]} />
        <meshStandardMaterial color="#141a26" roughness={0.9} />
      </mesh>
      <OffRoad paving={paving} />
      <mesh geometry={kerbs} material={kerb} receiveShadow />
      <mesh geometry={lawns} material={grass} receiveShadow />
      <Many list={dashes}>
        <boxGeometry />
        <meshStandardMaterial color="#f2c230" roughness={0.6} />
      </Many>
      <Crossings />
      {!low && (
        <>
          <Many list={lamps} castShadow>
            <primitive object={lampGeo} attach="geometry" />
            <primitive object={lampMat} attach="material" />
          </Many>
          <Many list={bulbs}>
            <boxGeometry />
            <primitive object={bulb} attach="material" />
          </Many>
        </>
      )}
    </>
  );
}

/** the ground between the roads and buildings that the map leaves blank: paved, a kerb high */
function OffRoad({ paving }: { paving: THREE.Material }) {
  // everything in the square that isn't road (worked out by the exporter)
  const g = useMap();
  const geo = useMemo(() => slabGeometry(g.data.blocks, 0.12, 0.12), [g]);
  return <mesh geometry={geo} material={paving} receiveShadow />;
}

/** zebra crossings: white bars across each mapped crossing, each bar running with the road */
function Crossings() {
  const g = useMap();
  const bars = useMemo(() => {
    const out: Inst[] = [];
    for (const [a, b] of g.data.crossings) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      const n = Math.max(2, Math.floor(L / 0.9));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        out.push({ x: a[0] + dx * t, y: 0.04, z: a[1] + dz * t, sx: 0.45, sy: 0.02, sz: 4, yaw: Math.atan2(-dz, dx) });
      }
    }
    return out;
  }, [g]);
  return (
    <Many list={bars}>
      <boxGeometry />
      <meshStandardMaterial color="#e9e9e4" roughness={0.6} />
    </Many>
  );
}

/** low-poly trees: a square trunk and a faceted crown */
function Trees() {
  const g = useMap();
  const { trunks, crowns } = useMemo(() => {
    const t: Inst[] = [];
    const c: Inst[] = [];
    for (const p of g.data.trees) {
      const s = 0.85 + hash(p.join()) * 0.4;
      t.push({ x: p[0], y: 1.6 * s + 0.25, z: p[1], sx: s, sy: s, sz: s, yaw: hash(p.join() + 'y') * 6 });
      c.push({ x: p[0], y: 4.4 * s + 0.25, z: p[1], sx: 2.4 * s, sy: 2.2 * s, sz: 2.4 * s, yaw: hash(p.join() + 'c') * 6 });
    }
    return { trunks: t, crowns: c };
  }, [g]);
  return (
    <>
      <Many list={trunks} castShadow>
        <cylinderGeometry args={[0.16, 0.22, 3.2, 5]} />
        <meshStandardMaterial color="#5a4636" roughness={0.9} flatShading />
      </Many>
      <Many list={crowns} castShadow>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#3f8a5a" roughness={0.85} flatShading />
      </Many>
    </>
  );
}

/** traffic signals: a pole and a lamp box, red and green by turns, every crossing green at once */
function Signals() {
  const g = useMap();
  const { poles, heads } = useMemo(
    () => ({
      poles: g.data.signals.map((p) => ({ x: p[0], y: 1.75, z: p[1], sx: 1, sy: 1, sz: 1, yaw: 0 })),
      heads: g.data.signals.map((p) => ({ x: p[0], y: 3.3, z: p[1], sx: 1, sy: 1, sz: 1, yaw: 0 })),
    }),
    [g],
  );
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff4a3d', toneMapped: false }), []);
  useFrame(({ clock }) => {
    const green = clock.elapsedTime % 60 > 40;
    lamp.color.set(green ? '#38e08a' : '#ff4a3d').multiplyScalar(1.6);
  });
  return (
    <>
      <Many list={poles}>
        <boxGeometry args={[0.16, 3.2, 0.16]} />
        <meshStandardMaterial color="#5d6577" roughness={0.5} metalness={0.4} flatShading />
      </Many>
      <Many list={heads}>
        <boxGeometry args={[0.4, 0.75, 0.4]} />
        <primitive object={lamp} attach="material" />
      </Many>
    </>
  );
}

/* ------------------------------------------------------------- cables */

/** wires strung across the streets from wall to wall, sagging, every 11 m or so; a few glow */
function buildCables(g: GameMap) {
  const MAP = g.data;
  const { hitsBuilding } = g.collision;
  const NEON_COLS = styleOf(g).neon;
  const dark: Inst[] = [];
  const glow: Inst[] = [];
  const r = rng(23);
  const wallAt = (x: number, z: number, nx: number, nz: number) => {
    for (let o = 2; o < 26; o += 0.5) if (hitsBuilding(x + nx * o, z + nz * o, 0.05)) return o - 0.2;
    return null;
  };
  for (const line of MAP.centerlines) {
    let carry = 5;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz);
      if (L < 0.1) continue;
      const nx = -dz / L;
      const nz = dx / L;
      let s = carry;
      for (; s < L; s += 9 + r() * 5) {
        const x = a[0] + (dx * s) / L;
        const z = a[1] + (dz * s) / L;
        const oL = wallAt(x, z, nx, nz);
        const oR = wallAt(x, z, -nx, -nz);
        if (oL === null || oR === null || oL + oR > 40) continue;
        const wires = 1 + Math.floor(r() * 3);
        for (let w = 0; w < wires; w++) {
          // each wire leaves the walls at its own height, a little skewed along the street
          const skew = (r() - 0.5) * 4;
          const p0: [number, number, number] = [x + nx * oL, 5.5 + r() * 4.5, z + nz * oL];
          const p1: [number, number, number] = [x - nx * oR + (dx / L) * skew, 5.5 + r() * 4.5, z - nz * oR + (dz / L) * skew];
          const sag = 0.5 + r() * 1.3;
          const lit = r() < 0.12;
          const col = NEON_COLS[Math.floor(r() * NEON_COLS.length)];
          const N = 8;
          let prev = p0;
          for (let k = 1; k <= N; k++) {
            const t = k / N;
            const pt: [number, number, number] = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t];
            const d: [number, number, number] = [pt[0] - prev[0], pt[1] - prev[1], pt[2] - prev[2]];
            const len = Math.hypot(...d);
            const seg = { x: (pt[0] + prev[0]) / 2, y: (pt[1] + prev[1]) / 2, z: (pt[2] + prev[2]) / 2, sx: len + 0.02, sy: lit ? 0.07 : 0.045, sz: lit ? 0.07 : 0.045, yaw: 0, dir: d };
            (lit ? glow : dark).push(lit ? { ...seg, col } : seg);
            prev = pt;
          }
        }
      }
      carry = s - L;
    }
  }
  return { dark, glow };
}

function Cables() {
  const g = useMap();
  const { dark, glow } = useMemo(() => buildCables(g), [g]);
  const glowMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), []);
  useEffect(() => onEnv(() => glowMat.color.setScalar(0.5 + env.num.glow * 0.5)), [glowMat]);
  return (
    <>
      <Many list={dark}>
        <boxGeometry />
        <meshStandardMaterial color="#14171f" roughness={0.8} />
      </Many>
      <Many list={glow}>
        <boxGeometry />
        <primitive object={glowMat} attach="material" />
      </Many>
    </>
  );
}

/* ------------------------------------------------------------- holograms */

/** eight original hologram pictures, glowing line drawings with scanlines, 256 px each in a 4 x 2 sheet */
function holoAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  const cols = ['#5ef6ff', '#ff5ad8', '#ffd25e', '#7dff9e', '#b18cff', '#5ef6ff', '#ff8a3d', '#ff5ad8'];
  const draw = (k: number) => {
    const ox = (k % 4) * 256;
    const oy = Math.floor(k / 4) * 256;
    g.save();
    g.translate(ox + 128, oy + 128);
    g.strokeStyle = g.fillStyle = cols[k];
    g.lineWidth = 7;
    g.lineJoin = g.lineCap = 'round';
    g.shadowColor = cols[k];
    g.shadowBlur = 18;
    g.beginPath();
    if (k === 0) {
      // koi
      g.ellipse(-10, 0, 70, 30, 0, 0, Math.PI * 2);
      g.moveTo(55, 0); g.lineTo(100, -35); g.lineTo(90, 0); g.lineTo(100, 35); g.closePath();
      g.moveTo(-20, 28); g.lineTo(0, 55); g.lineTo(15, 28);
      g.stroke();
      g.beginPath(); g.arc(-55, -8, 6, 0, Math.PI * 2); g.fill();
    } else if (k === 1) {
      // cat face
      g.arc(0, 15, 70, 0, Math.PI * 2);
      g.moveTo(-60, -20); g.lineTo(-50, -95); g.lineTo(-15, -50);
      g.moveTo(60, -20); g.lineTo(50, -95); g.lineTo(15, -50);
      g.moveTo(-30, 5); g.arc(-30, 5, 10, 0, Math.PI * 2);
      g.moveTo(40, 5); g.arc(30, 5, 10, 0, Math.PI * 2);
      g.moveTo(-90, 30); g.lineTo(-40, 35); g.moveTo(90, 30); g.lineTo(40, 35);
      g.stroke();
    } else if (k === 2) {
      // ringed planet
      g.arc(0, 0, 55, 0, Math.PI * 2);
      g.stroke();
      g.beginPath(); g.ellipse(0, 0, 110, 28, -0.35, 0, Math.PI * 2); g.stroke();
    } else if (k === 3) {
      // a bowl of noodles with steam
      g.moveTo(-90, 0); g.lineTo(90, 0); g.arc(0, 0, 90, 0, Math.PI); g.closePath();
      for (const x of [-40, 0, 40]) { g.moveTo(x, -20); g.bezierCurveTo(x - 25, -50, x + 25, -70, x, -100); }
      g.moveTo(40, -10); g.lineTo(110, -90); g.moveTo(55, -5); g.lineTo(120, -75);
      g.stroke();
    } else if (k === 4) {
      // the word NEON in big outline letters
      g.font = '900 92px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 4; g.strokeText('NEON', 0, -10);
      g.font = '700 34px "Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif'; g.fillText('ネオン街', 0, 60);
    } else if (k === 5) {
      // heart
      g.moveTo(0, 80); g.bezierCurveTo(-120, -10, -60, -100, 0, -40); g.bezierCurveTo(60, -100, 120, -10, 0, 80);
      g.stroke();
    } else if (k === 6) {
      // crystal
      g.moveTo(0, -110); g.lineTo(70, -30); g.lineTo(0, 110); g.lineTo(-70, -30); g.closePath();
      g.moveTo(-70, -30); g.lineTo(70, -30); g.moveTo(0, -110); g.lineTo(-25, -30); g.lineTo(0, 110); g.lineTo(25, -30); g.lineTo(0, -110);
      g.stroke();
    } else {
      // a dancer
      g.arc(0, -80, 18, 0, Math.PI * 2);
      g.moveTo(0, -60); g.lineTo(-5, 20); g.moveTo(0, -45); g.lineTo(-60, -90); g.moveTo(0, -45); g.lineTo(55, -20); g.lineTo(80, -60);
      g.moveTo(-5, 20); g.lineTo(-50, 60); g.lineTo(-40, 105); g.moveTo(-5, 20); g.lineTo(35, 100);
      g.stroke();
    }
    g.restore();
  };
  for (let k = 0; k < 8; k++) draw(k);
  // scanlines
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (let y = 0; y < 512; y += 4) g.fillRect(0, y, 1024, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const holoMaterial = (map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

/** a hologram on a rooftop: a projector, a faint beam and two crossed picture planes turning slowly */
function RoofHolo({ x, y, z, k, size, atlas, phase }: { x: number; y: number; z: number; k: number; size: number; atlas: THREE.Texture; phase: number }) {
  const spin = useRef<THREE.Group>(null);
  const mat = useMemo(() => {
    const t = atlas.clone();
    t.repeat.set(0.25, 0.5);
    t.offset.set((k % 4) * 0.25, Math.floor(k / 4) === 0 ? 0.5 : 0);
    t.needsUpdate = true;
    return holoMaterial(t);
  }, [atlas, k]);
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ color: '#5ef6ff', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime + phase;
    if (spin.current) {
      spin.current.rotation.y += dt * 0.35;
      spin.current.position.y = size * 0.55 + 1.5 + Math.sin(t * 0.8) * 0.4;
    }
    // a steady shimmer, and now and then a glitch
    const glitch = Math.sin(t * 13.1) * Math.sin(t * 7.7) > 0.93;
    mat.opacity = glitch ? 0.25 : 0.8 + Math.sin(t * 9) * 0.08;
    mat.color.setScalar((glitch ? 0.6 : 1.1) * (0.7 + env.num.glow * 0.25));
  });
  return (
    <group position={[x, y, z]}>
      <mesh position-y={0.4}>
        <cylinderGeometry args={[0.9, 1.2, 0.8, 6]} />
        <meshStandardMaterial color="#2a3142" flatShading metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position-y={0.85}>
        <cylinderGeometry args={[0.5, 0.5, 0.1, 6]} />
        <meshBasicMaterial color="#9ffbff" toneMapped={false} />
      </mesh>
      <mesh position-y={size * 0.3 + 0.9} material={beam}>
        <coneGeometry args={[size * 0.45, size * 0.6, 6, 1, true]} />
      </mesh>
      <group ref={spin}>
        <mesh material={mat}>
          <planeGeometry args={[size, size]} />
        </mesh>
        <mesh material={mat} rotation-y={Math.PI / 2}>
          <planeGeometry args={[size, size]} />
        </mesh>
      </group>
    </group>
  );
}

/** over the scramble crossing: a ring of floating text and a big koi swimming round it */
function CrossingHolo({ atlas }: { atlas: THREE.Texture }) {
  const g = useMap();
  const C = g.holo!;
  const koi = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const { koiMat, ringMat } = useMemo(() => {
    const t = atlas.clone();
    t.repeat.set(0.25, 0.5);
    t.offset.set(0, 0.5);
    t.needsUpdate = true;
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '800 74px "Hiragino Kaku Gothic ProN","Noto Sans JP",system-ui,sans-serif';
    g.textBaseline = 'middle';
    g.fillStyle = '#5ef6ff';
    g.shadowColor = '#5ef6ff';
    g.shadowBlur = 16;
    const text = C.text;
    let x = 10;
    while (x < 2048) {
      g.fillText(text, x, 66);
      x += g.measureText(text).width;
    }
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0,0,0,0.4)';
    for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 2048, 2);
    const rt = new THREE.CanvasTexture(c);
    rt.colorSpace = THREE.SRGBColorSpace;
    rt.wrapS = THREE.RepeatWrapping;
    rt.repeat.set(2, 1);
    return { koiMat: holoMaterial(t), ringMat: holoMaterial(rt) };
  }, [atlas, C.text]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const a = t * 0.18;
    if (koi.current) {
      koi.current.position.set(C.x + Math.cos(a) * 13, 21 + Math.sin(t * 0.7) * 1.2, C.z - Math.sin(a) * 13);
      // swim along the circle: the picture's head (left of the plane) leads
      koi.current.rotation.y = a + Math.PI;
      koi.current.rotation.z = Math.sin(t * 1.4) * 0.08;
    }
    if (ring.current) ring.current.rotation.y = -t * 0.12;
    const flick = 0.85 + Math.sin(t * 11) * 0.06;
    koiMat.opacity = flick;
    ringMat.opacity = flick * 0.9;
    ringMat.color.setScalar(0.6 + env.num.glow * 0.3);
    koiMat.color.setScalar(0.7 + env.num.glow * 0.3);
  });
  return (
    <>
      <mesh ref={koi} material={koiMat}>
        <planeGeometry args={[16, 16]} />
      </mesh>
      <mesh ref={ring} position={[C.x, 15, C.z]} material={ringMat}>
        <cylinderGeometry args={[9, 9, 2.2, 32, 1, true]} />
      </mesh>
    </>
  );
}

function Holograms() {
  const g = useMap();
  const atlas = useMemo(holoAtlas, []);
  const spots = useMemo(() => getTown(g).holoSpots, [g]);
  return (
    <>
      {spots.map((s, i) => (
        <RoofHolo key={i} {...s} atlas={atlas} phase={i * 1.7} />
      ))}
      {g.holo && <CrossingHolo atlas={atlas} />}
    </>
  );
}

/** the kit town for one map: streets, buildings, trees, signals, cables and holograms */
export default function Town({ map, low }: { map: GameMap; low: boolean }) {
  return (
    <TownMap.Provider value={map}>
      <Streets low={low} />
      <Buildings low={low} />
      {!low && <Trees />}
      <Signals />
      {!low && <Cables />}
      <Holograms />
    </TownMap.Provider>
  );
}
