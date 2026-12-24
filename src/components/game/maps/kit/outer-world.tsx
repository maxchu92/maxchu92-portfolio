'use client';

/*
 * Past the edge of the map the city turns digital: a dark ground ruled with a triangular neon grid that pulses
 * outward; in the first 100 m the real buildings and roads (from OpenStreetMap) as dark low-poly blocks outlined in
 * neon; beyond them the dummy city (skyline.tsx); thin beams of light rising out of the grid. Everything here is out
 * of bounds: it reads as the edge of a simulated world.
 *
 * Cheap: one plane (grid drawn in its shader), one mesh for the band's buildings, one for its roads, one line set
 * for all their outlines and the beams.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from '../../env';
import type { GameMap } from '../types';
import { outerBand } from './skyline';

const NEONS = ['#22f0ff', '#ff44aa', '#3dff8a', '#8a5cff', '#22f0ff'];

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** beams of light shooting up out of the grid, among the dummy city */
function buildBeams(half: number, band: number) {
  const r = rng(Math.floor(half * 97) + 3);
  const lp: number[] = [];
  const lc: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const dist = half + band + 10 + r() * 300;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    const h = 60 + r() * 180;
    c.set(NEONS[Math.floor(r() * NEONS.length)]);
    lp.push(x, 0, z, x, h, z);
    lc.push(c.r, c.g, c.b, c.r * 0.1, c.g * 0.1, c.b * 0.1);
  }
  return { lp, lc };
}

/**
 * The real buildings of the band (OpenStreetMap footprints, simplified): dark low-poly prisms, and their
 * outlines (roof edge, corners, a faint foot) added to the neon line set. Plus the band's roads, as dark flat shapes
 * with a neon kerb line.
 */
function buildOuter(map: GameMap, lp: number[], lc: number[]) {
  const p: number[] = [];
  const c: number[] = [];
  const col = new THREE.Color();
  const face = new THREE.Color();
  const seg = (a: number[], b: number[], k: number) => {
    lp.push(...a, ...b);
    lc.push(col.r * k, col.g * k, col.b * k, col.r * k, col.g * k, col.b * k);
  };
  (map.data.outer ?? []).forEach((b, i) => {
    const ring = b.r;
    if (ring.length < 3) return;
    col.set(NEONS[(i * 7) % NEONS.length]);
    face.set(['#1a2133', '#151b2b', '#1f2436', '#18202e'][i % 4]);
    const h = b.h;
    // walls
    for (let k = 0; k < ring.length; k++) {
      const [x0, z0] = ring[k];
      const [x1, z1] = ring[(k + 1) % ring.length];
      for (const v of [[x0, 0, z0], [x1, 0, z1], [x1, h, z1], [x0, 0, z0], [x1, h, z1], [x0, h, z0]]) {
        p.push(...v);
        c.push(face.r, face.g, face.b);
      }
      seg([x0, h, z0], [x1, h, z1], 1);
      seg([x0, 0.05, z0], [x1, 0.05, z1], 0.35);
      seg([x0, 0, z0], [x0, h, z0], 0.7);
    }
    // the roof
    const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const t of tris)
      for (const k of t) {
        p.push(ring[k][0], h, ring[k][1]);
        c.push(face.r * 1.3, face.g * 1.3, face.b * 1.3);
      }
  });
  const blocks = new THREE.BufferGeometry();
  blocks.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  blocks.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  blocks.computeVertexNormals();
  // roads: flat dark shapes just above the grid floor, a cyan line along their edges
  const rp: number[] = [];
  col.set('#22f0ff');
  for (const poly of map.data.outerRoads ?? []) {
    const [outer, ...holes] = poly;
    if (outer.length < 3) continue;
    const v2 = (r: [number, number][]) => r.map(([x, z]) => new THREE.Vector2(x, z));
    const all = [outer, ...holes];
    const flat = all.flat();
    const tris = THREE.ShapeUtils.triangulateShape(v2(outer), holes.map(v2));
    for (const t of tris) for (const k of t) rp.push(flat[k][0], 0.02, flat[k][1]);
    for (const r of all) for (let k = 0; k < r.length; k++) seg([r[k][0], 0.06, r[k][1]], [r[(k + 1) % r.length][0], 0.06, r[(k + 1) % r.length][1]], 0.45);
  }
  const roads = new THREE.BufferGeometry();
  roads.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  return { blocks, roads };
}

