'use client';

/*
 * The dummy city past the edge of the map, beyond the real buildings of the band round it (outer-world.tsx): a street
 * grid of blocks, podiums with towers on them, dark with sparse windows and every box outlined in neon, like a
 * wireframe of the city; a blinking red light on the tallest. One draw call for the boxes, one for the outlines, one
 * for the lights.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from '../../env';
import type { GameMap } from '../types';
import type { Inst } from './town';
import { skylineTextures, worldBoxUV } from './textures';

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

const TONES = ['#2a3248', '#232b40', '#30384e', '#22323c', '#2c2a42', '#33333f'];
/** the towers past the map edge are outlined in neon, like a wireframe of the city */
const EDGE = ['#22f0ff', '#22f0ff', '#ff44aa', '#3dff8a', '#8a5cff'];

/** the real buildings fill the first metres past the edge (outer-world.tsx; meta.band says how many, 50 without it); the dummy city starts after them */
export const outerBand = (map: GameMap) => map.data.meta.band ?? 50;

/**
 * A dummy city past the band: a street grid of blocks, each a podium filling most of the block with one or two
 * towers rising from it (so neighbouring masses read as connected buildings), taller further out. Some blocks are
 * left empty, as plazas.
 */
function placeTowers(half: number, band: number, reach: number) {
  const r = rng(Math.floor(half * 1000) + 7);
  const towers: Inst[] = [];
  const lights: Inst[] = [];
  const inner = half + band + 4;
  const CELL = 46;
  const STREET = 12;
  const w = CELL - STREET;
  const n = Math.ceil((half + reach) / CELL);
  const tone = () => TONES[Math.floor(r() * TONES.length)];
  for (let i = -n; i < n; i++)
    for (let j = -n; j < n; j++) {
      const cx = i * CELL + CELL / 2;
      const cz = j * CELL + CELL / 2;
      const d = Math.max(Math.abs(cx), Math.abs(cz));
      if (d - w / 2 < inner || d > half + reach) continue;
      if (r() < 0.1) continue;
      const far = d - half;
      const ph = 5 + r() * 9;
      const pw = w * (0.8 + r() * 0.2);
      const pd = w * (0.8 + r() * 0.2);
      towers.push({ x: cx, y: ph / 2, z: cz, sx: pw, sy: ph, sz: pd, yaw: 0, col: tone() });
      const k = r() < 0.45 ? 2 : 1;
      for (let t = 0; t < k; t++) {
        const tw = w * (0.28 + r() * 0.3);
        const td = w * (0.28 + r() * 0.3);
        const tx = cx + (r() - 0.5) * (pw - tw);
        const tz = cz + (r() - 0.5) * (pd - td);
        const th = ph + 14 + r() * r() * 80 + far * 0.18;
        towers.push({ x: tx, y: th / 2, z: tz, sx: tw, sy: th, sz: td, yaw: 0, col: tone() });
        if (th > 55) lights.push({ x: tx, y: th + 0.6, z: tz, sx: 0.9, sy: 0.9, sz: 0.9, yaw: 0 });
      }
    }
  return { towers, lights };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function fill(mesh: THREE.InstancedMesh, list: Inst[]) {
  list.forEach((it, i) => {
    mesh.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q.identity(), _s.set(it.sx, it.sy, it.sz)));
    if (it.col) mesh.setColorAt(i, _c.set(it.col));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** each tower's twelve box edges as line segments, coloured per tower */
function towerEdges(towers: Inst[]) {
  const p: number[] = [];
  const c: number[] = [];
  const col = new THREE.Color();
  towers.forEach((t, i) => {
    col.set(EDGE[i % EDGE.length]);
    const xs = [t.x - t.sx / 2, t.x + t.sx / 2];
    const zs = [t.z - t.sz / 2, t.z + t.sz / 2];
    const ys = [0, t.sy];
    const seg = (a: number[], b: number[], k: number) => {
      p.push(...a, ...b);
      c.push(col.r * k, col.g * k, col.b * k, col.r * k, col.g * k, col.b * k);
    };
    for (const y of ys) {
      seg([xs[0], y, zs[0]], [xs[1], y, zs[0]], y ? 1 : 0.4);
      seg([xs[1], y, zs[0]], [xs[1], y, zs[1]], y ? 1 : 0.4);
      seg([xs[1], y, zs[1]], [xs[0], y, zs[1]], y ? 1 : 0.4);
      seg([xs[0], y, zs[1]], [xs[0], y, zs[0]], y ? 1 : 0.4);
    }
    for (const x of xs) for (const z of zs) seg([x, 0, z], [x, t.sy, z], 0.8);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

export function Skyline({ map, low }: { map: GameMap; low: boolean }) {
  const { towerMesh, lightMesh, towerMat, lightMat, edges, edgeMat } = useMemo(() => {
    const { towers, lights } = placeTowers(map.data.meta.half, outerBand(map), low ? 230 : 380);
    const edges = towerEdges(towers);
    const edgeMat = new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
    const tex = skylineTextures();
    const towerMat = worldBoxUV(new THREE.MeshLambertMaterial({ map: tex.map, emissiveMap: tex.emissive, emissive: '#ffffff' }), [16, 14], 0.5);
    const lightMat = new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false, fog: false });
    const towerMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, towers.length);
    const lightMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lightMat, Math.max(1, lights.length));
    fill(towerMesh, towers);
    fill(lightMesh, lights);
    lightMesh.count = lights.length;
    for (const m of [towerMesh, lightMesh]) {
      m.computeBoundingSphere();
      m.frustumCulled = false;
    }
    towerMesh.name = 'Background tower';
    lightMesh.name = 'Background tower light';
    return { towerMesh, lightMesh, towerMat, lightMat, edges, edgeMat };
  }, [map, low]);
  useEffect(
    () =>
      onEnv(() => {
        towerMat.emissiveIntensity = env.num.litWindows * 1.5;
        edgeMat.color.setScalar(0.6 + (env.num.glow / 2.6) * 1.4);
      }),
    [towerMat, edgeMat],
  );
  useEffect(
    () => () => {
      for (const m of [towerMesh, lightMesh]) m.geometry.dispose();
      towerMat.dispose();
      lightMat.dispose();
      edges.dispose();
      edgeMat.dispose();
    },
    [towerMesh, lightMesh, towerMat, lightMat, edges, edgeMat],
  );
  // the warning lights blink slowly, all together, and are dimmer by day
  const red = useMemo(() => new THREE.Color('#ff3b3b'), []);
  useFrame(({ clock }) => {
    const on = Math.sin(clock.elapsedTime * 1.6) > 0.2;
    lightMat.color.copy(red).multiplyScalar(on ? 0.6 + env.num.litWindows * 2.4 : 0.08);
  });
  return (
    <>
      <primitive object={towerMesh} />
      <primitive object={lightMesh} />
      <lineSegments name="Background tower outline" geometry={edges} material={edgeMat} />
    </>
  );
}
