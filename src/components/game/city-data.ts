/*
 * The neon street town, generated once from a fixed seed so it is the same on every visit.
 *
 * The walkable space is a set of rectangles (the plaza, each area's courtyard and the streets between them).
 * Everything else, on a 4 m grid, is building. A building cell next to walkable space is a street-facing
 * facade, and facades get the decoration: signs, AC units, balconies, lanterns, pipes, eaves and props on
 * the pavement. Wires, lantern strings and sky bridges span from facade to facade across the street.
 */
import { DISTRICTS, type DistrictId } from './world-data';
import { GALLERY, HALL, LIBRARY_AT, LIBRARY_BASE, MAXD, MONORAIL, MONORAIL_PILLARS, ROAD, STATION, STORE_AT, STORE_BASE } from './layout';

/** indoor: walkable, but inside a building of its own (the library), so the street facades skip it */
export type Rect = { x0: number; x1: number; z0: number; z1: number; district: DistrictId; indoor?: boolean };

/** walkable space: the two roads crossing at the origin, and the landmarks on the corners (indoor) */
export const OPEN: Rect[] = [
  { x0: -ROAD.ns, x1: ROAD.ns, z0: -ROAD.nsLength, z1: ROAD.nsLength, district: 'plaza' }, // the north-south road
  { x0: ROAD.ewWest, x1: ROAD.ewEast, z0: -ROAD.ew, z1: ROAD.ew, district: 'plaza' }, // the east-west road
  { x0: GALLERY.x0 + 0.8, x1: GALLERY.x1 - 0.8, z0: GALLERY.z0 + 0.8, z1: GALLERY.z1 - 0.8, district: 'works', indoor: true },
  { x0: MAXD.x0 + 0.8, x1: MAXD.x1 - 0.8, z0: MAXD.z0 + 0.8, z1: MAXD.z1 - 0.8, district: 'journey', indoor: true },
  { x0: HALL.x0 + 0.8, x1: HALL.x1 - 0.8, z0: HALL.z0 + 0.8, z1: HALL.z1 - 0.8, district: 'awards', indoor: true },
  { x0: 9 + LIBRARY_AT.dx, x1: 31 + LIBRARY_AT.dx, z0: 22 + LIBRARY_AT.dz, z1: 38 + LIBRARY_AT.dz, district: 'library', indoor: true },
  { x0: ROAD.ewEast, x1: 72, z0: -ROAD.ew, z1: ROAD.ew, district: 'hobby' }, // the hobby store at the end of the road
];

/** no buildings here, and not walkable either: the monorail's corridor where it leaves the open streets */
const VOIDS = [
  { x0: -2, x1: 2, z0: -96, z1: -ROAD.nsLength },
  { x0: -2, x1: 2, z0: ROAD.nsLength, z1: 96 },
];

/** solid boxes inside the open space (the hobby store's walls, the monorail pillars), for collisions */
export const SOLIDS: { x0: number; x1: number; z0: number; z1: number }[] = [];

const CELL = 4;
const X0 = -68;
const Z0 = -84;
const NX = 36; // to x = 76
const NZ = 42; // to z = 84

export function openAt(x: number, z: number): Rect | undefined {
  return OPEN.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
}

/* ------------------------------------------------------------ seeded rng */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (a: number, b: number) => mulberry32(((a * 73856093) ^ (b * 19349663)) >>> 0)();

/* ------------------------------------------------------------ buildings */

export type Building = { x: number; z: number; h: number; wall: number; seed: number; tower: boolean };

const occupied: boolean[] = new Array(NX * NZ).fill(false);
const cellIndex = (ix: number, iz: number) => iz * NX + ix;

