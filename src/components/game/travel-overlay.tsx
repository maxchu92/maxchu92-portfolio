'use client';

/*
 * The fast-travel clock. There is no loading screen: the digital particles round your character are the
 * transition (see travel.tsx). Out - you dissolve into cubes streaming upward; a brief beat while the jump
 * happens; in - cubes rain down and rebuild you at the destination.
 */
import { useEffect, useRef } from 'react';
import { game } from './state';
import { type DistrictId } from './world-data';
import { sfx } from '@/lib/sfx';
import { TRAVEL_HOLD, TRAVEL_IN, TRAVEL_OUT } from './travel';

/** start a fast travel (ignored if one is already running) */
export function startTravel(id: DistrictId) {
  if (game.travel.phase !== 'idle') return;
  game.travel.phase = 'out';
  sfx.travelOut();
  game.travel.t = 0;
  game.travel.to = id;
  game.keys.clear();
}

export default function TravelClock({ onArrive }: { onArrive: (id: DistrictId) => void }) {
  const arrive = useRef(onArrive);
  arrive.current = onArrive;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const tr = game.travel;
      if (tr.phase === 'idle') return;
      tr.t += reduced ? dt * 3 : dt;
      if (tr.phase === 'out' && tr.t >= TRAVEL_OUT) {
        tr.phase = 'hold';
        tr.t = 0;
        arrive.current(tr.to as DistrictId);
      } else if (tr.phase === 'hold' && tr.t >= TRAVEL_HOLD) {
        tr.phase = 'in';
        tr.t = 0;
        sfx.travelIn();
      } else if (tr.phase === 'in' && tr.t >= TRAVEL_IN) {
        tr.phase = 'idle';
        tr.t = 0;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return null;
}
