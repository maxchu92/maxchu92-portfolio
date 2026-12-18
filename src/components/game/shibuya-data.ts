/*
 * The Shibuya map's data and the questions the engine asks of it (where the buildings stand), kept free of
 * React and three.js so world.ts can use it. The numbers for the landmarks come from the Pocket City
 * landmarks (pocket-city/work/landmarks.js), turned into game coordinates (plot y -> game -z).
 */
import raw from '@/data/shibuya-map.json';

export type Pt = [number, number];
type Building = { id: string; r: Pt[]; h: number; min: number; t: string; c?: string; noShops?: boolean };
type MapData = {
  meta: { half: number; north: Pt; rotation: number; lat: number; lon: number; level: number; source: string };
  buildings: Building[];
  roads: Pt[][][];
  walk: Pt[][][];
  lawns: Pt[][][];
  /** the square minus the roads: the ground the kerbs stand on */
  blocks: Pt[][][];
  crossings: [Pt, Pt][];
  trees: Pt[];
  signals: Pt[];
  centerlines: Pt[][];
  pois: { n: string; x: number; z: number }[];
};

/** buildings drawn in their own colours */
const LOOKS: Record<string, Partial<Building>> = {
  w136691386: { c: '#9fb3c2' }, // QFRONT: glass
  w55895868: { c: '#c4c8cc' }, // Shibuya 109: aluminium panels
  w904652357: { c: '#b9b4a8', noShops: true }, // station buildings
  w904734439: { c: '#b9b4a8', noShops: true },
};

export const MAP: MapData = {
  ...(raw as unknown as MapData),
  buildings: (raw as unknown as MapData).buildings.map((b) => ({ ...b, ...LOOKS[b.id] })),
};

/** Hachikō: OSM node 597685675, facing east towards the station exit; the dog drawn 1.4 x life size */
export const HACHIKO = { c: [89.57, 26.89] as Pt, f: [0.94, -0.34] as Pt, scale: 1.4 };

/** QFRONT's curved corner facing the crossing, east to west */
export const SCREEN_CORNER: Pt[] = [
  [52.39, -44.47],
  [47.52, -41.28],
  [42.11, -38.27],
  [36.31, -36.96],
];

/** Shibuya 109's round tower: centre fitted to the map outline's rounded corner */
export const CYLINDER = { c: [-63.79, 24.57] as Pt, r: 5.85, top: 44 };

/** the Center-gai gate: centre, the street's direction, half the span between the posts */
export const GATE = { c: [34.27, -30.85] as Pt, u: [-0.9, -0.435] as Pt, half: 4.6 };

/* ------------------------------------------------------------- collisions */

type Solid = { ring: Pt[]; minX: number; maxX: number; minZ: number; maxZ: number };
const CELL = 10;
const grid = new Map<string, Solid[]>();

function addSolid(ring: Pt[]) {
  const xs = ring.map((p) => p[0]);
  const zs = ring.map((p) => p[1]);
  const s: Solid = { ring, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  // filed under every cell its box (plus a metre, for the player's radius) touches
  for (let i = Math.floor((s.minX - 1) / CELL); i <= Math.floor((s.maxX + 1) / CELL); i++)
    for (let j = Math.floor((s.minZ - 1) / CELL); j <= Math.floor((s.maxZ + 1) / CELL); j++) {
      const k = `${i},${j}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k)!.push(s);
    }
}

// anything standing on the ground blocks you; sky bridges and canopies overhead don't
for (const b of MAP.buildings) if (b.min < 2.2 && b.r.length >= 3) addSolid(b.r);
// the round tower, as a 16-sided ring
addSolid(Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  return [CYLINDER.c[0] + Math.cos(a) * CYLINDER.r, CYLINDER.c[1] + Math.sin(a) * CYLINDER.r] as Pt;
}));
// Hachikō's pedestal
{
  const { c, f } = HACHIKO;
  const s: Pt = [-f[1], f[0]];
  addSolid([[-0.85, -0.6], [0.85, -0.6], [0.85, 0.6], [-0.85, 0.6]].map(([a, b]) => [c[0] + f[0] * a + s[0] * b, c[1] + f[1] * a + s[1] * b] as Pt));
}
// the gate's two posts
for (const side of [-1, 1]) {
  const { c, u, half } = GATE;
  const x = c[0] - u[1] * side * half;
  const z = c[1] + u[0] * side * half;
  addSolid([[x - 0.3, z - 0.3], [x + 0.3, z - 0.3], [x + 0.3, z + 0.3], [x - 0.3, z + 0.3]]);
}

/** is (x, z) inside the ring (even-odd)? */
export function inside(ring: Pt[], x: number, z: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

function nearEdge(ring: Pt[], x: number, z: number, r: number) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r) return true;
  }
  return false;
}

/** is a circle of radius r at (x, z) inside or touching a building? */
export function hitsBuilding(x: number, z: number, r: number) {
  const cell = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (!cell) return false;
  for (const s of cell) {
    if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue;
    if (inside(s.ring, x, z) || nearEdge(s.ring, x, z, r)) return true;
  }
  return false;
}

/** is (x, z) on the carriageway? (the road areas, holes and all) */
export function onRoad(x: number, z: number) {
  for (const poly of MAP.roads) {
    let n = 0;
    for (const ring of poly) if (inside(ring, x, z)) n++;
    if (n % 2) return true;
  }
  return false;
}
