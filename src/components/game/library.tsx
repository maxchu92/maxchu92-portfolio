'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import copy from '@/data/game-page.json';
import { game } from './state';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { LIBRARY_AT, LIBRARY_BASE } from './layout';
import LibraryTower from './library-tower';
import { Boxes } from './city';
import type { Box } from './city-data';
import { neonTexture } from './textures';

/*
 * The education stop on the Journey road: a cozy two-storey library. Warm wood floor and panelling, a
 * gallery with a railing round three sides, shelves floor to ceiling, big windows onto the city at the
 * back of the gallery, a fireplace, a rug with a sofa and armchairs, reading lamps and hanging lights.
 * Warm amber strips under the gallery edge, like the references.
 */

// laid out in its own coordinates; the whole model is moved into place by LIBRARY_AT
const L = LIBRARY_BASE;
const W = L.x1 - L.x0;
const D = L.z1 - L.z0;
const CX = (L.x0 + L.x1) / 2;
const CZ = (L.z0 + L.z1) / 2;
const DOOR_Z = (L.doorZ0 + L.doorZ1) / 2;
const GAL = 2.8; // gallery depth

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- textures */

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

const planks = () =>
  canvasTex(
    256,
    256,
    (ctx) => {
      const r = rand(7);
      for (let i = 0; i < 8; i++) {
        const shade = 0.8 + r() * 0.35;
        ctx.fillStyle = `rgb(${Math.round(150 * shade)}, ${Math.round(92 * shade)}, ${Math.round(52 * shade)})`;
        ctx.fillRect(0, i * 32, 256, 32);
        ctx.fillStyle = 'rgba(40,20,8,0.55)';
        ctx.fillRect(0, i * 32, 256, 2);
        const off = r() * 256;
        ctx.fillRect(off, i * 32, 2, 32);
        ctx.strokeStyle = 'rgba(60,30,10,0.18)';
        for (let g = 0; g < 4; g++) {
          ctx.beginPath();
          const y = i * 32 + 6 + g * 6 + r() * 3;
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(80, y + r() * 4 - 2, 170, y + r() * 4 - 2, 256, y);
          ctx.stroke();
        }
      }
    },
    [W / 3, D / 3]
  );

const rugTex = () =>
  canvasTex(512, 384, (ctx) => {
    ctx.fillStyle = '#7a2a22';
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = '#e8c98a';
    ctx.lineWidth = 10;
    ctx.strokeRect(22, 22, 468, 340);
    ctx.strokeStyle = '#2f3f5e';
    ctx.lineWidth = 16;
    ctx.strokeRect(46, 46, 420, 292);
    ctx.fillStyle = '#e8c98a';
    ctx.save();
    ctx.translate(256, 192);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(46, 0, 34, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2f3f5e';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(232,201,138,0.5)';
    for (let x = 70; x < 450; x += 28) {
      ctx.fillRect(x, 70, 8, 8);
      ctx.fillRect(x, 306, 8, 8);
    }
  });

/** night city through the gallery windows */
const cityWindow = () =>
  canvasTex(512, 256, (ctx) => {
    const r = rand(99);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#1a1d48');
    g.addColorStop(1, '#5a2f6e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 26; i++) {
      const w = 18 + r() * 40;
      const h = 60 + r() * 180;
      const x = r() * 512;
      ctx.fillStyle = `rgb(${12 + r() * 20}, ${14 + r() * 20}, ${34 + r() * 30})`;
      ctx.fillRect(x, 256 - h, w, h);
      for (let y = 256 - h + 6; y < 250; y += 8) {
        for (let xx = x + 3; xx < x + w - 3; xx += 6) {
          if (r() < 0.35) {
            ctx.fillStyle = r() < 0.7 ? '#ffd9a0' : r() < 0.5 ? '#ff5fd1' : '#7fe3ff';
            ctx.fillRect(xx, y, 3, 3);
          }
        }
      }
    }
  });

const paintingTex = () =>
  canvasTex(256, 192, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 192);
    g.addColorStop(0, '#f2a65a');
    g.addColorStop(0.6, '#c2553a');
    g.addColorStop(1, '#3b2340');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.arc(170, 80, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1a2e';
    ctx.beginPath();
    ctx.moveTo(0, 150);
    ctx.lineTo(60, 105);
    ctx.lineTo(110, 135);
    ctx.lineTo(180, 95);
    ctx.lineTo(256, 140);
    ctx.lineTo(256, 192);
    ctx.lineTo(0, 192);
    ctx.fill();
  });

