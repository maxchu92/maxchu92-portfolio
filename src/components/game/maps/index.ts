/*
 * The game's maps. Add a map: a folder maps/<id>/ with data.ts (its exported map and landmark numbers),
 * landmarks.tsx and index.ts (its GameMap), then list it here.
 */
import type { GameMap } from './types';
import { shibuya } from './shibuya';

export const MAPS: Record<string, GameMap> = { [shibuya.id]: shibuya };

/** the map being played; one map for now */
export const CURRENT: GameMap = shibuya;
