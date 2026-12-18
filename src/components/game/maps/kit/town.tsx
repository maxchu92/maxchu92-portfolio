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
import { addWorldUV, asphaltTextures, GLASS_FLOORS, GLASS_PANES, GLASS_SPANDREL, glassCurtainTextures, groundShade, ROOM_BAY, roomLights, roomTextures, pavingTexture, metalTrimTexture, PLASTER_TILE, plasterTexture, roofTexture, TECH_TILE, techPanelTextures, WINDOW_CELLS, windowAtlas, windowCells } from './textures';
import { Halos, StreetProps, type Halo } from './street-props';
import { Skyline } from './skyline';
import { OuterWorld } from './outer-world';
import { CyberProps } from './cyber-props';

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
  walls: ['#3a4a63', '#2c3a52', '#46597a', '#2f5a66', '#3a6a70', '#4a3f66', '#5c4a6a', '#6a4650', '#5e6a82', '#7a5a44', '#243046', '#4e6286', '#8a6a3e', '#33706e'],
  trim: ['#1c2233', '#9aa6c0', '#181d2b', '#c4ccda', '#2a3350', '#e0b040'],
  glass: '#1c2433',
  pipes: ['#5d6577', '#7a5a4a', '#3f4a5f', '#8a8f9c', '#4f6a6a'],
  awnings: ['#c9302c', '#1d6fb8', '#e8e4da', '#2b2f38', '#3f9a5a', '#e86a1c', '#7a3f8f'],
  lit: ['#ffaa22', '#ffd166', '#ff6a00', '#ffc46b', '#5ef6ff', '#ff3fd1', '#ff4a3d', '#fff0c8'],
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

export type Mesh = { p: number[]; n: number[]; c: number[] };
export const newMesh = (): Mesh => ({ p: [], n: [], c: [] });
const _c = new THREE.Color();

/** a box, centred at (x, y, z), sizes along its own x / y / z, turned yaw about y, flat colour */
export function box(m: Mesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, col: string | THREE.Color) {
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

export function toGeometry(m: Mesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3));
  return g;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const _d = new THREE.Vector3();
export type Inst = { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; col?: string; dir?: [number, number, number]; cell?: number };

/** smooth 2D value noise, 0-1, for windows lit in clusters rather than at random */
/** glass towers: glass tints (near white: the texture carries the teal), frame metals, neon trim colours */
const GLASS_TINTS = ['#ffffff', '#e4f0ff', '#eefff8', '#dfe6f2', '#f4ecff'];
const FRAME_METALS = ['#2a3038', '#323a44', '#262b33', '#8a6a3a', '#9a7b45'];
const NEON_AMBER = '#ffae38';
const NEON_CYAN = '#22f0ff';
const NEON_MAGENTA = '#ff44aa';
/** blade signs on glass towers with no shop name to show: generic words (ramen, karaoke, hotel, games, cyber, ...) */
const GENERIC_BLADES = ['ラーメン', 'カラオケ', 'ホテル', 'ゲームセンター', '電脳街', '夜市', '寿司', '珈琲', '漫画喫茶', '未来都市', '居酒屋', 'ネオン'];
const MAX_GENERIC_BLADES = 14;
/** a raised block (over an arcade or the street) is worth glazing if it holds at least two storeys */
const tallEnough = (y0: number, y1: number) => y1 - y0 > 6;
const h2 = (a: number, b: number, s: number) => {
  let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x: number, y: number, s: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi, s) + (h2(xi + 1, yi, s) - h2(xi, yi, s)) * ux;
  const b = h2(xi, yi + 1, s) + (h2(xi + 1, yi + 1, s) - h2(xi, yi + 1, s)) * ux;
  return a + (b - a) * uy;
}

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
    if (list.length && list[0].cell !== undefined)
      mesh.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(Float32Array.from(list, (it) => it.cell ?? 0), 1));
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
  // the LED grid: dark lines between the pixels and every other row a shade darker, so signs read as physical screens
  g.fillStyle = 'rgba(0,0,0,0.42)';
  for (let k = 0; k < S; k += 4) {
    g.fillRect(0, k, S, 1);
    g.fillRect(k, 0, 1, S);
  }
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let k = 2; k < S; k += 8) g.fillRect(0, k, S, 2);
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
/** horizontal triangles (positions and texture coordinates), all facing up or all down */
type Flat = { p: number[]; uv: number[] };
function flatGeometry(f: Flat, ny: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(f.uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(f.p.length).map((_, i) => (i % 3 === 1 ? ny : 0)), 3));
  return g;
}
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

/**
 * a billboard's housing: a dark backing plate standing off the wall and a thick metal lip round the screen, the
 * screen itself set 0.33 m out (centre on the wall at (x, z), facing n)
 */
function bezel(m: Mesh, x: number, y: number, z: number, w: number, h: number, nx: number, nz: number, yaw: number) {
  const rx = nz;
  const rz = -nx;
  box(m, x + nx * 0.16, y, z + nz * 0.16, w + 0.5, h + 0.45, 0.3, yaw, '#151925');
  const lip = '#2a2e38';
  box(m, x + nx * 0.4, y + h / 2 + 0.16, z + nz * 0.4, w + 0.5, 0.14, 0.16, yaw, lip);
  box(m, x + nx * 0.4, y - h / 2 - 0.16, z + nz * 0.4, w + 0.5, 0.14, 0.16, yaw, lip);
  for (const s of [-1, 1]) box(m, x + rx * s * (w / 2 + 0.18) + nx * 0.4, y, z + rz * s * (w / 2 + 0.18) + nz * 0.4, 0.14, h + 0.45, 0.16, yaw, lip);
  // a lamp bar over the top, on two short arms
  box(m, x + nx * 0.55, y + h / 2 + 0.38, z + nz * 0.55, w * 0.7, 0.1, 0.18, yaw, '#3a3f4a');
}

/* ------------------------------------------------------------- the town, generated once */