export const BUILDINGS: Building[] = [];
for (let iz = 0; iz < NZ; iz++) {
  for (let ix = 0; ix < NX; ix++) {
    const x0 = X0 + ix * CELL;
    const z0 = Z0 + iz * CELL;
    const overlaps = OPEN.some((r) => x0 < r.x1 && x0 + CELL > r.x0 && z0 < r.z1 && z0 + CELL > r.z0);
    if (overlaps) continue;
    occupied[cellIndex(ix, iz)] = true;
    if (VOIDS.some((r) => x0 < r.x1 && x0 + CELL > r.x0 && z0 < r.z1 && z0 + CELL > r.z0)) continue;
    const cx = x0 + CELL / 2;
    const cz = z0 + CELL / 2;
    // street fronts are 3-5 storey shoplots; a row back, towers rise behind them
    const dist = Math.min(...OPEN.map((r) => Math.hypot(Math.max(r.x0 - cx, 0, cx - r.x1), Math.max(r.z0 - cz, 0, cz - r.z1))));
    const bx = Math.floor(ix / 2);
    const bz = Math.floor(iz / 2);
    const tower = dist > 9;
    const h = tower
      ? 28 + Math.floor(hash2(bx + 5, bz + 9) * 14) * 3.2
      : 11 + Math.floor(hash2(bx, bz) * 3) * 3.2 + (hash2(ix + 101, iz + 7) < 0.2 ? 3.2 : 0);
    BUILDINGS.push({ x: cx, z: cz, h, wall: Math.floor(hash2(bx + 31, bz + 17) * 1000), seed: hash2(ix, iz), tower });
  }
}

/** is this point inside a building (with some clearance)? used for the player's collisions */
export function blocked(x: number, z: number, r = 0.35) {
  for (const [dx, dz] of [
    [-r, -r],
    [r, -r],
    [-r, r],
    [r, r],
  ]) {
    const ix = Math.floor((x + dx - X0) / CELL);
    const iz = Math.floor((z + dz - Z0) / CELL);
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return true;
    if (occupied[cellIndex(ix, iz)]) return true;
  }
  for (const b of SOLIDS) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
  return false;
}

/* ------------------------------------------------------------ facades */

export type Facade = {
  /** centre of the wall at ground level */
  x: number;
  z: number;
  /** outward normal (unit, axis-aligned) */
  nx: number;
  nz: number;
  h: number;
  district: DistrictId;
  rnd: () => number;
};

export const FACADES: Facade[] = [];
{
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  BUILDINGS.forEach((b, i) => {
    const ix = Math.floor((b.x - X0) / CELL);
    const iz = Math.floor((b.z - Z0) / CELL);
    dirs.forEach(([nx, nz], d) => {
      const jx = ix + nx;
      const jz = iz + nz;
      if (jx < 0 || jz < 0 || jx >= NX || jz >= NZ || occupied[cellIndex(jx, jz)]) return;
      const sx = b.x + nx * (CELL / 2 + 1.5);
      const sz = b.z + nz * (CELL / 2 + 1.5);
      const street = openAt(sx, sz);
      if (!street || street.indoor) return;
      FACADES.push({
        x: b.x + nx * (CELL / 2),
        z: b.z + nz * (CELL / 2),
        nx,
        nz,
        h: b.h,
        district: street.district,
        rnd: mulberry32(i * 4 + d + 12345),
      });
    });
  });
}

/* ------------------------------------------------------------ decorations */

const SIGN_WORDS: Record<DistrictId | 'any', string[]> = {
  any: [
    'KEDAI MAKAN', 'MAMAK 24 JAM', 'KOPITIAM', 'NASI LEMAK', 'TEH TARIK', 'ROTI CANAI', 'FARMASI', 'KEDAI RUNCIT',
    'SATAY', 'CENDOL', 'TUKAR WANG', 'KEDAI GAJET', 'BUBBLE TEA', 'KARAOKE', 'HOTEL', '24 JAM',
    '肉骨茶', '茶室', '药房', '餐', '咖啡店', '面家', '金铺', '烧腊',
  ],
  plaza: ['SELAMAT DATANG', 'MAX CHU', 'BUKIT BINTANG', '欢迎', 'KARYA', 'SHIP IT', 'JUARA', 'PERJALANAN'],
  works: ['KARYA', 'WORKS', 'APP', 'WEB', 'SHIP IT', '作品'],
  hobby: ['HOBI', 'HOBBY', 'MAKER', '爱好'],
  journey: ['PERJALANAN', 'JOURNEY', 'CTO', '旅程'],
  library: ['BUKU', 'ILMU', '书'],
  awards: ['ANUGERAH', 'JUARA', 'AWARDS', '奖项'],
};
/** shop signboards across the shopfronts: a name and a small second line */
const SHOP_NAMES: [string, string][] = [
  ['KEDAI MAKAN', 'NASI CAMPUR · 7AM - 10PM'],
  ['RESTORAN MAMAK', 'ROTI CANAI · TEH TARIK'],
  ['KEDAI RUNCIT', 'BARANG HARIAN'],
  ['FARMASI', 'APOTEK · 药房 · PHARMACY'],
  ['KEDAI TELEFON', 'BAIKI · AKSESORI'],
  ['KOPITIAM', '咖啡店 · KOPI O'],
  ['KEDAI EMAS', '金铺 · GOLDSMITH'],
  ['DOBI', 'LAUNDRY · 洗衣'],
  ['KEDAI BUKU', 'BOOKS · 书店'],
  ['TUKAR WANG', 'MONEY CHANGER'],
  ['BAKERI', 'ROTI · KEK · 面包'],
  ['KEDAI KOMPUTER', 'LAPTOP · REPAIR'],
  ['肉骨茶', 'BAK KUT TEH'],
  ['SALON', 'GUNTING RAMBUT'],
  ['KEDAI MAINAN', 'TOYS · 玩具'],
];
const CJK = /[一-鿿]/;

