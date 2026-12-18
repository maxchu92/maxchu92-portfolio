'use client';

/*
 * Cyber street furniture:
 * - holo signs: a projector on the pavement and a flickering, see-through sign floating over it;
 * - digital signboards: standing screens with a lit face on both sides;
 * - benches with a neon strip under the seat;
 * - at the edge of the map, where the city ends: a neon-topped fence, and striped barricades with blinking lights
 *   and an "access denied" holo across every road that leaves the square.
 *
 * Benches, signs and projectors are instanced and only drawn near the player (like the rest of the clutter); the
 * fence and barricades are one merged mesh each. Sign artwork is one canvas atlas, drawn once.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from '../../env';
import type { GameMap } from '../types';
import { EDGE_INSET } from './map-data';
import { box, newMesh, toGeometry, type Inst } from './town';
import { NearMany } from './street-props';
import { groundShade } from './textures';

/* ------------------------------------------------------------- sign artwork */

/** four sign designs in a 2 x 2 atlas, neon on black (black is see-through on the additive holos) */
const SIGNS = 4;
let atlas: THREE.CanvasTexture | null = null;
function signAtlas() {
  if (atlas) return atlas;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S * 2, S * 2);
  const designs: { col: string; big: string; small: string; icon: (x: number, y: number) => void }[] = [
    {
      col: '#ff4fb0',
      big: 'ラーメン',
      small: 'OPEN · 24H',
      icon: (x, y) => {
        // a bowl with steam
        g.beginPath();
        g.arc(x, y, 34, 0, Math.PI);
        g.closePath();
        g.stroke();
        for (const dx of [-14, 0, 14]) {
          g.beginPath();
          g.moveTo(x + dx, y - 8);
          g.bezierCurveTo(x + dx - 8, y - 22, x + dx + 8, y - 30, x + dx, y - 44);
          g.stroke();
        }
      },
    },
    {
      col: '#2ef2ff',
      big: 'ホテル',
      small: 'VACANCY ▸ 3F',
      icon: (x, y) => {
        g.strokeRect(x - 30, y - 40, 60, 60);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) g.strokeRect(x - 22 + i * 17, y - 32 + j * 17, 10, 10);
      },
    },
    {
      col: '#ffb030',
      big: '立入禁止',
      small: 'ACCESS DENIED',
      icon: (x, y) => {
        g.beginPath();
        g.moveTo(x, y - 46);
        g.lineTo(x + 40, y + 22);
        g.lineTo(x - 40, y + 22);
        g.closePath();
        g.stroke();
        g.font = 'bold 44px sans-serif';
        g.fillText('!', x, y + 14);
      },
    },
    {
      col: '#46ff9a',
      big: 'エキ',
      small: '▸▸▸ STATION',
      icon: (x, y) => {
        g.beginPath();
        for (const dx of [-30, -6, 18]) {
          g.moveTo(x + dx, y - 30);
          g.lineTo(x + dx + 20, y - 6);
          g.lineTo(x + dx, y + 18);
        }
        g.stroke();
      },
    },
  ];
  designs.forEach((d, i) => {
    const ox = (i % 2) * S;
    const oy = Math.floor(i / 2) * S;
    g.save();
    g.translate(ox, oy);
    g.strokeStyle = d.col;
    g.fillStyle = d.col;
    g.shadowColor = d.col;
    g.shadowBlur = 14;
    g.lineWidth = 5;
    // frame with cut corners
    g.beginPath();
    g.moveTo(26, 10);
    g.lineTo(S - 10, 10);
    g.lineTo(S - 10, S - 26);
    g.lineTo(S - 26, S - 10);
    g.lineTo(10, S - 10);
    g.lineTo(10, 26);
    g.closePath();
    g.stroke();
    g.lineWidth = 4;
    d.icon(S / 2, 78);
    g.textAlign = 'center';
    g.font = 'bold 46px sans-serif';
    g.fillText(d.big, S / 2, 172);
    g.font = 'bold 20px monospace';
    g.fillText(d.small, S / 2, 214);
    g.restore();
  });
  // scan lines over everything
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < S * 2; y += 4) g.fillRect(0, y, S * 2, 2);
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** a unit plane (facing +z) showing one atlas cell */
function signPlane(k: number) {
  const g = new THREE.PlaneGeometry(1, 1);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const u0 = (k % 2) * 0.5;
  const v0 = 0.5 - Math.floor(k / 2) * 0.5;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
  return g;
}