function buildTown(g: GameMap) {
  const MAP = g.data;
  const FLOOR = MAP.meta.level;
  const { walls: WALLS, trim: TRIM, pipes: PIPE, awnings: AWNING, neon: S_NEON } = styleOf(g);
  const shell = newMesh(); // walls, ledges, pilasters, parapets, sign bezels, lift housings
  const roofs = newMesh();
  /** glass towers: the curtain walls, the neon trim (one unlit draw), the glass canopies over their shops */
  const glass = newMesh();
  const neon = newMesh();
  const canopy = newMesh();
  /** stations and the map's fixed-colour blocks: futuristic metal cladding with light lines */
  const tech = newMesh();
  /** apartment blocks: painted render */
  const plaster = newMesh();
  /** behind the glass: each storey's ceiling (lit panels) and floor, with room coordinates (see roomLights) */
  const ceilings: Flat = { p: [], uv: [] };
  const floors: Flat = { p: [], uv: [] };
  let genericBlades = 0;
  /** every window in the town, each showing one cell of the window sheet */
  const windows: Inst[] = [];
  const holoSpots: { x: number; z: number; y: number; k: number; size: number }[] = [];
  const sills: Inst[] = [];
  const ac: Inst[] = [];
  const tanks: Inst[] = [];
  const vents: Inst[] = [];
  const masts: Inst[] = [];
  // on the walls: AC units under the windows, drainpipes and their clamps, fabric awnings over the shops
  const wallAc: Inst[] = [];
  const pipes: Inst[] = [];
  const clamps: Inst[] = [];
  const awnings: Inst[] = [];
  /** red warning lights on the tall towers */
  const beacons: Inst[] = [];
  /** vending machines against the shop walls */
  const vending: Inst[] = [];
  /** where signs glow, for the cheap halos drawn instead of bloom on phones */
  const halos: Halo[] = [];
  const { onRoad } = g.collision;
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
    const concrete = new THREE.Color(b.c ?? WALLS[Math.floor(r() * WALLS.length)]);
    const concreteTrim = TRIM[Math.floor(r() * TRIM.length)];
    const plain = b.t === 'train_station' || b.id === 'w136691386' || b.id === 'w55895868';
    const lifted = y0 > 0.5;
    // a mix of four kinds, so the street isn't all glass:
    // - glass curtain towers (about a third of the mid-rise and taller blocks), some banded with neon at every floor;
    // - dark tech-panel blocks with small windows (the stations and the map's coloured landmarks always);
    // - painted apartment blocks with balconies, AC units and the odd neon tube down a corner.
    const gh = hash(b.id + '|glass');
    const isGlass = !plain && !b.c && y1 > 9 && (!lifted || tallEnough(y0, y1)) && gh < 0.34;
    const banded = isGlass && gh >= 0.2;
    const bandCol = hash(b.id + '|band') < 0.5 ? NEON_MAGENTA : NEON_CYAN;
    const wall = isGlass ? new THREE.Color('#34495a') : concrete;
    const trim = isGlass ? FRAME_METALS[Math.floor(hash(b.id + '|frame') * FRAME_METALS.length)] : concreteTrim;
    // every block that isn't glass gets futuristic metal cladding (not QFRONT: its screen wraps the corner), tinted
    // a little by the building's own colour
    const isTech = !isGlass && b.id !== 'w136691386' && (plain || !!b.c || hash(b.id + '|style') < 0.5);
    const isApt = !isGlass && !isTech && b.id !== 'w136691386';
    const aptTint = concrete.clone().lerp(new THREE.Color('#c9c6cf'), 0.3);
    const railing = hash(b.id + '|rail') < 0.6 ? '#2a3142' : '#c4c9d2';
    const techTint = new THREE.Color('#dfe6ee').lerp(wall, 0.35);
    const glassTint = GLASS_TINTS[Math.floor(hash(b.id + '|tint') * GLASS_TINTS.length)];
    // neon trim: amber along the roof (always) and the ledges (most), cyan or now and then magenta down some corners
    const ledgeNeon = hash(b.id + '|ledge') < 0.7;
    const cornerNeon = hash(b.id + '|corner');
    const cornerCol = cornerNeon < 0.15 ? NEON_MAGENTA : NEON_CYAN;
    let genericHere = false;
    const tall = y1 - y0;
    const shopsHere = !lifted && y1 > 4.5 && !b.noShops;
    // windows lit in clusters (a few neighbouring rooms, a lit floor), most of the building dark or dim
    const litShare = 0.15 + r() * 0.3 + (isApt ? 0.15 : 0);
    const litAt = 0.7 - litShare * 0.5;
    const seed = Math.floor(hash(b.id) * 1e6);
    let column = 0; // counted round the building, so clusters turn corners
    const windowCell = (f: number) => {
      const v = vnoise(column * 0.42, f * 0.55, seed) * 0.75 + r() * 0.25;
      const pick = (cells: number[]) => cells[Math.floor(r() * cells.length)];
      if (v > litAt) return pick(r() < 0.85 ? WINDOW_CELLS.warm : WINDOW_CELLS.accent);
      return pick(r() < 0.22 ? WINDOW_CELLS.dim : WINDOW_CELLS.dark);
    };
    const winW = 1.1 + r() * 0.9;
    const winStyle = isApt ? 1 : r(); // < .3: ribbon windows, else separate windows (always on apartments)

    // the two longest faces carry blade signs
    const byLength = ring
      .map((a, i) => ({ i, L: Math.hypot(ring[(i + 1) % ring.length][0] - a[0], ring[(i + 1) % ring.length][1] - a[1]) }))
      .sort((x, y) => y.L - x.L);
    const bladeFaces = new Set(byLength.slice(0, 2).filter((f) => f.L > 6).map((f) => f.i));
    let c0 = 0; // windows counted so far round this building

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
      box(isGlass ? glass : isTech ? tech : isApt ? plaster : shell, mx - nx * 0.15, (y0 + y1) / 2, mz - nz * 0.15, L, tall, 0.3, yaw, isGlass ? glassTint : isTech ? techTint : isApt ? aptTint : wall);
      // banded glass: a neon line along every floor's spandrel
      if (banded)
        for (let k = Math.max(1, Math.ceil((y0 + 0.5) / FLOOR)); k * FLOOR < y1 - 0.8; k++)
          box(neon, mx + nx * 0.02, k * FLOOR - GLASS_SPANDREL * FLOOR * 0.5, mz + nz * 0.02, L, 0.08, 0.05, yaw, bandCol);
      // corner pilaster; on glass towers a chunkier metal pillar, some with a neon strip down its face
      if (!plain && tall > 6) {
        const pw = isGlass ? 0.95 : 0.7;
        box(shell, a[0] - nx * 0.05, (y0 + y1) / 2, a[1] - nz * 0.05, pw, tall + (isGlass ? 0.6 : 0), pw, yaw, trim);
        if (isGlass && cornerNeon < 0.65 && i % 2 === 0) box(neon, a[0] + nx * 0.44, (y0 + y1) / 2, a[1] + nz * 0.44, 0.07, tall - 0.4, 0.05, yaw, cornerCol);
        if (isApt && cornerNeon < 0.3 && i === 0) box(neon, a[0] + nx * 0.4, (y0 + y1) / 2 + 1, a[1] + nz * 0.4, 0.12, tall - 5, 0.12, yaw, NEON_MAGENTA);
      }
      if (lifted) {
        if (isGlass) box(neon, mx + nx * 0.02, y1 - 0.3, mz + nz * 0.02, L, 0.07, 0.05, yaw, NEON_AMBER);
        continue;
      }
      // ledges: over the shops, every third floor, and a cornice at the top
      const ledges: number[] = [];
      if (shopsHere) ledges.push(4.0);
      for (let f = 3; f * FLOOR < y1 - 2; f += 3) ledges.push(f * FLOOR);
      for (const ly of ledges) {
        box(shell, mx + nx * 0.12, ly, mz + nz * 0.12, L + 0.3, 0.28, 0.55, yaw, trim);
        if (isGlass && !banded && ledgeNeon && ly > 4.5) box(neon, mx + nx * 0.41, ly - 0.17, mz + nz * 0.41, L, 0.06, 0.05, yaw, NEON_AMBER);
      }
      if (y1 > 3) {
        box(shell, mx + nx * 0.1, y1 - 0.2, mz + nz * 0.1, L + 0.4, 0.4, 0.6, yaw, trim);
        if (isGlass) box(neon, mx + nx * 0.42, y1 - 0.47, mz + nz * 0.42, L + 0.2, 0.07, 0.05, yaw, NEON_AMBER);
        if (isTech) box(neon, mx + nx * 0.42, y1 - 0.47, mz + nz * 0.42, L + 0.2, 0.07, 0.05, yaw, NEON_CYAN);
        // parapet round the roof
        box(shell, mx - nx * 0.15, y1 + 0.45, mz - nz * 0.15, L, 0.9, 0.3, yaw, isGlass ? trim : wall.clone().multiplyScalar(0.85));
      }
      // windows, floor by floor, from the first floor up
      if (!plain && !isGlass && L > 2.4 && y1 > 6) {
        const n = Math.max(1, Math.floor(L / 3));
        const firstFloor = shopsHere ? 1 : 0;
        // a ribbon of glass is a row of panes, so each can be lit or not
        const panes = winStyle < 0.3 ? Math.max(1, Math.round((L - 1.2) / 1.7)) : n;
        for (let f = firstFloor; (f + 1) * FLOOR <= y1 - 0.6; f++) {
          const wy = f * FLOOR + FLOOR * 0.55;
          if (winStyle < 0.3) {
            const pw = (L - 1.2) / panes;
            for (let k = 0; k < panes; k++) {
              const t = (0.6 + pw * (k + 0.5)) / L;
              column = c0 + k;
              windows.push({ x: a[0] + dx * t + nx * 0.04, y: wy, z: a[1] + dz * t + nz * 0.04, sx: pw - 0.08, sy: FLOOR * 0.5, sz: 0.12, yaw, cell: windowCell(f) });
            }
            sills.push({ x: mx + nx * 0.12, y: wy - FLOOR * 0.27, z: mz + nz * 0.12, sx: L - 1, sy: 0.12, sz: 0.3, yaw });
            continue;
          }
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n;
            const x = a[0] + dx * t;
            const z = a[1] + dz * t;
            column = c0 + k;
            windows.push({ x: x + nx * 0.06, y: wy, z: z + nz * 0.06, sx: winW, sy: FLOOR * 0.48, sz: 0.14, yaw, cell: windowCell(f) });
            sills.push({ x: x + nx * 0.14, y: wy - FLOOR * 0.27, z: z + nz * 0.14, sx: winW + 0.3, sy: 0.12, sz: 0.3, yaw });
          }
        }
        c0 += panes;
      }
      // apartment balconies: stacked in some window columns, a slab with railings round it
      if (isApt && L > 5 && y1 > 7 && r() < 0.7) {
        const n = Math.max(1, Math.floor(L / 3));
        const bw = Math.min(winW + 0.8, L / n - 0.2);
        for (let k = 0; k < n; k++) {
          if (r() < 0.4) continue;
          const t = (k + 0.5) / n;
          const x = a[0] + dx * t;
          const z = a[1] + dz * t;
          for (let f = shopsHere ? 2 : 1; (f + 1) * FLOOR <= y1 - 0.6; f++) {
            const y = f * FLOOR;
            box(shell, x + nx * 0.55, y + 0.07, z + nz * 0.55, bw, 0.14, 1.1, yaw, '#8d929e');
            box(shell, x + nx * 1.08, y + 0.6, z + nz * 1.08, bw, 0.95, 0.05, yaw, railing);
            for (const side of [-1, 1]) box(shell, x + ux * side * (bw / 2) + nx * 0.55, y + 0.6, z + uz * side * (bw / 2) + nz * 0.55, 0.05, 0.95, 1.1, yaw, railing);
          }
        }
      }
      // services on the wall: drainpipes down the corners, sometimes a duct along a floor, AC units under windows
      if (!plain && !isGlass && L > 4 && tall > 6) {
        const pc = PIPE[Math.floor(r() * PIPE.length)];
        if (r() < 0.6) {
          const t = r() < 0.5 ? 0.06 : 0.94;
          const px = a[0] + dx * t + nx * 0.3;
          const pz = a[1] + dz * t + nz * 0.3;
          pipes.push({ x: px, y: y1 / 2, z: pz, sx: 0.22, sy: y1, sz: 0.22, yaw, col: pc });
          for (let by = 2; by < y1; by += 3) clamps.push({ x: px - nx * 0.12, y: by, z: pz - nz * 0.12, sx: 0.34, sy: 0.12, sz: 0.2, yaw, col: '#2a3142' });
        }
        if (y1 > 9 && r() < 0.35) {
          const dy = FLOOR * (2 + Math.floor(r() * Math.max(1, y1 / FLOOR - 3))) + 0.15;
          pipes.push({ x: mx + nx * 0.4, y: dy, z: mz + nz * 0.4, sx: L * (0.5 + r() * 0.4), sy: 0.4, sz: 0.4, yaw, col: pc });
        }
        const floors = Math.floor(y1 / FLOOR);
        for (let f = shopsHere ? 1 : 0; f < floors - 1; f++)
          if (r() < 0.28) {
            const t = 0.1 + r() * 0.8;
            wallAc.push({ x: a[0] + dx * t + nx * 0.42, y: f * FLOOR + 0.42, z: a[1] + dz * t + nz * 0.42, sx: 0.85, sy: 0.6, sz: 0.5, yaw, col: ['#c4c9d2', '#a9b0bc', '#8e96a4', '#d6d2c4'][Math.floor(r() * 4)] });
          }
      }
      // shopfront: a lit glass band under the ledge
      if (shopsHere && L > 2.5) {
        const h = 3.2;
        quad(shops, mx + nx * 0.05, 0.15 + h / 2, mz + nz * 0.05, L - 0.4, h, nx, nz, [hash(b.id + i) * 0.8, 0, hash(b.id + i) * 0.8 + Math.min(1, L / 36), 1]);
      }
      // over the shopfront: a sloping fabric awning on brackets, or a flat concrete canopy, in the street's colours
      if (shopsHere && L > 3 && isGlass) {
        // a cantilevered glass canopy on slim dark brackets, a cyan line along its front edge
        const depth = 2;
        box(canopy, mx + nx * (depth / 2 + 0.1), 3.9, mz + nz * (depth / 2 + 0.1), L - 0.6, 0.06, depth, yaw, '#bfeef6');
        box(shell, mx + nx * (depth + 0.1), 3.9, mz + nz * (depth + 0.1), L - 0.6, 0.12, 0.1, yaw, '#1b2027');
        const bays = Math.max(1, Math.round((L - 0.6) / 3));
        for (let k = 0; k <= bays; k++) {
          const t = 0.3 + ((L - 0.6) * k) / bays;
          const bx = a[0] + ux * t;
          const bz = a[1] + uz * t;
          box(shell, bx + nx * (depth / 2 + 0.1), 3.97, bz + nz * (depth / 2 + 0.1), 0.08, 0.1, depth, yaw, '#1b2027');
          // a tie rod up to the wall
          box(shell, bx + nx * 0.6, 4.6, bz + nz * 0.6, 0.05, 1.3, 0.05, yaw, '#1b2027');
        }
        box(neon, mx + nx * (depth + 0.17), 3.86, mz + nz * (depth + 0.17), L - 0.6, 0.04, 0.04, yaw, NEON_CYAN);
      } else if (shopsHere && L > 3) {
        const ac = AWNING[Math.floor(r() * AWNING.length)];
        if (r() < 0.55) awnings.push({ x: mx, y: 3.95, z: mz, sx: L - 0.6, sy: 1, sz: 1.5, yaw, col: ac });
        else box(shell, mx + nx * 0.7, 3.75, mz + nz * 0.7, L - 0.6, 0.18, 1.3, yaw, ac);
      }
      // a vending machine or two against the wall, by the corners, where the pavement has room
      if (shopsHere && L > 6 && r() < 0.32) {
        const t = Math.min(L - 1, Math.max(1, (r() < 0.5 ? 0.1 : 0.9) * L));
        const k = r() < 0.4 ? 2 : 1;
        for (let j = 0; j < k; j++) {
          const tt = t + (j - (k - 1) / 2) * 0.95;
          const vx = a[0] + ux * tt + nx * 0.42;
          const vz = a[1] + uz * tt + nz * 0.42;
          if (!onRoad(vx, vz) && !onRoad(vx + nx * 0.5, vz + nz * 0.5))
            vending.push({ x: vx, y: 0.15 + 0.92, z: vz, sx: 0.9, sy: 1.85, sz: 0.75, yaw, col: ['#e8ecf2', '#d8342c', '#2b62c8', '#e8ecf2', '#2a8a5a'][Math.floor(r() * 5)] });
        }
      }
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
          const bx = a[0] + ux * t;
          const bz = a[1] + uz * t;
          bezel(shell, bx, 4.9, bz, w, w / 4, nx, nz, yaw);
          quad(signs, bx + nx * 0.33, 4.9, bz + nz * 0.33, w, w / 4, nx, nz, boardUV(slot));
          // a faint, tight glow just off the board: the sign's colour, never wider than the board itself
          halos.push({ x: bx + nx * 0.45, y: 4.9, z: bz + nz * 0.45, size: Math.min(1.6, w * 0.4), col: S_NEON[Math.floor(hash(p.n) * S_NEON.length)], k: 0.6 });
        });
      }
      // a blade sign standing out from the wall, high up, on the longest face of taller buildings
      const shopBlade = MAP.pois.length ? [...walls.entries()].find(([key, list]) => key.startsWith(b.id + '|') && list.some((p) => !bladeNames.includes(p.n)))?.[1].find((p) => !bladeNames.includes(p.n))?.n : undefined;
      // glass towers with no shop to name still get one blade sign, with a generic word on it
      const generic = !shopBlade && isGlass && !genericHere && genericBlades < MAX_GENERIC_BLADES && bladeFaces.has(i);
      const bladeName = shopBlade ?? (generic ? GENERIC_BLADES[Math.floor(hash(b.id + '|blade') * GENERIC_BLADES.length)] : undefined);
      if (generic && bladeName && y1 > 10 && bladeNames.length < BLADES) {
        genericHere = true;
        genericBlades++;
      }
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
        // thick metal caps top and bottom
        box(shell, cx, cy + hgt / 2 + 0.2, cz, 0.5, 0.25, 1.75, yaw, '#22262f');
        box(shell, cx, cy - hgt / 2 - 0.2, cz, 0.5, 0.25, 1.75, yaw, '#22262f');
        box(shell, x + nx * 0.25, cy + hgt / 2 - 0.3, z + nz * 0.25, 0.15, 0.15, 0.6, yaw, '#5d6577');
        box(shell, x + nx * 0.25, cy - hgt / 2 + 0.3, z + nz * 0.25, 0.15, 0.15, 0.6, yaw, '#5d6577');
        const uv = bladeUV(bladeNames.push(bladeName) - 1);
        quad(signs, cx + ux * 0.14, cy, cz + uz * 0.14, 1.3, hgt, ux, uz, uv);
        quad(signs, cx - ux * 0.14, cy, cz - uz * 0.14, 1.3, hgt, -ux, -uz, uv);
        halos.push({ x: cx, y: cy, z: cz, size: 1.2, col: S_NEON[Math.floor(hash(bladeName + '|') * S_NEON.length)], k: 0.6 });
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

    // a glass tower's floors, seen through the glass: a slab hidden behind each floor band of the curtain (its
    // underside a lit ceiling, its top a floor), and a ceiling under the roof for the top storey
    if (isGlass) {
      const tris = THREE.ShapeUtils.triangulateShape(contour, []).map((t) => {
        const [p, q2, r2] = t.map((k) => ring[k]);
        const cross = (q2[0] - p[0]) * (r2[1] - p[1]) - (q2[1] - p[1]) * (r2[0] - p[0]);
        return cross < 0 ? [p, q2, r2] : [p, r2, q2];
      });
      const band = GLASS_SPANDREL * FLOOR;
      const flat = (into: Flat, y: number, up: boolean, storey: number) => {
        for (const t of tris)
          for (const v of up ? t : [t[0], t[2], t[1]]) {
            into.p.push(v[0], y, v[1]);
            into.uv.push(v[0] / ROOM_BAY + storey * 17.37, v[1] / ROOM_BAY + storey * 11.71);
          }
      };
      // storeys start at the building's own base (raised blocks begin over the street)
      let k = Math.max(1, Math.ceil((y0 + 0.5) / FLOOR));
      for (; k * FLOOR < y1 - 0.8; k++) {
        flat(ceilings, k * FLOOR - band * 0.85, false, k - 1);
        flat(floors, k * FLOOR - band * 0.3, true, k);
      }
      flat(ceilings, y1 - 0.06, false, k - 1);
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
        if (kind < 0.45) ac.push({ x, y: y1 + 0.55, z, sx: 1.6, sy: 1.1, sz: 1.1, yaw, col: ['#9aa3b5', '#7d8698', '#b8bfcc'][Math.floor(r() * 3)] });
        else if (kind < 0.65) tanks.push({ x, y: y1, z, sx: 1, sy: 1, sz: 1, yaw, col: ['#c8ccd4', '#5f8ea0', '#8a6f8f', '#9a7a5a'][Math.floor(r() * 4)] });
        else if (kind < 0.85) vents.push({ x, y: y1, z, sx: 0.8 + r() * 0.5, sy: 0.8 + r() * 0.6, sz: 0.8 + r() * 0.5, yaw, col: ['#6a7282', '#8a8f9a', '#5a5f6a'][Math.floor(r() * 3)] });
        else masts.push({ x, y: y1 + 2.5, z, sx: 1, sy: 1, sz: 1, yaw });
      }
      // a lift and stair housing on the bigger towers, with a warning light on the tall ones
      if (y1 > 15 && area > 150) {
        const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length;
        const cz = ring.reduce((t, p) => t + p[1], 0) / ring.length;
        const ok = (x: number, z: number) => [[0, 0], [2.2, 2.2], [-2.2, 2.2], [2.2, -2.2], [-2.2, -2.2]].every(([ox, oz]) => inside(ring, x + ox, z + oz));
        for (let tries = 0; tries < 8; tries++) {
          const x = tries ? x0 + r() * (x1 - x0) : cx;
          const z = tries ? z0 + r() * (z1 - z0) : cz;
          if (!ok(x, z)) continue;
          const yaw = Math.atan2(-(ring[1][1] - ring[0][1]), ring[1][0] - ring[0][0]);
          box(shell, x, y1 + 1.6, z, 3.4, 3.2, 2.8, yaw, wall.clone().multiplyScalar(0.8));
          box(shell, x, y1 + 3.3, z, 3.8, 0.2, 3.2, yaw, trim);
          if (y1 > 26) beacons.push({ x, y: y1 + 3.6, z, sx: 0.35, sy: 0.35, sz: 0.35, yaw: 0 });
          break;
        }
      }
      // and on the tallest, red lights on the roof corners
      if (y1 > 45)
        for (const p of ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 3)) === 0).slice(0, 3))
          beacons.push({ x: p[0], y: y1 + 1.1, z: p[1], sx: 0.3, sy: 0.3, sz: 0.3, yaw: 0 });
    }
  }

  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(signs.p, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(signs.uv, 2));
  const shg = new THREE.BufferGeometry();
  shg.setAttribute('position', new THREE.Float32BufferAttribute(shops.p, 3));
  shg.setAttribute('uv', new THREE.Float32BufferAttribute(shops.uv, 2));
  holoSpots.sort((p, q) => q.y - p.y);
  return {
    boardNames,
    bladeNames,
    holoSpots: holoSpots.slice(0, 14),
    shell: addWorldUV(toGeometry(shell), 6, FLOOR),
    // one glass tile is GLASS_PANES panes of 1.8 m by GLASS_FLOORS floors
    glass: addWorldUV(toGeometry(glass), GLASS_PANES * 1.8, FLOOR * GLASS_FLOORS),
    neon: toGeometry(neon),
    tech: addWorldUV(toGeometry(tech), TECH_TILE, FLOOR * 2),
    plaster: addWorldUV(toGeometry(plaster), PLASTER_TILE, FLOOR),
    ceilings: flatGeometry(ceilings, -1),
    floors: flatGeometry(floors, 1),
    canopy: toGeometry(canopy),
    roofs: addWorldUV(toGeometry(roofs), 8, 8),
    windows,
    sills,
    ac,
    tanks,
    vents,
    masts,
    wallAc,
    pipes,
    clamps,
    awnings,
    beacons,
    vending,
    halos,
    signs: sg,
    shops: shg,
  };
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

