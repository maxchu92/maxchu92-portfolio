/*
 * Builds the town from the same JSON files the classic and AI sites use, so a new project,
 * award or job shows up here automatically. All positions are in world units on the XZ ground plane,
 * the junction at the origin, north -z. Stands are laid out in their building's own coordinates and then
 * placed through its Frame (see layout.ts), so they follow the building round its angled corner.
 */
import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import techs from '@/data/techs.json';
import workExperiences from '@/data/work-experiences.json';
import educations from '@/data/educations.json';
import awards from '@/data/awards.json';
import activities from '@/data/activities.json';
import copy from '@/data/game-page.json';
import { BOUNDS, FRAMES, GALLERY, HALL, INSIDES, LANDING, LIBRARY_BASE, MAXD, STORE_BASE, toWorld, type Site } from './layout';

export type DistrictId = 'plaza' | 'works' | 'hobby' | 'journey' | 'library' | 'awards';

export type District = {
  id: DistrictId;
  name: string;
  /** rectangle on the ground (centre + size, turned by rot like rotation.y), for the minimap */
  x: number;
  z: number;
  w: number;
  d: number;
  rot: number;
  /** where teleport drops the player, and the camera yaw it faces */
  spawn: [number, number, number];
};

export type Info = {
  id: string;
  district: DistrictId;
  kind: 'kiosk' | 'frame' | 'eotm' | 'bench' | 'milestone' | 'podium' | 'board' | 'book';
  /** the gallery wing a framed project hangs in */
  wing?: GalleryWing;
  title: string;
  subtitle: string;
  body: string;
  image?: string;
  tags?: string[];
  /** start year, shown on the Journey road gates */
  year?: string;
  links?: { label: string; url: string }[];
  /** position and facing: the front of the stand points along (sin rot, cos rot) */
  x: number;
  z: number;
  rot: number;
};

const D = copy.districts;
const L = copy.labels;
const PI = Math.PI;

export { BOUNDS };