/* ---------------------------------------------------------------- bookshelves */

const BOOK_COLORS = ['#7a1f1f', '#9b2c2c', '#1f4a3a', '#2c5f4a', '#1e2f5a', '#34477a', '#b8862f', '#d4a84a', '#e8dcc0', '#5a3a28', '#3a2a4a', '#8a5a2a', '#c9b48a', '#2a2a2a'];

/** wooden shelving with rows of books, along a wall, at a given floor height */
function useShelves() {
  return useMemo(() => {
    const r = rand(2024);
    const cases: Box[] = [];
    const boards: Box[] = [];
    const books: (Box & { c: number })[] = [];
    const run = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, y0: number, height: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const rot = Math.atan2(nx, nz);
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      const depth = 0.42;
      // back panel
      cases.push({ x: (x0 + x1) / 2 - nx * 0.18, y: y0 + height / 2, z: (z0 + z1) / 2 - nz * 0.18, rot, sx: len, sy: height, sz: 0.06 });
      // uprights every 1.1 m
      const bays = Math.max(1, Math.round(len / 1.1));
      for (let b = 0; b <= bays; b++) {
        const a = (b / bays) * len;
        cases.push({ x: x0 + tx * a, y: y0 + height / 2, z: z0 + tz * a, rot, sx: 0.06, sy: height, sz: depth });
      }
      const rows = Math.floor(height / 0.42);
      for (let row = 0; row <= rows; row++) {
        const y = y0 + 0.06 + row * ((height - 0.12) / rows);
        boards.push({ x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, rot, sx: len, sy: 0.04, sz: depth });
        if (row === rows) continue;
        // books lean and vary; the odd gap
        for (let a = 0.06; a < len - 0.06; ) {
          if (r() < 0.04) {
            a += 0.12 + r() * 0.2;
            continue;
          }
          const w = 0.035 + r() * 0.045;
          const h = 0.24 + r() * 0.12;
          books.push({ x: x0 + tx * (a + w / 2), y: y + 0.02 + h / 2, z: z0 + tz * (a + w / 2), rot, sx: w * 0.92, sy: h, sz: 0.22 + r() * 0.08, c: Math.floor(r() * 1000) });
          a += w;
        }
      }
    };
    const inset = 0.5;
    // ground floor: north and south walls, and the back wall either side of the fireplace
    run(L.x0 + 1.2, L.z0 + inset, L.x1 - 0.6, L.z0 + inset, 0, 1, 0, 3.3);
    run(L.x0 + 1.2, L.z1 - inset, L.x1 - 0.6, L.z1 - inset, 0, -1, 0, 3.3);
    run(L.x1 - inset, L.z0 + 0.6, L.x1 - inset, DOOR_Z - 1.6, -1, 0, 0, 3.3);
    run(L.x1 - inset, DOOR_Z + 1.6, L.x1 - inset, L.z1 - 0.6, -1, 0, 0, 3.3);
    // front wall inside, either side of the door
    run(L.x0 + inset, L.z0 + 0.6, L.x0 + inset, L.doorZ0 - 0.4, 1, 0, 0, 2.6);
    run(L.x0 + inset, L.doorZ1 + 0.4, L.x0 + inset, L.z1 - 0.6, 1, 0, 0, 2.6);
    // gallery: north and south walls, floor to ceiling
    run(L.x0 + 0.6, L.z0 + inset, L.x1 - 0.6, L.z0 + inset, 0, 1, L.mez + 0.25, L.h - L.mez - 0.5);
    run(L.x0 + 0.6, L.z1 - inset, L.x1 - 0.6, L.z1 - inset, 0, -1, L.mez + 0.25, L.h - L.mez - 0.5);
    return { cases, boards, books };
  }, []);
}

