/*
 * The shape of a map's data (what pocket-city/export_game.py writes) and the questions the engine asks of any map:
 * is a point inside a ring, does a circle hit a building, is a point on the carriageway. Free of React and
 * three.js, so world.ts can use it.
 */
export type Pt = [number, number];
export type Building = { id: string; r: Pt[]; h: number; min: number; t: string; c?: string; noShops?: boolean };
export type MapData = {
  meta: { half: number; north: Pt; rotation: number; lat: number; lon: number; level: number; source: string; /** metres of real city past the edge (outskirts.py) */ band?: number };
  buildings: Building[];
  roads: Pt[][][];
  walk: Pt[][][];
  lawns: Pt[][][];
  /** the square minus the roads: the ground the kerbs stand on */
  blocks: Pt[][][];
  crossings: [Pt, Pt][];
  trees: Pt[];
  /** pedestrian signals: [x, z] or [x, z, yaw] (yaw turns the head to face across the road) */
  signals: number[][];
  centerlines: Pt[][];
  /** benches from OpenStreetMap (bus stops, along the sidewalks): [x, z, yaw], front facing +z turned by yaw */
  benches?: [number, number, number][];
  /** the real buildings in a 50 m band round the square (out of bounds, drawn as neon-outlined blocks) */
  outer?: { r: Pt[]; h: number }[];
  /** the roads in that band */
  outerRoads?: Pt[][][];
  pois: { n: string; x: number; z: number }[];
};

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

/** the fence and roadblocks run this far inside the edge of the square: the line you can't walk past */
export const EDGE_INSET = 2.5;

export type Collision = {
  /** is a circle of radius r at (x, z) inside or touching a building (or a landmark's solid)? */
  hitsBuilding: (x: number, z: number, r: number) => boolean;
  /** is (x, z) on the carriageway? (the road areas, holes and all) */
  onRoad: (x: number, z: number) => boolean;
};

/**
 * the collision questions for one map: every building standing on the ground blocks you (sky bridges and canopies
 * overhead don't), plus the extra solids its landmarks add (a round tower, a statue's pedestal, a gate's posts)
 */
export function makeCollision(map: MapData, extra: Pt[][] = []): Collision {
  type Solid = { ring: Pt[]; minX: number; maxX: number; minZ: number; maxZ: number };
  const CELL = 10;
  const grid = new Map<string, Solid[]>();
  const add = (ring: Pt[]) => {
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
  };
  for (const b of map.buildings) if (b.min < 2.2 && b.r.length >= 3) add(b.r);
  for (const r of extra) add(r);
  // the benches (from OpenStreetMap) are solid too
  for (const [x, z, yaw] of map.benches ?? []) add(boxRing([x, z], [Math.sin(yaw), Math.cos(yaw)], 0.65, 1.85));
  return {
    hitsBuilding(x, z, r) {
      const cell = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
      if (!cell) return false;
      for (const s of cell) {
        if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue;
        if (inside(s.ring, x, z) || nearEdge(s.ring, x, z, r)) return true;
      }
      return false;
    },
    onRoad(x, z) {
      for (const poly of map.roads) {
        let n = 0;
        for (const ring of poly) if (inside(ring, x, z)) n++;
        if (n % 2) return true;
      }
      return false;
    },
  };
}

/** a ring of n sides round a centre (a round tower's footprint) */
export const circleRing = (c: Pt, r: number, n = 16): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] as Pt;
  });

/** a w x d box turned to face direction f (unit), centred on c */
export const boxRing = (c: Pt, f: Pt, w: number, d: number): Pt[] => {
  const s: Pt = [-f[1], f[0]];
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [c[0] + f[0] * a + s[0] * b, c[1] + f[1] * a + s[1] * b] as Pt);
};
