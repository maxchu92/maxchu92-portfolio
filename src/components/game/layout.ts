/*
 * The town plan, modelled on the Bukit Bintang crossing in Kuala Lumpur: two big roads crossing at the
 * origin at their real compass angles, an elevated monorail over the median of Jln Sultan Ismail with its
 * station just south of the junction, and a landmark on each of the four wedge-shaped corners.
 *
 * Axes: x is east, z is south (north is -z). A compass bearing b (degrees clockwise from north) points along
 * (sin b, -cos b).
 *
 *   Jln Sultan Ismail runs N-S, tilted ~10° (bearing 350° to the north): the monorail rides its median.
 *   Jln Bukit Bintang runs NE-SW (bearing 58° to the north-east).
 *
 *   north corner (between SI-north and BB-NE): the library tower (education)       ~ WOLO
 *   east corner (between BB-NE and SI-south): the works gallery mall (projects)    ~ Lot 10
 *   south-west corner (SI-south / BB-SW): the hall of fame (awards, activities)     ~ Al-Sultan & shops
 *   west corner (BB-SW / SI-north): MaxDonald's (work experience), hobby store     ~ the fast-food corner
 *
 * Buildings were each designed in their own coordinates (the *_BASE / GALLERY / MAXD / HALL boxes below)
 * and are placed on their corner by a Frame: a turn about the vertical axis plus an offset. This module has
 * no imports so everything else can use it.
 */

/* ---------------------------------------------------------------- frames */

/** a placement: world = origin + Ry(rot) · local (the same turn three.js applies for rotation.y = rot) */
export type Frame = { ox: number; oz: number; rot: number };

export const toWorld = (f: Frame, x: number, z: number): [number, number] => {
  const c = Math.cos(f.rot);
  const s = Math.sin(f.rot);
  return [f.ox + x * c + z * s, f.oz - x * s + z * c];
};
export const toLocal = (f: Frame, x: number, z: number): [number, number] => {
  const c = Math.cos(f.rot);
  const s = Math.sin(f.rot);
  const dx = x - f.ox;
  const dz = z - f.oz;
  return [dx * c - dz * s, dx * s + dz * c];
};
/** GLSL for a vec2 `l` holding world point `p` (a vec3) in this frame's local x/z */
export const glslLocal = (f: Frame, p = 'p') => {
  const c = Math.cos(f.rot).toFixed(5);
  const s = Math.sin(f.rot).toFixed(5);
  const dx = `(${p}.x - (${f.ox.toFixed(3)}))`;
  const dz = `(${p}.z - (${f.oz.toFixed(3)}))`;
  return `vec2(${dx} * ${c} - ${dz} * ${s}, ${dx} * ${s} + ${dz} * ${c})`;
};
/** the turn (rotation.y) that points a direction given by local (x, z) along world (x, z) */
const turnTo = (lx: number, lz: number, wx: number, wz: number) => Math.atan2(wx, wz) - Math.atan2(lx, lz);
/** a frame putting local point (ax, az), whose outward normal is local (nx, nz), at world (wx, wz) facing (wnx, wnz) */
function placeAt(ax: number, az: number, nx: number, nz: number, wx: number, wz: number, wnx: number, wnz: number): Frame {
  const rot = turnTo(nx, nz, wnx, wnz);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return { ox: wx - (ax * c + az * s), oz: wz - (-ax * s + az * c), rot };
}

/* ---------------------------------------------------------------- the roads */

const rad = (deg: number) => (deg * Math.PI) / 180;
const dirOf = (bearing: number): [number, number] => [Math.sin(rad(bearing)), -Math.cos(rad(bearing))];

/**
 * A road: an axis through the origin, the half-width of its carriageway (kerb to kerb) and of the whole
 * street (to the building fronts), and how far each arm runs before the road block.
 */
export type Road = {
  id: 'si' | 'bb';
  name: string;
  /** unit vector along the road, pointing to its first arm (north for SI, north-east for BB) */
  dx: number;
  dz: number;
  carriage: number;
  street: number;
  /** a raised median of this half-width (the monorail's pillars stand on it) */
  median: number;
  /** each arm ends (road block) this far from the junction */
  length: number;
};
const SI_DIR = dirOf(350);
const BB_DIR = dirOf(58);
export const SI: Road = { id: 'si', name: 'JALAN SULTAN ISMAIL', dx: SI_DIR[0], dz: SI_DIR[1], carriage: 9, street: 14, median: 1.1, length: 74 };
export const BB: Road = { id: 'bb', name: 'JALAN BUKIT BINTANG', dx: BB_DIR[0], dz: BB_DIR[1], carriage: 7.5, street: 12.5, median: 0, length: 74 };
export const ROADS = [SI, BB];