export function OuterWorld({ map }: { map: GameMap }) {
  const H = map.data.meta.half;
  const { ground, groundMat, peaks, peakMat, lines, lineMat, time, glow, roads, roadMat } = useMemo(() => {
    const time = { value: 0 };
    const glow = { value: 1 };
    const groundMat = new THREE.MeshBasicMaterial({ color: '#05070f', toneMapped: false });
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.uniforms.uGlow = glow;
      sh.uniforms.uHalf = { value: H };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nuniform float uTime;\nuniform float uGlow;\nuniform float uHalf;')
        .replace(
          'vec4 diffuseColor = vec4( diffuse, opacity );',
          `vec4 diffuseColor = vec4( diffuse, opacity );
          vec3 gridAdd = vec3(0.0);
          {
            // a triangular grid: lines along x, z and one diagonal, 14 m apart, crisp at any distance
            vec2 q = vWp.xz / 14.0;
            vec3 d = vec3(q.x, q.y, q.x + q.y);
            vec3 e = abs(fract(d + 0.5) - 0.5);
            vec3 w = fwidth(d);
            vec3 l = 1.0 - smoothstep(w * 0.4, w * 1.6, e);
            float line = max(max(l.x, l.y), l.z * 0.8);
            // a cell's colour: mostly cyan, some magenta
            vec2 cell = floor(q);
            float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
            vec3 col = h < 0.78 ? vec3(0.13, 0.94, 1.0) : vec3(1.0, 0.27, 0.67);
            float out_ = smoothstep(uHalf + 2.0, uHalf + 26.0, max(abs(vWp.x), abs(vWp.z)));
            // a pulse rolling outward from the city
            float r = length(vWp.xz);
            float pulse = 0.55 + 0.45 * smoothstep(0.7, 1.0, sin(r * 0.035 - uTime * 1.6));
            // the lines are added after the fog (they glow through the haze), fading only far out
            float far_ = 1.0 - smoothstep(220.0, 620.0, length(vWp.xz - cameraPosition.xz));
            gridAdd = col * (line * pulse * 0.9 + 0.02) * out_ * uGlow * far_;
          }`,
        )
        .replace('#include <fog_fragment>', '#include <fog_fragment>\n  gl_FragColor.rgb += gridAdd;');
    };
    groundMat.customProgramCacheKey = () => 'outerGround';
    const ground = new THREE.PlaneGeometry(H * 2 + 1400, H * 2 + 1400);
    ground.rotateX(-Math.PI / 2);
    const { lp, lc } = buildBeams(H, outerBand(map));
    const { blocks: peaks, roads } = buildOuter(map, lp, lc);
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lines.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    const peakMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const roadMat = new THREE.MeshBasicMaterial({ color: '#0a0e18' });
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, fog: false, transparent: true, opacity: 0.9 });
    return { ground, groundMat, peaks, peakMat, lines, lineMat, time, glow, roads, roadMat };
  }, [H, map]);
  useEffect(
    () =>
      onEnv(() => {
        const g = env.num.glow / 2.6; // 1 at night
        glow.value = 0.45 + g * 0.9;
        lineMat.color.setScalar(0.7 + g * 1.6);
        groundMat.color.copy(env.col.fog).multiplyScalar(0.25);
        roadMat.color.copy(env.col.fog).multiplyScalar(0.18);
      }),
    [groundMat, lineMat, roadMat, glow],
  );
  useFrame(({ clock }) => (time.value = clock.elapsedTime));
  useEffect(
    () => () => {
      ground.dispose();
      peaks.dispose();
      roads.dispose();
      roadMat.dispose();
      lines.dispose();
      groundMat.dispose();
      peakMat.dispose();
      lineMat.dispose();
    },
    [ground, peaks, roads, lines, groundMat, peakMat, roadMat, lineMat],
  );
  return (
    <>
      <mesh name="Digital void floor (out of bounds)" geometry={ground} material={groundMat} position={[0, -0.05, 0]} />
      <mesh name="Real building, outside the map (OpenStreetMap)" geometry={peaks} material={peakMat} />
      <mesh name="Road, outside the map (OpenStreetMap)" geometry={roads} material={roadMat} />
      <lineSegments name="Neon outlines and beams (out of bounds)" geometry={lines} material={lineMat} />
    </>
  );
}
