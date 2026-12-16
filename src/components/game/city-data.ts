/*
 * The walkable world, collisions and the ground's shape for the Bukit Bintang crossing (see layout.ts).
 *
 * You can walk anywhere on the two streets (building front to building front, out to the road blocks) and
 * inside the buildings. Walls, pillars and furniture are boxes and circles; a box can sit in a turned Frame,
 * so a building keeps its own square coordinates however its corner is angled. The pavements stand a kerb
 * higher than the road, with ramps down at each zebra crossing.
 */
import { DISTRICTS } from './world-data';
import {
  BB,
  FRAMES,
  GALLERY,
  HALL,
  INSIDES,
  inPlaza,
  insideSite,
  PLAZA,
  PLAZA_ITEMS,
  LIBRARY_BASE,
  MAXD,
  MONORAIL,
  MONORAIL_PILLARS,
  ROADS,
  SI,
  STATION,
  STORE_BASE,
  across,
  along,
  onStreet,
  roadFrame,
  roadPoint,
  toWorld,
  type Frame,
  type Road,
  type Site,
} from './layout';

export type Box = { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number };

/** a solid box, in world coordinates or in a frame's local coordinates */
export type Solid = { x0: number; x1: number; z0: number; z1: number; f?: Frame };
export const SOLIDS: Solid[] = [];
/** round obstacles (posts, furniture), world coordinates */
export type Circle = { x: number; z: number; r: number };

const SITES = Object.keys(FRAMES) as Site[];

/** is the player (radius r) blocked here: off the streets and out of every building, or in a solid? */
export function blocked(x: number, z: number, r = 0.35) {
  for (const [dx, dz] of [
    [-r, -r],
    [r, -r],
    [-r, r],
    [r, r],
  ]) {
    const px = x + dx;
    const pz = z + dz;
    if (!ROADS.some((rd) => onStreet(rd, px, pz)) && !SITES.some((s) => insideSite(s, px, pz)) && !inPlaza(px, pz)) return true;
  }
  for (const b of SOLIDS) {
    let lx = x;
    let lz = z;
    if (b.f) {
      const c = Math.cos(b.f.rot);
      const s = Math.sin(b.f.rot);
      const ddx = x - b.f.ox;
      const ddz = z - b.f.oz;
      lx = ddx * c - ddz * s;
      lz = ddx * s + ddz * c;
    }
    if (lx + r > b.x0 && lx - r < b.x1 && lz + r > b.z0 && lz - r < b.z1) return true;
  }
  return false;
}

/* ------------------------------------------------------------ crossings and the ground */

/** pavement height above the road */
export const KERB = 0.15;
const RAMP = 1.6;
export const ZEBRA = 4.2;

/**
 * A zebra crossing across each arm of each road, as close to the junction as it can be while both ends
 * land on pavement: `from`..`from + ZEBRA` along the arm, measured from the junction.
 */
export type Crossing = { road: Road; side: 1 | -1; from: number };
export const CROSSINGS: Crossing[] = [];
for (const road of ROADS) {
  const other = road === SI ? BB : SI;
  for (const side of [1, -1] as const) {
    let from = 0;
    for (; from < 40; from += 0.25) {
      const ok = [-1, 1].every((c) =>
        [from, from + ZEBRA].every((a) => {
          const [x, z] = roadPoint(road, a * side, c * road.carriage);
          return Math.abs(across(other, x, z)) > other.carriage + 1.2;
        })
      );
      if (ok) break;
    }
    CROSSINGS.push({ road, side, from: from + 0.6 });
  }
}

/** the ground's height here: road 0, pavements a kerb up (ramped down at the crossings), the median a bit higher */
export function groundAt(x: number, z: number) {
  if (SITES.some((s) => insideSite(s, x, z))) return 0;
  if (inPlaza(x, z)) return KERB;
  const onRoad = ROADS.find((r) => Math.abs(across(r, x, z)) <= r.carriage && Math.abs(along(r, x, z)) <= r.length + 8);
  if (onRoad) {
    // the raised median under the monorail, except where it's cut for the junction and the crossings
    if (Math.abs(across(SI, x, z)) <= SI.median && Math.abs(across(BB, x, z)) > BB.carriage + 0.5) {
      const a = along(SI, x, z);
      const cut = CROSSINGS.some((c) => c.road === SI && a * c.side > c.from - 0.3 && a * c.side < c.from + ZEBRA + 0.3);
      if (!cut) return 0.22;
    }
    return 0;
  }
  // pavement: ramp down to the road where a crossing lands
  for (const c of CROSSINGS) {
    const a = along(c.road, x, z) * c.side;
    if (a < c.from || a > c.from + ZEBRA) continue;
    const d = Math.abs(across(c.road, x, z)) - c.road.carriage;
    if (d >= 0 && d < RAMP) return (KERB * d) / RAMP;
  }
  return KERB;
}

