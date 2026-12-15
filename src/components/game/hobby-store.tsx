"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { game } from "./state";
import { env, onEnv } from "./env";
import { useGlowMaterial } from "./glow";
import { STORE_AT, STORE_BASE } from "./layout";
import { ITEMS } from "./world-data";
import type { Box } from "./city-data";
import { Boxes } from "./city";
import Figures, { type FigureKind, type FigureSlot } from "./figures";

/*
 * A modern hobby / game store in the Hobby courtyard: glass front with a red steel frame, an RGB
 * light-bar portal round the entrance, a glowing logo, a glossy white floor, a black ceiling with angled
 * LED strips, white grid shelving full of colourful boxes, and wall screens showing the projects.
 * The projects themselves stand on the white display islands (see Stand in scene.tsx).
 */

// laid out in its own coordinates; the whole model is moved into place by STORE_AT
const S = STORE_BASE;
const W = S.x1 - S.x0;
const D = S.z1 - S.z0;
const CX = (S.x0 + S.x1) / 2;

const ease = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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

function logoTexture(font: string) {
  const c = document.createElement("canvas");
  c.width = 1400;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 1400, 300);
  // heartbeat line running into the name
  ctx.strokeStyle = "#ff2a3a";
  ctx.lineWidth = 16;
  ctx.lineJoin = "round";
  ctx.shadowColor = "#ff2a3a";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.moveTo(20, 160);
  ctx.lineTo(120, 160);
  ctx.lineTo(160, 70);
  ctx.lineTo(205, 250);
  ctx.lineTo(250, 40);
  ctx.lineTo(290, 200);
  ctx.lineTo(320, 160);
  ctx.lineTo(370, 160);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = `italic 900 150px ${font}, Arial, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "#ff2a3a";
  ctx.strokeText("MAX HOBBY", 380, 140);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("MAX HOBBY", 380, 140);
  ctx.font = `italic 800 64px ${font}, Arial, sans-serif`;
  ctx.fillStyle = "#ff2a3a";
  ctx.fillText("LAB", 1150, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** RGB light bars round the entrance, colours sweeping slowly through the spectrum */
function Portal() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const bars = useMemo<Box[]>(() => {
    const out: Box[] = [];
    const x = S.x0 - 0.25;
    for (const side of [-1, 1]) {
      for (let y = 0.25; y < 4.8; y += 0.32)
        out.push({
          x,
          y,
          z: side * (S.door + 0.35),
          rot: 0,
          sx: 0.5,
          sy: 0.07,
          sz: 0.55,
        });
    }
    for (let z = -S.door - 0.2; z <= S.door + 0.2; z += 0.32)
      out.push({ x, y: 4.95, z, rot: 0, sx: 0.5, sy: 0.55, sz: 0.07 });
    return out;
  }, []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ toneMapped: false }),
    [],
  );
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime * 0.15;
    const k = env.num.glow * 0.8;
    bars.forEach((b, i) => {
      c.setHSL(
        (t + i * 0.035 + (b.y + b.z) * 0.04) % 1,
        0.9,
        0.55,
      ).multiplyScalar(k);
      m.setColorAt(i, c);
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    bars.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.rotation.set(0.35, 0, 0);
      o.scale.set(b.sx, b.sy, b.sz);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set("#ffffff"));
    });
    m.instanceMatrix.needsUpdate = true;
  }, [bars, c]);
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, material, bars.length]}>
        <boxGeometry />
      </instancedMesh>
      {/* dark portal frame behind the bars */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[S.x0 - 0.05, 2.5, side * (S.door + 0.35)]}>
          <boxGeometry args={[0.6, 5, 0.8]} />
          <meshStandardMaterial color="#111216" />
        </mesh>
      ))}
    </>
  );
}

function Shelving() {
  const { boards, uprights, products, edges, figures } = useMemo(() => {
    const r = rand(42);
    const figures: FigureSlot[] = [];
    const boards: Box[] = [];
    const uprights: Box[] = [];
    const products: (Box & { c: number })[] = [];
    const edges: Box[] = [];
    const levels = [0.35, 1.05, 1.75, 2.45, 3.15];
    /**
     * bays [b0, b1) of one shelf given over to figures instead of boxes. The uprights stand every BAY metres,
     * so figures go perBay to a bay, evenly spaced and centred between the uprights, never on one.
     */
    const BAY = 1.2;
    type Reserve = {
      b0: number;
      b1: number;
      level: number;
      perBay: number;
      kind: (n: number) => FigureKind;
      tints?: string[];
    };
    const run = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      depth: number,
      nx: number,
      nz: number,
      reserves: Reserve[] = [],
    ) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const rot = Math.atan2(nx, nz);
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      for (const rv of reserves) {
        const y = levels[rv.level];
        let n = 0;
        for (let b = rv.b0; b < rv.b1; b++)
          for (let k = 0; k < rv.perBay; k++, n++) {
            const a = (b + (k + 0.5) / rv.perBay) * BAY;
            figures.push({
              kind: rv.kind(n),
              x: x0 + tx * a + nx * depth * 0.12,
              y: y + 0.025,
              z: z0 + tz * a + nz * depth * 0.12,
              rot: rot + (r() - 0.5) * (rv.perBay === 1 ? 0 : 0.5),
              tint: rv.tints ? rv.tints[n % rv.tints.length] : "#ffffff",
            });
          }
      }
      const reserved = (li: number, a0: number, a1: number) =>
        reserves.some(
          (rv) => rv.level === li && a1 > rv.b0 * BAY && a0 < rv.b1 * BAY,
        );
      for (const [li, y] of levels.entries()) {
        boards.push({ x: mx, y, z: mz, rot, sx: len, sy: 0.05, sz: depth });
        edges.push({
          x: mx + nx * (depth / 2),
          y: y + 0.03,
          z: mz + nz * (depth / 2),
          rot,
          sx: len,
          sy: 0.03,
          sz: 0.02,
        });
        if (y > 3) continue;
        // a row of boxes on this shelf
        for (let a = 0.15; a < len - 0.15;) {
          const w = 0.18 + r() * 0.26;
          if (reserved(li, a, a + w)) {
            a += w;
            continue;
          }
          const h = 0.2 + r() * 0.38;
          products.push({
            x: x0 + tx * (a + w / 2),
            y: y + 0.03 + h / 2,
            z: z0 + tz * (a + w / 2),
            rot,
            sx: w * 0.92,
            sy: h,
            sz: depth * (0.55 + r() * 0.3),
            c: Math.floor(r() * 1000),
          });
          a += w;
        }
      }
      for (let a = 0; a <= len + 0.01; a += 1.2) {
        uprights.push({
          x: x0 + tx * a,
          y: 1.75,
          z: z0 + tz * a,
          rot,
          sx: 0.05,
          sy: 3.5,
          sz: depth,
        });
      }
    };
    const robot = (n: number): FigureKind =>
      n % 3 === 1 ? "robotB" : "robotA";
    const anime = (n: number): FigureKind => (n % 2 ? "animeB" : "animeA");
    const ROBOT_TINTS = ["#ffffff", "#ffe7c4", "#d6e2ff", "#ffffff", "#ffd6d6"];
    // back wall: battle-top arenas at waist height, tops on stands with their launchers above
    run(S.x1 - 0.85, S.z0 + 1.6, S.x1 - 0.85, S.z1 - 1.6, 1.2, -1, 0, [
      { b0: 5, b1: 8, level: 1, perBay: 1, kind: () => "arena" },
      {
        b0: 5,
        b1: 8,
        level: 2,
        perBay: 3,
        kind: (n) => (n % 3 === 1 ? "launcher" : "topStand"),
      },
    ]);
    // north side: mecha model kits on two shelves
    run(S.x0 + 2.6, S.z0 + 0.75, S.x1 - 1.7, S.z0 + 0.75, 1.1, 0, 1, [
      { b0: 1, b1: 5, level: 1, perBay: 3, kind: robot, tints: ROBOT_TINTS },
      {
        b0: 1,
        b1: 5,
        level: 2,
        perBay: 3,
        kind: (n) => robot(n + 1),
        tints: ROBOT_TINTS,
      },
    ]);
    // south side: anime figures on two shelves
    run(S.x0 + 2.6, S.z1 - 0.75, S.x1 - 1.7, S.z1 - 0.75, 1.1, 0, -1, [
      { b0: 1, b1: 5, level: 1, perBay: 3, kind: anime },
      { b0: 1, b1: 5, level: 2, perBay: 3, kind: (n) => anime(n + 1) },
    ]);
    return { boards, uprights, products, edges, figures };
  }, []);

  const productsRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = productsRef.current!;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    const palette = [
      "#ff3b5c",
      "#ffcf2e",
      "#2ec8ff",
      "#7a5cff",
      "#3ee37b",
      "#ff8a2e",
      "#ffffff",
      "#ff6ad5",
      "#19b3a6",
      "#f2f2f2",
    ];
    products.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.rot, 0);
      o.scale.set(p.sx, p.sy, p.sz);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(palette[p.c % palette.length]));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [products]);
  const edge = useGlowMaterial("#ffffff", 0.55);

  return (
    <>
      <Boxes items={boards}>
        <meshStandardMaterial color="#f4f4f6" roughness={0.3} />
      </Boxes>
      <Boxes items={uprights}>
        <meshStandardMaterial color="#f4f4f6" roughness={0.3} />
      </Boxes>
      <Boxes items={edges} material={edge} />
      <Figures slots={figures} />
      <instancedMesh
        ref={productsRef}
        args={[undefined, undefined, products.length]}
      >
        <boxGeometry />
        <meshStandardMaterial roughness={0.45} />
      </instancedMesh>
    </>
  );
}

function WallScreen({ url, z }: { url: string; z: number }) {
  const tex = useTexture(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  return (
    <mesh position={[S.x1 - 0.42, 4.55, z]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[3.2, 1.8]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

export default function HobbyStore({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.3) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });
  const logo = useMemo(() => logoTexture(font), [font]);
  const logoMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: logo,
        transparent: true,
        toneMapped: false,
      }),
    [logo],
  );
  useEffect(
    () => onEnv(() => logoMat.color.setScalar(env.num.glow * 0.75)),
    [logoMat],
  );
  const led = useGlowMaterial("#ffffff", 0.7);
  const ledStrips = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (let i = 0; i < 7; i++)
      out.push({
        x: S.x0 + 2 + i * 2.6,
        y: S.h - 0.22,
        z: 0,
        rot: 0.32 * (i % 2 ? 1 : -1),
        sx: 0.08,
        sy: 0.04,
        sz: D - 3,
      });
    return out;
  }, []);
  const hobby = ITEMS.filter((i) => i.district === "hobby" && i.image);
  const frame = useMemo<Box[]>(() => {
    const out: Box[] = [];
    // red steel grid across the glass front and the fascia above it
    for (let z = S.z0; z <= S.z1 + 0.01; z += 1.6)
      if (Math.abs(z) > S.door)
        out.push({ x: S.x0, y: 2.6, z, rot: 0, sx: 0.14, sy: 5.2, sz: 0.14 });
    for (const y of [0.05, 2.7, 5.2]) {
      out.push({
        x: S.x0,
        y,
        z: (S.z0 - S.door) / 2,
        rot: 0,
        sx: 0.14,
        sy: 0.14,
        sz: -S.door - S.z0,
      });
      out.push({
        x: S.x0,
        y,
        z: (S.z1 + S.door) / 2,
        rot: 0,
        sx: 0.14,
        sy: 0.14,
        sz: S.z1 - S.door,
      });
    }
    return out;
  }, []);

  return (
    <group ref={ref} position={[STORE_AT.dx, 0, STORE_AT.dz]}>
      {/* floor, ceiling, walls */}
      <mesh rotation-x={-Math.PI / 2} position={[CX, 0.015, 0]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial
          color="#eceef2"
          roughness={0.12}
          metalness={0.15}
        />
      </mesh>
      <mesh position={[CX, S.h + 0.15, 0]}>
        <boxGeometry args={[W + 0.6, 0.3, D + 0.6]} />
        <meshStandardMaterial color="#121318" roughness={0.8} />
      </mesh>
      <Boxes items={ledStrips} material={led} />
      <mesh position={[S.x1, S.h / 2, 0]}>
        <boxGeometry args={[0.3, S.h, D]} />
        <meshStandardMaterial color="#f2f2f4" roughness={0.6} />
      </mesh>
      {[S.z0, S.z1].map((z) => (
        <mesh key={z} position={[CX, S.h / 2, z]}>
          <boxGeometry args={[W, S.h, 0.3]} />
          <meshStandardMaterial color="#f2f2f4" roughness={0.6} />
        </mesh>
      ))}
      {/* glass front either side of the entrance */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[S.x0, 2.6, side * ((S.z1 + S.door) / 2)]}>
          <boxGeometry args={[0.05, 5.2, S.z1 - S.door]} />
          <meshPhysicalMaterial
            color="#bfe6ff"
            transparent
            opacity={0.16}
            roughness={0.05}
            metalness={0.1}
          />
        </mesh>
      ))}
      <Boxes items={frame}>
        <meshStandardMaterial
          color="#c8161d"
          roughness={0.45}
          metalness={0.4}
        />
      </Boxes>
      {/* fascia band and logo above the entrance */}
      {/* the sign band stands proud of the facade and the roof edge, so nothing covers the logo */}
      <mesh position={[S.x0 - 0.35, 6.25, 0]}>
        <boxGeometry args={[0.3, 1.9, D + 0.6]} />
        <meshStandardMaterial color="#17181d" />
      </mesh>
      <mesh
        position={[S.x0 - 0.52, 6.25, 0]}
        rotation-y={-Math.PI / 2}
        material={logoMat}
      >
        <planeGeometry args={[8.2, 1.75]} />
      </mesh>
      <Portal />
      <Shelving />
      <Suspense fallback={null}>
        {hobby.slice(0, 3).map((it, i) => (
          <WallScreen key={it.id} url={it.image!} z={-5 + i * 5} />
        ))}
      </Suspense>
      <pointLight
        position={[CX - 3, S.h - 0.8, -3]}
        intensity={18}
        distance={14}
        decay={1.6}
        color="#ffffff"
      />
      <pointLight
        position={[CX + 3, S.h - 0.8, 3]}
        intensity={18}
        distance={14}
        decay={1.6}
        color="#ffffff"
      />
    </group>
  );
}
