/*
 * Colours. Static ones never change; the sky, light and glow values blend between night and day
 * (and between weathers) over a few seconds: see env.ts.
 */
export const NEON = {
  plaza: '#ff6a1f',
  works: '#26e3ff',
  hobby: '#5dff8a',
  journey: '#ff3b3b',
  library: '#ff3fd1',
  awards: '#ffc531',
} as const;

/** colours neon signs are drawn in */
export const SIGN_COLORS = ['#ff3b3b', '#ff3fd1', '#26e3ff', '#ffc531', '#ff6a1f', '#5dff8a', '#fff1d6'];

/** wall colours (from the earlier town; the Shibuya map has its own in shibuya.tsx) */
export const WALLS = ['#a9574a', '#7c4a40', '#4f5a78', '#65718f', '#cdbd9c', '#b9a985', '#8e3a35', '#3f4659', '#9c988f', '#6e5a50'];
export const TOWER_WALLS = ['#1c2238', '#232a44', '#2a2f3e', '#1a1f2e'];

export const STATIC = {
  board: '#e9e6df',
  boardText: '#0d0d0c',
  frame: '#1e1f27',
  accent: '#ff6a1f',
};

export type Weather = 'rain' | 'clear';

/** values at full night and full day, for cloudy (rain) and clear (sunny) skies */
export type Look = {
  skyTop: string;
  horizon: string;
  fog: string;
  fogFar: number;
  street: string;
  curb: string;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunIntensity: number;
  glow: number;
  litWindows: number;
  rain: string;
  bloom: number;
  vignette: number;
  /** tint of the clouds in the sky, and of the glow round the sun */
  cloud: string;
  sunGlow: string;
};

export const LOOKS: Record<'night' | 'day', Record<'cloudy' | 'clear', Look>> = {
  night: {
    // midnight indigo-blue, cool slate-teal light, so the warm windows and neon carry the colour
    cloudy: {
      skyTop: '#0a1530',
      horizon: '#102045',
      fog: '#0d1a3a',
      fogFar: 110,
      street: '#2c3c52',
      curb: '#2a3546',
      hemiSky: '#6f95c4',
      hemiGround: '#162232',
      hemi: 1.85,
      sun: '#9cc0e6',
      sunIntensity: 0.7,
      glow: 2.6,
      litWindows: 0.55,
      rain: '#9fb8e0',
      bloom: 0.55,
      vignette: 0.55,
      cloud: '#14233a',
      sunGlow: '#123a52',
    },
    clear: {
      skyTop: '#0a1530',
      horizon: '#102045',
      fog: '#0c1938',
      fogFar: 150,
      street: '#2c3c52',
      curb: '#2a3546',
      hemiSky: '#6a90bf',
      hemiGround: '#121c2a',
      hemi: 1.7,
      sun: '#a8c8ec',
      sunIntensity: 0.95,
      glow: 2.6,
      litWindows: 0.6,
      rain: '#9fb8e0',
      bloom: 0.55,
      vignette: 0.55,
      cloud: '#16294a',
      sunGlow: '#1d5068',
    },
  },
  day: {
    cloudy: {
      skyTop: '#93a6bd',
      horizon: '#d3d9df',
      fog: '#b8c2ce',
      fogFar: 130,
      street: '#9aa2b4',
      curb: '#7b8090',
      hemiSky: '#e8eef6',
      hemiGround: '#6b6460',
      hemi: 1.25,
      sun: '#fff3e2',
      sunIntensity: 1.1,
      glow: 1.7,
      litWindows: 0.18,
      rain: '#e6ecf4',
      bloom: 0.8,
      vignette: 0.35,
      cloud: '#c9cfd9',
      sunGlow: '#ffffff',
    },
    clear: {
      skyTop: '#3f86df',
      horizon: '#cfe6f7',
      fog: '#c4d8ea',
      fogFar: 210,
      street: '#a7adbb',
      curb: '#8b90a0',
      hemiSky: '#f4f8ff',
      hemiGround: '#7a6e62',
      hemi: 1.15,
      sun: '#fff1d6',
      sunIntensity: 2.6,
      glow: 1.4,
      litWindows: 0.12,
      rain: '#e6ecf4',
      bloom: 0.6,
      vignette: 0.3,
      cloud: '#ffffff',
      sunGlow: '#fff6d8',
    },
  },
};

