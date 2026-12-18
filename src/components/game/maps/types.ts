/*
 * What a game map is. Each map (maps/<id>/) gives its exported data, its collision, where you start, where the
 * portfolio's areas are on its streets, its look, and its hand-built landmarks; the engine (scene.tsx), the rules
 * (world.ts) and the HUD read the current map through this shape and never import a map directly.
 *
 * Shared by every map, in maps/kit/: the town generator (walls, windows, rooftops, shopfronts and neon signs from
 * the map's shop names, streets, kerbs, lamps, trees, signals, cables, rooftop holograms), its textures and
 * materials, and the map-data and collision helpers. A map changes the kit's look through `style` and adds what
 * only it has in `Landmarks`.
 */
import type { ComponentType } from 'react';
import type { Collision, MapData, Pt } from './kit/map-data';

export type DistrictId = 'plaza' | 'works' | 'hobby' | 'journey' | 'library' | 'awards';

/** an area's square on the ground (centre and size), and where fast travel drops you, facing yaw */
export type Spot = { x: number; z: number; w: number; d: number; spawn: [number, number, number] };

export const spot = (x: number, z: number, w: number, d: number, sx: number, sz: number, lookX: number, lookZ: number): Spot => ({
  x,
  z,
  w,
  d,
  spawn: [sx, sz, Math.atan2(-(lookX - sx), -(lookZ - sz))],
});

/** the kit town's look; any field left out keeps the default (the neon night-city palette Shibuya uses) */
export type TownStyle = {
  /** wall panel colours, picked per building */
  walls: string[];
  /** ledges, pilasters and parapets */
  trim: string[];
  glass: string;
  pipes: string[];
  awnings: string[];
  /** lit window colours */
  lit: string[];
  /** neon sign colours */
  neon: string[];
  road: string;
  paving: string;
  kerb: string;
  grass: string;
};

/** a hologram over a plaza or crossing: a ring of floating text and the koi swimming round it */
export type CentreHolo = { x: number; z: number; text: string };

export type GameMap = {
  id: string;
  name: string;
  data: MapData;
  collision: Collision;
  /** where a new game starts, facing yaw */
  spawn: { x: number; z: number; yaw: number };
  /** where the portfolio's areas are on this map (the plaza at least) */
  spots: Partial<Record<DistrictId, Spot>>;
  style?: Partial<TownStyle>;
  holo?: CentreHolo;
  /** the map's own hand-built landmarks, drawn over the kit town */
  Landmarks: ComponentType<{ low: boolean }>;
};

export type { Pt };
