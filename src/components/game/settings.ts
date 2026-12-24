'use client';

/*
 * The game's settings from the pause menu, kept in one small store and remembered in localStorage: the debug overlay
 * (on, and which readouts it shows) and the graphics (quality, frame-rate cap, depth of field). Sound volumes live in
 * lib/sfx.ts, shared with the AI site. Read them with useSettings() in React, or getSettings() in a frame loop.
 */
import { useSyncExternalStore } from 'react';

export type Quality = 'auto' | 'high' | 'low';
export type Settings = {
  /** the debug overlay; its readouts show only while it's on */
  debug: boolean;
  showFps: boolean;
  showCoords: boolean;
  showLook: boolean;
  /** auto: low on phones and small screens, high elsewhere */
  quality: Quality;
  /** frames per second at most; 0 for no cap (the display's own rate) */
  fpsCap: 0 | 30 | 60;
  dof: boolean;
  /** metres to keep sharp past the player; 0 follows the player (the default) */
  focus: number;
  /** how strong the blur is, 0.5..6 (the effect's bokeh scale) */
  aperture: number;
};

const KEY = 'game-settings';
// the old debug-mode switch, kept so a visitor's choice carries over
const OLD_DEBUG = 'game-debug-mode';
export const DEFAULTS: Settings = { debug: false, showFps: true, showCoords: true, showLook: true, quality: 'auto', fpsCap: 0, dof: true, focus: 0, aperture: 1 };

let current: Settings = DEFAULTS;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Partial<Settings> & { v?: number }) | null;
    // the first version saved every setting, so an untouched aperture was stored at the old default (3): drop it
    if (saved && !saved.v && saved.aperture === 3) delete saved.aperture;
    if (saved) delete saved.v;
    current = { ...DEFAULTS, ...saved };
    if (!saved && localStorage.getItem(OLD_DEBUG) === '1') current.debug = true;
  } catch {
    /* private mode */
  }
  // ?debug in the address turns the overlay on, with the frame counter
  if (new URLSearchParams(window.location.search).has('debug')) current = { ...current, debug: true, showFps: true };
}

export function getSettings(): Settings {
  load();
  return current;
}

export function setSettings(patch: Partial<Settings>) {
  load();
  current = { ...current, ...patch };
  try {
    // only what differs from the defaults, so a later change of default reaches everyone who hadn't picked their own
    const changed: Partial<Settings> & { v: number } = { v: 2 };
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (current[k] !== DEFAULTS[k]) Object.assign(changed, { [k]: current[k] });
    localStorage.setItem(KEY, JSON.stringify(changed));
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f());
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULTS);
}

export function onSettings(f: (s: Settings) => void) {
  return subscribe(() => f(current));
}
