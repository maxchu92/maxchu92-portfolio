'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { game } from './state';
import { env, onEnv } from './env';
import { SIGN_COLORS, TOWER_WALLS, WALLS } from './palette';
import { useGlowMaterial, bindGlow } from './glow';
import { adTexture, ADS, kerbTexture, neonTexture, propTexture, signboardTexture } from './textures';
import { PIXEL_GLSL } from './pixel';
import { ROAD } from './layout';
import {
  ACS,
  BALCONIES,
  BILLBOARDS,
  BRIDGES,
  BUILDINGS,
  CURBS,
  EAVES,
  LAMPS,
  LANTERNS,
  PIPES,
  PROPS,
  SIGNBOARDS,
  SIGNS,
  SPANS,
  type Box,
  type Prop,
} from './city-data';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------------------------------------------------------------- buildings */

/*
 * One instanced box per 4 m building cell. Windows, floor ledges, shopfronts, roller shutters with LED
 * strips and the sign bands are drawn in the fragment shader from world position, so neighbouring
 * cells of one building line up seamlessly and the whole town is a single draw call. Towers get a
 * tighter grid of darker glass.
 */
function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
  m.userData.pixel = 'none'; // has its own pixel surface below
  const uniforms = { uGlow: { value: 1 }, uNight: { value: 1 }, uLit: { value: 0.5 } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSeed; attribute float aTower;
        varying vec3 vWPos; varying vec3 vWNrm; varying float vSeed; varying float vTower;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw;
        #endif
        cw = modelMatrix * cw;
        vWPos = cw.xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);
        vSeed = aSeed; vTower = aTower;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlow; uniform float uNight; uniform float uLit;
        varying vec3 vWPos; varying vec3 vWNrm; varying float vSeed; varying float vTower;
        ${PIXEL_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec3 neonCol(float h){
          return h < 0.25 ? vec3(1.0,0.23,0.23) : h < 0.5 ? vec3(0.15,0.85,1.0) : h < 0.75 ? vec3(1.0,0.25,0.82) : vec3(1.0,0.77,0.2);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // pixel-art walls: brick on some shoplots, painted plaster on the rest, concrete on towers, gravel roofs
        {
          float kind = abs(vWNrm.y) > 0.5 ? 1.0 : vTower > 0.5 ? 0.0 : fract(vSeed * 13.7) < 0.38 ? 2.0 : 0.0;
          diffuseColor.rgb *= pxSurface(vWPos, vWNrm, 0.125, kind, vTower > 0.5 ? 0.7 : 1.0);
          // grime: darker toward the street and in streaks down the wall
          if (abs(vWNrm.y) < 0.5) {
            float u = abs(vWNrm.x) > 0.5 ? vWPos.z : vWPos.x;
            float streak = pxh(vec2(floor(u / 0.5), floor(vSeed * 31.0)));
            diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(1.2, 0.0, vWPos.y) - (streak > 0.8 ? 0.08 * fract(vWPos.y * 0.13) : 0.0);
          }
        }
        vec3 winEmit = vec3(0.0);
        {
          vec3 n = vWNrm;
          if (abs(n.y) < 0.5) {
            float u = abs(n.x) > 0.5 ? vWPos.z : vWPos.x;
            float v = vWPos.y;
            float side = abs(n.x) > 0.5 ? (n.x > 0.0 ? 1.0 : 2.0) : (n.z > 0.0 ? 3.0 : 4.0);
            if (vTower > 0.5) {
              // office tower: tight grid of tinted glass with thin mullions, few lights on
              vec2 cell = vec2(floor(u / 1.4), floor(v / 3.2));
              vec2 f = vec2(fract(u / 1.4), fract(v / 3.2));
              bool glass = f.x > 0.08 && f.x < 0.92 && f.y > 0.12 && f.y < 0.9;
              if (glass) {
                float hs = h21(cell + vec2(side * 13.0, floor(vSeed * 71.0)));
                if (hs < uLit * 0.55) {
                  vec3 c = hs < uLit * 0.4 ? vec3(0.95, 0.95, 1.0) : vec3(1.0, 0.8, 0.55);
                  diffuseColor.rgb = c * 0.8;
                  winEmit = c * uGlow * 0.32;
                } else {
                  diffuseColor.rgb = mix(diffuseColor.rgb * 0.55, vec3(0.45, 0.55, 0.7), (1.0 - uNight) * 0.45);
                }
              } else {
                diffuseColor.rgb *= 0.8;
              }
            } else if (v < 4.2) {
              float seg = floor(u / 4.0);
              float fu = fract(u / 4.0);
              float hs = h21(vec2(seg + side * 17.0, side * 3.0 + floor(vSeed * 97.0)));
              if (fu < 0.05 || fu > 0.95) {
                diffuseColor.rgb *= 0.55;
              } else if (v > 3.5) {
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.14, 0.17), 0.75);
                if (v > 3.6 && v < 3.68 && fu > 0.12 && fu < 0.88) winEmit = neonCol(fract(hs * 7.3)) * uGlow * 0.9;
              } else if (hs < 0.4) {
                // roller shutter with a blue LED strip along the bottom
                diffuseColor.rgb = vec3(0.34, 0.36, 0.43) * (0.72 + 0.28 * step(0.3, fract(v * 7.0)));
                if (v < 0.1) winEmit = vec3(0.18, 0.42, 1.0) * uGlow * 1.1;
              } else if (hs < 0.82) {
                // open shop: bright interior, shelves, a counter
                vec3 inside = hs < 0.6 ? vec3(0.96, 0.97, 1.0) : vec3(1.0, 0.82, 0.5);
                diffuseColor.rgb = inside;
                if (fract(v * 1.6) < 0.08 && v > 1.1) diffuseColor.rgb *= 0.55;
                winEmit = inside * uGlow * (0.2 + 0.2 * uNight);
                if (v < 1.05) { diffuseColor.rgb = vec3(0.82, 0.58, 0.32); winEmit *= 0.3; }
              } else {
                diffuseColor.rgb = vec3(0.09, 0.1, 0.13);
                if (fu > 0.38 && fu < 0.62 && v < 2.5) diffuseColor.rgb = vec3(0.6, 0.45, 0.28);
              }
            } else {
              vec2 cell = vec2(floor(u / 2.0), floor((v - 4.2) / 3.2));
              vec2 f = vec2(fract(u / 2.0), fract((v - 4.2) / 3.2));
              bool win = f.x > 0.17 && f.x < 0.83 && f.y > 0.24 && f.y < 0.8;
              bool frame = f.x > 0.13 && f.x < 0.87 && f.y > 0.2 && f.y < 0.84;
              if (f.y < 0.035) diffuseColor.rgb *= 0.7;
              if (frame && !win) diffuseColor.rgb = vec3(0.11, 0.11, 0.13);
              if (win) {
                float hs = h21(cell + vec2(side * 31.0, floor(vSeed * 57.0)));
                if (abs(f.x - 0.5) < 0.018 || abs(f.y - 0.6) < 0.015) {
                  diffuseColor.rgb = vec3(0.11);
                } else if (hs < uLit) {
                  float t = h21(cell * 1.7 + side);
                  vec3 c = t < 0.55 ? vec3(1.0, 0.78, 0.46) : t < 0.8 ? vec3(0.85, 0.95, 1.0) : vec3(1.0, 0.45, 0.8);
                  diffuseColor.rgb = c * 0.9;
                  winEmit = c * uGlow * 0.42 * (0.65 + 0.35 * f.y);
                } else {
                  diffuseColor.rgb = mix(vec3(0.07, 0.08, 0.12), vec3(0.42, 0.5, 0.6), (1.0 - uNight) * 0.65) * (0.75 + 0.45 * f.y);
                }
              }
            }
          } else {
            diffuseColor.rgb *= 0.5;
          }
        }`
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += winEmit;`);
  };
  m.customProgramCacheKey = () => 'kl-building-px';
  return { material: m, uniforms };
}