function Shelves() {
  const { cases, boards, books } = useShelves();
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    books.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.rotation.set(0, b.rot, 0);
      o.scale.set(b.sx, b.sy, b.sz);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(BOOK_COLORS[b.c % BOOK_COLORS.length]));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [books]);
  return (
    <>
      <Boxes items={cases}>
        <meshStandardMaterial color="#4a2c1a" roughness={0.55} />
      </Boxes>
      <Boxes items={boards}>
        <meshStandardMaterial color="#6b4026" roughness={0.5} />
      </Boxes>
      <instancedMesh ref={ref} args={[undefined, undefined, books.length]}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
    </>
  );
}

/* ---------------------------------------------------------------- gallery */

function Gallery() {
  const amber = useGlowMaterial('#ffb35a', 1.1);
  // gallery floor: north, south, and across the back
  const slabs = useMemo<Box[]>(
    () => [
      { x: CX, y: L.mez, z: L.z0 + GAL / 2, rot: 0, sx: W, sy: 0.28, sz: GAL },
      { x: CX, y: L.mez, z: L.z1 - GAL / 2, rot: 0, sx: W, sy: 0.28, sz: GAL },
      { x: L.x1 - GAL / 2, y: L.mez, z: CZ, rot: 0, sx: GAL, sy: 0.28, sz: D - 2 * GAL },
    ],
    []
  );
  // inner edge of the gallery: amber strip underneath, railing on top
  const edges = useMemo(() => {
    const ex0 = L.x0 + 0.3;
    const ex1 = L.x1 - GAL;
    const zN = L.z0 + GAL;
    const zS = L.z1 - GAL;
    return [
      { ax: ex0, az: zN, bx: ex1, bz: zN },
      { ax: ex0, az: zS, bx: ex1, bz: zS },
      { ax: ex1, az: zN, bx: ex1, bz: zS },
    ];
  }, []);
  const { strips, rails, posts, balusters } = useMemo(() => {
    const strips: Box[] = [];
    const rails: Box[] = [];
    const posts: Box[] = [];
    const balusters: Box[] = [];
    for (const e of edges) {
      const len = Math.hypot(e.bx - e.ax, e.bz - e.az);
      const rot = Math.atan2(e.bx - e.ax, e.bz - e.az) + Math.PI / 2;
      const mx = (e.ax + e.bx) / 2;
      const mz = (e.az + e.bz) / 2;
      strips.push({ x: mx, y: L.mez - 0.16, z: mz, rot, sx: len, sy: 0.04, sz: 0.06 });
      rails.push({ x: mx, y: L.mez + 1.05, z: mz, rot, sx: len, sy: 0.08, sz: 0.12 });
      rails.push({ x: mx, y: L.mez + 0.2, z: mz, rot, sx: len, sy: 0.06, sz: 0.08 });
      for (let a = 0; a <= len + 0.01; a += 0.22) {
        const k = a / len;
        const x = e.ax + (e.bx - e.ax) * k;
        const z = e.az + (e.bz - e.az) * k;
        const post = Math.abs(a % 2.2) < 0.01;
        (post ? posts : balusters).push({ x, y: L.mez + 0.62, z, rot, sx: post ? 0.12 : 0.035, sy: post ? 1.0 : 0.84, sz: post ? 0.12 : 0.035 });
      }
    }
    return { strips, rails, posts, balusters };
  }, [edges]);
  // staircase up to the north gallery: treads rising to the east
  const steps = useMemo<Box[]>(() => {
    const out: Box[] = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = 17.4 + (i + 0.5) * (7.2 / n);
      const y = ((i + 1) / n) * L.mez;
      out.push({ x, y: y - 0.1, z: 23.8, rot: 0, sx: 7.2 / n + 0.02, sy: 0.12, sz: 1.3 });
      out.push({ x, y: y / 2, z: 24.42, rot: 0, sx: 7.2 / n + 0.02, sy: y, sz: 0.08 }); // stringer side panel
    }
    return out;
  }, []);
  const stairRail = useMemo<Box[]>(() => {
    const len = Math.hypot(7.2, L.mez);
    return [{ x: 21, y: L.mez / 2 + 1, z: 24.42, rot: 0, sx: len, sy: 0.07, sz: 0.08 }];
  }, []);
  const tilt = useMemo(() => (_: Box, o: THREE.Object3D) => (o.rotation.z = Math.atan2(L.mez, 7.2)), []);
  return (
    <>
      <Boxes items={slabs}>
        <meshStandardMaterial color="#5a3420" roughness={0.6} />
      </Boxes>
      <Boxes items={strips} material={amber} />
      <Boxes items={rails}>
        <meshStandardMaterial color="#7a4a2a" roughness={0.35} metalness={0.2} />
      </Boxes>
      <Boxes items={posts}>
        <meshStandardMaterial color="#5a3420" roughness={0.5} />
      </Boxes>
      <Boxes items={balusters}>
        <meshStandardMaterial color="#c9a26a" roughness={0.3} metalness={0.6} />
      </Boxes>
      <Boxes items={steps}>
        <meshStandardMaterial color="#6b4026" roughness={0.5} />
      </Boxes>
      <Boxes items={stairRail} transform={tilt}>
        <meshStandardMaterial color="#c9a26a" roughness={0.3} metalness={0.6} />
      </Boxes>
    </>
  );
}

