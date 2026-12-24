'use client';

/*
 * The 3D world's engine: sky and weather, the player, the camera, the avatar, effects. The map is the current one
 * from maps/index.ts (today Shibuya): the shared kit town (maps/kit/town.tsx) drawn from its data, plus its own
 * landmarks; its rules (where you can walk, the ground, the areas) live in world.ts.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { boot } from './boot';
import HeroLanding from './landing';
import Avatar from './avatar';
import { TravelParticles } from './travel';
import { sfx, setIndoors, setListener, setRainLevel, startWorldSound } from '@/lib/sfx';
import { game, saveProgress } from './state';
import { type Info } from './world-data';
import { blocked, districtAt, groundAt, isIndoors, SPAWN } from './world';
import { NEON } from './palette';
import { env } from './env';
import { Effects, SkyAndLights } from './environment';
import Town from './maps/kit/town';
import PerfCounter from './perf-overlay';
import DebugPick from './debug-pick';
import { CURRENT } from './maps';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------------------------------------------------------------- confetti */

const CONFETTI = 260;
const CONFETTI_COLORS = Object.values(NEON);

function Confetti() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const state = useMemo(
    () => ({
      t0: -1,
      v: Array.from({ length: CONFETTI }, () => new THREE.Vector3()),
      p: Array.from({ length: CONFETTI }, () => new THREE.Vector3()),
      spin: Array.from({ length: CONFETTI }, () => Math.random() * 10),
    }),
    []
  );
  const o = useMemo(() => new THREE.Object3D(), []);
  const colorsSet = useRef(false);

  useFrame(({ clock }, dtRaw) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = Math.min(dtRaw, 0.05);
    if (!colorsSet.current) {
      const c = new THREE.Color();
      for (let i = 0; i < CONFETTI; i++) mesh.setColorAt(i, c.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]).multiplyScalar(2));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      colorsSet.current = true;
    }
    const cel = game.celebrate;
    if (cel && cel.t !== state.t0) {
      state.t0 = cel.t;
      const n = cel.big ? CONFETTI : CONFETTI / 2;
      for (let i = 0; i < CONFETTI; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 2 + Math.random() * (cel.big ? 6 : 4);
        state.p[i].set(cel.x, i < n ? 2.2 : -50, cel.z);
        state.v[i].set(Math.cos(a) * sp, 5 + Math.random() * (cel.big ? 8 : 5), Math.sin(a) * sp);
      }
      mesh.visible = true;
    }
    if (!mesh.visible) return;
    const age = clock.elapsedTime - (cel?.t ?? 0);
    for (let i = 0; i < CONFETTI; i++) {
      const v = state.v[i];
      v.y -= 9 * dt;
      v.multiplyScalar(1 - 1.2 * dt);
      state.p[i].addScaledVector(v, dt);
      if (state.p[i].y < 0.02) state.p[i].y = 0.02;
      o.position.copy(state.p[i]);
      o.rotation.set(state.spin[i] + age * 6, state.spin[i] * 2 + age * 4, 0);
      o.scale.setScalar(0.12);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (age > 5) mesh.visible = false;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, CONFETTI]} visible={false} frustumCulled={false}>
      <planeGeometry args={[1, 0.6]} />
      <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
    </instancedMesh>
  );
}

/* ---------------------------------------------------------------- player */

/**
 * Walking, running and jumping, footsteps, and ticking off areas as you enter them. The map answers where
 * you can walk and how high the ground is (world.ts). Nothing to look at yet: `onNearby` is where the new
 * map's interactive things will report the one you're aiming at, for the HUD's action menu.
 */