function Buildings() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0); // base on the ground, so scaling y grows it upward
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(BUILDINGS.map((b) => b.seed)), 1));
    g.setAttribute('aTower', new THREE.InstancedBufferAttribute(new Float32Array(BUILDINGS.map((b) => (b.tower ? 1 : 0))), 1));
    return g;
  }, []);
  const { material, uniforms } = useMemo(buildingMaterial, []);

  useEffect(
    () =>
      onEnv(() => {
        uniforms.uGlow.value = env.num.glow;
        uniforms.uNight.value = 1 - env.day;
        uniforms.uLit.value = env.num.litWindows;
      }),
    [uniforms]
  );

  useLayoutEffect(() => {
    const mesh = ref.current!;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    BUILDINGS.forEach((b, i) => {
      m.makeScale(4, b.h, 4).setPosition(b.x, 0, b.z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(b.tower ? TOWER_WALLS[b.wall % TOWER_WALLS.length] : WALLS[b.wall % WALLS.length]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  return <instancedMesh ref={ref} args={[geometry, material, BUILDINGS.length]} />;
}

/* ---------------------------------------------------------------- instanced helpers */

export function Boxes({
  items,
  children,
  geometry,
  material,
  transform,
}: {
  items: Box[];
  children?: React.ReactNode;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material;
  /** extra rotation/offset per item */
  transform?: (b: Box, o: THREE.Object3D) => void;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => geometry ?? new THREE.BoxGeometry(1, 1, 1), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    items.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.rotation.set(0, b.rot, 0);
      o.scale.set(b.sx, b.sy, b.sz);
      transform?.(b, o);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, transform]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geo, material, items.length]}>
      {children}
    </instancedMesh>
  );
}

const unitPlane = new THREE.PlaneGeometry(1, 1);
const groupBy = <T,>(arr: T[], key: (t: T) => string) => {
  const m = new Map<string, T[]>();
  for (const t of arr) {
    const k = key(t);
    const list = m.get(k);
    if (list) list.push(t);
    else m.set(k, [t]);
  }
  return [...m.entries()];
};

/* ---------------------------------------------------------------- neon signs */

/** all signs with the same text and colour share one texture and draw as one instanced mesh */
function NeonGroup({ signs, font, flicker }: { signs: (typeof SIGNS)[number][]; font: string; flicker: boolean }) {
  const s0 = signs[0];
  const hex = SIGN_COLORS[s0.color];
  const tex = useMemo(() => neonTexture(s0.text, hex, s0.vertical, font), [s0, hex, font]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: flicker }), [tex, flicker]);
  useEffect(() => bindGlow(material, '#ffffff', 0.8), [material]);
  useFrame(({ clock }) => {
    if (!flicker) return;
    const t = clock.elapsedTime;
    material.opacity = Math.sin(t * 13) > -0.85 || Math.sin(t * 3.1) > 0.6 ? 1 : 0.25;
  });
  const aspect = tex.image.width / tex.image.height;
  const h = s0.vertical ? s0.h : 0.95;
  const w = s0.vertical ? h * aspect : Math.min(s0.w * 1.3, h * aspect);
  const faces = useMemo<Box[]>(
    () =>
      signs.flatMap((s) => {
        const nx = Math.sin(s.rot);
        const nz = Math.cos(s.rot);
        const off = s.hanging ? 0.05 : 0;
        const front = { x: s.x + nx * off, y: s.y, z: s.z + nz * off, rot: s.rot, sx: w, sy: h, sz: 1 };
        return s.hanging ? [front, { x: s.x - nx * off, y: s.y, z: s.z - nz * off, rot: s.rot + Math.PI, sx: w, sy: h, sz: 1 }] : [front];
      }),
    [signs, w, h]
  );
  const frames = useMemo<Box[]>(() => signs.filter((s) => s.hanging).map((s) => ({ x: s.x, y: s.y, z: s.z, rot: s.rot, sx: w + 0.08, sy: h + 0.08, sz: 0.08 })), [signs, w, h]);
  const brackets = useMemo<Box[]>(
    () =>
      signs
        .filter((s) => s.hanging)
        .map((s) => {
          // the bracket runs from the sign's wall-side edge back to the wall
          const tx = Math.cos(s.rot);
          const tz = -Math.sin(s.rot);
          return { x: s.x - tx * (w / 2 + 0.2), y: s.y + h / 2 + 0.1, z: s.z - tz * (w / 2 + 0.2), rot: s.rot, sx: 0.5, sy: 0.06, sz: 0.06 };
        }),
    [signs, w, h]
  );
  return (
    <>
      <Boxes items={faces} geometry={unitPlane} material={material} />
      <Boxes items={frames}>
        <meshStandardMaterial color="#1b1c22" />
      </Boxes>
      <Boxes items={brackets}>
        <meshStandardMaterial color="#2a2b31" />
      </Boxes>
    </>
  );
}