/* ------------------------------------------------------------- placement */

type Placed = {
  benches: Inst[];
  benchNeon: Inst[];
  projectors: Inst[];
  holos: Inst[][];
  kiosks: Inst[];
  screens: Inst[][];
  fence: THREE.BufferGeometry;
  fenceNeon: THREE.BufferGeometry;
  barricades: THREE.BufferGeometry;
  blinkers: THREE.BufferGeometry;
};

function place(map: GameMap, lamps: Inst[]): Placed {
  const { onRoad, hitsBuilding } = map.collision;
  const free = (x: number, z: number, r: number) => !onRoad(x, z) && !hitsBuilding(x, z, r);
  const benches: Inst[] = [];
  const benchNeon: Inst[] = [];
  const projectors: Inst[] = [];
  const holos: Inst[][] = Array.from({ length: SIGNS }, () => []);
  const kiosks: Inst[] = [];
  const screens: Inst[][] = Array.from({ length: SIGNS }, () => []);

  lamps.forEach((l, i) => {
    // toward the road, and along it
    const rx = Math.cos(l.yaw);
    const rz = -Math.sin(l.yaw);
    const ax = Math.sin(l.yaw);
    const az = Math.cos(l.yaw);
    const face = l.yaw + Math.PI / 2; // a +z-facing thing turned to face the road
    const slot = i % 5;
    if (slot === 1 && !map.data.benches) {
      const x = l.x + ax * 3 - rx * 0.2;
      const z = l.z + az * 3 - rz * 0.2;
      if (free(x, z, 1.1)) {
        benches.push({ x, y: 0.15, z, sx: 1, sy: 1, sz: 1, yaw: face, col: ['#3a4256', '#4a3a56', '#2f4a52'][i % 3] });
        benchNeon.push({ x: x + rx * 0.27, y: 0.47, z: z + rz * 0.27, sx: 1.7, sy: 0.04, sz: 0.04, yaw: face, col: i % 2 ? '#22f0ff' : '#ff44aa' });
      }
    } else if (slot === 3) {
      const x = l.x - ax * 4.5 - rx * 0.6;
      const z = l.z - az * 4.5 - rz * 0.6;
      if (free(x, z, 1)) {
        const k = (i >> 2) % SIGNS === 2 ? 0 : (i >> 2) % SIGNS; // the warning sign is kept for the roadblocks
        projectors.push({ x, y: 0.15, z, sx: 1, sy: 1, sz: 1, yaw: 0, col: '#2a3040' });
        holos[k].push({ x, y: 2.55, z, sx: 2.2, sy: 2.2, sz: 1, yaw: face });
      }
    } else if (slot === 0 && i % 2 === 0) {
      const x = l.x - ax * 2.5 - rx * 1.4;
      const z = l.z - az * 2.5 - rz * 1.4;
      if (free(x, z, 1)) {
        const k = [1, 3, 0][(i >> 1) % 3];
        // standing sideways to the road, so it reads walking along the pavement; a screen each side
        kiosks.push({ x, y: 0.15 + 1.2, z, sx: 1.25, sy: 2.4, sz: 0.28, yaw: l.yaw, col: '#1c2130' });
        for (const s of [1, -1]) screens[k].push({ x: x + ax * 0.145 * s, y: 1.65, z: z + az * 0.145 * s, sx: 1.05, sy: 1.05, sz: 1, yaw: s > 0 ? l.yaw : l.yaw + Math.PI });
      }
    }
  });

  // benches where OpenStreetMap puts the bus stops, and along the mapped sidewalks
  for (const [x, z, yaw] of map.data.benches ?? []) {
    benches.push({ x, y: 0.15, z, sx: 1, sy: 1, sz: 1, yaw, col: ['#3a4256', '#4a3a56', '#2f4a52'][benches.length % 3] });
    benchNeon.push({ x: x + Math.sin(yaw) * 0.27, y: 0.47, z: z + Math.cos(yaw) * 0.27, sx: 1.7, sy: 0.04, sz: 0.04, yaw, col: benches.length % 2 ? '#22f0ff' : '#ff44aa' });
  }

  // the edge of the map: walk round the square just inside it; roads get a roadblock, open ground a fence
  const H = map.data.meta.half;
  const inset = EDGE_INSET;
  const fence = newMesh();
  const fenceNeon = newMesh();
  const bar = newMesh();
  const blink = newMesh();
  const STEP = 1.5;
  const sides: { at: (t: number) => [number, number]; yaw: number; inX: number; inZ: number }[] = [
    { at: (t) => [t, -H + inset], yaw: 0, inX: 0, inZ: 1 },
    { at: (t) => [t, H - inset], yaw: 0, inX: 0, inZ: -1 },
    { at: (t) => [-H + inset, t], yaw: Math.PI / 2, inX: 1, inZ: 0 },
    { at: (t) => [H - inset, t], yaw: Math.PI / 2, inX: -1, inZ: 0 },
  ];
  for (const side of sides) {
    let run: [number, number][] = [];
    const roadblock = () => {
      if (run.length < 2) return void (run = []);
      const [x0, z0] = run[0];
      const [x1, z1] = run[run.length - 1];
      const len = Math.hypot(x1 - x0, z1 - z0) + STEP;
      const n = Math.max(1, Math.round(len / 2.1));
      const ux = (x1 - x0) / Math.max(0.01, len - STEP);
      const uz = (z1 - z0) / Math.max(0.01, len - STEP);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * (len / n) - STEP / 2;
        const x = x0 + ux * t;
        const z = z0 + uz * t;
        // a jersey barrier: a grey foot, a striped top, black and amber
        box(bar, x, 0.25, z, 1.9, 0.5, 0.7, side.yaw, '#5a5f6a');
        for (let s = 0; s < 4; s++) {
          const o = -0.71 + s * 0.475;
          box(bar, x + Math.cos(side.yaw) * o, 0.75, z - Math.sin(side.yaw) * o, 0.475, 0.5, 0.45, side.yaw, s % 2 ? '#15171d' : '#f2b21c');
        }
        if (k % 2 === 0) box(blink, x, 1.1, z, 0.22, 0.18, 0.22, side.yaw, '#ffb030');
      }
      // an "access denied" holo hanging over the middle of the road, facing into the city
      const [cx, cz] = run[Math.floor(run.length / 2)];
      const face = Math.atan2(side.inX, side.inZ);
      holos[2].push({ x: cx + side.inX * 0.2, y: 3.4, z: cz + side.inZ * 0.2, sx: 3.6, sy: 3.6, sz: 1, yaw: face });
      run = [];
    };
    let last: [number, number] | null = null;
    let post = 0;
    for (let t = -H + inset; t <= H - inset; t += STEP) {
      const [x, z] = side.at(t);
      if (onRoad(x, z)) {
        run.push([x, z]);
        last = null;
        continue;
      }
      roadblock();
      if (hitsBuilding(x, z, 0.6)) {
        last = null;
        continue;
      }
      if (last) {
        // rails and a neon line along the top, from the last post-point to here
        const mx = (last[0] + x) / 2;
        const mz = (last[1] + z) / 2;
        box(fence, mx, 0.55, mz, STEP, 0.07, 0.07, side.yaw, '#3a4252');
        box(fence, mx, 1.2, mz, STEP, 0.07, 0.07, side.yaw, '#3a4252');
        box(fenceNeon, mx, 1.62, mz, STEP, 0.05, 0.05, side.yaw, post % 9 < 7 ? '#22f0ff' : '#ff44aa');
      }
      if (post++ % 2 === 0) box(fence, x, 0.85, z, 0.12, 1.7, 0.12, side.yaw, '#262c38');
      last = [x, z];
    }
    roadblock();
  }

  return {
    benches,
    benchNeon,
    projectors,
    holos,
    kiosks,
    screens,
    fence: toGeometry(fence),
    fenceNeon: toGeometry(fenceNeon),
    barricades: toGeometry(bar),
    blinkers: toGeometry(blink),
  };
}

