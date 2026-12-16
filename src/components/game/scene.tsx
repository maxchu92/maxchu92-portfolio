'use client';

import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import copy from '@/data/game-page.json';
import { boot } from './boot';
import HeroLanding from './landing';
import Avatar from './avatar';
import { TravelParticles } from './travel';
import Pointer from './pointer';
import { sfx, startWorldSound } from '@/lib/sfx';
import PixelTown from './pixel-town';
import { game, saveProgress } from './state';
import { DISTRICTS, ITEMS, SIGNPOSTS, type DistrictId, type Info } from './world-data';
import { blocked, groundAt, LIBRARY_COLLIDERS, MAXD_COLLIDERS } from './city-data';
import { FRAMES, insideSite, LANDING, type Frame, type Site } from './layout';
import Corners from './corners';
import Library from './library';
import Gallery from './gallery';
import MaxDonald from './maxdonald';
import HallOfFame from './hall-of-fame';
import { NEON, STATIC } from './palette';
import { env } from './env';
import { useGlowMaterial, bindGlow } from './glow';
import { cardTexture, labelTexture, streetSignTexture } from './textures';
import City, { POSTS } from './city';
import Landmarks from './landmarks';
import HobbyStore from './hobby-store';
import { Effects, SkyAndLights } from './environment';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** how far away you can target a stand, and how far off the middle of the view (radians) */
const REACH = 7.5;
const AIM = 0.24;

/** where a stand's board sits, shared by the model, the targeting and the focus camera */
export function standLayout(it: Info) {
  const podiums = ITEMS.filter((i) => i.kind === 'podium');
  const podiumH = it.kind === 'podium' ? 0.4 + Math.max(0, 1.2 - podiums.indexOf(it) * 0.18) : 0;
  const imgH = it.kind === 'podium' ? 1.73 : 1.51;
  const boardY = it.kind === 'milestone' || it.kind === 'book' ? 1.7 : it.kind === 'podium' ? podiumH + 1.5 : it.kind === 'bench' ? 1.75 : it.kind === 'frame' || it.kind === 'eotm' ? 2.05 : 1.9;
  const h = it.image ? imgH : 1.52;
  return { podiumH, imgH, boardY, h };
}

/* ----------------------------------------------------- rise-in animation */