/** a building's footprint as a district rectangle, and a spawn point just outside its door looking in */
function site(id: Site, door: [number, number], inward: [number, number]) {
  const b = INSIDES[id];
  const f = FRAMES[id];
  const [x, z] = toWorld(f, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const [sx, sz] = toWorld(f, door[0] - inward[0] * 2.2, door[1] - inward[1] * 2.2);
  const [ix, iz] = toWorld({ ...f, ox: 0, oz: 0 }, inward[0], inward[1]);
  // the camera looks along (-sin yaw, -cos yaw)
  return { x, z, w: b.x1 - b.x0, d: b.z1 - b.z0, rot: f.rot, spawn: [sx, sz, Math.atan2(-ix, -iz)] as [number, number, number] };
}

export const DISTRICTS: District[] = [
  // spawn yaw: the direction the player looks; 0 is north (-z), PI/2 west, -PI/2 east, PI south
  { id: 'plaza', name: D.plaza, x: 0, z: 0, w: 26, d: 26, rot: 0, spawn: [0, 0, 0] },
  { id: 'works', name: D.works, ...site('works', [GALLERY.doorX, GALLERY.z0], [0, 1]), spawn: [LANDING.x, LANDING.z, LANDING.yaw] },
  { id: 'journey', name: D.journey, ...site('journey', [MAXD.doorX, MAXD.z1], [0, -1]) },
  { id: 'library', name: D.library, ...site('library', [LIBRARY_BASE.x0, (LIBRARY_BASE.doorZ0 + LIBRARY_BASE.doorZ1) / 2], [1, 0]) },
  { id: 'awards', name: D.awards, ...site('awards', [HALL.doorX, HALL.z0], [0, 1]) },
  { id: 'hobby', name: D.hobby, ...site('hobby', [STORE_BASE.x0, 0], [1, 0]) },
];

const yearOf = (y: string | number) => (String(y) === 'Present' ? Infinity : Number(y));
const years = (from: string | number, to: string | number) =>
  String(from) === String(to) ? `${from}` : `${from}–${String(to) === 'Present' ? L.present : to}`;
const techName = (key: string) => (techs as Record<string, { name: string }>)[key]?.name ?? key;
/** small preview through Next's image optimiser: keeps 30+ textures light */
const thumb = (src: string, w = 384) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=70`;

type Project = (typeof projects)[number];

function projectInfo(p: Project, district: DistrictId, x: number, z: number, rot: number, kind: Info['kind']): Info {
  const links: Info['links'] = [];
  if (p.iOSAppStoreUrl) links.push({ label: L.appStore, url: p.iOSAppStoreUrl });
  if (p.androidPlayStoreUrl) links.push({ label: L.playStore, url: p.androidPlayStoreUrl });
  if (p.webUrl) links.push({ label: p.iOSAppStoreUrl || p.androidPlayStoreUrl ? L.webApp : L.website, url: p.webUrl });
  return {
    id: `${district}-${p.key}`,
    district,
    kind,
    title: p.name,
    subtitle: `${p.type} · ${years(p.yearFrom, p.yearTo)}`,
    body: p.description,
    image: p.preview ? thumb(p.preview) : undefined,
    tags: p.techUsed.map(techName),
    links,
    x,
    z,
    rot,
  };
}

const newestFirst = (a: Project, b: Project) =>
  yearOf(b.yearTo) - yearOf(a.yearTo) || yearOf(b.yearFrom) - yearOf(a.yearFrom);

/* ---------------------------------------------------------------- the gallery's walls */

export { GALLERY };

export type GalleryWing = 'mobile' | 'web' | 'systems';
export const WINGS: GalleryWing[] = ['mobile', 'web', 'systems'];
const wingOf = (type: string): GalleryWing => (/mobile/i.test(type) ? 'mobile' : /^web/i.test(type) ? 'web' : 'systems');

type Slot = { x: number; z: number; rot: number };
/** picture hooks: a frame hangs just off the wall, facing into the room along (sin rot, cos rot) */
function gallerySlots() {
  const g = GALLERY;
  const OFF = 0.24; // half the wall, plus a little
  const SPACE = 4.2;
  const cx = (g.x0 + g.x1) / 2;
  const pw = cx - g.part; // the partitions' x
  const pe = cx + g.part;
  const along = (from: number, n: number, step: number) => Array.from({ length: n }, (_, i) => from + i * step);
  // the front (north) wall has the door; frames run from there to the back
  const wallZ = along(g.z0 + 4, Math.floor((g.z1 - g.z0 - 3) / SPACE), SPACE);
  const partZ = along(g.partZ0 + 2.4, Math.floor((g.partZ1 - g.partZ0 - 1.4) / SPACE), SPACE);
  return {
    // west wing: the outer west wall, then the west face of the west partition
    mobile: [...wallZ.map((z) => ({ x: g.x0 + OFF, z, rot: PI / 2 })), ...partZ.map((z) => ({ x: pw - OFF, z, rot: -PI / 2 }))],
    web: [...wallZ.map((z) => ({ x: g.x1 - OFF, z, rot: -PI / 2 })), ...partZ.map((z) => ({ x: pe + OFF, z, rot: PI / 2 }))],
    // the middle hall: the back wall facing the front, then both partitions' inner faces
    systems: [
      ...along(cx - SPACE, 3, SPACE).map((x) => ({ x, z: g.z1 - OFF, rot: PI })),
      ...partZ.flatMap((z) => [
        { x: pw + OFF, z, rot: PI / 2 },
        { x: pe - OFF, z, rot: -PI / 2 },
      ]),
    ],
    // anything left over: the side wings' back walls, then the front wall east of the door
    spare: [
      ...[g.x0 + 3.4, pw - 3.4, pe + 3.4, g.x1 - 3.4].map((x) => ({ x, z: g.z1 - OFF, rot: PI })),
      ...along(g.doorX + g.door + 2.4, 6, SPACE)
        .filter((x) => x < g.x1 - 2 && Math.abs(x - pw) > 2 && Math.abs(x - pe) > 2)
        .map((x) => ({ x, z: g.z0 + OFF, rot: 0 })),
    ] as Slot[],
  } as Record<GalleryWing | 'spare', Slot[]>;
}

function buildItems(): Info[] {
  const items: Info[] = [];

  // Works: the gallery. Each wing's projects hang newest first, nearest the door first; a wing that runs
  // out of wall carries on along the spare walls (the middle-facing sides of the partitions, then the front)
  const slots = gallerySlots();
  const spare = [...slots.spare];
  for (const wing of WINGS) {
    const mine = projects.filter((p) => wingOf(p.type) === wing).sort(newestFirst);
    const own = [...slots[wing]];
    for (const p of mine) {
      const s = own.shift() ?? spare.shift();
      if (!s) break;
      items.push({ ...projectInfo(p, 'works', s.x, s.z, s.rot, 'frame'), wing });
    }
  }

  // Hobby store: display islands inside the shop, screens facing the entrance (west)
  [...hobbyProjects].forEach((p, i) => {
    // two rows of two, then one in the middle; there is no room for a third row
    const [x, z] = i < 4 ? [26 + (i >> 1) * 6.5, -4 + (i % 2) * 8] : [29.25, 0];
    items.push(projectInfo(p as Project, 'hobby', x, z, -PI / 2, 'bench'));
  });

  // Education lives in the library tower: reading lecterns facing the door, oldest nearest
  [...educations]
    .sort((a, b) => Number(a.year) - Number(b.year))
    .forEach((e, i) => {
      items.push({
        id: `journey-edu-${educations.indexOf(e)}`,
        title: e.cert,
        subtitle: `${e.university} · ${e.year}`,
        body: e.description,
        year: String(e.year),
        district: 'library',
        kind: 'book',
        x: 25.6,
        z: 26.4 + i * 7.2,
        rot: -PI / 2,
      });
    });

  // MaxDonald's: every job is an "employee of the month" portrait on the west wall, oldest at the back
  type Step = { start: number; info: Omit<Info, 'x' | 'z' | 'rot' | 'district' | 'kind' | 'year'> };
  const steps: Step[] = [
    ...workExperiences.map((w, i) => ({
      start: yearOf(w.yearFrom),
      info: {
        id: `journey-work-${i}`,
        title: w.position,
        subtitle: `${w.company} · ${years(w.yearFrom, w.yearTo)}`,
        body: w.description,
      },
    })),
  ].sort((a, b) => a.start - b.start);
  steps.forEach((s, i) => {
    const gap = (MAXD.z1 - MAXD.z0 - 2) / steps.length;
    items.push({ ...s.info, year: String(s.start), district: 'journey', kind: 'eotm', x: MAXD.x0 + 0.24, z: MAXD.z0 + 1 + gap * (i + 0.5), rot: PI / 2 });
  });

  // Hall of fame: podiums in a row along the back wall, facing the door
  awards.forEach((a, i) => {
    items.push({
      id: `awards-${i}`,
      district: 'awards',
      kind: 'podium',
      title: `${a.position} · ${a.year}`,
      subtitle: a.event,
      body: a.description,
      image: a.image_url ? thumb(a.image_url, 640) : undefined,
      x: HALL.x0 + 5.8 + i * 4.4,
      z: HALL.z1 - 4.4,
      rot: PI,
    });
  });

  // ...and the activities on boards along its west wall
  activities.forEach((a, i) => {
    items.push({
      id: `activities-${i}`,
      district: 'awards',
      kind: 'board',
      title: a.event,
      subtitle: `${a.position} · ${a.year}`,
      body: a.description,
      x: HALL.x0 + 0.5,
      z: HALL.z0 + 2.2 + i * ((HALL.z1 - HALL.z0 - 4.4) / Math.max(1, activities.length - 1)),
      rot: PI / 2,
    });
  });

  // everything above is in its building's own coordinates: put it in the world
  return items.map((it) => {
    const f = FRAMES[it.district as Site];
    if (!f) return it;
    const [x, z] = toWorld(f, it.x, it.z);
    return { ...it, x, z, rot: it.rot + f.rot };
  });
}

export const ITEMS = buildItems();

/** a point just in front of a stand: where the player should be to read it */
export const frontOf = (it: Info, dist = 2.2): [number, number] => [it.x + Math.sin(it.rot) * dist, it.z + Math.cos(it.rot) * dist];

/** a street sign on the pavement beside each building's door, its blades pointing at the door */
export const SIGNPOSTS = DISTRICTS.filter((d) => d.id !== 'plaza').map((d) => {
  const [sx, sz, yaw] = d.spawn;
  // a few metres out from the door and to one side, so it doesn't stand in the doorway
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const x = sx - fx * 2.4 + fz * 4.2;
  const z = sz - fz * 2.4 - fx * 4.2;
  return { id: d.id, name: d.name, x, z, rot: Math.atan2(sx + fx * 2 - x, sz + fz * 2 - z) };
});
