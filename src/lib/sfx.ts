/*
 * Sound for the AI site -> game transition and the game. Recorded effects live in /public/sfx (glitch, beep,
 * electric impact, the city ambience loop and the subway rumble loop); the small UI sounds are synthesised
 * with WebAudio from filtered noise and detuned saws (no square waves or bit-crushing, so nothing sounds 8-bit).
 * Browsers only allow sound after the user has clicked or pressed a key, so the context is created on the
 * first such gesture; until then calls are dropped (loops wait and start once sound is allowed). Muting is
 * remembered in localStorage and shared by the AI site and the game.
 */

const KEY = 'game-sound';
const FILES = { glitch: '/sfx/glitch.m4a', beep: '/sfx/beep.m4a', impact: '/sfx/impact.m4a', city: '/sfx/city.m4a', subway: '/sfx/subway.m4a', tvon: '/sfx/tvon.m4a', step: '/sfx/step.m4a', thud: '/sfx/thud.m4a', rain: '/sfx/rain.m4a' };
type Clip = keyof typeof FILES;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** the two mixes under the master: one-off effects (footsteps, UI, impacts) and the world's loops (city, train, rain) */
let fxBus: GainNode | null = null;
let ambBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted: boolean | null = null;
const listeners = new Set<(m: boolean) => void>();
const raw = new Map<Clip, Promise<ArrayBuffer>>();
const decoded = new Map<Clip, Promise<AudioBuffer | null>>();

export function isMuted() {
  if (muted === null) {
    try {
      muted = localStorage.getItem(KEY) === 'off';
    } catch {
      muted = false;
    }
  }
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? 'off' : 'on');
  } catch {
    /* private mode */
  }
  applyVolumes();
  listeners.forEach((f) => f(m));
}

export function onMuted(f: (m: boolean) => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

/* ---------------------------------------------------------------- volume mix (pause menu), 0..1 each, remembered */

const VOL_KEY = 'game-volume';
export type Volumes = { master: number; fx: number; ambient: number };
const VOL_DEFAULT: Volumes = { master: 0.8, fx: 0.75, ambient: 0.6 };
let volumes: Volumes | null = null;
const volListeners = new Set<(v: Volumes) => void>();

export function getVolumes(): Volumes {
  if (!volumes) {
    volumes = { ...VOL_DEFAULT };
    try {
      const v = JSON.parse(localStorage.getItem(VOL_KEY) ?? 'null') as Partial<Volumes> | null;
      if (v) for (const k of Object.keys(VOL_DEFAULT) as (keyof Volumes)[]) if (typeof v[k] === 'number') volumes[k] = Math.min(1, Math.max(0, v[k]!));
    } catch {
      /* private mode */
    }
  }
  return volumes;
}

/** each slider at its default plays the mix as it was made (master 0.6, buses 1); squared, so it feels even to the ear */
const masterGain = () => (isMuted() ? 0 : 0.6 * (getVolumes().master / VOL_DEFAULT.master) ** 2);
const busGain = (k: 'fx' | 'ambient') => (getVolumes()[k] / VOL_DEFAULT[k]) ** 2;

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master?.gain.setTargetAtTime(masterGain(), t, 0.02);
  fxBus?.gain.setTargetAtTime(busGain('fx'), t, 0.02);
  ambBus?.gain.setTargetAtTime(busGain('ambient'), t, 0.02);
}

export function setVolume(k: keyof Volumes, v: number) {
  volumes = { ...getVolumes(), [k]: Math.min(1, Math.max(0, v)) };
  try {
    localStorage.setItem(VOL_KEY, JSON.stringify(volumes));
  } catch {
    /* private mode */
  }
  applyVolumes();
  volListeners.forEach((f) => f(volumes!));
}

export function onVolumes(f: (v: Volumes) => void) {
  volListeners.add(f);
  return () => {
    volListeners.delete(f);
  };
}

/** start downloading clips early (no audio context needed), so they're ready when they're needed */
export function prefetchAudio(clips: Clip[] = Object.keys(FILES) as Clip[]) {
  if (typeof window === 'undefined') return;
  for (const c of clips) {
    if (!raw.has(c)) {
      const p = fetch(FILES[c]).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))));
      p.catch(() => raw.delete(c));
      raw.set(c, p);
    }
  }
}

