'use client';

/*
 * What you're pointing at that isn't a stand: shop signboards, the green street signs and the rooftop LED
 * billboards. A ray from the camera through the middle of the view is tested against each board's rectangle
 * (a few times a second is plenty); the nearest hit is shown in a tooltip by the cursor.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import copy from '@/data/game-page.json';
import { BILLBOARDS, SIGNBOARDS } from './city-data';
import { SIGNPOSTS } from './world-data';
import { ADS } from './textures';
import { game } from './state';

export type Pointing = { id: string; kind: 'shop' | 'street' | 'billboard'; name: string; sub: string; about: string };

type Target = { x: number; y: number; z: number; rot: number; hw: number; hh: number; info: (t: number) => Pointing };

const P = copy.pointing;
const SHOPS = P.shops as Record<string, string>;
const STREETS = copy.streets as Record<string, { name: string; malay: string; hint: string }>;
const REACH = 32;

export default function Pointer() {
  const { camera } = useThree();
  const targets = useMemo<Target[]>(() => {
    const out: Target[] = [];
    SIGNBOARDS.forEach((b, i) =>
      out.push({ x: b.x, y: b.y, z: b.z, rot: b.rot, hw: 1.95, hh: 0.55, info: () => ({ id: `shop-${i}`, kind: 'shop', name: b.name, sub: b.sub, about: SHOPS[b.name] ?? '' }) })
    );
    SIGNPOSTS.forEach((s) => {
      const st = STREETS[s.id];
      if (!st) return;
      out.push({ x: s.x, y: 3.05, z: s.z, rot: s.rot, hw: 1.2, hh: 0.6, info: () => ({ id: `street-${s.id}`, kind: 'street', name: st.name, sub: st.malay, about: st.hint.replace(/^↑\s*/, 'Leads to: ') }) });
    });
    BILLBOARDS.forEach((b, i) =>
      out.push({
        x: b.x,
        y: b.y,
        z: b.z,
        rot: b.rot,
        hw: b.w / 2,
        hh: b.h / 2,
        info: (t) => {
          // the screens cycle through the adverts every 5 s, like the billboards themselves
          const ad = ADS[((b.ad % ADS.length) + Math.floor(t / 5)) % ADS.length];
          return { id: `ad-${i}-${ad.title}`, kind: 'billboard', name: ad.title, sub: '', about: ad.sub };
        },
      })
    );
    return out;
  }, []);

  const tmp = useMemo(() => ({ o: new THREE.Vector3(), d: new THREE.Vector3() }), []);
  const next = useRef(0);
  const last = useRef<string | null>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (t < next.current) return;
    next.current = t + 0.12;
    let best: Pointing | null = null;
    const free = game.mode === 'play' && !game.frozen && !game.paused && game.travel.phase === 'idle' && !game.nearby;
    if (free) {
      camera.getWorldPosition(tmp.o);
      camera.getWorldDirection(tmp.d);
      let bestT = REACH;
      for (const g of targets) {
        // the board's plane: facing (sin rot, 0, cos rot) through its centre
        const nx = Math.sin(g.rot);
        const nz = Math.cos(g.rot);
        const denom = tmp.d.x * nx + tmp.d.z * nz;
        if (Math.abs(denom) < 1e-4) continue;
        const k = ((g.x - tmp.o.x) * nx + (g.z - tmp.o.z) * nz) / denom;
        if (k <= 0.3 || k >= bestT) continue;
        const hx = tmp.o.x + tmp.d.x * k - g.x;
        const hy = tmp.o.y + tmp.d.y * k - g.y;
        const hz = tmp.o.z + tmp.d.z * k - g.z;
        // across the board (along the wall) and up it
        const along = hx * nz - hz * nx;
        if (Math.abs(along) > g.hw || Math.abs(hy) > g.hh) continue;
        bestT = k;
        best = g.info(t);
      }
    }
    const id = best?.id ?? null;
    if (id !== last.current) {
      last.current = id;
      game.onPointing?.(best);
    }
  });
  return null;
}
