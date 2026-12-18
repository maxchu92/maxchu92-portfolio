/*
 * Mutable game state shared between the 3D scene (read every frame) and the HUD.
 * Kept outside React so per-frame updates don't re-render anything.
 */
import type { DistrictId, Info } from './world-data';
import { SPAWN } from './world';

/** focus: the camera has flown up to a stand (or is flying back) */
export type Mode = 'intro' | 'play' | 'focus' | 'outro';

const VISITED_KEY = 'game-visited';
const AREAS_KEY = 'game-areas';
const WEATHER_KEY = 'game-weather-changed';

export const game = {
  /** y is the height of a jump above the ground, vy its vertical speed */
  /** y: height of a jump above the ground; ground: the ground's own height under you (kerbs, ramps) */
  player: { x: 1.2, z: 13.5, y: 0, ground: 0, vy: 0, heading: Math.PI, moving: false, running: false, face: 0 },
  /** set by the touch jump button, consumed by the next frame */
  jump: false,
  /** first-person look: yaw turns (0 = north), pitch tilts the view (positive = looking down) */
  cam: { yaw: 0, pitch: 0.08 },
  bob: 0,
  /** first person (your eyes) or third person (camera over your shoulder, your avatar in view) */
  view: 'first' as 'first' | 'third',
  /** third-person camera distance behind the shoulder; the mouse wheel zooms it (in past the minimum = first person) */
  camDist: 3.6,
  keys: new Set<string>(),
  joy: { x: 0, y: 0 },
  mode: 'intro' as Mode,
  /** 0 → 1 while the town rises and the camera swoops down; 1 → 0 again on the way out */
  intro: 0,
  frozen: false,
  /** the menu is open: nothing moves */
  paused: false,
  /** the stand you're looking at (within reach and near the middle of the view) */
  nearby: null as Info | null,
  /** camera flight to a stand: k eases 0 → 1 on the way in, back to 0 on the way out */
  focus: null as null | { it: Info; k: number; dir: 1 | -1 },
  onFocusArrived: null as null | ((it: Info) => void),
  /** areas walked into, for the missions list; persisted */
  areas: new Set<DistrictId>(),
  onArea: null as null | ((id: DistrictId) => void),
  weatherChanged: false,
  onOutroDone: null as null | (() => void),
  /** stands whose details have been opened; persisted so progress survives a reload */
  visited: new Set<string>(),
  /** set when an area or the whole town is completed: the scene bursts confetti here */
  celebrate: null as null | { x: number; z: number; t: number; big: boolean },
  /** what the view is pointed at besides stands (a sign, a billboard), for the tooltip by the cursor */
  onPointing: null as null | ((p: import('./hud').Pointing | null) => void),
  /** fast travel: dissolving out, holding on the data screen, dissolving in at the destination */
  travel: { phase: 'idle' as 'idle' | 'out' | 'hold' | 'in', t: 0, to: '' as string },
  /** the superhero landing at the end of the drop: seconds since impact (-1 = none) and where */
  land: { t: -1, x: 0, z: 0, yaw: 0 },
  /** debug mode (from the pause menu): position and heading on the minimap, the model under the crosshair named */
  debug: false,
  /** debug mode: the model under the crosshair, reported a few times a second (null = nothing within reach) */
  onDebugLook: null as null | ((d: DebugLook | null) => void),
};

/** what the debug readout says about the model under the crosshair */
export type DebugLook = { name: string; detail: string; dist: number; x: number; y: number; z: number };

export function resetGame(skipIntro: boolean) {
  // on the pavement outside the works gallery, facing its door
  game.player.x = SPAWN.x;
  game.player.z = SPAWN.z;
  game.player.heading = SPAWN.yaw + Math.PI;
  game.player.face = 0;
  game.player.y = 0;
  game.player.ground = 0;
  game.player.vy = 0;
  game.jump = false;
  game.cam.yaw = SPAWN.yaw;
  game.cam.pitch = 0.08;
  game.bob = 0;
  game.keys.clear();
  game.joy.x = game.joy.y = 0;
  game.mode = skipIntro ? 'play' : 'intro';
  game.intro = skipIntro ? 1 : 0;
  game.frozen = false;
  game.paused = false;
  game.nearby = null;
  game.focus = null;
  game.onOutroDone = null;
  game.celebrate = null;
  game.land.t = -1;
  game.travel.phase = 'idle';
  game.travel.t = 0;
  try {
    game.visited = new Set(JSON.parse(localStorage.getItem(VISITED_KEY) ?? '[]'));
  } catch {
    game.visited = new Set();
  }
  try {
    game.areas = new Set(JSON.parse(localStorage.getItem(AREAS_KEY) ?? '[]'));
    game.weatherChanged = localStorage.getItem(WEATHER_KEY) === '1';
  } catch {
    game.areas = new Set();
  }
}

export function saveProgress() {
  try {
    localStorage.setItem(AREAS_KEY, JSON.stringify([...game.areas]));
    localStorage.setItem(WEATHER_KEY, game.weatherChanged ? '1' : '0');
  } catch {
    /* private mode */
  }
}

export function saveVisited() {
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify([...game.visited]));
  } catch {
    /* private mode: progress just isn't kept */
  }
}