function clip(c: Clip): Promise<AudioBuffer | null> {
  if (!ctx) return Promise.resolve(null);
  let p = decoded.get(c);
  if (!p) {
    prefetchAudio([c]);
    const context = ctx;
    // decodeAudioData detaches the buffer, so decode a copy
    p = raw.get(c)!.then((ab) => context.decodeAudioData(ab.slice(0))).catch(() => null);
    decoded.set(c, p);
  }
  return p;
}

/** create/resume the audio context; call from a click or key handler */
export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = masterGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 5;
    master.connect(comp).connect(ctx.destination);
    fxBus = ctx.createGain();
    fxBus.gain.value = busGain('fx');
    fxBus.connect(master);
    ambBus = ctx.createGain();
    ambBus.gain.value = busGain('ambient');
    ambBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    (Object.keys(FILES) as Clip[]).forEach((c) => void clip(c));
  }
  if (ctx.state === 'suspended') void ctx.resume().then(startPendingLoops);
  else startPendingLoops();
}

/** is sound actually able to play yet (the browser has allowed it)? */
export function audioRunning() {
  return !!ctx && ctx.state === 'running';
}

function ready() {
  if (!ctx || !master || ctx.state !== 'running' || isMuted()) return null;
  return ctx;
}

/** play a recorded clip now (or as soon as it has loaded, if that's within `maxWait` seconds) */
function play(c: Clip, gain = 1, rate = 1, maxWait = 0.4) {
  const context = ready();
  if (!context) return;
  const asked = context.currentTime;
  void clip(c).then((buf) => {
    if (!buf || !master || context.currentTime - asked > maxWait) return;
    const src = context.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = context.createGain();
    g.gain.value = gain;
    src.connect(g).connect(fxBus!);
    src.start();
  });
}

/* ---------------------------------------------------------------- synth building blocks */

type Env = { a?: number; d: number; peak?: number };
function gainEnv(c: AudioContext, t: number, { a = 0.005, d, peak = 1 }: Env) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(fxBus!);
  return g;
}

function sine(f0: number, f1: number, t: number, dur: number, peak = 0.3, a = 0.004) {
  const c = ctx!;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  o.connect(gainEnv(c, t, { a, d: dur, peak }));
  o.start(t);
  o.stop(t + a + dur + 0.05);
}

function noise(t: number, dur: number, peak: number, filter: BiquadFilterType, f0: number, f1 = f0, q = 1, a = 0.005) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bq = c.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(f1, t + dur);
  src.connect(bq).connect(gainEnv(c, t, { a, d: dur, peak }));
  src.start(t, Math.random() * 0.5);
  src.stop(t + a + dur + 0.05);
}

/** detuned saws through a resonant low-pass sweeping cut0 -> cut1: a smooth analog-style synth */
function sweep(t: number, notes: number[], dur: number, cut0: number, cut1: number, peak: number, q = 6, a = 0.01) {
  const c = ctx!;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = q;
  lp.frequency.setValueAtTime(cut0, t);
  lp.frequency.exponentialRampToValueAtTime(cut1, t + dur);
  lp.connect(gainEnv(c, t, { a, d: dur, peak }));
  for (const f of notes) {
    for (const det of [-11, 0, 11]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + a + dur + 0.05);
    }
  }
}

/** a low punch, like a kick drum */
function sub(t: number, f0: number, f1: number, dur: number, peak: number) {
  sine(f0, f1, t, dur, peak, 0.002);
}

/** a short metallic tick: resonant filtered noise */
function tick(t: number, freq: number, peak: number, dur = 0.016) {
  noise(t, dur, peak, 'bandpass', freq, freq, 9, 0.0008);
}

/** a data burst: a few fast filtered-noise flutters */
function flutter(t: number, reps: number, gap: number, freq: number, peak: number) {
  for (let i = 0; i < reps; i++) noise(t + i * gap, gap * 0.6, peak * (1 - i / (reps + 1)), 'bandpass', freq * (1 + (i % 2) * 0.35), undefined, 5, 0.001);
}

/* ---------------------------------------------------------------- loops: city ambience and the subway */

type Loop = { src: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode; filter?: BiquadFilterNode; started: boolean };
let city: Loop | null = null;
let subway: Loop | null = null;
let rain: Loop | null = null;
/** how hard it's raining, 0..1 (from the weather) */
let rainLevel = 0;
const RAIN_GAIN = 0.7;
let wantLoops = false;
/** inside the library or the hobby store: the street's ambience and the train are shut out */
let indoors = false;
const CITY_GAIN = 0.42;

function startPendingLoops() {
  if (!wantLoops || !ctx || ctx.state !== 'running') return;
  if (!city) void startCity();
  if (!subway) void startSubway();
  if (!rain) void startRain();
}

