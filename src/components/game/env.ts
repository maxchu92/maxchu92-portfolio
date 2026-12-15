/*
 * The live environment: a clock that keeps running (a game hour every 20 s, so a whole day in 8 minutes)
 * and the weather, easing toward its target. From the hour and the weather it blends the sky, light and
 * glow values below and calls the listeners, which update materials directly (no re-render).
 */
import * as THREE from 'three';
import { CLEAR_KEYS, LOOKS, WEATHER, type Look, type Weather } from './palette';

type Num = { [K in keyof Look]: Look[K] extends number ? K : never }[keyof Look];
type Col = { [K in keyof Look]: Look[K] extends string ? K : never }[keyof Look];
const NUMS: Num[] = ['fogFar', 'hemi', 'sunIntensity', 'glow', 'litWindows', 'bloom', 'vignette'];
const COLS: Col[] = ['skyTop', 'horizon', 'fog', 'street', 'curb', 'hemiSky', 'hemiGround', 'sun', 'rain', 'cloud', 'sunGlow'];

/** game hours per real second */
export const CLOCK_RATE = 1 / 20;

export const env = {
  /** time of day, 0-24 */
  hour: 0,
  /** when the time is changed from the menu, the clock races forward to here (null = just ticking) */
  hourTarget: null as number | null,
  /** 0 = night, 1 = day: follows the sun's height */
  day: 0,
  /** how high the sun is: -1 (midnight) to 1 (noon) */
  sunHeight: -1,
  cloud: 1,
  rain: 1,
  wet: 1,
  weather: 'rain' as Weather,
  num: Object.fromEntries(NUMS.map((k) => [k, 0])) as Record<Num, number>,
  col: Object.fromEntries(COLS.map((k) => [k, new THREE.Color()])) as Record<Col, THREE.Color>,
  /** bumped whenever values change, so listeners can skip work */
  version: 0,
};

const listeners = new Set<() => void>();
export function onEnv(fn: () => void) {
  listeners.add(fn);
  fn();
  return () => {
    listeners.delete(fn);
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** the sun goes round once a day: rising in the east (+x) at 6, overhead at noon, setting west at 18 */
export function sunDirection(hour: number) {
  const a = ((hour - 6) / 12) * Math.PI;
  return new THREE.Vector3(Math.cos(a), Math.sin(a), -0.35).normalize();
}

/** the two clear-sky keyframes either side of the hour and how far between them */
function clearKeys(hour: number) {
  for (let i = 0; i < CLEAR_KEYS.length - 1; i++) {
    const [h0, a] = CLEAR_KEYS[i];
    const [h1, b] = CLEAR_KEYS[i + 1];
    if (hour >= h0 && hour <= h1) {
      const t = (hour - h0) / (h1 - h0);
      return { a, b, t: t * t * (3 - 2 * t) };
    }
  }
  return { a: CLEAR_KEYS[0][1], b: CLEAR_KEYS[0][1], t: 0 };
}

const tA = new THREE.Color();
const tB = new THREE.Color();
const tC = new THREE.Color();

function blend() {
  env.sunHeight = Math.sin(((env.hour - 6) / 12) * Math.PI);
  env.day = smooth(-0.18, 0.22, Math.sin(((env.hour - 6) / 12) * Math.PI));
  const { a, b, t } = clearKeys(env.hour);
  const cn = LOOKS.night.cloudy;
  const cd = LOOKS.day.cloudy;
  const cloud = env.cloud;
  for (const k of NUMS) {
    const clear = a[k] + (b[k] - a[k]) * t;
    const overcast = cn[k] + (cd[k] - cn[k]) * env.day;
    env.num[k] = clear + (overcast - clear) * cloud;
  }
  for (const k of COLS) {
    tA.set(a[k]).lerp(tB.set(b[k]), t); // clear sky at this hour
    tC.set(cn[k]).lerp(tB.set(cd[k]), env.day); // overcast at this light level
    env.col[k].copy(tA).lerp(tC, cloud);
  }
  env.version++;
  listeners.forEach((fn) => fn());
}

/** set the clock: instantly, or by racing the hours forward so the sky sweeps through to it */
export function setHour(hour: number, instant = false) {
  const h = ((hour % 24) + 24) % 24;
  if (instant) {
    env.hour = h;
    env.hourTarget = null;
    blend();
  } else {
    env.hourTarget = h;
  }
}

export function setWeather(weather: Weather, instant = false) {
  env.weather = weather;
  if (instant) {
    const w = WEATHER[weather];
    env.cloud = w.cloud;
    env.rain = w.rain;
    env.wet = w.wet;
    blend();
  }
}

let lastBlendHour = -1;

/** chance of rain for each new half-day */
const RAIN_CHANCE = 0.4;
const rollListeners = new Set<(w: Weather) => void>();
/** told when the weather changes by itself at the turn of a half-day (6 AM and 6 PM) */
export function onWeatherRoll(fn: (w: Weather) => void) {
  rollListeners.add(fn);
  return () => {
    rollListeners.delete(fn);
  };
}
/** a fresh, random forecast for the next 12 hours */
function rollWeather() {
  const w: Weather = Math.random() < RAIN_CHANCE ? 'rain' : 'clear';
  env.weather = w;
  rollListeners.forEach((fn) => fn(w));
}

/** advance the clock and ease the weather; re-blends when something has visibly changed */
export function stepEnv(dt: number) {
  const w = WEATHER[env.weather];
  let changed = false;
  const toward = (cur: number, target: number, rate: number) => {
    if (Math.abs(cur - target) < 0.001) return target;
    changed = true;
    const step = rate * dt;
    return cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
  };
  env.cloud = toward(env.cloud, w.cloud, 0.35);
  env.rain = toward(env.rain, w.rain, 0.45);
  env.wet = toward(env.wet, w.wet, 0.3);

  if (env.hourTarget !== null) {
    // race forward (always forward, like time passing) at up to 8 hours a second, slowing as it arrives
    const ahead = (env.hourTarget - env.hour + 24) % 24;
    const step = Math.min(ahead, Math.max(0.6, Math.min(8, ahead * 2.2)) * dt);
    env.hour = (env.hour + step) % 24;
    if (ahead - step < 0.001) {
      env.hour = env.hourTarget;
      env.hourTarget = null;
    }
    changed = true;
  } else {
    const before = env.hour;
    env.hour = (env.hour + CLOCK_RATE * dt) % 24;
    // each 12-hour cycle (from 6 AM and from 6 PM) gets its own weather, as the clock passes on its own
    const crossed = (h: number) => (before < h && env.hour >= h) || (before > env.hour && (before < h || env.hour >= h));
    if (crossed(6) || crossed(18)) rollWeather();
  }
  // the clock alone moves slowly: re-blend every few game minutes rather than every frame
  if (changed || Math.abs(env.hour - lastBlendHour) > 0.03) {
    lastBlendHour = env.hour;
    blend();
  }
  return changed;
}

blend();
