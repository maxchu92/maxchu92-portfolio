'use client';

/*
 * The works gallery on the junction's south-east corner: a mall-sized block, green cladding with two red
 * bands above a glass ground floor, the name in neon over a wide door facing the east-west road. Inside, a
 * white-walled hall with a pale wood floor, skylight strips in a dark ceiling and two partitions splitting it
 * into wings (mobile apps west, web east, systems down the middle). The framed projects themselves are the
 * Stands of kind 'frame' (see scene.tsx); this is the room they hang in.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import copy from '@/data/game-page.json';
import { Boxes } from './city';
import type { Box } from './city-data';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { game } from './state';
import { labelTexture } from './textures';
import { GALLERY as G } from './layout';

const C = copy.gallery;
const W = G.x1 - G.x0;
const D = G.z1 - G.z0;
const CX = (G.x0 + G.x1) / 2;
const CZ = (G.z0 + G.z1) / 2;
/** the partitions' x */
const PW = CX - G.part;
const PE = CX + G.part;
/** the mall block above the hall */
const TOP = 24;
const T = 0.3;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** a glowing sign that dims by day like the other neon */
function Sign({ text, font, w, h, fg, bg, position, rot = 0, px = [1024, 160] }: { text: string; font: string; w: number; h: number; fg: string; bg: string | null; position: [number, number, number]; rot?: number; px?: [number, number] }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: labelTexture(text, font, fg, bg, px[0], px[1]), transparent: true, toneMapped: false }), [text, font, fg, bg, px]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.65 + env.num.glow * 0.5)), [mat]);
  return (
    <mesh position={position} rotation-y={rot} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

export default function Gallery({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.25) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });

  const doorH = 4.2;
  const walls = useMemo<Box[]>(() => {
    const west = G.doorX - G.door - G.x0;
    const east = G.x1 - (G.doorX + G.door);
    return [
      { x: G.x0, y: G.h / 2, z: CZ, rot: 0, sx: T, sy: G.h, sz: D + T },
      { x: G.x1, y: G.h / 2, z: CZ, rot: 0, sx: T, sy: G.h, sz: D + T },
      { x: CX, y: G.h / 2, z: G.z1, rot: 0, sx: W + T, sy: G.h, sz: T },
      { x: G.x0 + west / 2, y: G.h / 2, z: G.z0, rot: 0, sx: west + T, sy: G.h, sz: T },
      { x: G.x1 - east / 2, y: G.h / 2, z: G.z0, rot: 0, sx: east + T, sy: G.h, sz: T },
      { x: G.doorX, y: doorH + (G.h - doorH) / 2, z: G.z0, rot: 0, sx: G.door * 2, sy: G.h - doorH, sz: T },
      // partitions
      ...[PW, PE].map((x) => ({ x, y: G.partH / 2, z: (G.partZ0 + G.partZ1) / 2, rot: 0, sx: 0.5, sy: G.partH, sz: G.partZ1 - G.partZ0 })),
    ];
  }, []);
  // a dark skirting line and the partitions' caps
  const trims = useMemo<Box[]>(
    () => [
      ...[PW, PE].map((x) => ({ x, y: G.partH + 0.04, z: (G.partZ0 + G.partZ1) / 2, rot: 0, sx: 0.56, sy: 0.08, sz: G.partZ1 - G.partZ0 + 0.06 })),
      { x: G.x0 + 0.17, y: 0.08, z: CZ, rot: 0, sx: 0.04, sy: 0.16, sz: D },
      { x: G.x1 - 0.17, y: 0.08, z: CZ, rot: 0, sx: 0.04, sy: 0.16, sz: D },
      { x: CX, y: 0.08, z: G.z1 - 0.17, rot: 0, sx: W, sy: 0.16, sz: 0.04 },
    ],
    []
  );
  // skylights: long glowing strips down each wing
  const sky = useGlowMaterial('#f4f1ff', 0.75);
  const skylights = useMemo<Box[]>(
    () => [(G.x0 + PW) / 2, CX - 3.2, CX + 3.2, (PE + G.x1) / 2].map((x) => ({ x, y: G.h - 0.02, z: CZ + 0.5, rot: 0, sx: 1.1, sy: 0.04, sz: D - 6 })),
    []
  );
  // the door: a thin cyan portal line round the opening
  const portal = useGlowMaterial('#5ef6ff', 0.9);
  const doorFrame = useMemo<Box[]>(
    () => [
      { x: G.doorX - G.door, y: doorH / 2, z: G.z0 - 0.17, rot: 0, sx: 0.08, sy: doorH, sz: 0.04 },
      { x: G.doorX + G.door, y: doorH / 2, z: G.z0 - 0.17, rot: 0, sx: 0.08, sy: doorH, sz: 0.04 },
      { x: G.doorX, y: doorH, z: G.z0 - 0.17, rot: 0, sx: G.door * 2 + 0.08, sy: 0.08, sz: 0.04 },
    ],
    []
  );
  // the mall above: green cladding with two red bands wrapping the two faces on the roads
  const band = useGlowMaterial('#e0303a', 0.35);
  const bands = useMemo<Box[]>(
    () =>
      [13.2, 19.4].flatMap((y) => [
        { x: CX, y, z: G.z0 - 0.42, rot: 0, sx: W + 0.9, sy: 0.7, sz: 0.1 },
        { x: G.x0 - 0.42, y, z: CZ, rot: 0, sx: 0.1, sy: 0.7, sz: D + 0.9 },
      ]),
    []
  );

  // outside, the ground floor is a dark glass skin on the two road faces with green mullions, like a mall front
  const skin = useMemo<Box[]>(() => {
    const west = G.doorX - G.door - G.x0;
    const east = G.x1 - (G.doorX + G.door);
    return [
      { x: G.x0 + west / 2 - 0.2, y: G.h / 2, z: G.z0 - 0.2, rot: 0, sx: west + 0.4, sy: G.h, sz: 0.06 },
      { x: G.x1 - east / 2, y: G.h / 2, z: G.z0 - 0.2, rot: 0, sx: east, sy: G.h, sz: 0.06 },
      { x: G.doorX, y: doorH + (G.h - doorH) / 2, z: G.z0 - 0.2, rot: 0, sx: G.door * 2, sy: G.h - doorH, sz: 0.06 },
      { x: G.x0 - 0.2, y: G.h / 2, z: CZ, rot: 0, sx: 0.06, sy: G.h, sz: D },
    ];
  }, []);
  const mullions = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (let x = G.x0 + 2; x < G.x1; x += 3) if (Math.abs(x - G.doorX) > G.door + 0.3) out.push({ x, y: G.h / 2, z: G.z0 - 0.26, rot: 0, sx: 0.16, sy: G.h, sz: 0.1 });
    for (let z = G.z0 + 2; z < G.z1; z += 3) out.push({ x: G.x0 - 0.26, y: G.h / 2, z, rot: 0, sx: 0.1, sy: G.h, sz: 0.16 });
    return out;
  }, []);

  return (
    <group ref={ref}>
      <Boxes items={skin}>
        <meshStandardMaterial color="#173232" metalness={0.6} roughness={0.18} userData={{ pixel: 'none' }} />
      </Boxes>
      <Boxes items={mullions}>
        <meshStandardMaterial color="#1f8a52" roughness={0.5} metalness={0.2} />
      </Boxes>
      {/* floor and ceiling */}
      <mesh rotation-x={-Math.PI / 2} position={[CX, 0.016, CZ]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#b89a74" roughness={0.45} />
      </mesh>
      <mesh position={[CX, G.h + 0.15, CZ]}>
        <boxGeometry args={[W + 0.8, 0.3, D + 0.8]} />
        <meshStandardMaterial color="#1a1b21" roughness={0.85} />
      </mesh>
      {/* the mall block above */}
      <mesh position={[CX, G.h + 0.3 + (TOP - G.h) / 2, CZ]}>
        <boxGeometry args={[W + 0.8, TOP - G.h, D + 0.8]} />
        <meshStandardMaterial color="#1f8a52" roughness={0.5} metalness={0.15} />
      </mesh>
      <mesh position={[CX, TOP + 0.6, CZ]}>
        <boxGeometry args={[W - 2, 1.2, D - 2]} />
        <meshStandardMaterial color="#d9dde3" roughness={0.7} />
      </mesh>
      <Boxes items={bands} material={band} />
      <Boxes items={walls}>
        {/* clean white gallery walls: no pixel-art surface */}
        <meshStandardMaterial color="#f2f0eb" roughness={0.75} userData={{ pixel: 'none' }} />
      </Boxes>
      <Boxes items={trims}>
        <meshStandardMaterial color="#2a2b31" roughness={0.6} />
      </Boxes>
      <Boxes items={skylights} material={sky} />
      <Boxes items={doorFrame} material={portal} />

      {/* the name over the door, on a black fascia */}
      <mesh position={[G.doorX + 4, 5.55, G.z0 - 0.3]}>
        <boxGeometry args={[16, 2.3, 0.3]} />
        <meshStandardMaterial color="#121318" roughness={0.6} />
      </mesh>
      <Sign text={C.name} font={font} w={13} h={1.25} fg="#5ef6ff" bg={null} position={[G.doorX + 4, 5.9, G.z0 - 0.46]} rot={Math.PI} />
      <Sign text={C.sub} font={font} w={9} h={0.5} fg="#ff5a54" bg={null} position={[G.doorX + 4, 4.95, G.z0 - 0.46]} rot={Math.PI} px={[1536, 85]} />
      {/* and big across the mall's face, between the red bands, on both road sides */}
      <Sign text={C.name} font={font} w={22} h={2.6} fg="#ffffff" bg={null} position={[CX, 16.3, G.z0 - 0.5]} rot={Math.PI} />
      <Sign text={C.name} font={font} w={22} h={2.6} fg="#ffffff" bg={null} position={[G.x0 - 0.5, 16.3, CZ]} rot={-Math.PI / 2} />

      {/* wing names, hung from the ceiling where each side wing begins, and on the back wall of the middle hall */}
      <Sign text={C.wings.mobile} font={font} w={6} h={0.94} fg="#0d0d0c" bg="#f3e600" position={[(G.x0 + PW) / 2, 5.6, G.partZ0 - 0.4]} rot={Math.PI} />
      <Sign text={C.wings.web} font={font} w={6} h={0.94} fg="#0d0d0c" bg="#f3e600" position={[(PE + G.x1) / 2, 5.6, G.partZ0 - 0.4]} rot={Math.PI} />
      <Sign text={C.wings.systems} font={font} w={6} h={0.94} fg="#0d0d0c" bg="#f3e600" position={[CX, 5.2, G.z1 - 0.2]} rot={Math.PI} />

      {/* soft light over each wing (the pictures are self-lit; this is for the room) */}
      {[(G.x0 + PW) / 2, CX, (PE + G.x1) / 2].map((x) => (
        <pointLight key={x} position={[x, G.h - 1, CZ]} intensity={26} distance={26} decay={1.5} color="#fff6ea" />
      ))}
    </group>
  );
}