function NeonSigns({ font }: { font: string }) {
  const groups = useMemo(() => groupBy(SIGNS, (s) => `${s.text}|${s.color}|${s.vertical}|${s.flicker}`), []);
  return (
    <>
      {groups.map(([k, signs]) => (
        <NeonGroup key={k} signs={signs} font={font} flicker={signs[0].flicker} />
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- shop signboards */

function SignboardGroup({ boards, font }: { boards: (typeof SIGNBOARDS)[number][]; font: string }) {
  const b0 = boards[0];
  const tex = useMemo(() => signboardTexture(b0.name, b0.sub, b0.bg, font), [b0, font]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), [tex]);
  // lightboxes: lit from inside, so a little brighter at night
  useEffect(() => bindGlow(material, '#ffffff', 0.42), [material]);
  const faces = useMemo<Box[]>(
    () => boards.map((b) => ({ x: b.x + Math.sin(b.rot) * 0.13, y: b.y, z: b.z + Math.cos(b.rot) * 0.13, rot: b.rot, sx: 3.8, sy: 1.0, sz: 1 })),
    [boards]
  );
  return <Boxes items={faces} geometry={unitPlane} material={material} />;
}

function Signboards({ font }: { font: string }) {
  const groups = useMemo(() => groupBy(SIGNBOARDS, (b) => `${b.name}|${b.bg}`), []);
  const boxes = useMemo<Box[]>(() => SIGNBOARDS.map((b) => ({ x: b.x, y: b.y, z: b.z, rot: b.rot, sx: 3.9, sy: 1.1, sz: 0.24 })), []);
  return (
    <>
      <Boxes items={boxes}>
        <meshStandardMaterial color="#202127" roughness={0.6} />
      </Boxes>
      {groups.map(([k, boards]) => (
        <SignboardGroup key={k} boards={boards} font={font} />
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- LED billboards */

/** rooftop LED screens; each group of screens steps to the next advert every few seconds */
function BillboardGroup({ items, start, font }: { items: (typeof BILLBOARDS)[number][]; start: number; font: string }) {
  const textures = useMemo(() => ADS.map((_, i) => adTexture(i, font)), [font]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: textures[start], toneMapped: false }), [textures, start]);
  useEffect(() => bindGlow(material, '#ffffff', 0.5), [material]);
  const shown = useRef(start);
  useFrame(({ clock }) => {
    const i = (start + Math.floor(clock.elapsedTime / 5)) % ADS.length;
    if (i !== shown.current) {
      shown.current = i;
      material.map = textures[i];
      material.needsUpdate = true;
    }
  });
  const faces = useMemo<Box[]>(
    () => items.map((b) => ({ x: b.x + Math.sin(b.rot) * 0.21, y: b.y, z: b.z + Math.cos(b.rot) * 0.21, rot: b.rot, sx: b.w, sy: b.h, sz: 1 })),
    [items]
  );
  return <Boxes items={faces} geometry={unitPlane} material={material} />;
}

function Billboards({ font }: { font: string }) {
  const groups = useMemo(() => groupBy(BILLBOARDS, (b) => String(b.ad % ADS.length)), []);
  const backs = useMemo<Box[]>(() => BILLBOARDS.map((b) => ({ x: b.x, y: b.y, z: b.z, rot: b.rot, sx: b.w + 0.3, sy: b.h + 0.3, sz: 0.4 })), []);
  const legs = useMemo<Box[]>(
    () =>
      BILLBOARDS.flatMap((b) => {
        const tx = Math.cos(b.rot);
        const tz = -Math.sin(b.rot);
        const nx = Math.sin(b.rot);
        const nz = Math.cos(b.rot);
        // the screen sits above the roof on two legs set back from the facade
        return [-1, 1].map((s) => ({ x: b.x + tx * s * b.w * 0.3 - nx * 0.8, y: b.y - b.h / 2 - 1.8, z: b.z + tz * s * b.w * 0.3 - nz * 0.8, rot: b.rot, sx: 0.25, sy: 3.6, sz: 0.25 }));
      }),
    []
  );
  return (
    <>
      <Boxes items={backs}>
        <meshStandardMaterial color="#15161b" />
      </Boxes>
      <Boxes items={legs}>
        <meshStandardMaterial color="#2a2b31" metalness={0.5} />
      </Boxes>
      {groups.map(([k, items]) => (
        <BillboardGroup key={k} items={items} start={Number(k)} font={font} />
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- street lamps */

function Lamps() {
  const poles = useMemo<Box[]>(() => LAMPS.map((l) => ({ x: l.x, y: 3.3, z: l.z, rot: l.rot, sx: 0.12, sy: 6.6, sz: 0.12 })), []);
  const arms = useMemo<Box[]>(() => LAMPS.map((l) => ({ x: l.x + Math.sin(l.rot) * 0.75, y: 6.55, z: l.z + Math.cos(l.rot) * 0.75, rot: l.rot, sx: 0.08, sy: 0.08, sz: 1.5 })), []);
  const heads = useMemo<Box[]>(() => LAMPS.map((l) => ({ x: l.x + Math.sin(l.rot) * 1.45, y: 6.42, z: l.z + Math.cos(l.rot) * 1.45, rot: l.rot, sx: 0.32, sy: 0.12, sz: 0.6 })), []);
  const head = useGlowMaterial('#ffad5a', 1.1);
  return (
    <>
      <Boxes items={poles}>
        <meshStandardMaterial color="#3a3d46" metalness={0.6} roughness={0.4} />
      </Boxes>
      <Boxes items={arms}>
        <meshStandardMaterial color="#3a3d46" metalness={0.6} roughness={0.4} />
      </Boxes>
      <Boxes items={heads} material={head} />
    </>
  );
}

/* ---------------------------------------------------------------- spans, lanterns */

function catenary(s: (typeof SPANS)[number], k: number) {
  const x = s.ax + (s.bx - s.ax) * k;
  const z = s.az + (s.bz - s.az) * k;
  const y = s.ay + (s.by - s.ay) * k - s.sag * 4 * k * (1 - k);
  return [x, y, z] as const;
}

export const STRING_LANTERNS = SPANS.filter((s) => s.lanterns).flatMap((s) => {
  const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
  const n = Math.max(2, Math.floor(len / 1.7));
  return Array.from({ length: n - 1 }, (_, i) => {
    const [x, y, z] = catenary(s, (i + 1) / n);
    return { x, y: y - 0.45, z };
  });
});

function Wires() {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    const SEG = 14;
    for (const s of SPANS) {
      for (let i = 0; i < SEG; i++) pts.push(...catenary(s, i / SEG), ...catenary(s, (i + 1) / SEG));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color="#0c0c10" />
    </lineSegments>
  );
}

function Lanterns() {
  const all = useMemo(() => [...LANTERNS, ...STRING_LANTERNS], []);
  const body = useMemo<Box[]>(() => all.map((l) => ({ x: l.x, y: l.y, z: l.z, rot: 0, sx: 0.34, sy: 0.42, sz: 0.34 })), [all]);
  const caps = useMemo<Box[]>(
    () =>
      all.flatMap((l) => [
        { x: l.x, y: l.y + 0.2, z: l.z, rot: 0, sx: 0.2, sy: 0.07, sz: 0.2 },
        { x: l.x, y: l.y - 0.2, z: l.z, rot: 0, sx: 0.2, sy: 0.07, sz: 0.2 },
      ]),
    [all]
  );
  const sphere = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const cyl = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 10), []);
  const glow = useGlowMaterial('#ff3a1e', 0.55);
  return (
    <>
      <Boxes items={body} geometry={sphere} material={glow} />
      <Boxes items={caps} geometry={cyl}>
        <meshStandardMaterial color="#e0a929" metalness={0.6} roughness={0.35} />
      </Boxes>
    </>
  );
}

/* ---------------------------------------------------------------- facade details */

function FacadeDetails() {
  const tiles = useMemo(() => {
    const t = propTexture('tiles').clone();
    t.repeat.set(4, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const rail = useMemo(() => {
    const t = propTexture('rail').clone();
    t.repeat.set(2.4, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const rails = useMemo<Box[]>(
    () => BALCONIES.map((b) => ({ ...b, x: b.x + Math.sin(b.rot) * 0.55, z: b.z + Math.cos(b.rot) * 0.55, y: b.y + 0.5, sy: 1, sz: 0.03 })),
    []
  );
  const beams = useMemo<Box[]>(
    () => EAVES.map((e) => ({ ...e, x: e.x + Math.sin(e.rot) * 0.72, z: e.z + Math.cos(e.rot) * 0.72, y: 3.72, sy: 0.22, sz: 0.16 })),
    []
  );
  const bridgeStrips = useMemo<Box[]>(
    () =>
      BRIDGES.flatMap((b) => {
        const tx = Math.cos(b.rot);
        const tz = -Math.sin(b.rot);
        return [-1, 1].map((s) => ({ ...b, x: b.x + tx * s * 1.05, z: b.z + tz * s * 1.05, y: b.y - 0.26, sx: 0.07, sy: 0.05 }));
      }),
    []
  );
  const tilt = useMemo(
    () => (_: Box, o: THREE.Object3D) => {
      o.rotation.order = 'YXZ';
      o.rotation.x = 0.42;
    },
    []
  );
  const kerb = useMemo(() => kerbTexture(), []);
  const curbMat = useMemo(() => new THREE.MeshStandardMaterial({ map: kerb, roughness: 0.7 }), [kerb]);
  const strip = useGlowMaterial('#3f8cff', 1);
  return (
    <>
      <Boxes items={CURBS} material={curbMat} />
      <Boxes items={ACS}>
        <meshStandardMaterial color="#d9dadc" roughness={0.6} />
      </Boxes>
      <Boxes items={BALCONIES}>
        <meshStandardMaterial color="#3a3b42" />
      </Boxes>
      <Boxes items={rails}>
        <meshStandardMaterial map={rail} transparent alphaTest={0.5} side={THREE.DoubleSide} color="#ffffff" />
      </Boxes>
      <Boxes items={PIPES}>
        <meshStandardMaterial color="#8a4b2e" roughness={0.5} metalness={0.4} />
      </Boxes>
      <Boxes items={EAVES} transform={tilt}>
        <meshStandardMaterial map={tiles} roughness={0.35} />
      </Boxes>
      <Boxes items={beams}>
        <meshStandardMaterial color="#c4221c" roughness={0.5} />
      </Boxes>
      <Boxes items={BRIDGES}>
        <meshStandardMaterial color="#4a5064" roughness={0.8} />
      </Boxes>
      <Boxes items={bridgeStrips} material={strip} />
    </>
  );
}

/* ---------------------------------------------------------------- pavement props */

function Props() {
  const by = (k: Prop['kind']) => PROPS.filter((q) => q.kind === k);
  const crate = useMemo(() => by('crate').map((q) => ({ x: q.x, y: 0.42 * q.s, z: q.z, rot: q.rot, sx: 1.05 * q.s, sy: 0.84 * q.s, sz: 0.8 * q.s })), []);
  const barrel = useMemo(() => by('barrel').map((q) => ({ x: q.x, y: 0.5, z: q.z, rot: q.rot, sx: 0.36, sy: 1, sz: 0.36 })), []);
  const bin = useMemo(() => by('bin').map((q) => ({ x: q.x, y: 0.55, z: q.z, rot: q.rot, sx: 0.62, sy: 1.1, sz: 0.62 })), []);
  const bag = useMemo(() => by('bag').map((q) => ({ x: q.x, y: 0.28, z: q.z, rot: q.rot, sx: 0.4 * q.s, sy: 0.32 * q.s, sz: 0.38 * q.s })), []);
  const stool = useMemo(() => by('stool').map((q) => ({ x: q.x, y: 0.24, z: q.z, rot: q.rot + 0.785, sx: 0.24, sy: 0.48, sz: 0.24 })), []);
  const planter = useMemo(() => by('planter').map((q) => ({ x: q.x, y: 0.24, z: q.z, rot: q.rot, sx: 0.75, sy: 0.48, sz: 0.75 })), []);
  const bush = useMemo(() => by('planter').map((q) => ({ x: q.x, y: 0.75, z: q.z, rot: q.rot, sx: 0.5, sy: 0.45, sz: 0.5 })), []);
  const pallet = useMemo(() => by('pallet').map((q) => ({ x: q.x, y: 0.07, z: q.z, rot: q.rot, sx: 1.15, sy: 0.14, sz: 0.95 })), []);
  const cyl = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 14), []);
  const stoolGeo = useMemo(() => new THREE.CylinderGeometry(0.8, 1, 1, 4), []);
  const blob = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const leafy = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);
  return (
    <>
      <Boxes items={crate}>
        <meshStandardMaterial map={propTexture('crate')} roughness={0.8} />
      </Boxes>
      <Boxes items={barrel} geometry={cyl}>
        <meshStandardMaterial map={propTexture('barrel')} roughness={0.4} metalness={0.3} />
      </Boxes>
      <Boxes items={bin}>
        <meshStandardMaterial color="#21a843" roughness={0.5} />
      </Boxes>
      <Boxes items={bag} geometry={blob}>
        <meshStandardMaterial color="#17181c" roughness={0.3} flatShading />
      </Boxes>
      <Boxes items={stool} geometry={stoolGeo}>
        <meshStandardMaterial color="#d42020" roughness={0.45} />
      </Boxes>
      <Boxes items={planter}>
        <meshStandardMaterial color="#26272d" />
      </Boxes>
      <Boxes items={bush} geometry={leafy}>
        <meshStandardMaterial color="#5fbf3b" flatShading roughness={0.8} />
      </Boxes>
      <Boxes items={pallet}>
        <meshStandardMaterial color="#d8b47c" roughness={0.9} />
      </Boxes>
    </>
  );
}

/* ---------------------------------------------------------------- street furniture */

/* the junction: a yellow zebra across each of the four arms, just outside the box */
const C = ROAD.ns - ROAD.carriage; // half-width of the carriageways
const ZEBRA_N = Math.floor((C * 2 - 0.6) / 1.2);
const CROSSINGS: Box[] = [
  ...[-1, 1].flatMap((s) => Array.from({ length: ZEBRA_N }, (_, i) => ({ x: -C + 0.6 + i * 1.2, y: 0.014, z: s * (C + 1.6), rot: 0, sx: 0.62, sy: 1, sz: 2.6 }))),
  ...[-1, 1].flatMap((s) => Array.from({ length: ZEBRA_N }, (_, i) => ({ x: s * (C + 1.6), y: 0.014, z: -C + 0.6 + i * 1.2, rot: 0, sx: 2.6, sy: 1, sz: 0.62 }))),
];
/** black bollards round the four corners of the junction, like a city-centre crossing */
export const BOLLARDS = [-1, 1].flatMap((sx) =>
  [-1, 1].flatMap((sz) => [
    ...[0, 1, 2].map((k) => ({ x: sx * (C + 0.45 + k * 1.1), z: sz * (C + 0.45) })),
    ...[1, 2].map((k) => ({ x: sx * (C + 0.45), z: sz * (C + 0.45 + k * 1.1) })),
  ]).filter((b) => !(Math.abs(Math.abs(b.x) - (C + 1.6)) < 1.5 && Math.abs(b.z) > C) && !(Math.abs(Math.abs(b.z) - (C + 1.6)) < 1.5 && Math.abs(b.x) > C))
);
export const TRAFFIC_LIGHTS = [
  { x: C + 0.6, z: -(C + 3.6) },
  { x: -(C + 0.6), z: C + 3.6 },
  { x: C + 3.6, z: C + 0.6 },
  { x: -(C + 3.6), z: -(C + 0.6) },
];

function StreetFurniture() {
  const flat = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const cyl = useMemo(() => new THREE.CylinderGeometry(0.11, 0.13, 1, 10), []);
  const cap = useMemo(() => new THREE.SphereGeometry(0.12, 10, 8), []);
  const bollards = useMemo<Box[]>(() => BOLLARDS.map((b) => ({ x: b.x, y: 0.5, z: b.z, rot: 0, sx: 1, sy: 1, sz: 1 })), []);
  const caps = useMemo<Box[]>(() => BOLLARDS.map((b) => ({ x: b.x, y: 1.02, z: b.z, rot: 0, sx: 1, sy: 1, sz: 1 })), []);
  const tl = useMemo(
    () =>
      TRAFFIC_LIGHTS.map((t) => {
        const rot = Math.atan2(-t.x, -t.z); // faces the junction
        return { ...t, rot };
      }),
    []
  );
  const poles = useMemo<Box[]>(() => tl.map((t) => ({ x: t.x, y: 1.9, z: t.z, rot: t.rot, sx: 0.12, sy: 3.8, sz: 0.12 })), [tl]);
  const housings = useMemo<Box[]>(() => tl.map((t) => ({ x: t.x, y: 3.6, z: t.z, rot: t.rot, sx: 0.36, sy: 1.0, sz: 0.3 })), [tl]);
  const lens = (dy: number) => tl.map((t) => ({ x: t.x + Math.sin(t.rot) * 0.16, y: 3.6 + dy, z: t.z + Math.cos(t.rot) * 0.16, rot: t.rot, sx: 0.2, sy: 0.2, sz: 0.04 }));
  const red = useGlowMaterial('#ff2a1a', 1.2);
  const green = useGlowMaterial('#2aff7a', 0.25);
  const amber = useGlowMaterial('#ffb21a', 0.25);
  const [redLens, amberLens, greenLens] = useMemo(() => [lens(0.3), lens(0), lens(-0.3)], [tl]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Boxes items={CROSSINGS} geometry={flat}>
        <meshStandardMaterial color="#f2c230" roughness={0.6} transparent opacity={0.9} />
      </Boxes>
      <Boxes items={bollards} geometry={cyl}>
        <meshStandardMaterial color="#141418" roughness={0.35} metalness={0.3} />
      </Boxes>
      <Boxes items={caps} geometry={cap}>
        <meshStandardMaterial color="#141418" roughness={0.35} metalness={0.3} />
      </Boxes>
      <Boxes items={poles}>
        <meshStandardMaterial color="#3a3d46" metalness={0.5} />
      </Boxes>
      <Boxes items={housings}>
        <meshStandardMaterial color="#17181c" />
      </Boxes>
      <Boxes items={redLens} material={red} />
      <Boxes items={amberLens} material={amber} />
      <Boxes items={greenLens} material={green} />
    </>
  );
}

/* ---------------------------------------------------------------- the roads */

/**
 * Asphalt over the paving for the two carriageways, lane lines, a centre line on the east-west road, the
 * monorail's median kerb down the north-south one, red bus lanes along the east-west road's kerbs, and kerb
 * stones along the edges. The asphalt is a little see-through so the wet street's reflections still show.
 */
function Roads() {
  const flat = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const asphalt = useMemo<Box[]>(
    () => [
      { x: 0, y: 0.006, z: 0, rot: 0, sx: C * 2, sy: 1, sz: ROAD.nsLength * 2 },
      { x: (ROAD.ewWest - C) / 2, y: 0.006, z: 0, rot: 0, sx: -C - ROAD.ewWest, sy: 1, sz: C * 2 },
      { x: (C + ROAD.ewEast) / 2, y: 0.006, z: 0, rot: 0, sx: ROAD.ewEast - C, sy: 1, sz: C * 2 },
    ],
    []
  );
  const bus = useMemo<Box[]>(
    () =>
      [-1, 1].flatMap((sz) => [
        { x: (ROAD.ewWest + 2 - C - 4.6) / 2, y: 0.01, z: sz * (C - 1.3), rot: 0, sx: -C - 4.6 - ROAD.ewWest - 2, sy: 1, sz: 2.2 },
        { x: (C + 4.6 + ROAD.ewEast - 2) / 2, y: 0.01, z: sz * (C - 1.3), rot: 0, sx: ROAD.ewEast - 2 - C - 4.6, sy: 1, sz: 2.2 },
      ]),
    []
  );
  const lines = useMemo<Box[]>(() => {
    const out: Box[] = [];
    const dash = (x: number, z: number, along: 'x' | 'z') => out.push({ x, y: 0.012, z, rot: 0, sx: along === 'x' ? 2 : 0.14, sy: 1, sz: along === 'z' ? 2 : 0.14 });
    // north-south: a lane line each side of the median
    for (let z = -ROAD.nsLength + 2; z < ROAD.nsLength - 1; z += 5) if (Math.abs(z) > C + 4) for (const x of [-C / 2, C / 2]) dash(x, z, 'z');
    // east-west: lane lines
    for (let x = ROAD.ewWest + 2; x < ROAD.ewEast - 1; x += 5) if (Math.abs(x) > C + 4) for (const z of [-C / 2, C / 2]) dash(x, z, 'x');
    // stop lines before the zebras
    for (const s of [-1, 1]) {
      out.push({ x: 0, y: 0.012, z: s * (C + 3.3), rot: 0, sx: C * 2, sy: 1, sz: 0.3 });
      out.push({ x: s * (C + 3.3), y: 0.012, z: 0, rot: 0, sx: 0.3, sy: 1, sz: C * 2 });
    }
    return out;
  }, []);
  const yellow = useMemo<Box[]>(
    () =>
      [-0.18, 0.18].flatMap((dz) => [
        { x: (ROAD.ewWest + 2 - C - 3.5) / 2, y: 0.012, z: dz, rot: 0, sx: -C - 3.5 - ROAD.ewWest - 2, sy: 1, sz: 0.12 },
        { x: (C + 3.5 + ROAD.ewEast - 2) / 2, y: 0.012, z: dz, rot: 0, sx: ROAD.ewEast - 2 - C - 3.5, sy: 1, sz: 0.12 },
      ]),
    []
  );
  const kerbs = useMemo<Box[]>(() => {
    const k = (x0: number, x1: number, z0: number, z1: number): Box => ({ x: (x0 + x1) / 2, y: 0.08, z: (z0 + z1) / 2, rot: 0, sx: x1 - x0, sy: 0.16, sz: z1 - z0 });
    const out: Box[] = [];
    for (const s of [-1, 1]) {
      // along the north-south road, broken at the junction
      out.push(k(s * C - 0.12, s * C + 0.12, -ROAD.nsLength, -C), k(s * C - 0.12, s * C + 0.12, C, ROAD.nsLength));
      // along the east-west road
      out.push(k(ROAD.ewWest, -C, s * C - 0.12, s * C + 0.12), k(C, ROAD.ewEast, s * C - 0.12, s * C + 0.12));
      // the monorail's median, north and south of the junction
      out.push(k(-0.9, 0.9, s > 0 ? C + 5 : -ROAD.nsLength, s > 0 ? ROAD.nsLength : -C - 5));
    }
    return out;
  }, []);
  return (
    <>
      <Boxes items={asphalt} geometry={flat}>
        <meshStandardMaterial color="#1d1e23" roughness={0.55} transparent opacity={0.72} userData={{ pixel: 'tile', pixelTexel: 0.08, pixelAmount: 0.5 }} />
      </Boxes>
      <Boxes items={bus} geometry={flat}>
        <meshStandardMaterial color="#9c2420" roughness={0.6} transparent opacity={0.8} />
      </Boxes>
      <Boxes items={lines} geometry={flat}>
        <meshStandardMaterial color="#e9e9ee" roughness={0.6} transparent opacity={0.85} />
      </Boxes>
      <Boxes items={yellow} geometry={flat}>
        <meshStandardMaterial color="#f2c230" roughness={0.6} transparent opacity={0.9} />
      </Boxes>
      <Boxes items={kerbs}>
        <meshStandardMaterial color="#b9b9b4" roughness={0.7} />
      </Boxes>
    </>
  );
}

/* ---------------------------------------------------------------- street */

function Street({ low }: { low: boolean }) {
  const map = useMemo(() => {
    const t = propTexture('paving').clone();
    t.repeat.set(40, 48);
    t.needsUpdate = true;
    return t;
  }, []);
  const mat = useRef<THREE.MeshStandardMaterial & { mixStrength?: number }>(null);
  useEffect(
    () =>
      onEnv(() => {
        const m = mat.current;
        if (!m) return;
        m.color.copy(env.col.street);
        // the wetter the street, the stronger the neon reflections and the glossier the surface
        if ('mixStrength' in m) m.mixStrength = env.wet * (4 - env.day * 2.4) + 0.2;
        m.roughness = 0.75 - env.wet * 0.35;
      }),
    []
  );
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
      <planeGeometry args={[150, 180]} />
      {low ? (
        <meshStandardMaterial ref={mat} map={map} roughness={0.4} metalness={0.25} userData={{ pixel: 'tile', pixelTexel: 0.1, pixelAmount: 0.8 }} />
      ) : (
        <MeshReflectorMaterial
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ref={mat as any}
          map={map}
          userData={{ pixel: 'tile', pixelTexel: 0.1, pixelAmount: 0.8 }}
          blur={[300, 80]}
          resolution={512}
          mixBlur={0.9}
          mixStrength={3}
          mixContrast={1.1}
          roughness={0.45}
          metalness={0.5}
          depthScale={0.6}
          minDepthThreshold={0.3}
          maxDepthThreshold={1.3}
        />
      )}
    </mesh>
  );
}

/* ---------------------------------------------------------------- city */

/** the whole street rises out of the ground with the town during the intro (and sinks on the way out) */
export default function City({ font, low }: { font: string; low: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.18) / 0.5));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });
  return (
    <>
      <Street low={low} />
      <group ref={ref}>
        <Buildings />
        <FacadeDetails />
        <Signboards font={font} />
        <Billboards font={font} />
        <Lamps />
        <Lanterns />
        <Wires />
        <NeonSigns font={font} />
        <Props />
        <StreetFurniture />
        <Roads />
      </group>
    </>
  );
}