/* ---------------------------------------------------------------- lounge */

function Fireplace() {
  const fire = useRef<THREE.MeshBasicMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const f = 0.85 + Math.sin(t * 7.3) * 0.08 + Math.sin(t * 13.1) * 0.06 + Math.sin(t * 2.1) * 0.05;
    fire.current?.color.setRGB(2.6 * f, 1.15 * f, 0.35 * f);
    if (light.current) light.current.intensity = 14 * f;
  });
  const painting = useMemo(paintingTex, []);
  const x = L.x1 - 0.55;
  return (
    <group position={[x, 0, DOOR_Z]}>
      {/* stone surround */}
      <mesh position={[0, 1.15, 0]}>
        <boxGeometry args={[0.7, 2.3, 2.6]} />
        <meshStandardMaterial color="#8a7a6a" roughness={0.9} />
      </mesh>
      <mesh position={[-0.36, 0.62, 0]}>
        <boxGeometry args={[0.04, 1.0, 1.4]} />
        <meshStandardMaterial color="#120a06" />
      </mesh>
      <mesh position={[-0.38, 0.55, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[1.2, 0.75]} />
        <meshBasicMaterial ref={fire} toneMapped={false} />
      </mesh>
      {/* logs */}
      {[-0.2, 0.2].map((z) => (
        <mesh key={z} position={[-0.3, 0.2, z]} rotation-x={Math.PI / 2} rotation-z={0.3}>
          <cylinderGeometry args={[0.07, 0.07, 0.8, 8]} />
          <meshStandardMaterial color="#3a2014" />
        </mesh>
      ))}
      {/* mantle and a painting above */}
      <mesh position={[-0.1, 2.35, 0]}>
        <boxGeometry args={[0.95, 0.12, 2.9]} />
        <meshStandardMaterial color="#4a2c1a" roughness={0.5} />
      </mesh>
      <mesh position={[0.05, 2.95, 0]}>
        <boxGeometry args={[0.06, 0.95, 1.3]} />
        <meshStandardMaterial color="#c9a26a" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0.01, 2.95, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[1.15, 0.8]} />
        <meshStandardMaterial map={painting} roughness={0.8} />
      </mesh>
      <pointLight ref={light} position={[-1.2, 0.7, 0]} color="#ff8a3a" intensity={14} distance={10} decay={1.6} />
    </group>
  );
}