export type Sign = {
  text: string;
  color: number; // index into SIGN_COLORS
  vertical: boolean;
  /** hung out from the wall on a bracket (true) or flat on it */
  hanging: boolean;
  x: number;
  y: number;
  z: number;
  rot: number;
  w: number;
  h: number;
  flicker: boolean;
};
export type Box = { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number };
export type Prop = { kind: 'crate' | 'barrel' | 'bin' | 'bag' | 'stool' | 'planter' | 'pallet'; x: number; z: number; rot: number; s: number };
export type Span = { ax: number; ay: number; az: number; bx: number; by: number; bz: number; sag: number; lanterns: boolean };

export const SIGNS: Sign[] = [];
export const ACS: Box[] = [];
export const BALCONIES: Box[] = [];
export const PIPES: Box[] = [];
export const EAVES: Box[] = [];
export const CURBS: Box[] = [];
export const LANTERNS: { x: number; y: number; z: number }[] = [];
export const PROPS: Prop[] = [];
export const SPANS: Span[] = [];
export const BRIDGES: Box[] = [];
export type Signboard = { name: string; sub: string; bg: number; x: number; y: number; z: number; rot: number };
export const SIGNBOARDS: Signboard[] = [];
export const BILLBOARDS: { x: number; y: number; z: number; rot: number; w: number; h: number; ad: number }[] = [];
export const LAMPS: { x: number; z: number; rot: number }[] = [];

const rotFor = (nx: number, nz: number) => Math.atan2(nx, nz); // a plane facing +z turned to face the normal
const pick = <T,>(arr: T[], r: number) => arr[Math.floor(r * arr.length) % arr.length];

/** walk out from a facade across the street until another building: the far wall point */
function across(f: Facade, y: number, along: number) {
  const tx = -f.nz;
  const tz = f.nx;
  const sx = f.x + tx * along;
  const sz = f.z + tz * along;
  for (let d = 1; d < 24; d += 0.5) {
    const px = sx + f.nx * d;
    const pz = sz + f.nz * d;
    if (blocked(px, pz, 0)) return { x: px - f.nx * 0.05, y, z: pz - f.nz * 0.05, d };
  }
  return null;
}