/** grows a group out of the ground during the intro, nearer things first */
function Rise({ x, z, children }: { x: number; z: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const delay = Math.min(1, Math.hypot(x, z) / 60) * 0.45;
  useFrame(() => {
    if (!ref.current) return;
    // the town builds itself under you as you drop, nearer things first
    const s = ease(clamp((game.intro - 0.02 - delay * 0.6) / 0.3));
    ref.current.scale.set(1, Math.max(0.0001, s), 1);
    ref.current.visible = s > 0.001;
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      {children}
    </group>
  );
}

/* ---------------------------------------------------------------- stands */

function ImagePanel({ url, w, h, matRef }: { url: string; w: number; h: number; matRef: React.RefObject<THREE.MeshBasicMaterial | null> }) {
  const tex = useTexture(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    <mesh position={[0, 0, 0.07]}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial ref={matRef} map={tex} toneMapped={false} />
    </mesh>
  );
}

/** a thin glowing tube around a rectangle */
function NeonFrame({ w, h, material }: { w: number; h: number; material: THREE.Material }) {
  const t = 0.05;
  return (
    <group position={[0, 0, 0.08]}>
      {[
        [0, h / 2 + t, w + 2 * t, t],
        [0, -h / 2 - t, w + 2 * t, t],
        [-w / 2 - t, 0, t, h + 2 * t],
        [w / 2 + t, 0, t, h + 2 * t],
      ].map(([x, y, bw, bh], i) => (
        <mesh key={i} position={[x, y, 0]} material={material}>
          <boxGeometry args={[bw, bh, t]} />
        </mesh>
      ))}
    </group>
  );
}

function Board({ it, font, w, h }: { it: Info; font: string; w: number; h: number }) {
  const card = useMemo(
    () => (it.image ? null : cardTexture(it.title, it.subtitle, font, STATIC.boardText, STATIC.board, NEON[it.district])),
    [it, font]
  );
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const tick = useRef<THREE.Group>(null);
  const neon = useGlowMaterial(NEON[it.district], 0.7);
  const tickMat = useGlowMaterial(NEON.hobby, 0.6);

  // screens brighten as you walk up to them (more so at night); a tick appears once you've opened one
  useFrame(() => {
    const d = Math.hypot(game.player.x - it.x, game.player.z - it.z);
    const near = clamp(1 - (d - 3) / 10);
    const targeted = game.nearby === it ? 0.25 : 0;
    if (mat.current) mat.current.color.setScalar(0.72 + env.day * 0.2 + (near + targeted) * (0.75 - env.day * 0.5));
    if (tick.current) tick.current.visible = game.visited.has(it.id);
  });

  return (
    <group>
      {it.kind === 'frame' || it.kind === 'eotm' ? (
        // a picture frame: dark wood moulding (gold for the employee of the month) round a white mount
        <>
          <mesh position={[0, 0, -0.02]}>
            <boxGeometry args={[w + 0.62, h + 0.62, 0.1]} />
            {it.kind === 'eotm' ? <meshStandardMaterial color="#d9a521" metalness={0.75} roughness={0.3} /> : <meshStandardMaterial color="#2b2119" roughness={0.55} />}
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[w + 0.42, h + 0.42, 0.06]} />
            <meshStandardMaterial color="#f7f6f2" roughness={0.9} userData={{ pixel: 'none' }} />
          </mesh>
        </>
      ) : (
        <>
          <mesh>
            <boxGeometry args={[w + 0.16, h + 0.16, 0.12]} />
            <meshStandardMaterial color={STATIC.frame} metalness={0.4} roughness={0.5} />
          </mesh>
          <NeonFrame w={w + 0.1} h={h + 0.1} material={neon} />
        </>
      )}
      {it.image ? (
        <Suspense
          fallback={
            <mesh position={[0, 0, 0.07]}>
              <planeGeometry args={[w, h]} />
              <meshBasicMaterial color={STATIC.board} />
            </mesh>
          }
        >
          <ImagePanel url={it.image} w={w} h={h} matRef={mat} />
        </Suspense>
      ) : (
        <mesh position={[0, 0, 0.07]}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial ref={mat} map={card} toneMapped={false} />
        </mesh>
      )}
      {/* visited tick, top-right corner */}
      <group ref={tick} position={[w / 2 - 0.05, h / 2 - 0.05, 0.14]} visible={false}>
        <mesh material={tickMat}>
          <circleGeometry args={[0.22, 24]} />
        </mesh>
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[0.3, 0.3]} />
          <meshBasicMaterial map={labelTexture('✓', font, '#0d0d0c', null, 160, 160)} transparent toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** a red plate with "EMPLOYEE OF THE MONTH" in yellow, and a gold star either side */
function EotmPlate({ font, y }: { font: string; y: number }) {
  const tex = useMemo(() => labelTexture(copy.maxdonald.eotm, font, '#ffd23f', '#c8161d', 1024, 128), [font]);
  const star = useGlowMaterial('#ffd23f', 0.8);
  return (
    <group position={[0, y, 0.08]}>
      <mesh>
        <planeGeometry args={[2.8, 0.35]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
      {[-1.62, 1.62].map((x) => (
        <mesh key={x} position={[x, 0, 0]} material={star}>
          <circleGeometry args={[0.16, 5]} />
        </mesh>
      ))}
    </group>
  );
}

function Label({ text, font, w = 3, y }: { text: string; font: string; w?: number; y: number }) {
  const tex = useMemo(() => labelTexture(text, font, STATIC.boardText, STATIC.board), [text, font]);
  return (
    <mesh position={[0, y, 0.07]}>
      <planeGeometry args={[w, w * (160 / 1024)]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function Stand({ it, font }: { it: Info; font: string }) {
  const { podiumH, imgH, boardY, h } = standLayout(it);
  const neon = useGlowMaterial(NEON[it.district], 0.8);
  const edge = useGlowMaterial('#ffffff', 0.6);
  return (
    <Rise x={it.x} z={it.z}>
      <group rotation-y={it.rot}>
        {/* base / legs */}
        {it.kind === 'eotm' ? (
          // the "employee of the month" plate over the frame
          <EotmPlate font={font} y={boardY + h / 2 + 0.62} />
        ) : it.kind === 'frame' ? (
          // hung on the wall: a little picture light above, no legs
          <group position={[0, boardY + h / 2 + 0.5, 0.16]}>
            <mesh material={edge}>
              <boxGeometry args={[1.4, 0.05, 0.08]} />
            </mesh>
            <mesh position={[0, 0.07, -0.12]}>
              <boxGeometry args={[0.06, 0.06, 0.28]} />
              <meshStandardMaterial color="#2a2b31" metalness={0.6} roughness={0.4} />
            </mesh>
          </group>
        ) : it.kind === 'podium' ? (
          <group>
            <mesh position={[0, podiumH / 2, 0]}>
              <boxGeometry args={[3.2, podiumH, 1.6]} />
              <meshStandardMaterial color={STATIC.frame} metalness={0.3} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.06, 0.81]} material={neon}>
              <boxGeometry args={[3.2, 0.05, 0.03]} />
            </mesh>
          </group>
        ) : it.kind === 'bench' ? (
          // a white display island like a game-store counter, with a light line round the top
          <group>
            <mesh position={[0, 0.5, 0.45]}>
              <boxGeometry args={[3.0, 1.0, 1.3]} />
              <meshStandardMaterial color="#f5f5f7" roughness={0.25} />
            </mesh>
            <mesh position={[0, 1.01, 1.1]} material={edge}>
              <boxGeometry args={[3.0, 0.03, 0.03]} />
            </mesh>
            <mesh position={[0, 0.05, 1.11]} material={neon}>
              <boxGeometry args={[3.0, 0.04, 0.03]} />
            </mesh>
          </group>
        ) : (
          [-1, 1].map((s) => (
            <mesh key={s} position={[s * 1.15, boardY / 2, -0.05]}>
              <boxGeometry args={[0.12, boardY, 0.12]} />
              {it.kind === 'book' ? (
                <meshStandardMaterial color="#6b4026" roughness={0.6} />
              ) : (
                <meshStandardMaterial color={STATIC.frame} metalness={0.5} roughness={0.4} />
              )}
            </mesh>
          ))
        )}
        <group position={[0, boardY + (it.kind === 'bench' ? 0.2 : 0), 0]}>
          <Board it={it} font={font} w={2.6} h={h} />
          {it.image && (it.kind === 'frame' ? <Label text={it.title} font={font} w={2.2} y={-imgH / 2 - 0.62} /> : <Label text={it.title} font={font} y={imgH / 2 + 0.38} />)}
        </group>
      </group>
    </Rise>
  );
}

/* ---------------------------------------------------------------- street-name signs */

const STREETS = copy.streets as Record<string, { name: string; malay: string; jawi: string; hint: string }>;

/**
 * Malaysian street-name signs at the plaza: a green board with a white border, the name in white capitals,
 * the Jawi spelling under it, and where the street leads. Two boards back to back on a grey pole.
 */
function StreetSign({ s, font }: { s: (typeof SIGNPOSTS)[number]; font: string }) {
  const st = STREETS[s.id];
  const tex = useMemo(() => streetSignTexture(st.name, st.malay, st.jawi, st.hint, font), [st, font]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), [tex]);
  // reflective sign sheeting: not lit, but it catches light, so a touch brighter than the street at night
  useEffect(() => bindGlow(material, '#ffffff', 0.32), [material]);
  const w = 2.3;
  const h = (w * tex.image.height) / tex.image.width;
  return (
    <Rise x={s.x} z={s.z}>
      {/* the pole stops under the board, it doesn't run up across it */}
      <mesh position={[0, (3.05 - h / 2 + 0.02) / 2, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 3.05 - h / 2 + 0.02, 10]} />
        <meshStandardMaterial color="#9aa0a8" metalness={0.6} roughness={0.35} />
      </mesh>
      <group position={[0, 3.05, 0]} rotation-y={s.rot + Math.PI}>
        <mesh>
          <boxGeometry args={[w, h, 0.03]} />
          <meshStandardMaterial color="#d9dce0" metalness={0.5} />
        </mesh>
        {[0, Math.PI].map((r) => (
          <mesh key={r} rotation-y={r} position={[0, 0, r ? -0.02 : 0.02]} material={material}>
            <planeGeometry args={[w, h]} />
          </mesh>
        ))}
      </group>
    </Rise>
  );
}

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

const COLLIDERS = [
  ...ITEMS.map((it) => ({ x: it.x, z: it.z, r: 1.5 })),
  ...SIGNPOSTS.map((s) => ({ x: s.x, z: s.z, r: 0.3 })),
  ...POSTS,
  ...LIBRARY_COLLIDERS,
  ...MAXD_COLLIDERS,
];

/** which district a point is in (the plaza if none) */
function districtAt(x: number, z: number): DistrictId {
  for (const d of DISTRICTS) if (d.id !== 'plaza' && insideSite(d.id as Site, x, z)) return d.id;
  return 'plaza';
}

const v = new THREE.Vector3();

/** first person: the player has no body, just a position the camera rides at eye height */
function Player({ onNearby }: { onNearby: (it: Info | null) => void }) {
  const phase = useRef(0);
  const lastStep = useRef(0);
  const lastNearby = useRef<Info | null>(null);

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
      // push out of stands, signs, props and the monument
      for (const c of COLLIDERS) {
        const dx = pl.x - c.x;
        const dz = pl.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + 0.45;
        if (d < min && d > 0.0001) {
          const nx = c.x + (dx / d) * min;
          const nz = c.z + (dz / d) * min;
          if (!blocked(nx, nz)) {
            pl.x = nx;
            pl.z = nz;
          }
        }
      }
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

    // the ground under your feet: up a kerb onto the pavement, down a ramp at the crossings
    const g = groundAt(pl.x, pl.z);
    pl.ground += (g - pl.ground) * Math.min(1, dt * 18);

    pl.heading = game.cam.yaw + Math.PI;
    game.bob = phase.current;

    // the stand you're looking at: in reach, in front of it, and close to the middle of the view
    let best: Info | null = null;
    if (free) {
      const { yaw, pitch } = game.cam;
      const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      let bestScore = Infinity;
      for (const it of ITEMS) {
        const { boardY, h } = standLayout(it);
        v.set(it.x - pl.x, boardY + (it.kind === 'bench' ? 0.2 : 0) - EYE - pl.y - pl.ground, it.z - pl.z);
        const dist = v.length();
        if (dist > REACH) continue;
        // must be on the screen's side of the stand
        if ((pl.x - it.x) * Math.sin(it.rot) + (pl.z - it.z) * Math.cos(it.rot) < 0.4) continue;
        const ang = v.normalize().angleTo(dir);
        // a bigger target when you're close to it; boards are 2.6 m wide
        const allowed = Math.max(AIM, Math.atan2(1.2 + h * 0.2, dist));
        if (ang > allowed) continue;
        const score = ang + dist * 0.02;
        if (score < bestScore) {
          bestScore = score;
          best = it;
        }
      }
    }
    if (best !== lastNearby.current) {
      lastNearby.current = best;
      game.nearby = best;
      onNearby(best);
    }
  });

  return null;
}

/* ---------------------------------------------------------------- camera */

// the "page lying flat" view the AI site hands over: high over the junction, then the dive to the gallery door
const START = new THREE.Vector3(LANDING.x - 22, 50, LANDING.z - 40);
const START_LOOK = new THREE.Vector3(LANDING.x, 0, LANDING.z + 6);
const EYE = 1.65;
/** the intro: drop for the first part, land and crouch, then stand up */
const INTRO_S = 3.6;
const LAND_AT = 0.42;
const STAND_AT = 0.8;
const CROUCH = 0.72;

function CameraRig() {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3());
  const pos = useRef(new THREE.Vector3());
  const lookTarget = useRef(new THREE.Vector3());
  const fPos = useRef(new THREE.Vector3());
  const fLook = useRef(new THREE.Vector3());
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
      const far = zoom.current;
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

    // flying up to a stand and back
    const f = game.focus;
    if (f) {
      f.k = clamp(f.k + (f.dir * dt) / 0.75);
      const { it } = f;
      const { boardY, h } = standLayout(it);
      const cy = boardY + (it.kind === 'bench' ? 0.2 : 0);
      // stop square in front of the board, close enough that it nearly fills the view (the details panel
      // then glitches in over the top of it)
      const pc = camera as THREE.PerspectiveCamera;
      const tanV = Math.tan(THREE.MathUtils.degToRad(pc.fov / 2));
      const bw = 2.6 + 0.35;
      const bh = h + 0.3;
      const d = Math.max(bw / (2 * tanV * pc.aspect), bh / (2 * tanV), 1.15);
      const sx = Math.sin(it.rot);
      const sz = Math.cos(it.rot);
      fLook.current.set(it.x, cy, it.z);
      fPos.current.set(it.x + sx * d, cy, it.z + sz * d);
      const k = ease(f.k);
      pos.current.lerp(fPos.current, k);
      lookTarget.current.lerp(fLook.current, k);
      if (f.dir === 1 && f.k >= 1 && game.onFocusArrived) {
        const cb = game.onFocusArrived;
        game.onFocusArrived = null;
        cb(it);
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
  });
  return null;
}

