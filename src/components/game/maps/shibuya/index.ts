/*
 * Shibuya: a 270 m square round the scramble crossing, Center-gai, Shibuya 109 and Hachikō Square, built from the
 * Pocket City scene. Metres; north is 20 degrees off -z, because the square is turned to follow the streets.
 */
import type { GameMap } from '../types';
import { COLLISION, HACHIKO, MAP } from './data';
import Landmarks from './landmarks';

/** in front of Hachikō, facing the statue (camera yaw: you look along (-sin yaw, -cos yaw)) */
const spawn = (() => {
  const { c, f } = HACHIKO;
  return { x: c[0] + f[0] * 4, z: c[1] + f[1] * 4, yaw: Math.atan2(f[0], f[1]) };
})();

export const shibuya: GameMap = {
  id: 'shibuya',
  name: 'Shibuya',
  data: MAP,
  collision: COLLISION,
  spawn,
  /**
   * the areas on the map. Only Hachikō Square for now: the works gallery, hobby store, MaxDonald's, library tower and
   * hall of fame are off the map until it has places for them. Add an entry (spot(x, z, w, d, spawnX, spawnZ, lookX,
   * lookZ) from ../types) and the area, its items and its missions come back.
   */
  spots: { plaza: { x: 88, z: 26, w: 24, d: 24, spawn: [spawn.x, spawn.z, spawn.yaw] } },
  // the kit's default look is Shibuya's neon night city, so no style overrides
  holo: { x: 62, z: -15, text: 'SHIBUYA  ✦  スクランブル交差点  ✦  WELCOME  ✦  渋谷  ✦  ' },
  Landmarks,
};