function Player({ onNearby }: { onNearby: (it: Info | null) => void }) {
  const phase = useRef(0);
  const lastStep = useRef(0);
  useEffect(() => {
    game.nearby = null;
    onNearby(null);
  }, [onNearby]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const pl = game.player;
    let ix = 0;
    let iy = 0;
    const free = game.mode === 'play' && !game.frozen && !game.paused && game.travel.phase === 'idle';
    if (free) {
      const k = game.keys;
      if (k.has('KeyW') || k.has('ArrowUp')) iy += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) iy -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
      ix += game.joy.x;
      iy += game.joy.y;
    }
    const len = Math.hypot(ix, iy);
    pl.moving = len > 0.05;
    if (pl.moving) {
      const yaw = game.cam.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const n = Math.min(1, len) / len;
      pl.running = game.keys.has('ShiftLeft') || game.keys.has('ShiftRight') || Math.hypot(game.joy.x, game.joy.y) > 0.95;
      const speed = pl.running ? 11 : 6.5;
      const mx = (fx * iy + rx * ix) * n * speed * dt;
      const mz = (fz * iy + rz * ix) * n * speed * dt;
      // move one axis at a time so you slide along walls instead of sticking to them
      // the avatar turns to face where it's going
      let turn = Math.atan2(-mx, -mz) - pl.face;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      pl.face += turn * Math.min(1, dt * 12);
      if (!blocked(pl.x + mx, pl.z)) pl.x += mx;
      if (!blocked(pl.x, pl.z + mz)) pl.z += mz;
      phase.current += dt * (pl.running ? 13 : 9.5);
      // a footstep every half bob cycle (each foot), only with your feet on the ground
      const stepNo = Math.floor(phase.current / Math.PI);
      if (stepNo !== lastStep.current) {
        lastStep.current = stepNo;
        if (pl.y <= 0) sfx.step(pl.running);
      }
    } else {
      phase.current *= 0.85;
    }
    // first time in an area (walking or teleporting) ticks off the "explore" mission
    if (game.mode === 'play') {
      const area = districtAt(pl.x, pl.z);
      if (!game.areas.has(area)) {
        game.areas.add(area);
        saveProgress();
        game.onArea?.(area);
      }
    }

    // jumping: Space (or the touch button) while on the ground; simple gravity, land back on the street
    const wantJump = free && (game.keys.has('Space') || game.jump);
    game.jump = false;
    if (wantJump && pl.y <= 0) {
      pl.vy = 5.4;
      sfx.jump();
    }
    if (pl.y > 0 || pl.vy > 0) {
      pl.vy -= 15 * dt;
      pl.y = Math.max(0, pl.y + pl.vy * dt);
      if (pl.y === 0) {
        if (pl.vy < -2) sfx.touchdown();
        pl.vy = 0;
      }
    }
    if (!free && pl.y > 0 && game.mode !== 'focus') {
      pl.y = 0;
      pl.vy = 0;
    }

    // the ground under your feet, eased so steps up and down aren't a jolt
    const g = groundAt(pl.x, pl.z);
    pl.ground += (g - pl.ground) * Math.min(1, dt * 18);

    pl.heading = game.cam.yaw + Math.PI;
    game.bob = phase.current;

  });

  return null;
}

/* ---------------------------------------------------------------- camera */

// the "page lying flat" view the AI site hands over: high over the map, then the dive to the spawn point
const START = new THREE.Vector3(SPAWN.x - 22, 50, SPAWN.z + 40);
const START_LOOK = new THREE.Vector3(SPAWN.x, 0, SPAWN.z - 6);
const EYE = 1.65;
/** the intro: drop for the first part, land and crouch, then stand up */
const INTRO_S = 3.6;
const LAND_AT = 0.42;
const STAND_AT = 0.8;
const CROUCH = 0.72;
/**
 * A tight, slightly telephoto view for the dense, miniature feel of a PS2-era city: 45° on foot, 40° over the
 * shoulder. The chase camera stands a little further back to make up for it.
 */
const FOV_FIRST = 45;
const FOV_THIRD = 40;
const CHASE_PULLBACK = 1.35;

