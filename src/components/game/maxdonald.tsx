'use client';

/*
 * MaxDonald's, the fast-food place on the junction's north-west corner (the work-experience stop).
 * Outside: a glass shopfront with a red fascia and the name in yellow, a burger-bun badge, and giant LED
 * billboards on the block above. Inside: red-and-white tiles, a long counter with glowing menu boards and
 * a steel kitchen behind, tables down the middle, and the crew wall: each job hangs on the west wall as an
 * "employee of the month" portrait (the Stands of kind 'eotm', see scene.tsx).
 * The name is a parody; the logo is our own burger badge, not anyone's real mark.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import copy from '@/data/game-page.json';
import { Boxes } from './city';
import type { Box } from './city-data';
import { MAXD_COLLIDERS } from './city-data';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { MAXD as M } from './layout';
import { game } from './state';
import { labelTexture } from './textures';

const C = copy.maxdonald;
const W = M.x1 - M.x0;
const D = M.z1 - M.z0;
const CX = (M.x0 + M.x1) / 2;
const CZ = (M.z0 + M.z1) / 2;
const TOP = 19;
const RED = '#d8231e';
const YELLOW = '#ffc72c';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** our own badge: a burger seen side on, on a red disc */
function drawBurger(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.fillStyle = RED;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  const w = r * 1.3;
  g.fillStyle = '#f0a43a'; // top bun
  g.beginPath();
  g.ellipse(cx, cy - r * 0.12, w / 2, r * 0.38, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = '#ffffff'; // sesame
  for (const [dx, dy] of [
    [-0.25, -0.32],
    [0, -0.4],
    [0.25, -0.3],
  ])
    g.fillRect(cx + dx * r - 3, cy + dy * r, 6, 3);
  g.fillStyle = '#4fbf3a'; // lettuce
  g.fillRect(cx - w / 2, cy - r * 0.12, w, r * 0.1);
  g.fillStyle = '#5a2e14'; // patty
  g.fillRect(cx - w / 2 + 4, cy - r * 0.02, w - 8, r * 0.2);
  g.fillStyle = '#f0a43a'; // bottom bun
  g.fillRect(cx - w / 2, cy + r * 0.2, w, r * 0.18);
}

function menuTexture(font: string, items: string[][]) {
  return canvas(1024, 512, (g) => {
    g.fillStyle = '#17120e';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = RED;
    g.fillRect(0, 0, 1024, 70);
    g.fillStyle = YELLOW;
    g.font = `700 46px ${font}`;
    g.textBaseline = 'middle';
    g.fillText(C.name.toUpperCase() + ' MENU', 30, 36);
    g.font = `600 40px ${font}`;
    items.forEach(([name, price], i) => {
      const y = 120 + i * 62;
      g.fillStyle = '#ffffff';
      g.textAlign = 'left';
      g.fillText(name, 40, y);
      g.fillStyle = YELLOW;
      g.textAlign = 'right';
      g.fillText(price, 984, y);
    });
  });
}

function billboardTexture(font: string) {
  return canvas(1024, 448, (g) => {
    const grad = g.createLinearGradient(0, 0, 1024, 448);
    grad.addColorStop(0, '#ff3b1f');
    grad.addColorStop(1, '#ffb400');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 448);
    drawBurger(g, 250, 224, 170);
    g.fillStyle = '#ffffff';
    g.font = `800 92px ${font}`;
    g.textBaseline = 'middle';
    g.fillText(C.menu[0][0], 470, 170);
    g.font = `700 64px ${font}`;
    g.fillStyle = '#1b0f05';
    g.fillText(C.menu[0][1], 470, 280);
    // LED dots
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < 448; y += 6) g.fillRect(0, y, 1024, 2);
  });
}

