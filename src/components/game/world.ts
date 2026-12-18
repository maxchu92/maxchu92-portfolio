/*
 * The map, as the rest of the game sees it: Shibuya, a 270 m square round the scramble crossing, Center-gai,
 * Shibuya 109 and Hachikō Square (see shibuya-data.ts and shibuya.tsx). Metres; north is
 * 20 degrees off -z, because the square is turned to follow the streets.
 *
 * Everything the engine and the HUD ask of the map goes through here — where you start, where you can walk,
 * how high the ground is, whether you're indoors, and where each area (district) is.
 */
import { HACHIKO, MAP, hitsBuilding } from './shibuya-data';

const H = MAP.meta.half;

/** the walkable square, world units on the XZ ground plane */
export const BOUNDS = { minX: -H, maxX: H, minZ: -H, maxZ: H };

/** in front of Hachikō, facing the statue */
export const SPAWN = (() => {
  const { c, f } = HACHIKO;
  const x = c[0] + f[0] * 4;
  const z = c[1] + f[1] * 4;
  // camera yaw: you look along (-sin yaw, -cos yaw), here back at the dog
  return { x, z, yaw: Math.atan2(f[0], f[1]) };
})();

/** is the player (radius r) blocked here? By the edge of the square and by buildings. */
export function blocked(x: number, z: number, r = 0.35) {
  if (x - r < BOUNDS.minX || x + r > BOUNDS.maxX || z - r < BOUNDS.minZ || z + r > BOUNDS.maxZ) return true;
  return hitsBuilding(x, z, r);
}

/** the height of the ground under (x, z): Shibuya's streets are drawn flat */
export function groundAt(x: number, z: number) {
  void x;
  void z;
  return 0;
}

/** are you under a roof (no rain on you, muffled city sound)? No interiors yet. */
export function isIndoors(x: number, z: number) {
  void x;
  void z;
  return false;
}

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

/**
 * the areas on the map. Only Hachikō Square for now: the works gallery, hobby store, MaxDonald's, library tower and
 * hall of fame are off the map until the new map has places for them. Add an entry here (spot(x, z, w, d, spawnX,
 * spawnZ, lookX, lookZ)) and the area, its items and its missions come back.
 */
export const SPOTS: Partial<Record<DistrictId, Spot>> = {
  // Hachikō Square
  plaza: { x: 88, z: 26, w: 24, d: 24, spawn: [SPAWN.x, SPAWN.z, SPAWN.yaw] },
};

/** which area a point is in (the plaza if none) */
export function districtAt(x: number, z: number): DistrictId {
  for (const [id, s] of Object.entries(SPOTS) as [DistrictId, Spot][])
    if (id !== 'plaza' && Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2) return id;
  return 'plaza';
}
