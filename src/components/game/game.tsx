'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useTheme } from 'next-themes';
import { useRouter } from 'next/navigation';
import { Menu } from 'lucide-react';
import { chakraPetch as hudFont } from '@/fonts';
import copy from '@/data/game-page.json';
import { openSheet, SHEET_MS } from '@/components/blueprint-transition';
import Scene from './scene';
import { type Weather } from './palette';
import { env, onWeatherRoll, setHour, setWeather as setEnvWeather } from './env';
import { useSettings } from './settings';
import { game, resetGame, saveProgress, saveVisited } from './state';
import { DISTRICTS, ITEMS, type DistrictId, type Info } from './world-data';
import { fill } from '@/components/ai/rich-text';
import LandingOverlay from './landing-overlay';
import TravelClock, { startTravel } from './travel-overlay';
import PauseMenu from './pause-menu';
import { boot } from './boot';
import type { Pointing } from './hud';
import { actionsFor, BigMap, Clock, DebugLookTip, InfoPanel, Joystick, Legends, Minimap, Missions, PointTip, Prompt, TimePopup } from './hud';
import { sfx, startWorldSound, stopWorldSound, unlockAudio } from '@/lib/sfx';

// the HUD's typeface (the signs in the 3D town are drawn with the page font passed in as `font`)
const H = copy.hud;
const WEATHER_KEY = 'game-weather';
/** debug mode (pause menu), remembered between visits */