/* ----------------------------------------------------------------- scene */

/** a building drawn in its own coordinates, set on its corner */
function Placed({ f, children }: { f: Frame; children: React.ReactNode }) {
  return (
    <group position={[f.ox, 0, f.oz]} rotation-y={f.rot}>
      {children}
    </group>
  );
}

export default function Scene({ font, low, onNearby }: { font: string; low: boolean; onNearby: (it: Info | null) => void }) {
  return (
    <>
      <SkyAndLights low={low} />
      <City font={font} low={low} />
      <Landmarks font={font} />
      <Corners font={font} />
      <Placed f={FRAMES.hobby}>
        <HobbyStore font={font} />
      </Placed>
      <Placed f={FRAMES.library}>
        <Library font={font} />
      </Placed>
      <Placed f={FRAMES.works}>
        <Gallery font={font} />
      </Placed>
      <Placed f={FRAMES.journey}>
        <MaxDonald font={font} />
      </Placed>
      <Placed f={FRAMES.awards}>
        <HallOfFame font={font} />
      </Placed>
      {SIGNPOSTS.map((s) => (
        <StreetSign key={s.id} s={s} font={font} />
      ))}
      {ITEMS.map((it) => (
        <Stand key={it.id} it={it} font={font} />
      ))}
      <Confetti />
      <HeroLanding />
      <Avatar />
      <TravelParticles />
      <Pointer />
      <PixelTown />
      <Player onNearby={onNearby} />
      <CameraRig />
      <Effects low={low} />
    </>
  );
}