/** distance along a road's axis (towards its first arm) and across it (positive to the right of that direction) */
export const along = (r: Road, x: number, z: number) => x * r.dx + z * r.dz;
export const across = (r: Road, x: number, z: number) => x * -r.dz + z * r.dx;
/** the world point at (along, across) */
export const roadPoint = (r: Road, a: number, c: number): [number, number] => [r.dx * a - r.dz * c, r.dz * a + r.dx * c];
/** a frame whose local +z runs down the road towards its second arm (south / south-west) and +x across it to the right of that */
export const roadFrame = (r: Road): Frame => ({ ox: 0, oz: 0, rot: turnTo(0, 1, -r.dx, -r.dz) });

/** where the roads (kerb to kerb) are, and the streets (building front to building front) */
export const onCarriage = (r: Road, x: number, z: number) => Math.abs(across(r, x, z)) <= r.carriage && Math.abs(along(r, x, z)) <= r.length + 6;
export const onStreet = (r: Road, x: number, z: number, end = r.length) => Math.abs(across(r, x, z)) <= r.street && Math.abs(along(r, x, z)) <= end;

/* ---------------------------------------------------------------- the four corners */

export type CornerId = 'north' | 'east' | 'southwest' | 'west';
/**
 * A corner wedge between two arms (a1 then a2, clockwise). Each arm is a road and a side (+1 its first arm,
 * -1 its second). `at(w)` gives the wedge's corner point for street half-widths offset by w (0 = building
 * fronts, negative = out on the pavement).
 */
export type Corner = { id: CornerId; a1: { road: Road; side: 1 | -1 }; a2: { road: Road; side: 1 | -1 } };
export const CORNERS: Corner[] = [
  { id: 'north', a1: { road: SI, side: 1 }, a2: { road: BB, side: 1 } },
  { id: 'east', a1: { road: BB, side: 1 }, a2: { road: SI, side: -1 } },
  { id: 'southwest', a1: { road: SI, side: -1 }, a2: { road: BB, side: -1 } },
  { id: 'west', a1: { road: BB, side: -1 }, a2: { road: SI, side: 1 } },
];
const armDir = (a: Corner['a1']): [number, number] => [a.road.dx * a.side, a.road.dz * a.side];
/** which side (sign of `across`) of road r the corner lies on */
export function cornerSide(k: Corner, which: 'a1' | 'a2') {
  const other = armDir(which === 'a1' ? k.a2 : k.a1);
  const r = k[which].road;
  return Math.sign(across(r, other[0], other[1])) as 1 | -1;
}
/** the corner point where the two lines at |across| = half-widths meet (kerbs: carriage, fronts: street) */
export function cornerPoint(k: Corner, edge: 'carriage' | 'street'): [number, number] {
  const r1 = k.a1.road;
  const r2 = k.a2.road;
  const c1 = cornerSide(k, 'a1') * r1[edge];
  const c2 = cornerSide(k, 'a2') * r2[edge];
  // solve across(r1, p) = c1, across(r2, p) = c2
  const a = -r1.dz;
  const b = r1.dx;
  const c = -r2.dz;
  const d = r2.dx;
  const det = a * d - b * c;
  return [(c1 * d - b * c2) / det, (a * c2 - c * c1) / det];
}
/** the point on arm `which`'s line (kerb or front) at distance `a` along that arm from the junction */
export function edgePoint(k: Corner, which: 'a1' | 'a2', edge: 'carriage' | 'street', a: number): [number, number] {
  const arm = k[which];
  return roadPoint(arm.road, a * arm.side, cornerSide(k, which) * arm.road[edge]);
}
/** outward normal of a corner's building front along arm `which` (pointing from the building into the street) */
export function frontNormal(k: Corner, which: 'a1' | 'a2'): [number, number] {
  const r = k[which].road;
  const s = -cornerSide(k, which);
  return [-r.dz * s, r.dx * s];
}
/** the distance along arm `which` of the corner point (where the building fronts meet) */
export function cornerAlong(k: Corner, which: 'a1' | 'a2') {
  const [x, z] = cornerPoint(k, 'street');
  return along(k[which].road, x, z) * k[which].side;
}

/* ---------------------------------------------------------------- the plaza in front of Lot 10 */

type P2 = [number, number];
const unit = (p: P2, q: P2): P2 => {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
};
/**
 * The east corner's building is cut back into a forecourt, like the real one: open from the corner point out
 * `A1` m along its Bukit Bintang front (to just short of the gallery) and `A2` m along its Sultan Ismail front,
 * reaching `DEEP` m back into the block behind the Bukit Bintang front. The mall's faces round it are the
 * short return wall a1→back and the long diagonal back→a2, where the corner screen goes.
 *
 * frame: origin in the middle of the long face, local x along it (back → a2), local +z out into the plaza.
 */