for (const f of FACADES) {
  const r = f.rnd;
  const rot = rotFor(f.nx, f.nz);
  const tx = -f.nz; // along the wall
  const tz = f.nx;
  const at = (along: number, out: number) => ({ x: f.x + tx * along + f.nx * out, z: f.z + tz * along + f.nz * out });
  const themed = f.district !== 'plaza' || r() < 0.5;

  // kerb in front of every facade
  {
    const p = at(0, 0.8);
    CURBS.push({ x: p.x, y: 0.07, z: p.z, rot, sx: 4.02, sy: 0.14, sz: 1.6 });
  }

  // shop signboard: a lit box across the whole shopfront, the classic KL shoplot look
  if (r() < 0.72) {
    const [name, sub] = pick(SHOP_NAMES, r());
    const p = at(0, 0.18);
    SIGNBOARDS.push({ name, sub, bg: Math.floor(r() * 6), x: p.x, y: 4.78, z: p.z, rot });
  }

  // sodium street lamp at the kerb, arm reaching over the street
  if (r() < 0.3) {
    const p = at(1.6, 1.45);
    LAMPS.push({ x: p.x, z: p.z, rot });
  }

  // LED billboard up on the roof, facing the street
  if (f.district !== 'hobby' && r() < 0.07) {
    const p = at(0, 0.3);
    BILLBOARDS.push({ x: p.x, y: f.h + 3.4, z: p.z, rot, w: 7.5, h: 4.2, ad: Math.floor(r() * 1000) });
  }

  // neon sign
  if (r() < 0.38) {
    const words = r() < 0.4 && themed ? SIGN_WORDS[f.district] : SIGN_WORDS.any;
    const text = pick(words, r());
    const cjk = CJK.test(text);
    const hanging = r() < 0.55;
    const vertical = cjk && text.length > 1 && r() < 0.7;
    const y = vertical ? 7 + r() * 4.5 : 8.1 + Math.floor(r() * 2) * 3.2;
    const along = (r() - 0.5) * 2.2;
    const len = cjk ? text.length : Math.max(2, text.length * 0.55);
    const w = vertical ? 0.95 : Math.min(3.6, 0.9 + len * 0.62);
    const h = vertical ? 0.9 + text.length * 0.85 : 0.95;
    if (hanging) {
      // perpendicular to the wall, on a bracket, readable from up and down the street
      const p = at(along, 0.25 + w / 2);
      SIGNS.push({ text, color: Math.floor(r() * 7), vertical, hanging, x: p.x, y, z: p.z, rot: rot + Math.PI / 2, w, h, flicker: r() < 0.08 });
    } else {
      const p = at(along, 0.06);
      SIGNS.push({ text, color: Math.floor(r() * 7), vertical, hanging, x: p.x, y, z: p.z, rot, w, h, flicker: r() < 0.06 });
    }
  }

  // AC units hung under upper-floor windows
  const acCount = Math.floor(r() * 3.2);
  for (let i = 0; i < acCount; i++) {
    const floor = 1 + Math.floor(r() * Math.max(1, (f.h - 6) / 3.2));
    const along = (Math.floor(r() * 2) - 0.5) * 2 + (r() - 0.5) * 0.3;
    const p = at(along, 0.3);
    ACS.push({ x: p.x, y: 4.2 + floor * 3.2 - 1.3, z: p.z, rot, sx: 0.95, sy: 0.65, sz: 0.55 });
  }

  // balcony with railing
  if (r() < 0.28) {
    const floor = 1 + Math.floor(r() * Math.max(1, (f.h - 6) / 3.2));
    const p = at((r() - 0.5) * 1.2, 0.55);
    BALCONIES.push({ x: p.x, y: 4.2 + floor * 3.2 - 1.6, z: p.z, rot, sx: 2.4, sy: 0.12, sz: 1.1 });
  }

  // drainpipe at the edge of the wall
  if (r() < 0.25) {
    const p = at(1.85, 0.12);
    PIPES.push({ x: p.x, y: f.h / 2, z: p.z, rot, sx: 0.14, sy: f.h, sz: 0.14 });
  }

  // tiled eave with lanterns underneath, along the market streets
  const eaveZone = f.district === 'plaza' && Math.abs(f.x) > 16 && Math.abs(f.z) > 16;
  if (eaveZone && r() < 0.5) {
    const p = at(0, 0.7);
    EAVES.push({ x: p.x, y: 4.05, z: p.z, rot, sx: 4.05, sy: 0.18, sz: 1.5 });
    for (const a of [-1.3, 0, 1.3]) {
      const q = at(a, 1.15);
      LANTERNS.push({ x: q.x, y: 3.35, z: q.z });
    }
  }

  // things on the pavement, kept close to the wall so the street stays clear
  if (r() < 0.55) {
    const kinds: Prop['kind'][] = ['crate', 'crate', 'barrel', 'bin', 'bag', 'stool', 'stool', 'planter', 'pallet'];
    const n = 1 + Math.floor(r() * 3);
    let along = (r() - 0.5) * 2.4;
    for (let i = 0; i < n; i++) {
      const kind = pick(kinds, r());
      const out = kind === 'pallet' ? 0.15 : 0.55 + r() * 0.5;
      const p = at(along, out);
      PROPS.push({ kind, x: p.x, z: p.z, rot: rot + (r() - 0.5) * 0.6, s: 0.85 + r() * 0.3 });
      along += 0.9 + r() * 0.5;
      if (along > 1.8) break;
    }
  }

  // wires, lantern strings and the odd sky bridge across the street
  if (r() < 0.3) {
    const y = 6.5 + r() * 6;
    const along = (r() - 0.5) * 3;
    const a = at(along, 0);
    const b = across(f, y + (r() - 0.5) * 1.5, along);
    if (b && b.d > 4) {
      const lanterns = f.district === 'plaza' && Math.abs(f.x) > 30 && r() < 0.35;
      SPANS.push({ ax: a.x, ay: lanterns ? 6.2 : y, az: a.z, bx: b.x, by: lanterns ? 6.2 : b.y, bz: b.z, sag: lanterns ? 0.9 : 0.5 + r() * 1.2, lanterns });
    }
    if (b && b.d > 5 && b.d < 12 && f.district !== 'plaza' && r() < 0.22) {
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      BRIDGES.push({ x: m.x, y: 9.6 + Math.floor(r() * 2) * 3.2, z: m.z, rot, sx: 2.2, sy: 0.45, sz: b.d });
    }
  }
}