function Glow({ map, position, rot = 0, w, h, base = 0.6 }: { map: THREE.Texture; position: [number, number, number]; rot?: number; w: number; h: number; base?: number }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }), [map]);
  useEffect(() => onEnv(() => mat.color.setScalar(base + env.num.glow * 0.5)), [mat, base]);
  return (
    <mesh position={position} rotation-y={rot} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

export default function MaxDonald({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.25) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });

  const name = useMemo(() => labelTexture(C.name, font, YELLOW, null, 1024, 200), [font]);
  const tag = useMemo(() => labelTexture(C.tag, font, '#ffffff', null, 1536, 110), [font]);
  const crew = useMemo(() => labelTexture(C.wall, font, YELLOW, RED, 1024, 160), [font]);
  const badge = useMemo(() => canvas(256, 256, (g) => drawBurger(g, 128, 128, 120)), []);
  const menus = useMemo(() => [menuTexture(font, C.menu.slice(0, 3)), menuTexture(font, C.menu.slice(3, 6))], [font]);
  const ad = useMemo(() => billboardTexture(font), [font]);
  const floor = useMemo(() => {
    const t = canvas(64, 64, (g) => {
      g.fillStyle = '#f2efe8';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#b8231e';
      g.fillRect(0, 0, 32, 32);
      g.fillRect(32, 32, 32, 32);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(W / 1.2, D / 1.2);
    t.magFilter = THREE.NearestFilter;
    return t;
  }, []);

  const doorL = M.doorX - M.door;
  const doorR = M.doorX + M.door;
  const walls = useMemo<Box[]>(
    () => [
      { x: M.x0, y: M.h / 2, z: CZ, rot: 0, sx: 0.3, sy: M.h, sz: D + 0.3 },
      { x: M.x1, y: M.h / 2, z: CZ, rot: 0, sx: 0.3, sy: M.h, sz: D + 0.3 },
      { x: CX, y: M.h / 2, z: M.z0, rot: 0, sx: W + 0.3, sy: M.h, sz: 0.3 },
    ],
    []
  );
  // glass shopfront on the south side, red mullions, a door gap
  const mullions = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (let x = M.x0; x <= M.x1 + 0.01; x += 2.4) if (x < doorL - 0.1 || x > doorR + 0.1) out.push({ x, y: 2.1, z: M.z1, rot: 0, sx: 0.14, sy: 4.2, sz: 0.14 });
    out.push({ x: doorL, y: 2.1, z: M.z1, rot: 0, sx: 0.16, sy: 4.2, sz: 0.16 }, { x: doorR, y: 2.1, z: M.z1, rot: 0, sx: 0.16, sy: 4.2, sz: 0.16 });
    out.push({ x: CX, y: 4.2, z: M.z1, rot: 0, sx: W, sy: 0.16, sz: 0.16 });
    return out;
  }, [doorL, doorR]);
  const counter = useMemo<Box[]>(
    () => [
      { x: (M.x0 + 4 + M.x1 - 1) / 2, y: 0.55, z: M.z0 + 2.9, rot: 0, sx: M.x1 - 1 - (M.x0 + 4), sy: 1.1, sz: 0.6 },
      // kitchen units behind
      ...[-31, -27.5, -24, -20.5, -17].map((x) => ({ x, y: 0.5, z: M.z0 + 0.8, rot: 0, sx: 2.6, sy: 1, sz: 1.1 })),
    ],
    []
  );
  const tops = useMemo<Box[]>(
    () => [
      { x: (M.x0 + 4 + M.x1 - 1) / 2, y: 1.13, z: M.z0 + 2.85, rot: 0, sx: M.x1 - 1 - (M.x0 + 4) + 0.1, sy: 0.06, sz: 0.8 },
      ...MAXD_COLLIDERS.map((t) => ({ x: t.x, y: 0.76, z: t.z, rot: 0, sx: 1.4, sy: 0.06, sz: 0.9 })),
    ],
    []
  );
  const legs = useMemo<Box[]>(() => MAXD_COLLIDERS.map((t) => ({ x: t.x, y: 0.38, z: t.z, rot: 0, sx: 0.12, sy: 0.76, sz: 0.12 })), []);
  const seats = useMemo<Box[]>(
    () => MAXD_COLLIDERS.flatMap((t) => [-0.95, 0.95].map((dz) => ({ x: t.x, y: 0.45, z: t.z + dz, rot: 0, sx: 1.5, sy: 0.12, sz: 0.5 }))),
    []
  );
  const fryer = useGlowMaterial('#ff8a2e', 0.5);
  const fryers = useMemo<Box[]>(() => [-27.5, -20.5].map((x) => ({ x, y: 1.02, z: M.z0 + 0.8, rot: 0, sx: 1.6, sy: 0.04, sz: 0.7 })), []);
  const redBand = useMemo<Box[]>(
    () => [
      { x: M.x0 + 0.17, y: 0.6, z: CZ, rot: 0, sx: 0.04, sy: 1.2, sz: D },
      { x: M.x1 - 0.17, y: 0.6, z: CZ, rot: 0, sx: 0.04, sy: 1.2, sz: D },
    ],
    []
  );

  return (
    <group ref={ref}>
      {/* floor, ceiling, walls */}
      <mesh rotation-x={-Math.PI / 2} position={[CX, 0.016, CZ]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floor} roughness={0.35} userData={{ pixel: 'none' }} />
      </mesh>
      <mesh position={[CX, M.h + 0.15, CZ]}>
        <boxGeometry args={[W + 0.6, 0.3, D + 0.6]} />
        <meshStandardMaterial color="#f4f1ea" roughness={0.8} />
      </mesh>
      <Boxes items={walls}>
        <meshStandardMaterial color="#f6f3ec" roughness={0.7} userData={{ pixel: 'none' }} />
      </Boxes>
      <Boxes items={redBand}>
        <meshStandardMaterial color={RED} roughness={0.5} />
      </Boxes>
      {/* the shopfront glass either side of the door */}
      {[
        [M.x0, doorL],
        [doorR, M.x1],
      ].map(([a, b]) => (
        <mesh key={a} position={[(a + b) / 2, 2.1, M.z1]}>
          <boxGeometry args={[b - a, 4.2, 0.05]} />
          <meshPhysicalMaterial color="#cfe6ff" transparent opacity={0.18} roughness={0.05} />
        </mesh>
      ))}
      <Boxes items={mullions}>
        <meshStandardMaterial color={RED} roughness={0.45} metalness={0.3} />
      </Boxes>

      {/* the block above, with giant billboards on the two road faces */}
      <mesh position={[CX, M.h + 0.3 + (TOP - M.h) / 2, CZ]}>
        <boxGeometry args={[W + 0.6, TOP - M.h, D + 0.6]} />
        <meshStandardMaterial color="#3b3e48" roughness={0.8} />
      </mesh>
      <Glow map={ad} position={[CX, 12.6, M.z1 + 0.36]} w={18} h={7.9} base={0.75} />
      <Glow map={ad} position={[M.x1 + 0.36, 12.6, CZ]} rot={Math.PI / 2} w={16} h={7} base={0.75} />

      {/* fascia: the name in yellow on red, the badge, the strapline */}
      <mesh position={[CX, 4.95, M.z1 + 0.25]}>
        <boxGeometry args={[W + 0.6, 1.1, 0.25]} />
        <meshStandardMaterial color={RED} roughness={0.5} />
      </mesh>
      <Glow map={name} position={[M.doorX - 4, 4.98, M.z1 + 0.39]} w={6.4} h={1.25} />
      <Glow map={badge} position={[M.doorX - 8.4, 4.95, M.z1 + 0.39]} w={1.05} h={1.05} />
      <Glow map={tag} position={[M.doorX - 4, 4.45, M.z1 + 0.39]} w={5} h={0.36} base={0.5} />
      {/* a big badge sign on a pole at the corner */}
      <mesh position={[M.x1 - 1.6, 3.5, M.z1 + 1.9]}>
        <cylinderGeometry args={[0.1, 0.12, 7, 10]} />
        <meshStandardMaterial color="#9aa0aa" metalness={0.6} roughness={0.35} />
      </mesh>
      {[0, Math.PI].map((r) => (
        <Glow key={r} map={badge} position={[M.x1 - 1.6, 7.6, M.z1 + 1.9 + Math.cos(r) * 0.06]} rot={r} w={2.2} h={2.2} />
      ))}

      {/* inside: counter, kitchen, menu boards, tables, the crew wall heading */}
      <Boxes items={counter}>
        <meshStandardMaterial color={RED} roughness={0.45} />
      </Boxes>
      <Boxes items={tops}>
        <meshStandardMaterial color="#c9ccd4" metalness={0.7} roughness={0.25} />
      </Boxes>
      <Boxes items={fryers} material={fryer} />
      <Boxes items={legs}>
        <meshStandardMaterial color="#2a2b31" metalness={0.5} roughness={0.4} />
      </Boxes>
      <Boxes items={seats}>
        <meshStandardMaterial color={YELLOW} roughness={0.5} />
      </Boxes>
      {menus.map((m, i) => (
        <Glow key={i} map={m} position={[-26 + i * 7.4, 3.75, M.z0 + 0.2]} w={6.6} h={3.3} base={0.7} />
      ))}
      <Glow map={crew} position={[M.x0 + 0.2, 4.55, CZ]} rot={Math.PI / 2} w={5} h={0.78} />
      <pointLight position={[CX, M.h - 0.6, CZ - 2]} intensity={20} distance={20} decay={1.5} color="#fff1dc" />
      <pointLight position={[CX - 6, M.h - 0.6, CZ + 4]} intensity={12} distance={14} decay={1.5} color="#fff1dc" />
    </group>
  );
}
