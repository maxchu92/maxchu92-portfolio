'use client';

/*
 * Fast travel in the 3D town: a column of digital cubes streaming up off you as you dissolve out, then
 * raining down to rebuild you at the other end. (The travel points themselves are only marked on the map.)
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { game } from './state';

export const TRAVEL_OUT = 1.1;
export const TRAVEL_HOLD = 0.15;
export const TRAVEL_IN = 1.1;

const N = 260;
const COLS = ['#5ef6ff', '#5ef6ff', '#ffffff', '#ff3fd1', '#7dff6a'];

export function TravelParticles() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(
    () =>
      Array.from({ length: N }, () => ({
        a: Math.random() * Math.PI * 2,
        r: 0.15 + Math.random() * 0.55,
        h: Math.random() * 1.85,
        sp: 2 + Math.random() * 5,
        s: 0.035 + Math.random() * 0.075,
        delay: Math.random() * 0.45,
      })),
    []
  );
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  const coloured = useRef(false);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const im = mesh.current;
    if (!im) return;
    if (!coloured.current) {
      coloured.current = true;
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) im.setColorAt(i, c.set(COLS[i % COLS.length]).multiplyScalar(2.2));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    const tr = game.travel;
    const on = tr.phase === 'out' || tr.phase === 'in';
    im.visible = on;
    if (!on) return;
    const pl = game.player;
    const out = tr.phase === 'out';
    const dur = out ? TRAVEL_OUT : TRAVEL_IN;
    parts.forEach((pt, i) => {
      // out: cubes peel off you and stream upward; in: they rain down and settle into you
      let k = Math.min(1, Math.max(0, (tr.t / dur - pt.delay) / (1 - pt.delay)));
      if (!out) k = 1 - k;
      const y = pl.y + pt.h + k * k * pt.sp;
      const r = pt.r * (1 + k * 1.5);
      p.set(pl.x + Math.cos(pt.a + k * 2) * r, y, pl.z + Math.sin(pt.a + k * 2) * r);
      const vis = k > 0.001 && k < 0.999 ? 1 : 0;
      sc.setScalar(pt.s * vis * (1 - k * 0.6));
      m.compose(p, q, sc);
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, N]} material={mat} frustumCulled={false} visible={false}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}