async function startRain() {
  const context = ctx!;
  const loop: Loop = { src: context.createBufferSource(), gain: context.createGain(), started: false };
  rain = loop;
  const buf = await clip('rain');
  if (!buf || rain !== loop) return;
  loop.src.buffer = buf;
  loop.src.loop = true;
  loop.gain.gain.value = 0;
  loop.src.connect(loop.gain).connect(ambBus!);
  loop.src.start(0, Math.random() * buf.duration);
  loop.started = true;
  setRainLevel(rainLevel, true);
}

/** the rain's loudness follows the weather; under a roof it goes quiet */
export function setRainLevel(level: number, force = false) {
  if (!force && Math.abs(level - rainLevel) < 0.01) return;
  rainLevel = level;
  if (!ctx || !rain?.started) return;
  rain.gain.gain.setTargetAtTime(indoors ? 0 : level * RAIN_GAIN, ctx.currentTime, 0.4);
}

async function startCity() {
  const context = ctx!;
  const loop: Loop = { src: context.createBufferSource(), gain: context.createGain(), started: false };
  city = loop;
  const buf = await clip('city');
  if (!buf || city !== loop) return;
  loop.src.buffer = buf;
  loop.src.loop = true;
  loop.gain.gain.setValueAtTime(0.0001, context.currentTime);
  loop.gain.gain.exponentialRampToValueAtTime(indoors ? 0.0001 : CITY_GAIN, context.currentTime + 4);
  loop.src.connect(loop.gain).connect(ambBus!);
  loop.src.start(0, Math.random() * buf.duration);
  loop.started = true;
}

async function startSubway() {
  const context = ctx!;
  const panner = context.createPanner();
  // heard only near the line: full volume within ~7 m, fading to silence by ~42 m
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'linear';
  panner.refDistance = 7;
  panner.maxDistance = 42;
  panner.rolloffFactor = 1;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 600;
  const loop: Loop = { src: context.createBufferSource(), gain: context.createGain(), panner, filter, started: false };
  subway = loop;
  const buf = await clip('subway');
  if (!buf || subway !== loop) return;
  loop.src.buffer = buf;
  loop.src.loop = true;
  loop.gain.gain.value = 0;
  loop.src.connect(filter).connect(loop.gain).connect(panner).connect(ambBus!);
  loop.src.start(0, Math.random() * buf.duration);
  loop.started = true;
}

/** the city ambience and the subway: on after the landing, for as long as you're in the game */
export function startWorldSound() {
  wantLoops = true;
  startPendingLoops();
}

export function stopWorldSound() {
  wantLoops = false;
  const t = ctx?.currentTime ?? 0;
  for (const l of [city, subway, rain]) {
    if (!l?.started) continue;
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setTargetAtTime(0, t, 0.25);
    l.src.stop(t + 1.2);
  }
  city = null;
  subway = null;
  rain = null;
}

/** walking in or out of a building: the outdoor ambience fades out (or back in) over about a second */
export function setIndoors(inside: boolean) {
  if (inside === indoors) return;
  indoors = inside;
  setRainLevel(rainLevel, true);
  if (!ctx || !city?.started) return;
  const g = city.gain.gain;
  const t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.setTargetAtTime(inside ? 0 : CITY_GAIN, t, 0.35);
}

/** where the ears are: the camera */
export function setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
  if (!ctx) return;
  const L = ctx.listener;
  if (L.positionX) {
    const t = ctx.currentTime;
    L.positionX.setTargetAtTime(x, t, 0.03);
    L.positionY.setTargetAtTime(y, t, 0.03);
    L.positionZ.setTargetAtTime(z, t, 0.03);
    L.forwardX.setTargetAtTime(fx, t, 0.03);
    L.forwardY.setTargetAtTime(fy, t, 0.03);
    L.forwardZ.setTargetAtTime(fz, t, 0.03);
    L.upX.value = 0;
    L.upY.value = 1;
    L.upZ.value = 0;
  } else {
    L.setPosition(x, y, z);
    L.setOrientation(fx, fy, fz, 0, 1, 0);
  }
}