export const PLAZA = (() => {
  const k = CORNERS.find((c) => c.id === 'east')!;
  const A1 = 11;
  const A2 = 27;
  const DEEP = 9;
  const corner = cornerPoint(k, 'street');
  const d1 = unit(corner, edgePoint(k, 'a1', 'street', 200));
  const d2 = unit(corner, edgePoint(k, 'a2', 'street', 200));
  const n1 = frontNormal(k, 'a1');
  const a1: P2 = [corner[0] + d1[0] * A1, corner[1] + d1[1] * A1];
  const a2: P2 = [corner[0] + d2[0] * A2, corner[1] + d2[1] * A2];
  const back: P2 = [a1[0] - n1[0] * DEEP, a1[1] - n1[1] * DEEP];
  const mid: P2 = [(back[0] + a2[0]) / 2, (back[1] + a2[1]) / 2];
  const along = unit(back, a2);
  // the face's normal, the side the corner is on
  let n: P2 = [-along[1], along[0]];
  if ((corner[0] - mid[0]) * n[0] + (corner[1] - mid[1]) * n[1] < 0) n = [-n[0], -n[1]];
  // local +z -> n, local +x -> along: rotation.y = atan2(n.x, n.z); check that +x lands on `along`
  const rot = Math.atan2(n[0], n[1]);
  const frame: Frame = { ox: mid[0], oz: mid[1], rot };
  return { corner, a1, a2, back, poly: [corner, a1, back, a2] as P2[], frame, faceLen: Math.hypot(a2[0] - back[0], a2[1] - back[1]), returnLen: DEEP };
})();
/**
 * What stands in the plaza, in PLAZA.frame (x along the mall's long face, +z out from it): the LED cube on its
 * plinth, the MRT entrance (a glass pavilion against the face, its open end towards the corner), round
 * planters with trees, and benches.
 */
export const PLAZA_ITEMS = {
  cube: { x: -9, z: 5, size: 3.4, plinth: 2.3 },
  mrt: { x0: -1, x1: 7.5, z0: 0.4, z1: 3.8 },
  planters: [
    { x: -15.2, z: 3.6, r: 1.3 },
    { x: -3.6, z: 2.2, r: 1.1 },
    { x: 10.6, z: 1.6, r: 1.0 },
  ],
  benches: [
    { x: -12.4, z: 1.1, rot: 0 },
    { x: -6.2, z: 1.1, rot: 0 },
  ],
};

/** is (x, z) in the plaza (a convex quad)? */
export function inPlaza(x: number, z: number, margin = 0) {
  const p = PLAZA.poly;
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i];
    const [bx, bz] = p[(i + 1) % p.length];
    const ex = bx - ax;
    const ez = bz - az;
    const l = Math.hypot(ex, ez);
    const c = (ex * (z - az) - ez * (x - ax)) / l;
    if (!sign) sign = Math.sign(c) || 1;
    if (c * sign < margin) return false;
  }
  return true;
}

/* ---------------------------------------------------------------- the buildings, in their own coordinates */

/** the works gallery: front (with the door) on its z0 side, two partitions making three wings */
export const GALLERY = {
  x0: 12.2,
  x1: 51.8,
  z0: 12.2,
  z1: 55.8,
  h: 7.2,
  /** the door: centred at doorX on the front wall, half-width door */
  doorX: 19,
  door: 3,
  /** partitions at the middle ± part, from partZ0 to partZ1 */
  part: 7,
  partZ0: 17.5,
  partZ1: 51,
  partH: 4.2,
};
/** MaxDonald's: a fast-food restaurant, its door on the z1 wall */
export const MAXD = { x0: -35.8, x1: -12.2, z0: -31.8, z1: -12.2, h: 5.4, doorX: -17.5, door: 2.2 };
/** the hall of fame: door on the z0 wall */
export const HALL = { x0: -39.8, x1: -12.2, z0: 12.2, z1: 35.8, h: 7.2, doorX: -18, door: 2.6 };
/** the library: door on the x0 wall */
export const LIBRARY_BASE = { x0: 10.2, x1: 31.8, z0: 20.2, z1: 39.8, h: 8.2, doorZ0: 28.4, doorZ1: 31.6, mez: 3.6 };
/** the hobby store: glass front with the door on the x0 side */
export const STORE_BASE = { x0: 19, x1: 37.6, z0: -9.6, z1: 9.6, h: 6, door: 2.6 };

/* ---------------------------------------------------------------- where each building stands */

const corner = (id: CornerId) => CORNERS.find((k) => k.id === id)!;
/**
 * Put a building's front wall on a corner's building line: its local door point (ax, az) with local outward
 * normal (nx, nz) goes on arm `which`, `dist` metres further out along the arm than the wedge's corner point.
 */