/* ------------------------------------------------------------ the buildings' walls */

type Walled = { x0: number; x1: number; z0: number; z1: number };
/** a box building's four walls, with a door gap in one of them, in the building's frame */
function walls(f: Frame, b: Walled, door: { side: 'z0' | 'z1' | 'x0'; at: number; half: number }, t = 0.3) {
  const add = (s: Solid) => SOLIDS.push({ ...s, f });
  const sides = {
    z0: { x0: b.x0, x1: b.x1, z0: b.z0 - t, z1: b.z0 + t },
    z1: { x0: b.x0, x1: b.x1, z0: b.z1 - t, z1: b.z1 + t },
    x0: { x0: b.x0 - t, x1: b.x0 + t, z0: b.z0, z1: b.z1 },
    x1: { x0: b.x1 - t, x1: b.x1 + t, z0: b.z0, z1: b.z1 },
  };
  for (const [k, w] of Object.entries(sides)) {
    if (k !== door.side) {
      add(w);
      continue;
    }
    if (k === 'x0') {
      add({ ...w, z1: door.at - door.half });
      add({ ...w, z0: door.at + door.half });
    } else {
      add({ ...w, x1: door.at - door.half });
      add({ ...w, x0: door.at + door.half });
    }
  }
}

/** turn a building's own round obstacles into world ones */
const placeCircles = (f: Frame, cs: Circle[]) =>
  cs.map((c) => {
    const [x, z] = toWorld(f, c.x, c.z);
    return { x, z, r: c.r };
  });

/** the works gallery (projects): one big hall, two long partitions splitting it into three wings */
{
  const g = GALLERY;
  const f = FRAMES.works;
  const cx = (g.x0 + g.x1) / 2;
  walls(f, g, { side: 'z0', at: g.doorX, half: g.door });
  SOLIDS.push(
    { x0: cx - g.part - 0.25, x1: cx - g.part + 0.25, z0: g.partZ0, z1: g.partZ1, f },
    { x0: cx + g.part - 0.25, x1: cx + g.part + 0.25, z0: g.partZ0, z1: g.partZ1, f }
  );
}

/** MaxDonald's (work experience): the counter along the back, tables down the middle */
export const MAXD_TABLES: Circle[] = [];
for (const x of [-30, -25.5, -21]) for (const z of [-22.5, -17.5]) MAXD_TABLES.push({ x, z, r: 0.75 });
export const MAXD_COLLIDERS = placeCircles(FRAMES.journey, MAXD_TABLES);
{
  const m = MAXD;
  const f = FRAMES.journey;
  walls(f, m, { side: 'z1', at: m.doorX, half: m.door });
  SOLIDS.push({ x0: m.x0 + 4, x1: m.x1 - 1, z0: m.z0, z1: m.z0 + 3.2, f }); // the counter and kitchen behind it
}

/** the hall of fame (awards and activities) */
walls(FRAMES.awards, HALL, { side: 'z0', at: HALL.doorX, half: HALL.door });

/** the hobby store: glass front with the door on its x0 side, shelving round the other three */
{
  const s = STORE_BASE;
  const f = FRAMES.hobby;
  const t = 0.35;
  SOLIDS.push(
    { x0: s.x1 - t, x1: s.x1 + 1, z0: s.z0, z1: s.z1, f }, // back wall
    { x0: s.x0, x1: s.x1, z0: s.z0 - 1, z1: s.z0 + t, f }, // side walls
    { x0: s.x0, x1: s.x1, z0: s.z1 - t, z1: s.z1 + 1, f },
    { x0: s.x0 - t, x1: s.x0 + t, z0: s.z0, z1: -s.door, f }, // glass front either side of the door
    { x0: s.x0 - t, x1: s.x0 + t, z0: s.door, z1: s.z1, f },
    { x0: s.x1 - 1.6, x1: s.x1, z0: s.z0, z1: s.z1, f }, // shelving along the back
    { x0: s.x0 + 2.5, x1: s.x1, z0: s.z0, z1: s.z0 + 1.4, f }, // and the sides
    { x0: s.x0 + 2.5, x1: s.x1, z0: s.z1 - 1.4, z1: s.z1, f }
  );
}