/* ------------------------------------------------------------- shapes */

let shapes: { bench: THREE.BufferGeometry; projector: THREE.BufferGeometry; signs: THREE.BufferGeometry[] } | null = null;
function getShapes() {
  if (shapes) return shapes;
  const part = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  // a bench facing +z: seat, a backrest leaning back a little, two solid end legs
  const back = new THREE.BoxGeometry(1.8, 0.42, 0.06);
  back.rotateX(-0.18);
  const bench = mergeGeometries([
    part(new THREE.BoxGeometry(1.8, 0.08, 0.52), 0, 0.42, 0),
    part(back, 0, 0.75, -0.26),
    part(new THREE.BoxGeometry(0.1, 0.42, 0.48), -0.78, 0.21, 0),
    part(new THREE.BoxGeometry(0.1, 0.42, 0.48), 0.78, 0.21, 0),
  ])!;
  // a holo projector: a squat drum with a lens on top
  const projector = mergeGeometries([part(new THREE.CylinderGeometry(0.32, 0.38, 0.3, 8), 0, 0.15, 0), part(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 8), 0, 0.36, 0)])!;
  shapes = { bench, projector, signs: Array.from({ length: SIGNS }, (_, k) => signPlane(k)) };
  return shapes;
}

/* ------------------------------------------------------------- component */

