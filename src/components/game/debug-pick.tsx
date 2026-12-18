'use client';

/*
 * Debug mode: names the model under the crosshair. A few times a second it casts a ray from the middle of the view
 * and reports the first visible mesh it hits (skipping the player, effects and anything marked userData.noPick):
 * the mesh's name (or its nearest named parent), which instance for instanced meshes, and, for the town's merged
 * meshes, which building footprint the hit is in. Costs nothing while debug mode is off.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { game, type DebugLook } from './state';
import { MAP } from './world';
import { inside } from './maps/kit/map-data';

const EVERY = 0.2; // seconds between rays
const REACH = 300;

/** the first ancestor (or the object itself) with a name, and whether anything on the way says not to pick it */
function describe(o: THREE.Object3D) {
  let name = '';
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (p.userData.noPick || !p.visible) return null;
    if (!name && p.name) name = p.name;
  }
  return name || `unnamed ${o.type}${(o as THREE.Mesh).geometry ? ` (${(o as THREE.Mesh).geometry.type})` : ''}`;
}

/** the building whose footprint holds this point (pushed a little into the surface it hit), if any */
function buildingAt(p: THREE.Vector3, n: THREE.Vector3 | undefined) {
  const x = p.x - (n?.x ?? 0) * 0.4;
  const z = p.z - (n?.z ?? 0) * 0.4;
  for (const b of MAP.buildings) {
    if (p.y > b.h + 6 || p.y < b.min - 1) continue;
    if (inside(b.r, x, z)) return b;
  }
  return null;
}

export default function DebugPick() {
  const { camera, scene } = useThree();
  const ray = useMemo(() => {
    const r = new THREE.Raycaster();
    r.far = REACH;
    return r;
  }, []);
  const centre = useMemo(() => new THREE.Vector2(0, 0), []);
  const n = useMemo(() => new THREE.Vector3(), []);
  const wait = useRef(0);
  const last = useRef('');

  useFrame((_, dt) => {
    if (!game.debug || !game.onDebugLook) {
      last.current = '';
      return;
    }
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = EVERY;
    ray.setFromCamera(centre, camera);
    let look: DebugLook | null = null;
    for (const hit of ray.intersectObjects(scene.children, true)) {
      const o = hit.object;
      if (!(o as THREE.Mesh).isMesh || o.type === 'Line2') continue;
      const name = describe(o);
      if (!name) continue;
      const parts: string[] = [];
      if (hit.instanceId !== undefined) parts.push(`#${hit.instanceId}`);
      if (hit.face) n.copy(hit.face.normal).transformDirection(o.matrixWorld);
      const b = buildingAt(hit.point, hit.face ? n : undefined);
      if (b) parts.push(`building ${b.id} · ${b.t} · ${b.h.toFixed(1)} m tall`);
      look = { name, detail: parts.join(' · '), dist: hit.distance, x: hit.point.x, y: hit.point.y, z: hit.point.z };
      break;
    }
    const key = look ? `${look.name}|${look.detail}|${look.dist.toFixed(1)}` : '';
    if (key === last.current) return;
    last.current = key;
    game.onDebugLook(look);
  });
  return null;
}