const streetsCache = new WeakMap<GameMap, ReturnType<typeof buildStreets>>();
/** each map's lamps and lane dashes, worked out once */
const getStreets = (g: GameMap) => {
  let s = streetsCache.get(g);
  if (!s) streetsCache.set(g, (s = buildStreets(g)));
  return s;
};

/** the glowing part of each street lamp: under the head at the end of its arm */
const bulbOf = (l: Inst): Inst => ({ x: l.x + 1.75 * Math.cos(l.yaw), y: 6.0, z: l.z - 1.75 * Math.sin(l.yaw), sx: 0.7, sy: 0.06, sz: 0.32, yaw: l.yaw });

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
  // texture coordinates stay in metres (the shape's own), for the paving
  out.computeVertexNormals();
  return out;
}

/* ------------------------------------------------------------- components */

/** one instanced mesh for a list of instances; the name is what the debug readout calls it */
function Many({ list, name, children }: { list: Inst[]; name?: string; children: ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useInstances(ref, list);
  return (
    <instancedMesh ref={ref} name={name} args={[undefined, undefined, list.length]} frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

/** the shared prop shapes, built once: a water tank on legs, a roof vent with its cap, a sloping awning on brackets */
const propShapes = (() => {
  let made: { tank: THREE.BufferGeometry; pane: THREE.BufferGeometry; vent: THREE.BufferGeometry; awning: THREE.BufferGeometry; mast: THREE.BufferGeometry } | null = null;
  return () => {
    if (made) return made;
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
      g.translate(x, y, z);
      parts.push(g.index ? g.toNonIndexed() : g);
    };
    add(new THREE.CylinderGeometry(0.9, 0.9, 2, 8), 0, 1.9, 0);
    add(new THREE.ConeGeometry(0.95, 0.5, 8), 0, 3.15, 0);
    for (const [x, z] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) add(new THREE.BoxGeometry(0.12, 0.9, 0.12), x, 0.45, z);
    add(new THREE.BoxGeometry(1.5, 0.1, 1.5), 0, 0.9, 0);
    parts.forEach((g) => g.deleteAttribute('uv'));
    const tank = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    const v = newMesh();
    box(v, 0, 0.45, 0, 0.6, 0.9, 0.6, 0, '#ffffff');
    box(v, 0, 0.98, 0, 0.95, 0.14, 0.95, 0, '#cfd3da');
    box(v, 0, 0.82, 0, 0.5, 0.2, 0.5, 0, '#3a3f48');
    const aw = newMesh();
    // local x along the wall, z out from it: the cloth slopes down 0.45 m over its depth, a valance hangs at the front
    const slope = Math.atan2(0.45, 1);
    const cs = Math.cos(slope);
    const top = (z: number) => -0.45 * z;
    {
      const k = newMesh();
      box(k, 0, 0, 0, 1, 0.05, 1 / cs, 0, '#ffffff');
      const geo = toGeometry(k);
      geo.rotateX(slope);
      geo.translate(0, top(0.5), 0.5);
      const pa = geo.attributes.position.array as Float32Array;
      const na = geo.attributes.normal.array as Float32Array;
      const ca = geo.attributes.color.array as Float32Array;
      aw.p.push(...pa);
      aw.n.push(...na);
      aw.c.push(...ca);
      geo.dispose();
    }
    box(aw, 0, top(1) - 0.13, 1, 1, 0.26, 0.03, 0, '#e8e8e8');
    for (const x of [-0.48, 0.48]) box(aw, x, top(0.5) - 0.05, 0.5, 0.03, 0.03, 1, 0, '#2a2e38');
    const pane = new THREE.PlaneGeometry(1, 1);
    pane.translate(0, 0, 0.5);
    made = { tank, pane, vent: toGeometry(v), awning: toGeometry(aw), mast: (() => {
      const m = newMesh();
      box(m, 0, 0, 0, 0.14, 5, 0.14, 0, '#7d8698');
      box(m, 0.5, -1, 0, 1, 0.08, 0.08, 0, '#7d8698');
      box(m, 0, -2.2, 0, 0.5, 0.5, 0.5, 0, '#4a5262');
      return toGeometry(m);
    })() };
    return made;
  };
})();

function Buildings({ low }: { low: boolean }) {
  const g = useMap();
  const town = useMemo(() => getTown(g), [g]);
  const S = useMemo(() => styleOf(g), [g]);
  const shapes = propShapes();
  const mats = useMemo(() => {
    const win = windowAtlas(S.glass, S.lit);
    const glassTex = glassCurtainTextures();
    const rooms = roomTextures();
    const techTex = techPanelTextures();
    return {
      // walls: weathered panels tinted by each building's colour, matte, darker at the foot
      // trim, ledges, pillars, parapets, housings: brushed metal panels tinted by each part's colour
      shell: groundShade(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, map: metalTrimTexture(), roughness: 0.6, metalness: 0.2 })),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, map: roofTexture(), roughness: 0.97, metalness: 0 }),
      // glass curtain walls: glossy teal glass, offices behind, each pane lit (or not) on its own
      // see-through: the frames solid, the panes about a quarter opaque, a faint teal of their own at night
      glass: new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: glassTex.map,
        alphaMap: glassTex.alpha,
        transparent: true,
        depthWrite: false,
        roughnessMap: glassTex.rough,
        roughness: 1,
        metalness: 0.15,
        emissive: '#0a2230',
      }),
      // the floors behind it: each room lit (or not) on its own, the same room above and below
      ceilings: roomLights(new THREE.MeshLambertMaterial({ map: rooms.ceilMap, emissiveMap: rooms.ceilGlow, emissive: '#ffffff' })),
      floors: roomLights(new THREE.MeshLambertMaterial({ map: rooms.floorMap, emissiveMap: rooms.floorGlow, emissive: '#ffffff' })),
      neon: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      // metal cladding: satin panels, the light lines and LEDs glowing (more at night)
      plaster: groundShade(new THREE.MeshStandardMaterial({ vertexColors: true, map: plasterTexture(), roughness: 0.92, metalness: 0 })),
      tech: groundShade(new THREE.MeshStandardMaterial({ vertexColors: true, map: techTex.map, emissiveMap: techTex.emissive, emissive: '#ffffff', roughness: 0.5, metalness: 0.25 }), 0.55, 2),
      canopy: new THREE.MeshStandardMaterial({ color: '#8fdcec', transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }),
      // every window from one sheet: the emissive map makes only the lit rooms glow
      windows: windowCells(new THREE.MeshLambertMaterial({ map: win.map, emissiveMap: win.emissive, emissive: '#ffffff' })),
      sill: new THREE.MeshLambertMaterial({ color: '#2a3142' }),
      signs: new THREE.MeshBasicMaterial({ map: signAtlas(town.boardNames, town.bladeNames, S.neon), toneMapped: false, side: THREE.DoubleSide }),
      shops: new THREE.MeshBasicMaterial({ map: shopTexture(), toneMapped: false }),
      // small props: flat colours per instance, matte
      props: groundShade(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), 0.5, 2),
      shaped: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      mast: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      blink: new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false }),
    };
  }, [town, S]);
  useEffect(
    () =>
      onEnv(() => {
        const n = env.num.litWindows; // ~0.6 at night, small by day
        mats.windows.emissiveIntensity = n * 2;
        mats.ceilings.emissiveIntensity = n * 2.6;
        mats.floors.emissiveIntensity = n * 1.4;
        // neon well over white at night, so the bloom pass gives it a wide soft glow
        mats.neon.color.setScalar(0.7 + env.num.glow * 0.8);
        mats.tech.emissiveIntensity = 0.4 + env.num.glow * 0.6;
        mats.signs.color.setScalar(0.5 + env.num.glow * 0.32);
        mats.shops.color.setScalar(0.45 + n * 1.2);
      }),
    [mats],
  );
  // aircraft warning lights on the masts and towers blink
  const red = useMemo(() => new THREE.Color('#ff3b3b'), []);
  useFrame(({ clock }) => mats.blink.color.copy(red).multiplyScalar(Math.sin(clock.elapsedTime * 2.4) > 0.35 ? 2.2 : 0.12));
  const mastLights = useMemo(() => [...town.masts.map((m) => ({ ...m, y: m.y + 2.6, sx: 0.25, sy: 0.25, sz: 0.25 })), ...town.beacons], [town]);
  return (
    <>
      <mesh name="Building walls & trim" geometry={town.shell} material={mats.shell} />
      <mesh name="Office ceiling" geometry={town.ceilings} material={mats.ceilings} />
      <mesh name="Office floor" geometry={town.floors} material={mats.floors} />
      <mesh name="Glass curtain wall" geometry={town.glass} material={mats.glass} renderOrder={1} />
      <mesh name="Tech panel cladding" geometry={town.tech} material={mats.tech} />
      <mesh name="Apartment wall" geometry={town.plaster} material={mats.plaster} />
      <mesh name="Neon trim" geometry={town.neon} material={mats.neon} />
      <mesh name="Glass canopy" geometry={town.canopy} material={mats.canopy} renderOrder={1} />
      <mesh name="Roof" geometry={town.roofs} material={mats.roof} />
      <mesh name="Shopfront" geometry={town.shops} material={mats.shops} />
      <mesh name="Shop sign" geometry={town.signs} material={mats.signs} />
      {/* a window is one quad on the front of its slot (2 triangles, not a box's 12): thousands of them */}
      <Many list={town.windows} name="Window">
        <primitive object={shapes.pane} attach="geometry" />
        <primitive object={mats.windows} attach="material" />
      </Many>
      <Many list={town.pipes} name="Pipe / duct">
        <boxGeometry />
        <primitive object={mats.props} attach="material" />
      </Many>
      <Many list={town.awnings} name="Awning">
        <primitive object={shapes.awning} attach="geometry" />
        <primitive object={mats.shaped} attach="material" />
      </Many>
      <Many list={town.ac} name="Rooftop AC unit">
        <boxGeometry />
        <primitive object={mats.props} attach="material" />
      </Many>
      <Many list={town.tanks} name="Water tank">
        <primitive object={shapes.tank} attach="geometry" />
        <primitive object={mats.props} attach="material" />
      </Many>
      <Many list={town.vents} name="Roof vent">
        <primitive object={shapes.vent} attach="geometry" />
        <primitive object={mats.shaped} attach="material" />
      </Many>
      <Many list={mastLights} name="Warning light">
        <boxGeometry />
        <primitive object={mats.blink} attach="material" />
      </Many>
      {/* the fine detail: skipped on phones and small screens */}
      {!low && (
        <>
          <Many list={town.sills} name="Window sill">
            <boxGeometry />
            <primitive object={mats.sill} attach="material" />
          </Many>
          <Many list={town.wallAc} name="Wall AC unit">
            <boxGeometry />
            <primitive object={mats.props} attach="material" />
          </Many>
          <Many list={town.clamps} name="Pipe clamp">
            <boxGeometry />
            <primitive object={mats.props} attach="material" />
          </Many>
          <Many list={town.masts} name="Antenna mast">
            <primitive object={shapes.mast} attach="geometry" />
            <primitive object={mats.mast} attach="material" />
          </Many>
        </>
      )}
    </>
  );
}

