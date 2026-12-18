/*
 * The map, as the rest of the game sees it: the current map (maps/index.ts), today Shibuya. Metres.
 *
 * Everything the engine and the HUD ask of the map goes through here — where you start, where you can walk,
 * how high the ground is, whether you're indoors, and where each area (district) is. Nothing else imports a map.
 */
import { CURRENT } from './maps';
import { EDGE_INSET } from './maps/kit/map-data';
import type { DistrictId, Spot } from './maps/types';

export type { DistrictId, Spot };
export { spot } from './maps/types';

/** the current map's data (the HUD's minimap draws its buildings and roads) */
export const MAP = CURRENT.data;

const H = MAP.meta.half;

/** the walkable square, world units on the XZ ground plane */
export const BOUNDS = { minX: -H, maxX: H, minZ: -H, maxZ: H };

/** where a new game starts */
export const SPAWN = CURRENT.spawn;

/** the fence and the roadblocks round the edge (maps/kit/cyber-props.tsx): you stop at their inner face */
const WALL = H - EDGE_INSET - 0.2;

/** is the player (radius r) blocked here? By the fence and roadblocks round the edge, by buildings and benches. */
export function blocked(x: number, z: number, r = 0.35) {
  if (Math.abs(x) + r > WALL || Math.abs(z) + r > WALL) return true;
  return CURRENT.collision.hitsBuilding(x, z, r);
}

/** the height of the ground under (x, z): the maps' streets are drawn flat */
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

/** the areas on the current map (each map sets its own in maps/<id>/index.ts) */
export const SPOTS = CURRENT.spots;

/** which area a point is in (the plaza if none) */
export function districtAt(x: number, z: number): DistrictId {
  for (const [id, s] of Object.entries(SPOTS) as [DistrictId, Spot][])
    if (id !== 'plaza' && Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2) return id;
  return 'plaza';
}