export function CyberProps({ map, lamps, low }: { map: GameMap; lamps: Inst[]; low: boolean }) {
  const P = useMemo(() => place(map, lamps), [map, lamps]);
  const S = getShapes();
  const radius = low ? 45 : 70;
  const mats = useMemo(() => {
    const tex = signAtlas();
    return {
      body: groundShade(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), 0.55, 1.4),
      merged: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      neon: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
      neonV: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      blink: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      holo: new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      screen: new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
    };
  }, []);
  useEffect(
    () =>
      onEnv(() => {
        const g = env.num.glow / 2.6;
        mats.neon.color.setScalar(0.8 + g * 1.8);
        mats.neonV.color.setScalar(0.8 + g * 1.8);
        mats.screen.color.setScalar(0.9 + g * 1.3);
      }),
    [mats],
  );
  // holos flicker now and then; barricade lights blink
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const glitch = Math.sin(t * 37) > 0.97 || Math.sin(t * 3.1) > 0.995 ? 0.35 : 1;
    mats.holo.color.setScalar((1.1 + (env.num.glow / 2.6) * 1.2) * glitch * (0.92 + 0.08 * Math.sin(t * 9)));
    mats.blink.color.setScalar(Math.sin(t * 4) > 0 ? 2.6 : 0.15);
  });
  useEffect(
    () => () => {
      for (const g of [P.fence, P.fenceNeon, P.barricades, P.blinkers]) g.dispose();
    },
    [P],
  );
  return (
    <>
      <mesh name="Edge fence" geometry={P.fence} material={mats.merged} />
      <mesh name="Edge fence neon" geometry={P.fenceNeon} material={mats.neonV} />
      <mesh name="Roadblock barricade" geometry={P.barricades} material={mats.merged} />
      <mesh name="Barricade warning light" geometry={P.blinkers} material={mats.blink} />
      <NearMany list={P.benches} radius={radius} name="Bench">
        <primitive object={S.bench} attach="geometry" />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      <NearMany list={P.benchNeon} radius={radius} name="Bench neon">
        <boxGeometry />
        <primitive object={mats.neon} attach="material" />
      </NearMany>
      <NearMany list={P.projectors} radius={radius} name="Holo projector">
        <primitive object={S.projector} attach="geometry" />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      <NearMany list={P.kiosks} radius={radius} name="Digital signboard">
        <boxGeometry />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      {P.holos.map((list, k) => (
        <NearMany key={`h${k}`} list={list} radius={radius + 40} name="Holo sign">
          <primitive object={S.signs[k]} attach="geometry" />
          <primitive object={mats.holo} attach="material" />
        </NearMany>
      ))}
      {P.screens.map((list, k) => (
        <NearMany key={`s${k}`} list={list} radius={radius} name="Digital signboard screen">
          <primitive object={S.signs[k]} attach="geometry" />
          <primitive object={mats.screen} attach="material" />
        </NearMany>
      ))}
    </>
  );
}