/* ------------------------------------------------------------ the corner buildings */

type Walled = { x0: number; x1: number; z0: number; z1: number };
/** a box building's four walls, with a door gap in the north (-z) or south (+z) wall */
function walls(b: Walled, door: { side: 'north' | 'south'; x: number; half: number }, t = 0.3) {
  const front = door.side === 'north' ? b.z0 : b.z1;
  const back = door.side === 'north' ? b.z1 : b.z0;
  SOLIDS.push(
    { x0: b.x0 - t, x1: b.x0 + t, z0: b.z0, z1: b.z1 },
    { x0: b.x1 - t, x1: b.x1 + t, z0: b.z0, z1: b.z1 },
    { x0: b.x0, x1: b.x1, z0: back - t, z1: back + t },
    { x0: b.x0, x1: door.x - door.half, z0: front - t, z1: front + t },
    { x0: door.x + door.half, x1: b.x1, z0: front - t, z1: front + t }
  );
}

/**
 * The works gallery (projects) on the south-east corner: one big hall, its door facing the east-west road,
 * two long partitions splitting it into three wings.
 */
{
  const g = GALLERY;
  const cx = (g.x0 + g.x1) / 2;
  walls(g, { side: 'north', x: g.doorX, half: g.door });
  SOLIDS.push(
    { x0: cx - g.part - 0.25, x1: cx - g.part + 0.25, z0: g.partZ0, z1: g.partZ1 },
    { x0: cx + g.part - 0.25, x1: cx + g.part + 0.25, z0: g.partZ0, z1: g.partZ1 }
  );
}

/** MaxDonald's (work experience) on the north-west corner: the counter along the back */
export const MAXD_COLLIDERS: { x: number; z: number; r: number }[] = [];
{
  const m = MAXD;
  walls(m, { side: 'south', x: m.doorX, half: m.door });
  SOLIDS.push({ x0: m.x0 + 4, x1: m.x1 - 1, z0: m.z0, z1: m.z0 + 3.2 }); // the counter and kitchen behind it
  // tables, two rows down the middle
  for (const x of [-30, -25.5, -21]) for (const z of [-22.5, -17.5]) MAXD_COLLIDERS.push({ x, z, r: 0.75 });
}

/** the hall of fame (awards and activities) on the south-west corner */
walls(HALL, { side: 'north', x: HALL.doorX, half: HALL.door });

for (const z of MONORAIL_PILLARS) SOLIDS.push({ x0: -0.6, x1: 0.6, z0: z - 0.6, z1: z + 0.6 });
// the station's outer columns and its stair tube on the east pavement
for (const z of STATION.columns) for (const s of [-1, 1]) SOLIDS.push({ x0: s * STATION.half - 0.45, x1: s * STATION.half + 0.45, z0: z - 0.45, z1: z + 0.45 });
SOLIDS.push(STATION.stair);

/** pavement props you bump into */
export const PROP_COLLIDERS = PROPS.filter((p) => p.kind !== 'pallet' && p.kind !== 'bag').map((p) => ({ x: p.x, z: p.z, r: 0.45 * p.s }));

export const DISTRICT_OF = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));

/* ------------------------------------------------------------ monorail */

/** the monorail runs north-south along x = 0 over the north-south road's median (see layout.ts) */
export { MONORAIL, MONORAIL_PILLARS };

/* ------------------------------------------------------------ hobby store */