function Streets() {
  const g = useMap();
  const MAP = g.data;
  const S = useMemo(() => styleOf(g), [g]);
  const { kerbs, lawns, road, paving, kerb, grass, dashes, lamps, lampGeo, bulb, lampNeon } = useMemo(() => {
    const s = getStreets(g);
    const asphalt = asphaltTextures();
    // the road plane is the whole square: one asphalt tile every 10 m
    for (const t of [asphalt.map, asphalt.rough]) t.repeat.setScalar((MAP.meta.half * 2) / 10);
    const slabs = pavingTexture();
    slabs.repeat.setScalar(0.25); // the paving's coordinates are metres: 4 m to the tile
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
      // asphalt rougher than anything, with smoother wet patches (its roughness map) where the neon sheens
      road: new THREE.MeshStandardMaterial({ color: S.road, map: asphalt.map, roughnessMap: asphalt.rough, roughness: 1, metalness: 0.05 }),
      paving: new THREE.MeshStandardMaterial({ color: S.paving, map: slabs, roughness: 0.9, metalness: 0, flatShading: true }),
      kerb: new THREE.MeshStandardMaterial({ color: S.kerb, roughness: 0.85, flatShading: true }),
      grass: new THREE.MeshLambertMaterial({ color: S.grass, flatShading: true }),
      lampGeo: toGeometry(lg),
      bulb: new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false }),
      lampNeon: new THREE.MeshBasicMaterial({ color: '#22f0ff', toneMapped: false }),
    };
  }, [g, S, MAP.meta.half]);
  useEffect(
    () =>
      onEnv(() => {
        // rain makes everything smoother (times the asphalt's own wet patches)
        road.roughness = 1 - env.wet * 0.4;
        paving.roughness = 0.92 - env.wet * 0.4;
        kerb.roughness = 0.88 - env.wet * 0.38;
        bulb.color.set('#ffe2b0').multiplyScalar(0.4 + env.num.litWindows * 2);
        lampNeon.color.set('#22f0ff').multiplyScalar(0.6 + (env.num.glow / 2.6) * 2);
      }),
    [road, paving, kerb, bulb, lampNeon],
  );
  const H = MAP.meta.half;
  const lampMat = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), []);
  const bulbs = useMemo(() => lamps.map(bulbOf), [lamps]);
  // a neon strip down the road side of each lamp post
  const strips = useMemo(() => lamps.map((l) => ({ x: l.x + 0.11 * Math.cos(l.yaw), y: 3.3, z: l.z - 0.11 * Math.sin(l.yaw), sx: 0.05, sy: 5.2, sz: 0.08, yaw: l.yaw })), [lamps]);
  return (
    <>
      {/* the carriageway is the ground; pavements and plazas stand a kerb's height above it */}
      <mesh name="Road" rotation-x={-Math.PI / 2} material={road}>
        <planeGeometry args={[H * 2, H * 2]} />
      </mesh>
      <OffRoad paving={paving} />
      <mesh name="Pavement & kerb" geometry={kerbs} material={kerb} />
      <mesh name="Lawn" geometry={lawns} material={grass} />
      <Many list={dashes} name="Road marking">
        <boxGeometry />
        <meshStandardMaterial color="#f2c230" roughness={0.6} />
      </Many>
      <Crossings />
      {/* the lamps stay on phones too: they are the street's light */}
      <Many list={lamps} name="Streetlight">
        <primitive object={lampGeo} attach="geometry" />
        <primitive object={lampMat} attach="material" />
      </Many>
      <Many list={strips} name="Streetlight neon">
        <boxGeometry />
        <primitive object={lampNeon} attach="material" />
      </Many>
      <Many list={bulbs} name="Streetlight lamp">
        <boxGeometry />
        <primitive object={bulb} attach="material" />
      </Many>
    </>
  );
}