function Lounge() {
  const rug = useMemo(rugTex, []);
  const shade = useGlowMaterial('#ffd08a', 0.75);
  const bulb = useGlowMaterial('#ffcf8a', 1.4);
  const lamps: [number, number][] = [
    [13, 23.4],
    [13.2, 32.8],
  ];
  const pendants: [number, number][] = [
    [15, 26],
    [15, 34],
    [21, 30],
  ];
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[18.2, 0.02, DOOR_Z]}>
        <planeGeometry args={[6.4, 4.8]} />
        <meshStandardMaterial map={rug} roughness={0.95} />
      </mesh>
      {/* sofa facing the fireplace */}
      <group position={[15.6, 0, DOOR_Z]}>
        <mesh position={[0, 0.25, 0]}>
          <boxGeometry args={[0.95, 0.5, 2.4]} />
          <meshStandardMaterial color="#8a4a2a" roughness={0.85} />
        </mesh>
        <mesh position={[-0.38, 0.65, 0]}>
          <boxGeometry args={[0.22, 0.8, 2.4]} />
          <meshStandardMaterial color="#7a3f22" roughness={0.85} />
        </mesh>
        {[-1.1, 1.1].map((z) => (
          <mesh key={z} position={[0, 0.48, z]}>
            <boxGeometry args={[0.95, 0.5, 0.22]} />
            <meshStandardMaterial color="#7a3f22" roughness={0.85} />
          </mesh>
        ))}
        {[-0.55, 0.55].map((z, i) => (
          <mesh key={z} position={[-0.15, 0.68, z]} rotation-z={0.25}>
            <boxGeometry args={[0.18, 0.42, 0.42]} />
            <meshStandardMaterial color={i ? '#e8c98a' : '#2f5f4a'} roughness={0.9} />
          </mesh>
        ))}
      </group>
      {/* armchairs angled toward the fire */}
      {[
        [20.6, 27.2, -0.7],
        [20.6, 32.8, -Math.PI + 0.7],
      ].map(([x, z, r], i) => (
        <group key={i} position={[x, 0, z]} rotation-y={r}>
          <mesh position={[0, 0.25, 0]}>
            <boxGeometry args={[0.9, 0.5, 0.85]} />
            <meshStandardMaterial color="#2f4a5e" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.7, -0.35]}>
            <boxGeometry args={[0.9, 0.9, 0.18]} />
            <meshStandardMaterial color="#284052" roughness={0.85} />
          </mesh>
        </group>
      ))}
      {/* round coffee table with a stack of books and a mug */}
      <mesh position={[18.6, 0.42, DOOR_Z]}>
        <cylinderGeometry args={[0.6, 0.6, 0.06, 24]} />
        <meshStandardMaterial color="#5a3420" roughness={0.4} />
      </mesh>
      <mesh position={[18.6, 0.2, DOOR_Z]}>
        <cylinderGeometry args={[0.08, 0.12, 0.4, 10]} />
        <meshStandardMaterial color="#3a2014" />
      </mesh>
      {['#7a1f1f', '#1e2f5a', '#b8862f'].map((c, i) => (
        <mesh key={c} position={[18.45, 0.48 + i * 0.05, DOOR_Z - 0.15]} rotation-y={i * 0.4}>
          <boxGeometry args={[0.32, 0.05, 0.24]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
      <mesh position={[18.85, 0.5, DOOR_Z + 0.2]}>
        <cylinderGeometry args={[0.05, 0.05, 0.1, 12]} />
        <meshStandardMaterial color="#f2efe8" />
      </mesh>
      {/* reading desk with a green banker's lamp */}
      <group position={[13, 0, 36.6]}>
        <mesh position={[0, 0.76, 0]}>
          <boxGeometry args={[1.6, 0.06, 0.8]} />
          <meshStandardMaterial color="#5a3420" roughness={0.4} />
        </mesh>
        {[-0.7, 0.7].map((x) => (
          <mesh key={x} position={[x, 0.38, 0]}>
            <boxGeometry args={[0.08, 0.76, 0.7]} />
            <meshStandardMaterial color="#4a2c1a" />
          </mesh>
        ))}
        <mesh position={[0.4, 0.98, -0.15]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.13, 0.13, 0.36, 12, 1, true, 0, Math.PI]} />
          <meshStandardMaterial color="#1f6b3a" side={THREE.DoubleSide} emissive="#1f6b3a" emissiveIntensity={0.4} />
        </mesh>
        <mesh position={[0.4, 0.94, -0.15]} material={bulb}>
          <boxGeometry args={[0.3, 0.02, 0.08]} />
        </mesh>
        <mesh position={[-0.2, 0.8, 0.05]} rotation-y={0.3}>
          <boxGeometry args={[0.5, 0.03, 0.36]} />
          <meshStandardMaterial color="#efe6d2" />
        </mesh>
      </group>
      {/* floor lamps */}
      {lamps.map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.8, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 1.6, 8]} />
            <meshStandardMaterial color="#c9a26a" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.7, 0]} material={shade}>
            <cylinderGeometry args={[0.16, 0.24, 0.3, 16, 1, true]} />
          </mesh>
        </group>
      ))}
      {/* a potted plant by the door */}
      <group position={[11.2, 0, L.doorZ1 + 1.1]}>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.22, 0.18, 0.5, 12]} />
          <meshStandardMaterial color="#b0603a" />
        </mesh>
        <mesh position={[0, 0.85, 0]}>
          <icosahedronGeometry args={[0.45, 0]} />
          <meshStandardMaterial color="#3f8a3a" flatShading />
        </mesh>
      </group>
      {/* hanging pendant lights from the ceiling */}
      {pendants.map(([x, z]) => (
        <group key={`p${x}${z}`} position={[x, 0, z]}>
          <mesh position={[0, (L.h + 5.4) / 2, 0]}>
            <cylinderGeometry args={[0.01, 0.01, L.h - 5.4, 4]} />
            <meshStandardMaterial color="#222" />
          </mesh>
          <mesh position={[0, 5.4, 0]}>
            <coneGeometry args={[0.35, 0.3, 16, 1, true]} />
            <meshStandardMaterial color="#2a3a2a" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 5.25, 0]} material={bulb}>
            <sphereGeometry args={[0.1, 10, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ---------------------------------------------------------------- shell */

function Shell({ font }: { font: string }) {
  const floor = useMemo(planks, []);
  const city = useMemo(cityWindow, []);
  const windowMat = useMemo(() => new THREE.MeshBasicMaterial({ map: city, toneMapped: false }), [city]);
  useEffect(() => onEnv(() => windowMat.color.setScalar(0.55 + (1 - env.day) * 0.45)), [windowMat]);
  const warm = useGlowMaterial('#ffc27a', 0.75);
  const sign = useMemo(() => neonTexture(copy.library.sign, '#ffb35a', false, font), [font]);
  const signMat = useMemo(() => new THREE.MeshBasicMaterial({ map: sign, toneMapped: false, transparent: true }), [sign]);
  useEffect(() => onEnv(() => signMat.color.setScalar(env.num.glow * 0.85)), [signMat]);
  const sub = useMemo(() => neonTexture(copy.library.sub, '#ffe2b0', false, font), [font]);
  const subMat = useMemo(() => new THREE.MeshBasicMaterial({ map: sub, toneMapped: false, transparent: true }), [sub]);
  useEffect(() => onEnv(() => subMat.color.setScalar(env.num.glow * 0.6)), [subMat]);
  const sa = sign.image.width / sign.image.height;
  const ua = sub.image.width / sub.image.height;

  const walls = useMemo<Box[]>(() => {
    const t = 0.3;
    return [
      { x: L.x1, y: L.h / 2, z: CZ, rot: 0, sx: t, sy: L.h, sz: D },
      { x: CX, y: L.h / 2, z: L.z0, rot: 0, sx: W, sy: L.h, sz: t },
      { x: CX, y: L.h / 2, z: L.z1, rot: 0, sx: W, sy: L.h, sz: t },
      // front: either side of the door, and above it
      { x: L.x0, y: L.h / 2, z: (L.z0 + L.doorZ0) / 2, rot: 0, sx: t, sy: L.h, sz: L.doorZ0 - L.z0 },
      { x: L.x0, y: L.h / 2, z: (L.doorZ1 + L.z1) / 2, rot: 0, sx: t, sy: L.h, sz: L.z1 - L.doorZ1 },
      { x: L.x0, y: (3 + L.h) / 2, z: DOOR_Z, rot: 0, sx: t, sy: L.h - 3, sz: L.doorZ1 - L.doorZ0 },
    ];
  }, []);
  // front windows: tall warm panes either side of the door, two storeys
  const panes = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (const z of [22.4, 25.6, 34.4, 37.6]) {
      out.push({ x: L.x0 - 0.17, y: 1.9, z, rot: -Math.PI / 2, sx: 2.2, sy: 2.6, sz: 1 });
      out.push({ x: L.x0 - 0.17, y: 5.6, z, rot: -Math.PI / 2, sx: 2.2, sy: 2.4, sz: 1 });
    }
    return out;
  }, []);
  const mullions = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (const z of [22.4, 25.6, 34.4, 37.6]) {
      out.push({ x: L.x0 - 0.19, y: 3.75, z, rot: 0, sx: 0.06, sy: 6.6, sz: 0.08 });
      for (const y of [1.9, 5.6]) out.push({ x: L.x0 - 0.19, y, z, rot: 0, sx: 0.06, sy: 0.06, sz: 2.2 });
    }
    return out;
  }, []);
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[CX, 0.012, CZ]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floor} roughness={0.35} metalness={0.05} />
      </mesh>
      <mesh position={[CX, L.h + 0.15, CZ]}>
        <boxGeometry args={[W + 0.6, 0.3, D + 0.6]} />
        <meshStandardMaterial color="#2a1a12" roughness={0.8} />
      </mesh>
      {/* coffered ceiling beams */}
      {[14, 18, 22, 26].map((x) => (
        <mesh key={x} position={[x, L.h - 0.15, CZ]}>
          <boxGeometry args={[0.25, 0.3, D]} />
          <meshStandardMaterial color="#4a2c1a" />
        </mesh>
      ))}
      <Boxes items={walls}>
        <meshStandardMaterial color="#5a3424" roughness={0.75} />
      </Boxes>
      {/* the back wall of the gallery is glass onto the city */}
      <mesh position={[L.x1 - 0.17, L.mez + 2.3, CZ]} rotation-y={-Math.PI / 2} material={windowMat}>
        <planeGeometry args={[D - 2 * GAL - 0.4, 3.6]} />
      </mesh>
      {[0.2, 0.4, 0.6, 0.8].map((k) => (
        <mesh key={k} position={[L.x1 - 0.2, L.mez + 2.3, L.z0 + GAL + 0.2 + k * (D - 2 * GAL - 0.4)]}>
          <boxGeometry args={[0.08, 3.6, 0.1]} />
          <meshStandardMaterial color="#2a1a12" />
        </mesh>
      ))}
      <Boxes items={panes} geometry={plane} material={warm} />
      <Boxes items={mullions}>
        <meshStandardMaterial color="#2a1a12" />
      </Boxes>
      {/* door frame glowing warm, and the sign above */}
      <mesh position={[L.x0 - 0.2, 3.05, DOOR_Z]}>
        <boxGeometry args={[0.12, 0.12, L.doorZ1 - L.doorZ0 + 0.3]} />
        <meshStandardMaterial color="#c9a26a" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[L.x0 - 0.22, 4.0, DOOR_Z]} rotation-y={-Math.PI / 2} material={signMat}>
        <planeGeometry args={[0.9 * sa, 0.9]} />
      </mesh>
      <mesh position={[L.x0 - 0.22, 3.4, DOOR_Z]} rotation-y={-Math.PI / 2} material={subMat}>
        <planeGeometry args={[0.42 * ua, 0.42]} />
      </mesh>
      {/* warm light that spills over the gallery and the lounge */}
      <pointLight position={[18, 6.6, CZ]} color="#ffb36b" intensity={26} distance={20} decay={1.5} />
      <pointLight position={[26, 2.8, CZ]} color="#ffc48a" intensity={10} distance={10} decay={1.6} />
    </>
  );
}

export default function Library({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.3) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });
  return (
    <group ref={ref} position={[LIBRARY_AT.dx, 0, LIBRARY_AT.dz]}>
      <LibraryTower font={font} />
      <Shell font={font} />
      <Shelves />
      <Gallery />
      <Fireplace />
      <Lounge />
    </group>
  );
}
