'use client';

/*
 * Street-level clutter (bollards at the crossings, bins by the lamps, glowing vending machines against the shop
 * walls) and, on phones, the cheap glow halos that stand in for the bloom pass.
 *
 * Clutter is small, so it is only drawn near the player: each kind is one instanced mesh, refilled a few times a
 * second with the instances within reach (one draw call per kind, nothing past the radius).
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { game } from '../../state';
import { env, onEnv } from '../../env';
import type { GameMap } from '../types';
import type { Inst } from './town';
import { glowSprite, groundShade, vendingTexture } from './textures';

/** a glow: where, how big (metres across), what colour, and how strong (1 = full; signs are kept faint) */
export type Halo = { x: number; y: number; z: number; size: number; col: string; k?: number };

const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** an instanced mesh of `list` that only draws the instances within `radius` of the player */
export function NearMany({ list, radius, name, children }: { list: Inst[]; radius: number; name?: string; children: ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const matrices = useMemo(
    () => list.map((it) => new THREE.Matrix4().compose(_p.set(it.x, it.y, it.z), _q.setFromAxisAngle(UP, it.yaw), _s.set(it.sx, it.sy, it.sz))),
    [list],
  );
  const next = useRef(0);
  // give the mesh its colour buffer up front, so the shader is built with instance colours from the start
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    list.forEach((it, i) => mesh.setColorAt(i, _c.set(it.col ?? '#ffffff')));
    mesh.count = 0;
    next.current = 0;
  }, [list]);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh || clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + 0.3;
    const { x, z } = game.player;
    const r2 = radius * radius;
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const dx = it.x - x;
      const dz = it.z - z;
      if (dx * dx + dz * dz > r2) continue;
      mesh.setMatrixAt(n, matrices[i]);
      mesh.setColorAt(n, _c.set(it.col ?? '#ffffff'));
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} name={name} args={[undefined, undefined, Math.max(1, list.length)]} frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

/** bollards either side of each crossing, and a bin by every other lamp */
function placeClutter(map: GameMap, lamps: Inst[]) {
  const { onRoad, hitsBuilding } = map.collision;
  const free = (x: number, z: number) => !onRoad(x, z) && !hitsBuilding(x, z, 0.35);
  const bollards: Inst[] = [];
  for (const [a, b] of map.data.crossings) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    if (L < 1) continue;
    const ux = dx / L;
    const uz = dz / L;
    for (const [ex, ez, s] of [[a[0], a[1], -1], [b[0], b[1], 1]] as const)
      for (const o of [-1.5, 0, 1.5]) {
        const x = ex + ux * 0.8 * s - uz * o;
        const z = ez + uz * 0.8 * s + ux * o;
        if (free(x, z)) bollards.push({ x, y: 0.6, z, sx: 1, sy: 1, sz: 1, yaw: 0, col: o === 0 ? '#c9a227' : '#8e96a4' });
      }
  }
  const bins: Inst[] = [];
  lamps.forEach((l, i) => {
    if (i % 2) return;
    const x = l.x + Math.sin(l.yaw) * 0.85;
    const z = l.z + Math.cos(l.yaw) * 0.85;
    if (free(x, z)) bins.push({ x, y: 0.15, z, sx: 1, sy: 1, sz: 1, yaw: l.yaw, col: ['#3a5a48', '#4a5060', '#2f4a6a'][i % 3] });
  });
  return { bollards, bins };
}

export function StreetProps({ map, lamps, vending, low }: { map: GameMap; lamps: Inst[]; vending: Inst[]; low: boolean }) {
  const { bollards, bins } = useMemo(() => placeClutter(map, lamps), [map, lamps]);
  const radius = low ? 45 : 70;
  // the vending machines' lit fronts, just proud of each body
  const fronts = useMemo(
    () =>
      vending.map((v) => {
        const out = v.sz / 2 + 0.012;
        return { x: v.x + Math.sin(v.yaw) * out, y: v.y + 0.08, z: v.z + Math.cos(v.yaw) * out, sx: 0.76, sy: 1.55, sz: 1, yaw: v.yaw, col: '#ffffff' };
      }),
    [vending],
  );
  const mats = useMemo(
    () => ({
      body: groundShade(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), 0.55, 1.4),
      front: new THREE.MeshBasicMaterial({ map: vendingTexture(), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => onEnv(() => mats.front.color.setScalar(0.55 + env.num.litWindows * 1.4)), [mats]);
  const shapes = useMemo(() => {
    const bin = new THREE.CylinderGeometry(0.3, 0.26, 0.9, 7);
    bin.translate(0, 0.45, 0);
    return { bollard: new THREE.CylinderGeometry(0.11, 0.13, 0.9, 6), bin };
  }, []);
  return (
    <>
      <NearMany list={bollards} radius={radius} name="Bollard">
        <primitive object={shapes.bollard} attach="geometry" />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      <NearMany list={bins} radius={radius} name="Bin">
        <primitive object={shapes.bin} attach="geometry" />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      <NearMany list={vending} radius={radius} name="Vending machine">
        <boxGeometry />
        <primitive object={mats.body} attach="material" />
      </NearMany>
      <NearMany list={fronts} radius={radius} name="Vending machine (front)">
        <planeGeometry />
        <primitive object={mats.front} attach="material" />
      </NearMany>
    </>
  );
}

/**
 * Soft halos round the lights, for phones, where a bloom pass costs too much: one point sprite per light, additive,
 * sized in metres, fading out with distance. All of them in one draw call.
 */
export function Halos({ halos }: { halos: Halo[] }) {
  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(halos.length * 3);
    const col = new Float32Array(halos.length * 3);
    const size = new Float32Array(halos.length);
    const strength = new Float32Array(halos.length);
    const c = new THREE.Color();
    halos.forEach((h, i) => {
      pos.set([h.x, h.y, h.z], i * 3);
      c.set(h.col);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = h.size;
      strength[i] = h.k ?? 1;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geometry.setAttribute('strength', new THREE.BufferAttribute(strength, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: { map: { value: glowSprite() }, glow: { value: 1 }, halfH: { value: 400 } },
      vertexShader: `
        attribute vec3 color; attribute float size; attribute float strength;
        uniform float halfH;
        varying vec3 vCol; varying float vFade;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = -mv.z;
          vCol = color;
          // fade in past a few metres (no glare in your face) and out into the fog
          vFade = strength * smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(35.0, 80.0, d));
          gl_PointSize = min(128.0, size * projectionMatrix[1][1] * halfH / max(d, 0.1));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform float glow;
        varying vec3 vCol; varying float vFade;
        void main(){
          float a = texture2D(map, gl_PointCoord).a * vFade * glow;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vCol * a, 1.0);
        }`,
    });
    return { geometry, material };
  }, [halos]);
  useEffect(() => onEnv(() => (material.uniforms.glow.value = env.num.litWindows * 0.33)), [material]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ gl }) => {
    material.uniforms.halfH.value = gl.domElement.height / 2;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