/** the ground between the roads and buildings that the map leaves blank: paved, a kerb high */
function OffRoad({ paving }: { paving: THREE.Material }) {
  // everything in the square that isn't road (worked out by the exporter)
  const g = useMap();
  const geo = useMemo(() => slabGeometry(g.data.blocks, 0.12, 0.12), [g]);
  return <mesh name="Paving" geometry={geo} material={paving} />;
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
    <Many list={bars} name="Zebra crossing">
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
      <Many list={trunks} name="Tree trunk">
        <cylinderGeometry args={[0.16, 0.22, 3.2, 5]} />
        <meshLambertMaterial color="#4a3c32" flatShading />
      </Many>
      <Many list={crowns} name="Tree">
        <icosahedronGeometry args={[1, 0]} />
        <meshLambertMaterial color="#2f6e5a" flatShading />
      </Many>
    </>
  );
}

/** traffic signals: a pole and a lamp box, red and green by turns, every crossing green at once */
function Signals() {
  const g = useMap();
  const { poles, heads } = useMemo(
    () => ({
      poles: g.data.signals.map((p) => ({ x: p[0], y: 1.75, z: p[1], sx: 1, sy: 1, sz: 1, yaw: p[2] ?? 0 })),
      // the head hangs off the front of the pole, toward the far kerb
      heads: g.data.signals.map((p) => {
        const yaw = p[2] ?? 0;
        return { x: p[0] + Math.sin(yaw) * 0.25, y: 3.0, z: p[1] + Math.cos(yaw) * 0.25, sx: 1, sy: 1, sz: 1, yaw };
      }),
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
      <Many list={poles} name="Signal pole">
        <boxGeometry args={[0.16, 3.2, 0.16]} />
        <meshStandardMaterial color="#5d6577" roughness={0.5} metalness={0.4} flatShading />
      </Many>
      <Many list={heads} name="Traffic signal">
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
      <Many list={dark} name="Overhead cable">
        <boxGeometry />
        <meshStandardMaterial color="#14171f" roughness={0.8} />
      </Many>
      <Many list={glow} name="Neon cable">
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
    <group name="Rooftop hologram" position={[x, y, z]}>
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
  const town = getTown(map);
  const streets = getStreets(map);
  // phones get no bloom pass: just small, faint glows on the sign cores (no halos round lamps or windows)
  const halos = useMemo<Halo[]>(
    () => (low ? town.halos : []),
    [low, town],
  );
  return (
    <TownMap.Provider value={map}>
      <Streets />
      <Buildings low={low} />
      {!low && <Trees />}
      <Signals />
      {!low && <Cables />}
      <Holograms />
      <StreetProps map={map} lamps={streets.lamps} vending={town.vending} low={low} />
      <CyberProps map={map} lamps={streets.lamps} low={low} />
      {low && <Halos halos={halos} />}
      <Skyline map={map} low={low} />
      <OuterWorld map={map} />
    </TownMap.Provider>
  );
}