function CameraRig() {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3());
  const pos = useRef(new THREE.Vector3());
  const lookTarget = useRef(new THREE.Vector3());
  const land = useRef(new THREE.Vector3());
  const ground = useRef(new THREE.Vector3());
  const viewK = useRef(0);
  const zoom = useRef(game.camDist);
  const tp = useRef(new THREE.Vector3());
  const tpLook = useRef(new THREE.Vector3());

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    if (game.mode === 'intro' && !boot.hold) {
      const before = game.intro;
      game.intro = Math.min(1, game.intro + dt / INTRO_S);
      if (before < LAND_AT && game.intro >= LAND_AT) {
        sfx.land();
        startWorldSound();
        game.land.t = 0;
        game.land.x = game.player.x;
        game.land.z = game.player.z;
        game.land.yaw = game.cam.yaw;
      }
      if (game.intro >= 1) {
        game.mode = 'play';
        startWorldSound();
      }
    } else if (game.mode === 'outro') {
      game.intro = Math.max(0, game.intro - dt / 1.1);
      if (game.intro <= 0 && game.onOutroDone) {
        const done = game.onOutroDone;
        game.onOutroDone = null;
        done();
      }
    }
    const { yaw, pitch } = game.cam;
    const pl = game.player;
    // eye height with a slight footstep bob; looking along yaw, tilted by pitch (positive = down)
    const bob = pl.y > 0 ? 0 : Math.sin(game.bob * 2) * 0.035;
    const eye = EYE + pl.ground + pl.y + bob;
    pos.current.set(pl.x, eye, pl.z);
    lookTarget.current.set(
      pl.x - Math.sin(yaw) * Math.cos(pitch),
      eye - Math.sin(pitch),
      pl.z - Math.cos(yaw) * Math.cos(pitch)
    );

    // third person: the camera sits behind and over your right shoulder, pulled in if a wall is in the way
    const wantThird = game.view === 'third' && game.mode !== 'intro' && game.mode !== 'outro' ? 1 : 0;
    viewK.current += (wantThird - viewK.current) * Math.min(1, dt * 5);
    if (viewK.current > 0.001) {
      const p3 = Math.min(Math.max(pitch, -0.5), 0.9);
      const dx = -Math.sin(yaw) * Math.cos(p3);
      const dy = -Math.sin(p3);
      const dz = -Math.cos(yaw) * Math.cos(p3);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const hx = pl.x + rx * 0.45;
      const hy = pl.ground + pl.y + 1.55;
      const hz = pl.z + rz * 0.45;
      // smooth the wheel zoom
      zoom.current += (game.camDist - zoom.current) * Math.min(1, dt * 8);
      const far = zoom.current * CHASE_PULLBACK;
      let back = far;
      for (let d = 0.4; d <= far; d += 0.2) {
        if (blocked(hx - dx * d, hz - dz * d)) {
          back = Math.max(0.6, d - 0.35);
          break;
        }
      }
      tp.current.set(hx - dx * back, Math.max(0.35, hy - dy * back + 0.25), hz - dz * back);
      tpLook.current.set(hx + dx * 10, hy + dy * 10, hz + dz * 10);
      pos.current.lerp(tp.current, viewK.current);
      lookTarget.current.lerp(tpLook.current, viewK.current);
    }

    // looking at something: the new map will fly the camera up to it; for now open its panel where you stand
    const f = game.focus;
    if (f) {
      f.k = clamp(f.k + (f.dir * dt) / 0.3);
      if (f.dir === 1 && f.k >= 1 && game.onFocusArrived) {
        const cb = game.onFocusArrived;
        game.onFocusArrived = null;
        cb(f.it);
      }
      if (f.dir === -1 && f.k <= 0) {
        game.focus = null;
        if (game.mode === 'focus') game.mode = 'play';
      }
    }

    const k = game.intro;
    if (k >= 1) {
      camera.position.copy(pos.current);
      look.current.copy(lookTarget.current);
    } else {
      // the drop: dive from the overview the AI site hands over, accelerating, straight onto the spot...
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      if (k < LAND_AT) {
        const f = k / LAND_AT;
        land.current.set(pl.x, EYE, pl.z);
        camera.position.lerpVectors(START, land.current, f * f);
        ground.current.set(pl.x + fx * 0.6, 0, pl.z + fz * 0.6);
        look.current.lerpVectors(START_LOOK, ground.current, ease(f));
      } else if (k < STAND_AT) {
        // ...superhero landing: dropped into a crouch, fist on the ground, looking down at the cracks
        const c = (k - LAND_AT) / (STAND_AT - LAND_AT);
        const squash = ease(clamp(c / 0.1));
        camera.position.set(pl.x, EYE + (CROUCH - EYE) * squash, pl.z);
        const reach = 0.6 - 0.05 * c;
        look.current.set(pl.x + fx * reach, 0, pl.z + fz * reach);
      } else {
        // ...then stand up and look ahead
        const r = ease((k - STAND_AT) / (1 - STAND_AT));
        camera.position.set(pl.x, CROUCH + (pos.current.y - CROUCH) * r, pl.z);
        ground.current.set(pl.x + fx * 0.55, 0, pl.z + fz * 0.55);
        const ly = camera.position.y;
        look.current.set(
          ground.current.x + (lookTarget.current.x - pos.current.x + pl.x - ground.current.x) * r,
          ground.current.y + (lookTarget.current.y - pos.current.y + ly - ground.current.y) * r,
          ground.current.z + (lookTarget.current.z - pos.current.z + pl.z - ground.current.z) * r
        );
      }
    }
    // the impact shakes the view
    const lt = game.land.t;
    if (lt >= 0 && lt < 0.6) {
      const a = 0.14 * (1 - lt / 0.6) ** 2;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a;
      look.current.x += (Math.random() - 0.5) * a * 2;
    }
    camera.lookAt(look.current);
    const cam = camera as THREE.PerspectiveCamera;
    const fov = FOV_FIRST + (FOV_THIRD - FOV_FIRST) * viewK.current;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/* ----------------------------------------------------------------- sound */