/** the library: two storeys, a gallery round three sides, the door on its x0 side */
export const LIBRARY_COLLIDERS = placeCircles(FRAMES.library, [
  { x: 15.6, z: 30, r: 1.1 }, // sofa
  { x: 18.6, z: 30, r: 0.7 }, // coffee table
  { x: 20.6, z: 27.2, r: 0.6 }, // armchairs
  { x: 20.6, z: 32.8, r: 0.6 },
  { x: 13, z: 36.6, r: 1.0 }, // reading desk
  { x: 13, z: 23.4, r: 0.5 }, // floor lamp + plant
]);
{
  const L = LIBRARY_BASE;
  const f = FRAMES.library;
  const t = 0.4;
  SOLIDS.push(
    { x0: L.x1 - 0.9, x1: L.x1 + 1, z0: L.z0, z1: L.z1, f }, // back wall + fireplace + shelves
    { x0: L.x0, x1: L.x1, z0: L.z0 - 1, z1: L.z0 + 0.75, f }, // side wall + shelves
    { x0: L.x0, x1: L.x1, z0: L.z1 - 0.75, z1: L.z1 + 1, f },
    { x0: L.x0 - t, x1: L.x0 + t, z0: L.z0, z1: L.doorZ0, f }, // front wall either side of the door
    { x0: L.x0 - t, x1: L.x0 + t, z0: L.doorZ1, z1: L.z1, f },
    { x0: 17.2, x1: 24.8, z0: 23.1, z1: 24.5, f } // staircase up to the gallery
  );
}

/* ------------------------------------------------------------ the monorail */

/** the monorail's pillars on the median and the station's columns and stairs, in Jln Sultan Ismail's frame */
export const SI_FRAME = roadFrame(SI);
for (const z of MONORAIL_PILLARS) SOLIDS.push({ x0: -0.6, x1: 0.6, z0: z - 0.6, z1: z + 0.6, f: SI_FRAME });
for (const z of STATION.columns) for (const s of [-1, 1]) SOLIDS.push({ x0: s * STATION.half - 0.45, x1: s * STATION.half + 0.45, z0: z - 0.45, z1: z + 0.45, f: SI_FRAME });
for (const st of STATION.stairs) SOLIDS.push({ ...st, f: SI_FRAME });
// the station's glass entrance boxes at the foot of each stair
for (const st of STATION.stairs) SOLIDS.push({ x0: st.x0 - 0.3, x1: st.x1 + 0.3, z0: st.z1, z1: st.z1 + 2.4, f: SI_FRAME });
// the plaza in front of Lot 10: the cube's plinth, the MRT pavilion, planters, benches
{
  const P = PLAZA_ITEMS;
  const f = PLAZA.frame;
  const h = P.cube.plinth / 2;
  SOLIDS.push({ x0: P.cube.x - h, x1: P.cube.x + h, z0: P.cube.z - h, z1: P.cube.z + h, f });
  SOLIDS.push({ ...P.mrt, f });
  for (const p of P.planters) SOLIDS.push({ x0: p.x - p.r * 0.8, x1: p.x + p.r * 0.8, z0: p.z - p.r * 0.8, z1: p.z + p.r * 0.8, f });
  for (const b of P.benches) SOLIDS.push({ x0: b.x - 0.9, x1: b.x + 0.9, z0: b.z - 0.25, z1: b.z + 0.25, f });
}
export { MONORAIL, MONORAIL_PILLARS };

/* ------------------------------------------------------------ inside */

export const DISTRICT_OF = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));

/** the buildings you can walk into: no sun or moonlight, rain or street ambience inside these */
export const INTERIORS = SITES.map((site) => ({ site, f: FRAMES[site], ...INSIDES[site] }));
export const isIndoors = (x: number, z: number, y = 0) => INTERIORS.some((b) => y < b.h && insideSite(b.site, x, z));
export { GALLERY, HALL, MAXD };