/*
 * A clear sky through the day, as keyframes by hour (0-24), blended smoothly in between:
 * a deep blue night with a teal glow on the horizon, a pink dawn, a golden sunrise, a bright blue day with
 * white clouds, a teal-to-pink sunset with pink clouds, a purple dusk, and back to night.
 */
const N = LOOKS.night.clear;
const DAY = LOOKS.day.clear;
const night: Look = { ...N, skyTop: '#0a1530', horizon: '#102045', fog: '#0d1a3a', cloud: '#1a2a52', sunGlow: '#1f5a78' };
export const CLEAR_KEYS: [number, Look][] = [
  [0, night],
  [4.6, { ...night, horizon: '#123a58' }],
  [5.5, { ...N, skyTop: '#1d2b62', horizon: '#e98a78', fog: '#4c3a66', hemiSky: '#a890d0', cloud: '#a77aa8', sunGlow: '#ffb08a', glow: 2.8, litWindows: 0.5, street: '#6a6488' }],
  [6.3, { ...DAY, skyTop: '#f0b23c', horizon: '#ffd84e', fog: '#f2aa52', hemiSky: '#ffdca0', hemiGround: '#7a4a3a', hemi: 1.35, sun: '#ffb050', sunIntensity: 1.8, glow: 2.1, litWindows: 0.35, bloom: 1.0, vignette: 0.42, street: '#b28c78', curb: '#8d6f62', cloud: '#ffb466', sunGlow: '#fff2a0', fogFar: 170 }],
  [7.6, { ...DAY, skyTop: '#58a8e6', horizon: '#ffe7c4', fog: '#d6dcd8', cloud: '#fff2e4', sunGlow: '#fff0c4' }],
  [9.5, { ...DAY, skyTop: '#41b4ee', horizon: '#d8f2fc', fog: '#c8e4f2', cloud: '#ffffff' }],
  [12, { ...DAY, skyTop: '#3bb6f0', horizon: '#dcf6ff', fog: '#cce9f6', cloud: '#ffffff' }],
  [15.5, { ...DAY, skyTop: '#3aa4e4', horizon: '#e9f1e4', fog: '#d4e2e4', cloud: '#fffaf0' }],
  [17.4, { ...DAY, skyTop: '#3fb2c8', horizon: '#ffb6b8', fog: '#eab0c0', hemiSky: '#ffc8d6', sun: '#ff9f70', sunIntensity: 1.7, glow: 1.9, litWindows: 0.3, cloud: '#ffa6c8', sunGlow: '#ffd27a', street: '#b597a8', curb: '#90788a', bloom: 0.9, vignette: 0.4 }],
  [18.4, { ...N, skyTop: '#4b4aa6', horizon: '#ff7d8c', fog: '#a65f90', hemiSky: '#d79ad0', hemiGround: '#4a2a4a', hemi: 1.6, sun: '#ff8a6a', sunIntensity: 1.3, glow: 2.6, litWindows: 0.45, cloud: '#ff8ab4', sunGlow: '#ffcf5a', street: '#8a6a92', fogFar: 160 }],
  [19.3, { ...N, skyTop: '#0e1440', horizon: '#4a2f6e', fog: '#1a1e44', cloud: '#3a3468', sunGlow: '#a04a86' }],
  [20.6, night],
  [24, night],
];

/** how cloudy, rainy and wet each weather is */
export const WEATHER: Record<Weather, { cloud: number; rain: number; wet: number }> = {
  rain: { cloud: 1, rain: 1, wet: 1 },
  clear: { cloud: 0.12, rain: 0, wet: 0.15 },
};
