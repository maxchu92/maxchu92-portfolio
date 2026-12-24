/*
 * The Shibuya map's data: the Pocket City scene exported by pocket-city/export_game.py, the buildings drawn in their
 * own colours, and the numbers for the hand-built landmarks, taken from the Pocket City landmarks
 * (pocket-city/work/landmarks.js) and turned into game coordinates (plot y -> game -z).
 */
import raw from '@/data/shibuya-map.json';
import { boxRing, circleRing, makeCollision, type Building, type MapData, type Pt } from '../kit/map-data';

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

/** the gate's two posts */
const gatePosts = [-1, 1].map((side) => {
  const { c, u, half } = GATE;
  return boxRing([c[0] - u[1] * side * half, c[1] + u[0] * side * half], [1, 0], 0.6, 0.6);
});

/**
 * The building site south of Hachikō Square (OSM way 904652296, landuse=construction: the station's west exit
 * being rebuilt), the part inside the map, clipped at the edge fence. A painted hoarding runs round it
 * (construction.tsx) and you can't walk in.
 */
export const SITE: Pt[] = [
  [130.12, 24.15],
  [132.35, 27.93],
  [132.35, 75.85],
  [117.75, 84.86],
  [115.8, 84.89],
  [112.34, 83.95],
  [108.97, 82.22],
  [104.44, 78.86],
  [101.56, 75.69],
  [99.21, 72.18],
  [94.94, 63.18],
  [93.78, 59.64],
  [92.8, 51.05],
  [89.58, 45.18],
];

/** the buildings, Shibuya 109's round tower, Hachikō's pedestal, the gate's posts and the building site */
export const COLLISION = makeCollision(MAP, [circleRing(CYLINDER.c, CYLINDER.r), boxRing(HACHIKO.c, HACHIKO.f, 1.7, 1.2), ...gatePosts, SITE]);
