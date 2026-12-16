'use client';

/*
 * The hall of fame on the junction's south-west corner (awards and activities). Outside: a dark stone front
 * with gold trim, two columns flanking the door, the name in gold neon, and an old concrete block rising
 * behind with a billboard. Inside: a polished black floor, a red carpet from the door to the row of award
 * podiums on the back wall (each under its own spotlight), and the activities on boards down the west wall.
 * The podiums and boards themselves are Stands (see scene.tsx); this is the room.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import copy from '@/data/game-page.json';
import { Boxes } from './city';
import type { Box } from './city-data';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { FRAMES, HALL as Hl, toLocal } from './layout';
import { game } from './state';
import { labelTexture } from './textures';
import { ITEMS } from './world-data';

const C = copy.hall;
const W = Hl.x1 - Hl.x0;
const D = Hl.z1 - Hl.z0;
const CX = (Hl.x0 + Hl.x1) / 2;
const CZ = (Hl.z0 + Hl.z1) / 2;
const TOP = 30;
const GOLD = '#e8b931';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function Glow({ text, font, fg, bg, position, rot = 0, w, h, px = [1024, 160] }: { text: string; font: string; fg: string; bg: string | null; position: [number, number, number]; rot?: number; w: number; h: number; px?: [number, number] }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: labelTexture(text, font, fg, bg, px[0], px[1]), transparent: true, toneMapped: false }), [text, font, fg, bg, px]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.65 + env.num.glow * 0.5)), [mat]);
  return (
    <mesh position={position} rotation-y={rot} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

export default function HallOfFame({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.25) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });

  const doorH = 4.6;
  const walls = useMemo<Box[]>(() => {
    const west = Hl.doorX - Hl.door - Hl.x0;
    const east = Hl.x1 - (Hl.doorX + Hl.door);
    return [
      { x: Hl.x0, y: Hl.h / 2, z: CZ, rot: 0, sx: 0.3, sy: Hl.h, sz: D + 0.3 },
      { x: Hl.x1, y: Hl.h / 2, z: CZ, rot: 0, sx: 0.3, sy: Hl.h, sz: D + 0.3 },
      { x: CX, y: Hl.h / 2, z: Hl.z1, rot: 0, sx: W + 0.3, sy: Hl.h, sz: 0.3 },
      { x: Hl.x0 + west / 2, y: Hl.h / 2, z: Hl.z0, rot: 0, sx: west + 0.3, sy: Hl.h, sz: 0.3 },
      { x: Hl.x1 - east / 2, y: Hl.h / 2, z: Hl.z0, rot: 0, sx: east + 0.3, sy: Hl.h, sz: 0.3 },
      { x: Hl.doorX, y: doorH + (Hl.h - doorH) / 2, z: Hl.z0, rot: 0, sx: Hl.door * 2, sy: Hl.h - doorH, sz: 0.3 },
    ];
  }, []);
  const gold = useGlowMaterial(GOLD, 0.55);
  const trims = useMemo<Box[]>(
    () => [
      // a gold line round the room at picture-rail height and along the front outside
      { x: CX, y: 5.4, z: Hl.z1 - 0.17, rot: 0, sx: W, sy: 0.06, sz: 0.04 },
      { x: Hl.x0 + 0.17, y: 5.4, z: CZ, rot: 0, sx: 0.04, sy: 0.06, sz: D },
      { x: Hl.x1 - 0.17, y: 5.4, z: CZ, rot: 0, sx: 0.04, sy: 0.06, sz: D },
      { x: CX, y: Hl.h - 0.3, z: Hl.z0 - 0.2, rot: 0, sx: W + 0.4, sy: 0.08, sz: 0.06 },
      // the door's frame
      { x: Hl.doorX - Hl.door, y: doorH / 2, z: Hl.z0 - 0.17, rot: 0, sx: 0.08, sy: doorH, sz: 0.04 },
      { x: Hl.doorX + Hl.door, y: doorH / 2, z: Hl.z0 - 0.17, rot: 0, sx: 0.08, sy: doorH, sz: 0.04 },
      { x: Hl.doorX, y: doorH, z: Hl.z0 - 0.17, rot: 0, sx: Hl.door * 2 + 0.08, sy: 0.08, sz: 0.04 },
    ],
    []
  );
  // round spotlights in the ceiling over each award, and the beams they throw
  // the award podiums, back in the hall's own coordinates
  const podiums = useMemo(() => ITEMS.filter((i) => i.kind === 'podium').map((i) => {
    const [x, z] = toLocal(FRAMES.awards, i.x, i.z);
    return { ...i, x, z };
  }), []);
  const spot = useGlowMaterial('#fff4d6', 1);
  const spots = useMemo<Box[]>(() => podiums.map((p) => ({ x: p.x, y: Hl.h - 0.04, z: p.z, rot: 0, sx: 0.7, sy: 0.04, sz: 0.7 })), [podiums]);
  const beam = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff1c8', transparent: true, opacity: 0.07, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), []);

  return (
    <group ref={ref}>
      {/* floor, carpet, ceiling, walls */}
      <mesh rotation-x={-Math.PI / 2} position={[CX, 0.016, CZ]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#0f0f13" roughness={0.12} metalness={0.4} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[Hl.doorX, 0.02, (Hl.z0 + Hl.z1 - 4.4) / 2]}>
        <planeGeometry args={[3, D - 4.4]} />
        <meshStandardMaterial color="#8e1117" roughness={0.9} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[CX + 4, 0.02, Hl.z1 - 4.4]}>
        <planeGeometry args={[W - 8, 3]} />
        <meshStandardMaterial color="#8e1117" roughness={0.9} />
      </mesh>
      <mesh position={[CX, Hl.h + 0.15, CZ]}>
        <boxGeometry args={[W + 0.6, 0.3, D + 0.6]} />
        <meshStandardMaterial color="#121216" roughness={0.85} />
      </mesh>
      <Boxes items={walls}>
        <meshStandardMaterial color="#2a2326" roughness={0.6} />
      </Boxes>
      <Boxes items={trims} material={gold} />
      <Boxes items={spots} material={spot} />
      {podiums.map((p) => (
        <mesh key={p.id} position={[p.x, Hl.h / 2, p.z]} material={beam}>
          <cylinderGeometry args={[0.35, 1.7, Hl.h, 20, 1, true]} />
        </mesh>
      ))}

      {/* outside: columns either side of the door, an old concrete block above with a billboard */}
      {[Hl.doorX - Hl.door - 0.6, Hl.doorX + Hl.door + 0.6].map((x) => (
        <mesh key={x} position={[x, Hl.h / 2, Hl.z0 - 0.45]}>
          <cylinderGeometry args={[0.42, 0.48, Hl.h, 16]} />
          <meshStandardMaterial color="#d8d2c4" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[CX, Hl.h + 0.3 + (TOP - Hl.h) / 2, CZ]}>
        <boxGeometry args={[W + 0.6, TOP - Hl.h, D + 0.6]} />
        <meshStandardMaterial color="#8a8578" roughness={0.9} />
      </mesh>
      <mesh position={[CX, 6.15, Hl.z0 - 0.35]}>
        <boxGeometry args={[W + 0.6, 1.6, 0.3]} />
        <meshStandardMaterial color="#141216" roughness={0.5} />
      </mesh>
      <Glow text={C.name} font={font} fg={GOLD} bg={null} position={[Hl.doorX - 6, 6.25, Hl.z0 - 0.52]} rot={Math.PI} w={10} h={1.15} />
      <Glow text={C.sub} font={font} fg="#ffffff" bg={null} position={[Hl.doorX - 6, 5.55, Hl.z0 - 0.52]} rot={Math.PI} w={8} h={0.3} px={[1792, 70]} />
      <Glow text={C.name} font={font} fg="#111111" bg={GOLD} position={[CX, 18, Hl.z0 - 0.38]} rot={Math.PI} w={16} h={2.5} />
      <Glow text={C.name} font={font} fg="#111111" bg={GOLD} position={[Hl.x1 + 0.38, 18, CZ]} rot={Math.PI / 2} w={14} h={2.2} />

      {/* inside: what's where */}
      <Glow text={C.awards} font={font} fg={GOLD} bg={null} position={[CX + 4, 6.2, Hl.z1 - 0.2]} rot={Math.PI} w={5} h={0.8} />
      <Glow text={C.activities} font={font} fg={GOLD} bg={null} position={[Hl.x0 + 0.2, 6.2, CZ]} rot={Math.PI / 2} w={5} h={0.8} />
      <pointLight position={[CX, Hl.h - 0.8, CZ]} intensity={18} distance={24} decay={1.5} color="#ffe2b0" />
      <pointLight position={[CX + 4, Hl.h - 1.2, Hl.z1 - 4]} intensity={16} distance={16} decay={1.5} color="#fff1d0" />
    </group>
  );
}