/** the train: where it is, and how fast it's moving (0..1 of its top speed); louder and brighter when fast */
export function setSubway(x: number, y: number, z: number, speed: number) {
  if (!ctx || !subway?.started || !subway.panner) return;
  const t = ctx.currentTime;
  const p = subway.panner;
  if (p.positionX) {
    p.positionX.setTargetAtTime(x, t, 0.05);
    p.positionY.setTargetAtTime(y, t, 0.05);
    p.positionZ.setTargetAtTime(z, t, 0.05);
  } else p.setPosition(x, y, z);
  const s = Math.min(1, Math.max(0, speed));
  subway.gain.gain.setTargetAtTime(indoors ? 0 : 0.05 + s * 1.25, t, 0.2);
  subway.filter!.frequency.setTargetAtTime(500 + s * 5500, t, 0.2);
  subway.src.playbackRate.setTargetAtTime(0.8 + s * 0.25, t, 0.2);
}

/* ---------------------------------------------------------------- the effects */

export const sfx = {
  /** the AI site getting zapped and crashing to the blue screen */
  crash() {
    play('glitch', 1, 1, 0.8);
  },
  /** one line typed by the boot terminal */
  tick() {
    play('beep', 0.55, 1, 0.15);
  },
  /** viewing a project or object: a screen switching on */
  view() {
    play('tvon', 0.9, 1, 0.3);
  },
  /** the terminal hands over and the drop starts: a power surge, then the wind of the fall */
  boot() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    sweep(t, [55, 82.5], 0.7, 120, 2600, 0.16, 6, 0.02);
    sub(t, 90, 40, 0.5, 0.35);
    noise(t + 0.2, 1.4, 0.16, 'bandpass', 300, 2400, 0.8, 0.4);
  },
  /** the superhero landing */
  land() {
    play('impact', 1, 1, 0.3);
    const c = ready();
    if (!c) return;
    sub(c.currentTime, 90, 28, 0.7, 0.7);
  },
  /** opening a stand's details, a menu or the map: a data flutter over a rising filtered growl */
  open() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    flutter(t, 4, 0.026, 3200, 0.12);
    sweep(t, [73.4, 110], 0.22, 220, 2400, 0.1, 9, 0.005);
    sub(t, 80, 45, 0.16, 0.3);
  },
  /** closing: the growl sweeping back down, and a dull thud */
  close() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    sweep(t, [73.4, 110], 0.18, 2000, 150, 0.09, 9, 0.003);
    sub(t + 0.04, 70, 40, 0.12, 0.22);
  },
  /** a HUD button: a dry metallic tick */
  click() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    tick(t, 3000, 0.22, 0.014);
    tick(t + 0.01, 1100, 0.08, 0.02);
  },
  /** a new sign under the cursor: a faint scanner chirp */
  hover() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    tick(t, 4200, 0.05, 0.01);
    tick(t + 0.03, 5200, 0.035, 0.01);
  },
  /** dissolving into data for fast travel: a charging growl that rises and breaks into flutters */
  travelOut() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    sweep(t, [55, 58.3], 1.05, 90, 4800, 0.17, 10, 0.1);
    noise(t, 1.1, 0.14, 'bandpass', 300, 7000, 4, 0.4);
    flutter(t + 0.75, 7, 0.035, 2800, 0.1);
    play('glitch', 0.35, 1.4, 0.3);
  },
  /** rebuilt at the destination: the stream collapsing back down onto a heavy hit */
  travelIn() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    flutter(t, 5, 0.03, 3600, 0.09);
    sweep(t, [55, 58.3], 0.9, 4800, 90, 0.15, 10, 0.01);
    noise(t, 0.8, 0.12, 'bandpass', 7000, 400, 4, 0.02);
    window.setTimeout(() => play('impact', 0.45, 1.15, 0.3), 700);
  },
  /** finishing an area: a dark minor synth chord that opens up, over a sub hit */
  chime() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    sweep(t, [110, 130.8, 164.8, 220], 1.4, 300, 3600, 0.13, 5, 0.01);
    sweep(t + 0.18, [146.8, 174.6, 220], 1.2, 400, 3200, 0.08, 5, 0.01);
    sub(t, 90, 35, 0.6, 0.5);
  },
  /** one footstep; each a little different in pitch and weight so a run doesn't sound like a loop */
  step(running: boolean) {
    play('step', (running ? 0.5 : 0.36) * (0.85 + Math.random() * 0.3), (running ? 1.06 : 0.97) * (0.93 + Math.random() * 0.14), 0.08);
  },
  /** coming down from a jump */
  touchdown() {
    play('thud', 0.75, 0.95 + Math.random() * 0.1, 0.1);
  },
  /** a jump: a low hydraulic push */
  jump() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    noise(t, 0.16, 0.08, 'lowpass', 900, 300, 2, 0.01);
    sub(t, 70, 50, 0.1, 0.16);
  },
};


