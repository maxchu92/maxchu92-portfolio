'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { setIndoors, setListener, setRainLevel, setSubway } from '@/lib/sfx';
import { isIndoors, MONORAIL, MONORAIL_PILLARS, SI_FRAME } from './city-data';
import { game } from './state';
import { STATION } from './layout';
import { labelTexture } from './textures';
import { cyl, rbox } from './shapes';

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
  // the guideway: a rounded-rectangle beam profile run the length of the line
  const beam = useMemo(() => {
    const w = 1.2;
    const h = 1.3;
    const r = 0.22;
    const p = new THREE.Shape();
    p.moveTo(-w / 2 + r, -h / 2);
    p.lineTo(w / 2 - r, -h / 2);
    p.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    p.lineTo(w / 2, h / 2 - r);
    p.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    p.lineTo(-w / 2 + r, h / 2);
    p.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    p.lineTo(-w / 2, -h / 2 + r);
    p.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const g = new THREE.ExtrudeGeometry(p, { depth: len, bevelEnabled: false, curveSegments: 5 });
    g.translate(0, 0, -len / 2);
    return g;
  }, [len]);
  // a car: a rounded body, with sloped noses on the end cars
  const body = useMemo(() => rbox(2.7, 2.6, 10.6, 0.45, 4), []);

  const lastZ = useRef<number | null>(null);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  const trainW = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, camera }, dt) => {
    const g = train.current;
    if (!g) return;
    // back and forth along the line, easing in and out at each end like it's pulling into a station
    const period = 46;
    const ph = (clock.elapsedTime % period) / period;
    const k = ph < 0.5 ? ph * 2 : 2 - ph * 2;
    const s = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    g.position.z = MONORAIL.z0 + 12 + s * (len - 24);
    g.getWorldPosition(trainW);
    // sound: the ears are the camera; the rumble rides the train, louder the faster it goes
    camera.getWorldDirection(fwd);
    setListener(camera.position.x, camera.position.y, camera.position.z, fwd.x, fwd.y, fwd.z);
    const v = lastZ.current === null || dt <= 0 ? 0 : Math.abs(g.position.z - lastZ.current) / dt;
    lastZ.current = g.position.z;
    setSubway(trainW.x, trainW.y, trainW.z, v / TOP_SPEED);
    const { x, z } = game.player;
    setIndoors(isIndoors(x, z));
    setRainLevel(env.rain);
  });

  return (
    <group>
      {/* guideway beam with a blue light strip underneath */}
      <mesh position={[MONORAIL.x, MONORAIL.y, (MONORAIL.z0 + MONORAIL.z1) / 2]} geometry={beam}>
        <meshStandardMaterial color="#5c6170" roughness={0.7} />
      </mesh>
      <mesh position={[MONORAIL.x, MONORAIL.y - 0.62, (MONORAIL.z0 + MONORAIL.z1) / 2]} material={underGlow}>
        <boxGeometry args={[0.3, 0.04, len]} />
      </mesh>
      {MONORAIL_PILLARS.map((z) => (
        <group key={z} position={[MONORAIL.x, 0, z]}>
          {/* a round column flaring at the foot, a rounded cross-head under the beam */}
          <mesh position={[0, (MONORAIL.y - 0.6) / 2, 0]} geometry={cyl(0.52, 0.6, MONORAIL.y - 0.6, 24)}>
            <meshStandardMaterial color="#6b707d" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.25, 0]} geometry={cyl(0.78, 0.86, 0.5, 24)}>
            <meshStandardMaterial color="#5c6170" roughness={0.8} />
          </mesh>
          <mesh position={[0, MONORAIL.y - 0.95, 0]} geometry={rbox(2.6, 0.7, 1.6, 0.2, 3)}>
            <meshStandardMaterial color="#5c6170" roughness={0.8} />
          </mesh>
        </group>
      ))}
      {/* two-car train straddling the beam */}
      <group ref={train} position={[MONORAIL.x, MONORAIL.y + 0.6, 0]}>
        {[-5.6, 5.6].map((dz) => (
          <group key={dz} position={[0, 0, dz]}>
            <mesh position={[0, 1.45, 0]} geometry={body}>
              <meshStandardMaterial color="#e9edf3" roughness={0.35} metalness={0.2} />
            </mesh>
            {/* the driver's end: a sloped, glazed nose */}
            <mesh position={[0, 1.55, dz > 0 ? 5.45 : -5.45]} rotation-x={dz > 0 ? 0.5 : -0.5} geometry={rbox(2.5, 1.5, 0.7, 0.3, 4)}>
              <meshStandardMaterial color="#1b2733" roughness={0.1} metalness={0.4} />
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
            <mesh position={[0, 0.1, 0]} geometry={rbox(1.8, 0.6, 10, 0.2, 3)}>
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
 * long curved metal roof, the station name at each end, and covered stair tubes down to both pavements.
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
  const stairLen = Math.hypot(S.stairs[0].z1 - S.stairs[0].z0, S.y);
  const stairTilt = Math.atan2(S.y, S.stairs[0].z1 - S.stairs[0].z0);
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
      {/* the covered stairs down to each pavement: a tilted tube over a flight of steps */}
      {S.stairs.map((st) => (
        <group key={st.x0} position={[(st.x0 + st.x1) / 2, S.y / 2, (st.z0 + st.z1) / 2]} rotation-x={stairTilt}>
          <mesh>
            <boxGeometry args={[st.x1 - st.x0, 0.3, stairLen]} />
            <meshStandardMaterial color="#6f737c" roughness={0.8} />
          </mesh>
          <mesh geometry={roofGeo} position={[0, 0.2, 0]} scale={[1.25, 2.2, stairLen]}>
            <meshStandardMaterial color="#c7ccd4" metalness={0.75} roughness={0.3} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
      {/* a glass entrance box at the foot of each stair, with the station name over it */}
      {S.stairs.map((st) => (
        <group key={`e${st.x0}`} position={[(st.x0 + st.x1) / 2, 0, st.z1 + 1.2]}>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[2.6, 2.8, 2.2]} />
            <meshPhysicalMaterial color="#bfe6ff" transparent opacity={0.25} roughness={0.05} />
          </mesh>
          <mesh position={[0, 2.95, 0]}>
            <boxGeometry args={[2.9, 0.3, 2.5]} />
            <meshStandardMaterial color="#1f4fa8" roughness={0.5} />
          </mesh>
          <mesh position={[0, 2.95, 1.26]} material={name}>
            <planeGeometry args={[2.6, 0.26]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ---------------------------------------------------------------- the sign under the track, the pillar screens */

/**
 * A long double-sided LED banner hung right under the guideway over the junction's north side, the way the
 * real one hangs over the crossing: the place name, then a slow scroll of words about the portfolio.
 */
function bannerTexture(font: string, words: string[]) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 192;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 2048, 0);
  grad.addColorStop(0, '#12082a');
  grad.addColorStop(0.5, '#1d0b3d');
  grad.addColorStop(1, '#12082a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2048, 192);
  g.font = `800 96px ${font}`;
  g.textBaseline = 'middle';
  let x = 40;
  words.forEach((w, i) => {
    g.fillStyle = ['#ffffff', '#ff3fd1', '#5ef6ff', '#ffd23f'][i % 4];
    g.fillText(w, x, 100);
    x += g.measureText(w).width + 90;
  });
  // LED rows
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 2048, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function TrackSign({ font }: { font: string }) {
  const tex = useMemo(() => bannerTexture(font, ['BUKIT BINTANG', '·', 'SELAMAT DATANG', '·', 'WALK THROUGH MY WORK', '·']), [font]);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), [tex]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.75 + env.num.glow * 0.45)), [mat]);
  useFrame((_, dt) => {
    tex.offset.x = (tex.offset.x + dt * 0.03) % 1;
  });
  const z = -12;
  const len = 14;
  const y = MONORAIL.y - 1.9;
  return (
    <group position={[MONORAIL.x, 0, z]}>
      {/* hangers from the beam */}
      {[-len / 2 + 1, len / 2 - 1].map((dz) => (
        <mesh key={dz} position={[0, y + 0.95, dz]}>
          <boxGeometry args={[0.1, 1.2, 0.1]} />
          <meshStandardMaterial color="#3a3d46" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, y, 0]}>
        <boxGeometry args={[0.34, 1.9, len + 0.3]} />
        <meshStandardMaterial color="#17181c" metalness={0.4} roughness={0.5} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * 0.18, y, 0]} rotation-y={(s * Math.PI) / 2} material={mat}>
          <planeGeometry args={[len, 1.6]} />
        </mesh>
      ))}
    </group>
  );
}

/** LED screens wrapped round the pillars nearest the junction, cycling through colours and words */
const SCREEN_WORDS = ['MAX CHU', 'CTO', 'SHIP IT', 'KARYA', 'MOBILE', 'WEB', 'AI', 'BUKIT BINTANG'];
function screenTexture(font: string, word: string, hue: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, `hsl(${hue},85%,45%)`);
  grad.addColorStop(1, `hsl(${(hue + 60) % 360},85%,25%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#ffffff';
  g.font = `800 64px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...word.replace(/ /g, '')].slice(0, 7).forEach((ch, i, all) => g.fillText(ch, 128, 256 + (i - (all.length - 1) / 2) * 64));
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < 512; y += 6) g.fillRect(0, y, 256, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function PillarScreens({ font }: { font: string }) {
  const near = useMemo(() => MONORAIL_PILLARS.filter((z) => Math.abs(z) < 40), []);
  // a quarter of a sleeve round the column, a hair out from it, curved like the real wrap-round screens
  const arc = useMemo(() => new THREE.CylinderGeometry(0.6, 0.6, 3.6, 10, 1, true, -Math.PI * 0.22, Math.PI * 0.44), []);
  const textures = useMemo(() => SCREEN_WORDS.map((w, i) => screenTexture(font, w, (i * 47) % 360)), [font]);
  const mats = useMemo(() => near.map((_, i) => new THREE.MeshBasicMaterial({ map: textures[i % textures.length], toneMapped: false })), [near, textures]);
  useEffect(() => onEnv(() => mats.forEach((m) => m.color.setScalar(0.7 + env.num.glow * 0.5))), [mats]);
  const tick = useRef(0);
  useFrame(({ clock }) => {
    const n = Math.floor(clock.elapsedTime / 5);
    if (n === tick.current) return;
    tick.current = n;
    mats.forEach((m, i) => (m.map = textures[(i + n) % textures.length]));
  });
  return (
    <>
      {near.map((z, i) =>
        [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((r) => (
          <mesh key={`${z}${r}`} position={[MONORAIL.x, 4.2, z]} rotation-y={r} material={mats[i]} geometry={arc}>
          </mesh>
        ))
      )}
    </>
  );
}

export default function Landmarks({ font }: { font: string }) {
  return (
    <>
      <group rotation-y={SI_FRAME.rot}>
        <Monorail />
        <Station font={font} />
        <TrackSign font={font} />
        <PillarScreens font={font} />
      </group>
      <Skyline />
    </>
  );
}