/** the ears are the camera; rain is quieter under a roof */
function Listener() {
  const fwd = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    camera.getWorldDirection(fwd);
    setListener(camera.position.x, camera.position.y, camera.position.z, fwd.x, fwd.y, fwd.z);
    setIndoors(isIndoors(game.player.x, game.player.z));
    setRainLevel(env.rain);
  });
  return null;
}

/* ----------------------------------------------------------------- scene */

/**
 * The frame-rate cap (pause menu > Graphics): with a cap the canvas doesn't draw on its own (frameloop "never"), and
 * this asks for a frame on each display refresh once enough time has passed.
 */
function FrameCap({ fps }: { fps: number }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    if (!fps) return;
    let raf = 0;
    let last = 0;
    const step = 1000 / fps;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // a millisecond of slack, so a 60 Hz display capped at 60 doesn't drop every other frame
      if (now - last < step - 1) return;
      last = now - ((now - last) % step) * (now - last < step * 2 ? 1 : 0);
      advance(now);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fps, advance]);
  return null;
}

export default function Scene({ low, fpsCap = 0, onNearby }: { font: string; low: boolean; fpsCap?: number; onNearby: (it: Info | null) => void }) {
  return (
    <>
      <SkyAndLights low={low} />
      <Town map={CURRENT} low={low} />
      <CURRENT.Landmarks low={low} />
      <Confetti />
      <HeroLanding />
      <Avatar />
      <TravelParticles />
      <Player onNearby={onNearby} />
      <CameraRig />
      <Listener />
      {!low && <Effects />}
      <PerfCounter />
      <FrameCap fps={fpsCap} />
      <DebugPick />
    </>
  );
}