/**
 * The hobby store closes the east end of the east-west road: glass front facing back down the road (west),
 * a wide entrance in the middle, shelving along the walls, display islands for the projects.
 */
export const STORE = { ...STORE_BASE, x0: STORE_BASE.x0 + STORE_AT.dx, x1: STORE_BASE.x1 + STORE_AT.dx };
{
  const s = STORE;
  const t = 0.35;
  SOLIDS.push(
    { x0: s.x1 - t, x1: s.x1 + 1, z0: s.z0, z1: s.z1 }, // back wall
    { x0: s.x0, x1: s.x1, z0: s.z0 - 1, z1: s.z0 + t }, // side walls
    { x0: s.x0, x1: s.x1, z0: s.z1 - t, z1: s.z1 + 1 },
    { x0: s.x0 - t, x1: s.x0 + t, z0: s.z0, z1: -s.door }, // glass front either side of the door
    { x0: s.x0 - t, x1: s.x0 + t, z0: s.door, z1: s.z1 },
    { x0: s.x1 - 1.6, x1: s.x1, z0: s.z0, z1: s.z1 }, // shelving along the back
    { x0: s.x0 + 2.5, x1: s.x1, z0: s.z0, z1: s.z0 + 1.4 }, // and the sides
    { x0: s.x0 + 2.5, x1: s.x1, z0: s.z1 - 1.4, z1: s.z1 }
  );
}

/* ------------------------------------------------------------ library */

/**
 * The library tower on the north-east corner (the education stop): two storeys inside, a gallery round
 * three sides, the door facing the north-south road, and a tall glass tower above. It was laid out in its
 * own coordinates (LIBRARY_BASE) and is moved into place by LIBRARY_AT.
 */
const LDX = LIBRARY_AT.dx;
const LDZ = LIBRARY_AT.dz;
export const LIBRARY = {
  ...LIBRARY_BASE,
  x0: LIBRARY_BASE.x0 + LDX,
  x1: LIBRARY_BASE.x1 + LDX,
  z0: LIBRARY_BASE.z0 + LDZ,
  z1: LIBRARY_BASE.z1 + LDZ,
  doorZ0: LIBRARY_BASE.doorZ0 + LDZ,
  doorZ1: LIBRARY_BASE.doorZ1 + LDZ,
};
/** round obstacles inside (furniture), for the player's push-out */
export const LIBRARY_COLLIDERS: { x: number; z: number; r: number }[] = [
  { x: 15.6, z: 30, r: 1.1 }, // sofa
  { x: 18.6, z: 30, r: 0.7 }, // coffee table
  { x: 20.6, z: 27.2, r: 0.6 }, // armchairs
  { x: 20.6, z: 32.8, r: 0.6 },
  { x: 13, z: 36.6, r: 1.0 }, // reading desk
  { x: 13, z: 23.4, r: 0.5 }, // floor lamp + plant
].map((c) => ({ ...c, x: c.x + LDX, z: c.z + LDZ }));
{
  const L = LIBRARY;
  const t = 0.4;
  SOLIDS.push(
    { x0: L.x1 - 0.9, x1: L.x1 + 1, z0: L.z0, z1: L.z1 }, // back wall + fireplace + shelves
    { x0: L.x0, x1: L.x1, z0: L.z0 - 1, z1: L.z0 + 0.75 }, // north wall + shelves
    { x0: L.x0, x1: L.x1, z0: L.z1 - 0.75, z1: L.z1 + 1 }, // south wall + shelves
    { x0: L.x0 - t, x1: L.x0 + t, z0: L.z0, z1: L.doorZ0 }, // front wall either side of the door
    { x0: L.x0 - t, x1: L.x0 + t, z0: L.doorZ1, z1: L.z1 },
    { x0: 17.2 + LDX, x1: 24.8 + LDX, z0: 23.1 + LDZ, z1: 24.5 + LDZ } // staircase up to the gallery
  );
}

/** the buildings you can walk into: no sun or moonlight, rain or street ambience inside these (x/z footprint, roof height) */
export { GALLERY, HALL, MAXD };
export const INTERIORS: { x0: number; x1: number; z0: number; z1: number; h: number }[] = [LIBRARY, STORE, GALLERY, MAXD, HALL];
export const isIndoors = (x: number, z: number, y = 0) => INTERIORS.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.h);
