'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { setIndoors, setListener, setRainLevel, setSubway } from '@/lib/sfx';
import { isIndoors, MONORAIL, MONORAIL_PILLARS } from './city-data';
import { game } from './state';
import { STATION } from './layout';
import { labelTexture } from './textures';

/* The monorail over the streets, and a KL-style skyline on the horizon. */

/* ---------------------------------------------------------------- monorail */

/** the train's top speed (m/s), mid-line: the ease's peak slope × the run length × 2 trips per period */
const TOP_SPEED = ((MONORAIL.z1 - MONORAIL.z0 - 24) * 4) / 46;

function Monorail() {
  const train = useRef<THREE.Group>(null);
  const len = MONORAIL.z1 - MONORAIL.z0;
  const strip = useGlowMaterial('#7fd8ff', 0.75);
  const windows = useGlowMaterial('#fff2d6', 0.55);
  const underGlow = useGlowMaterial('#3f6dff', 0.9);

  const lastZ = useRef<number | null>(null);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }, dt) => {
    const g = train.current;
    if (!g) return;
    // back and forth along the line, easing in and out at each end like it's pulling into a station
    const period = 46;
    const ph = (clock.elapsedTime % period) / period;
    const k = ph < 0.5 ? ph * 2 : 2 - ph * 2;
    const s = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    g.position.z = MONORAIL.z0 + 12 + s * (len - 24);
    // sound: the ears are the camera; the rumble rides the train, louder the faster it goes
    camera.getWorldDirection(fwd);
    setListener(camera.position.x, camera.position.y, camera.position.z, fwd.x, fwd.y, fwd.z);
    const v = lastZ.current === null || dt <= 0 ? 0 : Math.abs(g.position.z - lastZ.current) / dt;
    lastZ.current = g.position.z;
    setSubway(g.position.x, g.position.y, g.position.z, v / TOP_SPEED);
    const { x, z } = game.player;
    setIndoors(isIndoors(x, z));
    setRainLevel(env.rain);
  });

  return (
    <group>
      {/* guideway beam with a blue light strip underneath */}
      <mesh position={[MONORAIL.x, MONORAIL.y, (MONORAIL.z0 + MONORAIL.z1) / 2]}>
        <boxGeometry args={[1.2, 1.2, len]} />
        <meshStandardMaterial color="#5c6170" roughness={0.7} />
      </mesh>
      <mesh position={[MONORAIL.x, MONORAIL.y - 0.62, (MONORAIL.z0 + MONORAIL.z1) / 2]} material={underGlow}>
        <boxGeometry args={[0.3, 0.04, len]} />
      </mesh>
      {MONORAIL_PILLARS.map((z) => (
        <group key={z} position={[MONORAIL.x, 0, z]}>
          <mesh position={[0, (MONORAIL.y - 0.6) / 2, 0]}>
            <boxGeometry args={[1.1, MONORAIL.y - 0.6, 1.1]} />
            <meshStandardMaterial color="#6b707d" roughness={0.8} />
          </mesh>
          <mesh position={[0, MONORAIL.y - 0.85, 0]}>
            <boxGeometry args={[2.6, 0.6, 1.6]} />
            <meshStandardMaterial color="#5c6170" roughness={0.8} />
          </mesh>
        </group>
      ))}
      {/* two-car train straddling the beam */}
      <group ref={train} position={[MONORAIL.x, MONORAIL.y + 0.6, 0]}>
        {[-5.6, 5.6].map((dz) => (
          <group key={dz} position={[0, 0, dz]}>
            <mesh position={[0, 1.45, 0]}>
              <boxGeometry args={[2.7, 2.6, 10.6]} />
              <meshStandardMaterial color="#e9edf3" roughness={0.35} metalness={0.2} />
            </mesh>
            {[-1, 1].map((s) => (
              <group key={s}>
                <mesh position={[s * 1.36, 1.75, 0]} material={windows}>
                  <boxGeometry args={[0.02, 0.8, 9.4]} />
                </mesh>
                <mesh position={[s * 1.36, 0.6, 0]} material={strip}>
                  <boxGeometry args={[0.02, 0.12, 10.4]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[1.8, 0.6, 10]} />
              <meshStandardMaterial color="#2a3a7a" roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/* ---------------------------------------------------------------- skyline */

/** a tall canvas of lit office windows, tiled up the skyline towers */
function windowsTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      if (Math.random() < 0.35) {
        ctx.fillStyle = Math.random() < 0.7 ? '#ffe9c4' : '#cfe6ff';
        ctx.fillRect(x + 2, y + 2, 4, 4);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Part = { r0: number; r1: number; h: number; seg: number; y: number };

function Tower({ x, z, parts, crown, beam }: { x: number; z: number; parts: Part[]; crown?: string; beam?: string }) {
  const tex = useMemo(() => {
    const t = windowsTexture();
    t.repeat.set(parts[0].seg * 1.5, parts[0].h / 20);
    return t;
  }, [parts]);
  const body = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#0d1020', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.6, fog: false, roughness: 0.6 }),
    [tex]
  );
  useEffect(
    () =>
      onEnv(() => {
        // silhouettes darker than the haze by night, grey-blue glass by day; windows fade out in daylight
        body.color.copy(env.col.fog).multiplyScalar(0.55 + env.day * 0.25);
        body.emissiveIntensity = (1 - env.day) * 0.9 + 0.05;
      }),
    [body]
  );
  const crownMat = useGlowMaterial(crown ?? '#ffffff', 0.9, useMemo(() => ({ fog: false }), []));
  const beamMat = useGlowMaterial(beam ?? '#ffffff', 0.35, useMemo(() => ({ fog: false, transparent: true, opacity: 0.35, depthWrite: false }), []));
  useEffect(() => onEnv(() => (beamMat.opacity = (1 - env.day) * 0.35)), [beamMat]);
  const top = parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
  return (
    <group position={[x, 0, z]}>
      {parts.map((p, i) => (
        <mesh key={i} position={[0, p.y + p.h / 2, 0]} material={body}>
          <cylinderGeometry args={[p.r1, p.r0, p.h, p.seg]} />
        </mesh>
      ))}
      {crown && (
        <mesh position={[0, top + 4, 0]} material={crownMat}>
          <cylinderGeometry args={[0.6, parts[parts.length - 1].r1 * 0.9, 8, 8]} />
        </mesh>
      )}
      {beam && (
        <mesh position={[0, top + 90, 0]} material={beamMat}>
          <cylinderGeometry args={[6, 0.6, 170, 12, 1, true]} />
        </mesh>
      )}
    </group>
  );
}

/** twin towers: tapering tiers, spires, and a sky bridge between them */
function TwinTowers({ x, z }: { x: number; z: number }) {
  const tiers: Part[] = [
    { r0: 9, r1: 8.5, h: 90, seg: 16, y: 0 },
    { r0: 8, r1: 7, h: 40, seg: 16, y: 90 },
    { r0: 6.5, r1: 5, h: 25, seg: 16, y: 130 },
    { r0: 4.5, r1: 3, h: 15, seg: 16, y: 155 },
  ];
  const spire = useGlowMaterial('#cfe0ff', 0.8, useMemo(() => ({ fog: false }), []));
  return (
    <group>
      {[-13, 13].map((dx) => (
        <group key={dx}>
          <Tower x={x + dx} z={z} parts={tiers} />
          <mesh position={[x + dx, 195, z]} material={spire}>
            <cylinderGeometry args={[0.15, 1.2, 50, 8]} />
          </mesh>
        </group>
      ))}
      <mesh position={[x, 78, z]}>
        <boxGeometry args={[18, 3, 3]} />
        <meshBasicMaterial color="#0d1020" fog={false} />
      </mesh>
    </group>
  );
}

function Skyline() {
  const needle = useGlowMaterial('#ff3fae', 0.9, useMemo(() => ({ fog: false }), []));
  return (
    <group>
      {/* the twin towers to the north-west, the tallest tower with a red crown and a light beam to the north-east */}
      <TwinTowers x={-95} z={-215} />
      <Tower x={85} z={-230} parts={[{ r0: 13, r1: 9, h: 220, seg: 6, y: 0 }]} crown="#ff3030" beam="#9fd0ff" />
      {/* the telecom tower with its pink needle, to the west */}
      <Tower x={-210} z={-60} parts={[{ r0: 3, r1: 2.6, h: 120, seg: 10, y: 0 }, { r0: 9, r1: 9, h: 14, seg: 16, y: 120 }]} />
      <mesh position={[-210, 175, -60]} material={needle}>
        <cylinderGeometry args={[0.2, 1.2, 70, 8]} />
      </mesh>
      {/* a ring of plainer towers so the horizon is never empty */}
      {Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2 + 0.2;
        const r = 190 + ((i * 37) % 40);
        const h = 70 + ((i * 53) % 90);
        return <Tower key={i} x={Math.cos(a) * r} z={Math.sin(a) * r} parts={[{ r0: 10, r1: 9, h, seg: 4, y: 0 }]} crown={i % 4 === 0 ? '#ffb01a' : undefined} />;
      })}
    </group>
  );
}

/* ---------------------------------------------------------------- the monorail station */

/**
 * The station over the north-south road just south of the junction: a deck spanning both carriageways on
 * the median pillars and two outer columns, platform-edge lights each side of the beam, glass screens, a
 * long curved metal roof, the station name at each end, and a covered stair tube down to the east pavement.
 */
function Station({ font }: { font: string }) {
  const S = STATION;
  const L = S.z1 - S.z0;
  const CZ = (S.z0 + S.z1) / 2;
  const edge = useGlowMaterial('#ffd23f', 0.8);
  const roofGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true, -Math.PI / 2, Math.PI);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  const name = useMemo(() => new THREE.MeshBasicMaterial({ map: labelTexture(S.name, font, '#ffffff', '#1f4fa8', 1024, 160), toneMapped: false }), [font, S.name]);
  useEffect(() => onEnv(() => name.color.setScalar(0.7 + env.num.glow * 0.4)), [name]);
  const stairLen = Math.hypot(S.stair.z1 - S.stair.z0, S.y);
  const stairTilt = Math.atan2(S.y, S.stair.z1 - S.stair.z0);
  return (
    <group>
      {/* deck and its underside */}
      <mesh position={[0, S.y - 0.35, CZ]}>
        <boxGeometry args={[S.half * 2 + 0.6, 0.7, L]} />
        <meshStandardMaterial color="#8d929c" roughness={0.75} />
      </mesh>
      {S.columns.flatMap((z) =>
        [-1, 1].map((s) => (
          <mesh key={`${z}${s}`} position={[s * S.half, (S.y - 0.7) / 2, z]}>
            <boxGeometry args={[0.8, S.y - 0.7, 0.8]} />
            <meshStandardMaterial color="#7a7f8a" roughness={0.8} />
          </mesh>
        ))
      )}
      {/* platform edges either side of the beam, and the glass screens along the outer edges */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 1.75, S.y + 0.02, CZ]} material={edge}>
            <boxGeometry args={[0.12, 0.04, L - 1]} />
          </mesh>
          <mesh position={[s * (S.half + 0.2), S.y + 1.1, CZ]}>
            <boxGeometry args={[0.06, 2.2, L]} />
            <meshPhysicalMaterial color="#bfe6ff" transparent opacity={0.22} roughness={0.05} />
          </mesh>
        </group>
      ))}
      {/* the curved roof */}
      <mesh geometry={roofGeo} position={[0, S.y + 3.2, CZ]} scale={[S.half + 0.9, 2.8, L + 2]}>
        <meshStandardMaterial color="#c7ccd4" metalness={0.75} roughness={0.3} side={THREE.DoubleSide} />
      </mesh>
      {/* the name at both ends, under the roof */}
      {[S.z0 - 1, S.z1 + 1].map((z, i) => (
        <mesh key={z} position={[0, S.y + 2.6, z]} rotation-y={i === 0 ? Math.PI : 0} material={name}>
          <planeGeometry args={[7, 1.1]} />
        </mesh>
      ))}
      {/* the covered stair down to the east pavement: a tilted tube over a flight of steps */}
      <group position={[(S.stair.x0 + S.stair.x1) / 2, S.y / 2, (S.stair.z0 + S.stair.z1) / 2]} rotation-x={stairTilt}>
        <mesh>
          <boxGeometry args={[S.stair.x1 - S.stair.x0, 0.3, stairLen]} />
          <meshStandardMaterial color="#6f737c" roughness={0.8} />
        </mesh>
        <mesh geometry={roofGeo} position={[0, 0.2, 0]} scale={[1.25, 2.2, stairLen]}>
          <meshStandardMaterial color="#c7ccd4" metalness={0.75} roughness={0.3} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export default function Landmarks({ font }: { font: string }) {
  return (
    <>
      <Monorail />
      <Station font={font} />
      <Skyline />
    </>
  );
}