export default function Game({ font }: { font: string }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [nearby, setNearby] = useState<Info | null>(null);
  const [open, setOpen] = useState<Info | null>(null);
  const [paused, setPaused] = useState(false);
  const [touch, setTouch] = useState(false);
  const [ready, setReady] = useState(false);
  const [low, setLow] = useState(false);
  const [visited, setVisited] = useState(0);
  const [areas, setAreas] = useState(0);
  const [weatherDone, setWeatherDone] = useState(false);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  // the interact menu: the stand's actions and which one F does
  const actions = useMemo(() => actionsFor(nearby), [nearby]);
  const [actionIdx, setActionIdx] = useState(0);
  useEffect(() => setActionIdx(0), [nearby]);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const actionIdxRef = useRef(actionIdx);
  actionIdxRef.current = actionIdx;
  // mouse look: the pointer is locked to the view while you play, like a game; hold Alt to get the cursor back
  const lockEl = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(false);
  const [alt, setAlt] = useState(false);
  // the browser wouldn't lock the pointer when asked after a click: stop showing the hint (drag still looks)
  const [lockRefused, setLockRefused] = useState(false);
  const altRef = useRef(false);
  const releasing = useRef(false);
  const autoPaused = useRef(0);
  const envReady = useRef(false);

  const [bigMap, setBigMap] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [pointing, setPointing] = useState<Pointing | null>(null);
  useEffect(() => {
    game.onPointing = (p) => {
      if (p) sfx.hover();
      setPointing(p);
    };
    return () => {
      game.onPointing = null;
    };
  }, []);
  // the pause menu's settings: the debug overlay's readouts (coordinates under the minimap, the model under the
  // crosshair, the frame counter) and the graphics
  const settings = useSettings();
  const showCoords = settings.debug && settings.showCoords;
  const showLook = settings.debug && settings.showLook;
  useEffect(() => {
    game.debug = showLook;
  }, [showLook]);
  // quality: auto follows the device (phones and small screens draw the lighter version)
  const lowGfx = settings.quality === 'auto' ? low : settings.quality === 'low';
  const [camView, setCamView] = useState<'first' | 'third'>('first');
  // every visit starts in first person; V or the scroll wheel switch to third for this visit
  useEffect(() => {
    game.view = camView;
  }, [camView]);
  const changeView = useCallback((v: 'first' | 'third') => setCamView(v), []);
  const hudRef = useRef<HTMLDivElement>(null);

  // the HUD lags a little behind the camera as you turn, look up and down or walk, then springs back
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let py = game.cam.yaw;
    let pp = game.cam.pitch;
    let px = game.player.x;
    let pz = game.player.z;
    const off = { x: 0, y: 0, vx: 0, vy: 0, r: 0 };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dt) return;
      let dy = game.cam.yaw - py;
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      const dp = game.cam.pitch - pp;
      const moved = Math.hypot(game.player.x - px, game.player.z - pz);
      py = game.cam.yaw;
      pp = game.cam.pitch;
      px = game.player.x;
      pz = game.player.z;
      // a kick opposite the turn, plus a slight bob while walking; a spring pulls it home
      off.vx += dy * 420;
      off.vy += -dp * 300 + (moved > 0.001 ? Math.sin(now / 140) * 0.6 : 0);
      off.vx += (-off.x * 60 - off.vx * 10) * dt;
      off.vy += (-off.y * 60 - off.vy * 10) * dt;
      off.x = Math.max(-26, Math.min(26, off.x + off.vx * dt));
      off.y = Math.max(-18, Math.min(18, off.y + off.vy * dt));
      const el = hudRef.current;
      if (el) el.style.transform = `translate3d(${off.x.toFixed(2)}px, ${off.y.toFixed(2)}px, 0) rotate(${(off.x * 0.04).toFixed(3)}deg)`;
    };
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const clockTheme = useRef<string | null>(null);
  const bigMapRef = useRef(false);
  const timeOpenRef = useRef(false);
  useEffect(() => {
    bigMapRef.current = bigMap;
    timeOpenRef.current = timeOpen;
    game.frozen = bigMap || timeOpen || open !== null;
  }, [bigMap, timeOpen, open]);

  // the clock starts from the site theme: dark at 12am, light at 12pm. A theme change made outside the
  // game (another tab) moves the clock there too; the clock's own theme flips below don't.
  useEffect(() => {
    if (!resolvedTheme) return;
    if (clockTheme.current === resolvedTheme) return;
    setHour(resolvedTheme === 'light' ? 12 : 0, !envReady.current);
    clockTheme.current = resolvedTheme;
  }, [resolvedTheme]);

  // as the clock passes midnight the site goes dark, and at noon light
  useEffect(() => {
    let last = env.hour;
    const id = window.setInterval(() => {
      const h = env.hour;
      const crossed = (edge: number) => (last < edge && h >= edge) || (edge === 0 && h < last);
      if (crossed(12) && clockTheme.current !== 'light') {
        clockTheme.current = 'light';
        setTheme('light');
      } else if (crossed(0) && clockTheme.current !== 'dark') {
        clockTheme.current = 'dark';
        setTheme('dark');
      }
      last = h;
    }, 500);
    return () => window.clearInterval(id);
  }, [setTheme]);

  // weather is the game's own; set instantly the first time, after that it eases over
  useEffect(() => {
    if (!weather) return;
    setEnvWeather(weather, !envReady.current);
    envReady.current = true;
  }, [weather]);

  const markWeatherChanged = useCallback(() => {
    if (game.weatherChanged) return;
    game.weatherChanged = true;
    saveProgress();
    setWeatherDone(true);
  }, []);

  const changeWeather = useCallback(
    (w: Weather) => {
      setWeather(w);
      try {
        localStorage.setItem(WEATHER_KEY, w);
      } catch {
        /* private mode */
      }
      markWeatherChanged();
    },
    [markWeatherChanged]
  );
  /** pick an hour on the menu's clock: time races forward to it, so the sky sweeps through */
  const changeHour = useCallback(
    (h: number) => {
      setHour(h);
      markWeatherChanged();
    },
    [markWeatherChanged]
  );

  /** show a stand's details and count it as visited; finishing an area (or the town) gets a celebration */
  const arrive = useCallback((it: Info) => {
    setOpen(it);
    if (game.visited.has(it.id)) return;
    game.visited.add(it.id);
    saveVisited();
    setVisited(game.visited.size);
    const inArea = ITEMS.filter((x) => x.district === it.district);
    const all = game.visited.size === ITEMS.length;
    if (all || inArea.every((x) => game.visited.has(x.id))) {
      const area = DISTRICTS.find((d) => d.id === it.district)?.name ?? '';
      game.celebrate = { x: game.player.x, z: game.player.z, t: performance.now() / 1000, big: all };
      sfx.chime();
      setToast(all ? H.allDone : fill(H.areaDone, { area, n: inArea.length }));
    }
  }, []);

  /** fly the camera up to a stand; the details panel zaps in when it gets there */
  const view = useCallback(
    (it: Info) => {
      if (game.mode !== 'play' || game.paused) return;
      sfx.view();
      game.mode = 'focus';
      game.keys.clear();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        game.focus = { it, k: 1, dir: 1 };
        arrive(it);
        return;
      }
      game.focus = { it, k: 0, dir: 1 };
      game.onFocusArrived = arrive;
    },
    [arrive]
  );

  /** do one of the interact menu's actions on the stand you're at */
  const act = useCallback(
    (i: number) => {
      const it = game.nearby;
      const a = actionsRef.current[i];
      if (!it || !a) return;
      if (a.id === 'view') return view(it);
      const link = it.links?.[Number(a.id.slice(5))];
      if (link) {
        sfx.click();
        window.open(link.url, '_blank', 'noopener,noreferrer');
      }
    },
    [view]
  );

  /** close the panel and fly back to where you were standing */
  const close = useCallback(() => {
    if (game.focus) sfx.close();
    setOpen(null);
    game.onFocusArrived = null;
    if (game.focus) game.focus.dir = -1;
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    resetGame(reduced);
    if (reduced) startWorldSound(); // no landing to wait for
    let w: Weather = 'rain';
    try {
      const saved = localStorage.getItem(WEATHER_KEY);
      if (saved === 'rain') w = 'rain';
      else if (saved === 'clear' || saved === 'fine' || saved === 'sunny') w = 'clear'; // fine and sunny were merged into clear
    } catch {
      /* private mode */
    }
    setWeather(w);
    // a new half-day brings its own weather: keep the menu and the saved choice in step
    const offRoll = onWeatherRoll((nw) => {
      setWeather(nw);
      try {
        localStorage.setItem(WEATHER_KEY, nw);
      } catch {
        /* private mode */
      }
    });
    setAreas(game.areas.size);
    setWeatherDone(game.weatherChanged);
    game.onArea = () => setAreas(game.areas.size);
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    setTouch(coarse);
    // phones and small screens skip the street reflections and use fewer raindrops
    setLow(coarse || window.innerWidth < 700);
    setVisited(game.visited.size);
    // the AI site's "page becomes ground" hand-over is done once the town is on screen
    document.documentElement.classList.remove('to-game');
    router.prefetch('/ai');
    router.prefetch('/');
    return offRoll;
  }, [router]);

  // sound: unlock on the first gesture, blip on HUD buttons, and on the menus and maps opening and closing
  useEffect(() => {
    const down = (e: Event) => {
      unlockAudio();
      if (e.type === 'pointerdown' && e.target instanceof Element && e.target.closest('button, a')) sfx.click();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', down, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', down, true);
      stopWorldSound(); // leaving the game: the city and the subway go quiet
    };
  }, []);
  const firstUi = useRef(true);
  useEffect(() => {
    if (firstUi.current) {
      firstUi.current = false;
      return;
    }
    (paused || bigMap || timeOpen ? sfx.open : sfx.close)();
  }, [paused, bigMap, timeOpen]);

  // mouse wheel: scroll up zooms in (all the way into first person), scroll down zooms out into third person
  useEffect(() => {
    const MIN = 1.6;
    const MAX = 6;
    const wheel = (e: WheelEvent) => {
      const onView = e.target instanceof HTMLCanvasElement || document.pointerLockElement === lockEl.current;
      if (!onView || game.paused || game.focus || game.mode !== 'play') return;
      // with a choice of actions, the wheel moves the highlight instead of zooming
      const n = actionsRef.current.length;
      if (n > 1 && e.deltaY) {
        setActionIdx((i) => (i + (e.deltaY > 0 ? 1 : -1) + n) % n);
        sfx.hover();
        return;
      }
      const step = Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100) * 0.6;
      if (!step) return;
      if (game.view === 'first') {
        if (step > 0) {
          game.camDist = MIN;
          changeView('third');
        }
        return;
      }
      const next = game.camDist + step;
      if (next < MIN - 0.25) changeView('first');
      else game.camDist = Math.min(MAX, Math.max(MIN, next));
    };
    window.addEventListener('wheel', wheel, { passive: true });
    return () => window.removeEventListener('wheel', wheel);
  }, [changeView]);

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Escape') {
        if (performance.now() - autoPaused.current < 400) return;
        // Esc backs out one step: the details panel first, then toggles the menu
        if (game.focus) close();
        else if (bigMapRef.current) setBigMap(false);
        else if (timeOpenRef.current) setTimeOpen(false);
        else setPaused((p) => !p);
        return;
      }
      if (game.paused) return;
      if (e.code === 'KeyV' && !game.focus) {
        if (game.view === 'first') game.camDist = 3.6;
        changeView(game.view === 'third' ? 'first' : 'third');
        return;
      }
      if (e.code === 'KeyM' && !game.focus) {
        setBigMap((m) => !m);
        return;
      }
      if ((e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) {
        if (game.focus) close();
        else if (game.nearby) act(actionIdxRef.current);
        return;
      }
      if (/^(Arrow|Key[WASD]|Shift|Space)/.test(e.code)) {
        game.keys.add(e.code);
        if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => game.keys.delete(e.code);
    const blur = () => game.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [act, close, changeView]);

  useEffect(() => {
    game.paused = paused;
    if (paused) {
      game.keys.clear();
      game.joy.x = game.joy.y = 0;
    }
  }, [paused]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const teleport = useCallback((id: DistrictId) => {
    const d = DISTRICTS.find((x) => x.id === id)!;
    setOpen(null);
    setPaused(false);
    game.focus = null;
    game.onFocusArrived = null;
    if (game.mode === 'focus') game.mode = 'play';
    game.player.x = d.spawn[0];
    game.player.z = d.spawn[1];
    game.cam.yaw = d.spawn[2];
    game.cam.pitch = 0.08;
  }, []);

  /** transition out of the game: camera rises back to the overview, then the destination drafts itself in */
  const leave = useCallback(
    (href: string, variant: 'ai' | 'classic') => (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      if (game.mode === 'outro') return;
      setOpen(null);
      setPaused(false);
      game.focus = null;
      const go = () => {
        openSheet(variant, variant === 'ai' ? '/ai' : '/');
        setTimeout(() => router.push(href), SHEET_MS);
      };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        router.push(href);
        return;
      }
      game.mode = 'outro';
      game.onOutroDone = go;
    },
    [router]
  );

  // the view may hold the pointer while you're playing with nothing open over it
  const canLock = ready && !touch && !paused && !open && !bigMap && !timeOpen && !alt;
  const canLockRef = useRef(canLock);
  canLockRef.current = canLock;
  const lock = useCallback(() => {
    const el = lockEl.current;
    if (!el || document.pointerLockElement === el || !canLockRef.current) return;
    try {
      // a promise in newer browsers; it is refused without a recent click or key press, and that's fine
      const p = el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      /* not allowed right now: the "click to look around" hint shows */
    }
  }, []);
  const unlock = useCallback(() => {
    if (!document.pointerLockElement) return;
    releasing.current = true;
    document.exitPointerLock();
  }, []);
  // let go of the pointer when a menu, map or panel opens; take it back when they close (if the browser lets us)
  useEffect(() => {
    if (canLock) lock();
    else unlock();
  }, [canLock, lock, unlock]);
  useEffect(() => {
    const change = () => {
      const on = document.pointerLockElement === lockEl.current;
      setLocked(on);
      if (on) return;
      // the browser let go of it by itself: that was Esc, so open the menu like a game does
      if (!releasing.current && !altRef.current && canLockRef.current) {
        autoPaused.current = performance.now();
        setPaused(true);
      }
      releasing.current = false;
    };
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== lockEl.current || game.focus || game.paused) return;
      game.cam.yaw -= e.movementX * 0.0024;
      game.cam.pitch = Math.min(1.2, Math.max(-1.0, game.cam.pitch + e.movementY * 0.002));
    };
    // hold Alt for the cursor (to click the HUD, the action menu, the missions list); let go to look again
    const altDown = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      e.preventDefault();
      if (altRef.current) return;
      altRef.current = true;
      setAlt(true);
    };
    const altUp = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      e.preventDefault();
      altRef.current = false;
      setAlt(false);
    };
    const blur = () => {
      altRef.current = false;
      setAlt(false);
    };
    document.addEventListener('pointerlockchange', change);
    document.addEventListener('mousemove', move);
    window.addEventListener('keydown', altDown, true);
    window.addEventListener('keyup', altUp, true);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerlockchange', change);
      document.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', altDown, true);
      window.removeEventListener('keyup', altUp, true);
      window.removeEventListener('blur', blur);
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, []);

  // mouse: click the view to lock the pointer to it (or drag, if it can't be locked); touch and pen: drag to look around
  const onPointerDown = (e: React.PointerEvent) => {
    if (game.focus || game.paused) return;
    if (e.pointerType === 'mouse' && !touch) {
      if (document.pointerLockElement) return;
      if (!altRef.current) {
        lock();
        setTimeout(() => !document.pointerLockElement && setLockRefused(true), 700);
      }
      // where the browser won't lock the pointer (some embedded browsers), dragging still looks around
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is being locked: no capture needed */
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || document.pointerLockElement) return;
    game.cam.yaw -= (e.clientX - d.x) * 0.005;
    game.cam.pitch = Math.min(1.2, Math.max(-1.0, game.cam.pitch + (e.clientY - d.y) * 0.004));
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const onPointerUp = () => (drag.current = null);

  return (
    <div className={`${hudFont.className} ${hudFont.variable} fixed inset-0 select-none overflow-hidden bg-ink`}>
      <div
        ref={lockEl}
        className="absolute inset-0 touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Canvas
          camera={{ fov: 45, near: 0.1, far: 600, position: [0, 40, 48] }}
          // pixel ratio capped (1.5, and 1.25 on phones and small screens); no tone mapping, so phones (drawn
          // straight to the screen) match desktop (drawn through the glow pass, which doesn't tone map)
          dpr={lowGfx ? [1, 1.25] : [1, 1.5]}
          frameloop={settings.fpsCap ? 'never' : 'always'}
          flat
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          onCreated={() => {
            setReady(true);
            boot.ready = true;
          }}
        >
          <Scene font={font} low={lowGfx} fpsCap={settings.fpsCap} onNearby={setNearby} />
        </Canvas>

      {/* phones skip the glow pass and its vignette: a CSS one costs nothing */}
      {lowGfx && <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(2,6,16,0.55) 100%)' }} />}
      <LandingOverlay />
      <TravelClock onArrive={teleport} />
      </div>

      {/* HUD: the two sides angled toward you like curved glass, swaying a little as you look around */}
      {!paused && !open && (
        <div ref={hudRef} className="cy-hud pointer-events-none absolute inset-0 flex justify-between p-3 md:p-5">
          <div className="cy-tilt-left flex flex-col items-start justify-between">
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="cy-panel pointer-events-auto flex items-center gap-2.5 py-1.5 pl-2.5 pr-3 text-sm uppercase tracking-wider"
            >
              <Menu className="h-4 w-4 text-[#5ef6ff]" />
              {copy.menu.open}
              {!touch && <span className="cy-key !h-5 !min-w-5 text-[0.6rem]">ESC</span>}
            </button>
            {touch ? <Joystick /> : <div className="hidden sm:block">{!nearby && <Legends items={H.legends} />}</div>}
          </div>

          <div className="cy-tilt-right flex flex-col items-end justify-between">
            <div className="mr-1 flex w-[150px] flex-col items-stretch gap-3 md:mr-2 md:w-[200px] md:gap-4">
              <div className="flex flex-col items-end">
                <Minimap onOpen={() => setBigMap(true)} debug={showCoords} />
                <Clock onClick={() => setTimeOpen((o) => !o)} />
              </div>
              <Missions state={{ areas, weather: weatherDone, visited }} />
            </div>
            {touch && (
              <button
                type="button"
                aria-label={H.jump}
                onPointerDown={() => (game.jump = true)}
                className="pointer-events-auto grid h-16 w-16 place-items-center rounded-full border-2 border-[#5ef6ff] bg-[#04101a]/60 text-xs font-semibold uppercase text-[#5ef6ff] shadow-[0_0_12px_rgba(94,246,255,0.4)] active:bg-[#5ef6ff] active:text-[#0b0f14]"
              >
                {H.jump}
              </button>
            )}
          </div>
        </div>
      )}

      {/* aiming dot in the middle of the view, with the prompt beside it */}
      {!open && !paused && (
        <>
          <div
            aria-hidden
            className={
              'pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-150 ' +
              (nearby ? 'h-3 w-3 border-2 border-[#ff5a54] bg-transparent' : 'h-1.5 w-1.5 bg-[#5ef6ff]')
            }
          />
          <Prompt it={nearby} actions={actions} selected={actionIdx} touch={touch} onPick={act} />
          {canLock && !locked && !lockRefused && game.mode !== 'intro' && (
            <p className="cy-mono pointer-events-none absolute inset-x-0 top-[58%] text-center text-xs uppercase tracking-[0.3em] text-[#d8fbff]/70 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
              {H.lookHint}
            </p>
          )}
          {!nearby && !bigMap && <PointTip p={pointing} />}
          {showLook && !bigMap && <DebugLookTip />}
        </>
      )}

      {toast && (
        <div role="status" className="tone-dark pointer-events-none absolute inset-x-0 top-24 flex justify-center px-4">
          <p className="animate-in fade-in zoom-in-95 flex items-center gap-3 border border-[#f3e600]/70 bg-[#1a1600]/80 px-5 py-2.5 text-sm uppercase tracking-wider text-[#f3e600] shadow-[0_0_24px_rgba(243,230,0,0.25)] backdrop-blur duration-300 [clip-path:polygon(0_0,calc(100%-10px)_0,100%_10px,100%_100%,10px_100%,0_calc(100%-10px))]">
            <span aria-hidden className="grid h-5 w-5 place-items-center border border-[#f3e600] text-xs font-bold">!</span>
            {toast}
          </p>
        </div>
      )}

      {open && <InfoPanel it={open} onClose={close} />}

      {bigMap && !paused && (
        <BigMap
          touch={touch}
          onClose={() => setBigMap(false)}
          onTravel={(id) => {
            setBigMap(false);
            startTravel(id);
          }}
        />
      )}

      {timeOpen && !paused && <TimePopup weather={weather ?? 'rain'} onHour={changeHour} onWeather={changeWeather} onClose={() => setTimeOpen(false)} />}

      {paused && (
        <PauseMenu
          onResume={() => setPaused(false)}
          onTeleport={(id) => {
            setPaused(false);
            startTravel(id);
          }}
          view={camView}
          onView={changeView}
          leave={leave}
          touch={touch}
          missions={{ areas, weather: weatherDone, visited }}
        />
      )}

      {!ready && <div className="absolute inset-0 bg-[#03080c]" />}
    </div>
  );
}
