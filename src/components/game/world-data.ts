/*
 * The portfolio content the game shows, built from the same JSON files the classic and AI sites use, so a new
 * project, award or job shows up here automatically: the areas (districts) and the things to look at in
 * each (Info). map-v2: where things stand is the new map's job (see world.ts); this file only says what
 * there is and which area it belongs to.
 */
import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import techs from '@/data/techs.json';
import workExperiences from '@/data/work-experiences.json';
import educations from '@/data/educations.json';
import awards from '@/data/awards.json';
import activities from '@/data/activities.json';
import copy from '@/data/game-page.json';
import { BOUNDS, SPOTS, type DistrictId } from './world';

export type { DistrictId };
export { BOUNDS };

export type District = {
  id: DistrictId;
  name: string;
  /** the area's square on the ground (centre + size), for the maps */
  x: number;
  z: number;
  w: number;
  d: number;
  /** where fast travel drops the player, and the camera yaw it faces */
  spawn: [number, number, number];
};

export type GalleryWing = 'mobile' | 'web' | 'systems';
export const WINGS: GalleryWing[] = ['mobile', 'web', 'systems'];
const wingOf = (type: string): GalleryWing => (/mobile/i.test(type) ? 'mobile' : /^web/i.test(type) ? 'web' : 'systems');

export type Info = {
  id: string;
  district: DistrictId;
  kind: 'kiosk' | 'frame' | 'eotm' | 'bench' | 'milestone' | 'podium' | 'board' | 'book';
  /** the gallery wing a project belongs in */
  wing?: GalleryWing;
  title: string;
  subtitle: string;
  body: string;
  image?: string;
  tags?: string[];
  /** start year (jobs, education) */
  year?: string;
  links?: { label: string; url: string }[];
};

const D = copy.districts;
const L = copy.labels;

// only the areas that are on the map (see SPOTS in world.ts)
export const DISTRICTS: District[] = (['plaza', 'works', 'journey', 'library', 'awards', 'hobby'] as DistrictId[]).flatMap((id) => {
  const s = SPOTS[id];
  return s ? [{ id, name: D[id], ...s }] : [];
});

const yearOf = (y: string | number) => (String(y) === 'Present' ? Infinity : Number(y));
const years = (from: string | number, to: string | number) =>
  String(from) === String(to) ? `${from}` : `${from}–${String(to) === 'Present' ? L.present : to}`;
const techName = (key: string) => (techs as Record<string, { name: string }>)[key]?.name ?? key;
/** small preview through Next's image optimiser: keeps 30+ textures light */
const thumb = (src: string, w = 384) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=70`;

type Project = (typeof projects)[number];

function projectInfo(p: Project, district: DistrictId, kind: Info['kind']): Info {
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
  };
}

const newestFirst = (a: Project, b: Project) =>
  yearOf(b.yearTo) - yearOf(a.yearTo) || yearOf(b.yearFrom) - yearOf(a.yearFrom);

function buildItems(): Info[] {
  const items: Info[] = [];

  // the works gallery: every project, by wing, newest first
  for (const wing of WINGS) for (const p of projects.filter((x) => wingOf(x.type) === wing).sort(newestFirst)) items.push({ ...projectInfo(p, 'works', 'frame'), wing });

  // the hobby store: side projects
  for (const p of hobbyProjects) items.push(projectInfo(p as Project, 'hobby', 'bench'));

  // the library: education, oldest first
  [...educations]
    .sort((a, b) => Number(a.year) - Number(b.year))
    .forEach((e) =>
      items.push({
        id: `journey-edu-${educations.indexOf(e)}`,
        title: e.cert,
        subtitle: `${e.university} · ${e.year}`,
        body: e.description,
        year: String(e.year),
        district: 'library',
        kind: 'book',
      })
    );

  // the journey: jobs, in the order they started
  workExperiences
    .map((w, i) => ({ start: yearOf(w.yearFrom), w, i }))
    .sort((a, b) => a.start - b.start)
    .forEach(({ start, w, i }) =>
      items.push({
        id: `journey-work-${i}`,
        title: w.position,
        subtitle: `${w.company} · ${years(w.yearFrom, w.yearTo)}`,
        body: w.description,
        year: String(start),
        district: 'journey',
        kind: 'eotm',
      })
    );

  // the hall of fame: awards, then activities
  awards.forEach((a, i) =>
    items.push({
      id: `awards-${i}`,
      district: 'awards',
      kind: 'podium',
      title: `${a.position} · ${a.year}`,
      subtitle: a.event,
      body: a.description,
      image: a.image_url ? thumb(a.image_url, 640) : undefined,
    })
  );
  activities.forEach((a, i) =>
    items.push({
      id: `activities-${i}`,
      district: 'awards',
      kind: 'board',
      title: a.event,
      subtitle: `${a.position} · ${a.year}`,
      body: a.description,
    })
  );

  return items;
}

/** the things to look at, in the areas that are on the map */
export const ITEMS = buildItems().filter((it) => SPOTS[it.district]);