function onFront(id: CornerId, which: 'a1' | 'a2', dist: number, ax: number, az: number, nx: number, nz: number): Frame {
  const k = corner(id);
  const [wx, wz] = edgePoint(k, which, 'street', cornerAlong(k, which) + dist);
  const [wnx, wnz] = frontNormal(k, which);
  return placeAt(ax, az, nx, nz, wx, wz, wnx, wnz);
}

/** each building's placement (local door point on the front line, door side facing the street) */
export const FRAMES = {
  // Lot 10's corner: the gallery's front on Jln Bukit Bintang, its door near the junction end
  works: onFront('east', 'a1', 12 + 7 + 0.0, GALLERY.doorX, GALLERY.z0, 0, -1),
  // WOLO's corner: the library faces Jln Sultan Ismail
  library: onFront('north', 'a1', 30, LIBRARY_BASE.x0, (LIBRARY_BASE.doorZ0 + LIBRARY_BASE.doorZ1) / 2, -1, 0),
  // the fast-food corner: MaxDonald's faces Jln Bukit Bintang
  journey: onFront('west', 'a1', 15, MAXD.doorX, MAXD.z1, 0, 1),
  // Al-Sultan's corner: the hall of fame facing Jln Bukit Bintang, like the restaurant row there
  awards: onFront('southwest', 'a2', 16, HALL.doorX, HALL.z0, 0, -1),
  // and the hobby store next to MaxDonald's, on that corner's Jln Sultan Ismail side
  hobby: onFront('west', 'a2', 26, STORE_BASE.x0, 0, -1, 0),
} satisfies Record<string, Frame>;
export type Site = keyof typeof FRAMES;

/** each building's walkable inside, in its own coordinates, and its roof height */
export const INSIDES: Record<Site, { x0: number; x1: number; z0: number; z1: number; h: number }> = {
  works: GALLERY,
  library: LIBRARY_BASE,
  journey: MAXD,
  awards: HALL,
  hobby: STORE_BASE,
};
/** is a world point inside this building's walls? (margin < 0 shrinks the box) */
export function insideSite(site: Site, x: number, z: number, margin = 0) {
  const b = INSIDES[site];
  const [lx, lz] = toLocal(FRAMES[site], x, z);
  return lx > b.x0 - margin && lx < b.x1 + margin && lz > b.z0 - margin && lz < b.z1 + margin;
}
/** a building's four corners in world space (for the map, and for notching the corner blocks round it) */
export function siteCorners(site: Site): [number, number][] {
  const b = INSIDES[site];
  const f = FRAMES[site];
  return [toWorld(f, b.x0, b.z0), toWorld(f, b.x1, b.z0), toWorld(f, b.x1, b.z1), toWorld(f, b.x0, b.z1)];
}

/* ---------------------------------------------------------------- the monorail */

/**
 * The monorail runs down Jln Sultan Ismail's median. These are in the road's own frame (roadFrame(SI)):
 * z runs south along the road, x across it.
 */
export const MONORAIL = { x: 0, y: 9.4, z0: -110, z1: 110 };
export const STATION = {
  z0: 24,
  z1: 46,
  /** the platform deck's top: level with the train's floor */
  y: 9.2,
  /** half-width of the deck, over both carriageways */
  half: 9.6,
  /** columns at the carriageways' outer edges */
  columns: [27, 43],
  /** the covered stairs from the deck down to each pavement: east (Lot 10's side) and west (Al-Sultan's) */
  stairs: [
    { x0: 10.2, x1: 12.2, z0: 29, z1: 42 },
    { x0: -12.2, x1: -10.2, z0: 29, z1: 42 },
  ],
  name: 'BUKIT BINTANG',
};
export const MONORAIL_PILLARS = [-102, -86, -70, -54, -38, -22, 18, 31, 39, 52, 68, 84, 100];

/* ---------------------------------------------------------------- landing */

/** where the drop lands: out on the pavement in front of the gallery door, facing it */
export const LANDING = (() => {
  const f = FRAMES.works;
  const [x, z] = toWorld(f, GALLERY.doorX, GALLERY.z0 - 6);
  const [dx, dz] = toWorld({ ...f, ox: 0, oz: 0 }, 0, 1); // the way into the gallery
  // yaw: the camera looks along (-sin yaw, -cos yaw)
  return { x, z, yaw: Math.atan2(-dx, -dz) };
})();

/** the world's extent, for the map */
export const BOUNDS = (() => {
  const pts: [number, number][] = [];
  for (const r of ROADS) for (const a of [-1, 1]) for (const c of [-1, 1]) pts.push(roadPoint(r, a * (r.length + 4), c * (r.street + 2)));
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
})();
