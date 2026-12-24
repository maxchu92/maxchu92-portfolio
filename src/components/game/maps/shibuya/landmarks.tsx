'use client';

/*
 * Shibuya's hand-built landmarks, drawn over the kit town: QFRONT and its screen, Shibuya 109, the Center-gai gate
 * and Hachikō, which follow the Pocket City ones. No real shop or building names appear anywhere.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from '../../env';
import { HACHIKO, SCREEN_CORNER, CYLINDER, GATE } from './data';
import type { Pt } from '../kit/map-data';
import { ledScreen } from '../kit/textures';
import ConstructionSite from './construction';

/* ------------------------------------------------------------- landmarks */

/** QFRONT: a big curved screen wall above the crossing (pictures illustrative, no brands) */
function ScreenCorner() {
  const { geo, tex, draw } = useMemo(() => {
    // the corner, pushed half a metre out of the wall, from z 14.2 to 38.1 (a 19 x 23.9 m screen)
    const pts = SCREEN_CORNER;
    const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const total = lens.reduce((a, b) => a + b, 0);
    const pos: number[] = [];
    const uv: number[] = [];
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const q = pts[i + 1];
      const L = lens[i];
      // outward: away from the building, which lies on the far side of the corner from the crossing
      const ox = ((q[1] - a[1]) / L) * 0.5;
      const oz = (-(q[0] - a[0]) / L) * 0.5;
      const A = [a[0] + ox, a[1] + oz];
      const Q = [q[0] + ox, q[1] + oz];
      const u0 = s / total;
      const u1 = (s + L) / total;
      const y0 = 14.2;
      const y1 = 38.1;
      pos.push(A[0], y0, A[1], A[0], y1, A[1], Q[0], y1, Q[1], A[0], y0, A[1], Q[0], y1, Q[1], Q[0], y0, Q[1]);
      uv.push(u0, 0, u0, 1, u1, 1, u0, 0, u1, 1, u1, 0);
      s += L;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const ctx = c.getContext('2d')!;
    const COLS = ['#ffc069', '#ff8a3d', '#f26a2e', '#fff3c4', '#f6c445', '#ffb85c', '#26e3ff', '#ff3fd1'];
    const paint = (time: number) => {
      ctx.fillStyle = '#16181d';
      ctx.fillRect(0, 0, 256, 320);
      // the outer screen: a grid of panels slowly changing colour
      for (let r = 0; r < 6; r++)
        for (let k = 0; k < 4; k++) {
          const n = Math.floor(time / 2 + r * 3 + k * 5) % COLS.length;
          ctx.fillStyle = COLS[(n + Math.floor(r / 2)) % COLS.length];
          ctx.fillRect(6 + k * 61, 6 + r * 51, 57, 47);
        }
      // the main screen in the middle: a moving abstract picture
      ctx.fillStyle = '#0d0e12';
      ctx.fillRect(18, 104, 220, 112);
      const g2 = ctx.createLinearGradient(22, 108, 234, 212);
      const h = (time * 30) % 360;
      g2.addColorStop(0, `hsl(${h},85%,60%)`);
      g2.addColorStop(1, `hsl(${(h + 120) % 360},85%,55%)`);
      ctx.fillStyle = g2;
      ctx.fillRect(22, 108, 212, 104);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 5; i++) {
        const x = 22 + ((time * 40 + i * 50) % 212);
        ctx.beginPath();
        ctx.arc(x, 160 + Math.sin(time * 2 + i) * 30, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      t.needsUpdate = true;
    };
    paint(0);
    return { geo: g, tex: t, draw: paint };
  }, []);
  // a physical LED wall: a pixel grid and scanlines over the picture (about 0.25 m pixels on the 19 x 24 m screen)
  const mat = useMemo(() => ledScreen(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }), 80, 96), [tex]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.6 + env.num.glow * 0.28)), [mat]);
  const last = useRef(0);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    if (now - last.current > 0.1) {
      last.current = now;
      draw(now);
    }
  });
  return <mesh geometry={geo} material={mat} />;
}

/** canvas pictures for Shibuya 109's drum: the red name, and the poster down its front (illustrative colours) */
function drumTextures() {
  const name = document.createElement('canvas');
  name.width = 1024;
  name.height = 512;
  const g = name.getContext('2d')!;
  g.fillStyle = '#d1263f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 800 120px Futura, "Avenir Next", system-ui, sans-serif';
  g.fillText('SHIBUYA', 512, 110);
  g.font = 'italic 800 330px Futura, "Avenir Next", system-ui, sans-serif';
  g.fillText('109', 512, 340);
  const poster = document.createElement('canvas');
  poster.width = 256;
  poster.height = 64;
  const p = poster.getContext('2d')!;
  ['#f3d9e3', '#e7a6c0', '#d9487f', '#c22f6b', '#d9487f', '#f0b9cf', '#f7e3ea', '#e7a6c0'].forEach((c, i) => {
    p.fillStyle = c;
    p.fillRect(i * 32, 0, 32, 64);
  });
  const t1 = new THREE.CanvasTexture(name);
  const t2 = new THREE.CanvasTexture(poster);
  t1.colorSpace = t2.colorSpace = THREE.SRGBColorSpace;
  t1.anisotropy = 4;
  return { name: t1, poster: t2 };
}

/** Shibuya 109: the round aluminium tower on the corner, with its seam band, red name, poster and slot windows */
function CylinderTower() {
  const { c, r, top } = CYLINDER;
  // the side facing the crossing, as a cylinder angle (three.js: x = r sin θ, z = r cos θ)
  const FRONT = Math.atan2(0.959, -0.284);
  const tex = useMemo(drumTextures, []);
  const nameMat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex.name, transparent: true, toneMapped: false }), [tex]);
  useEffect(() => onEnv(() => nameMat.color.setScalar(0.85 + env.num.glow * 0.25)), [nameMat]);
  return (
    <group position={[c[0], 0, c[1]]}>
      <mesh position-y={top / 2} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, top, 24]} />
        <meshStandardMaterial color="#cfd3d7" metalness={0.55} roughness={0.35} flatShading />
      </mesh>
      <mesh position-y={top - 6.35}>
        <cylinderGeometry args={[r + 0.08, r + 0.08, 0.5, 24]} />
        <meshStandardMaterial color="#3d4147" roughness={0.6} />
      </mesh>
      {/* panel joints: one instanced ring, one draw call */}
      <Joints r={r} top={top} />
      <mesh position-y={top - 3.3} material={nameMat}>
        <cylinderGeometry args={[r + 0.15, r + 0.15, 5.2, 24, 1, true, FRONT - 0.75, 1.5]} />
      </mesh>
      <mesh position-y={25}>
        <cylinderGeometry args={[r + 0.1, r + 0.1, 12, 24, 1, true, FRONT - 0.7, 1.4]} />
        <meshStandardMaterial map={tex.poster} roughness={0.5} />
      </mesh>
      {[7.5, 11.5, 15.5].map((y) => (
        <mesh key={y} position-y={y}>
          <cylinderGeometry args={[r + 0.06, r + 0.06, 1, 24, 1, true, FRONT - 0.25, 0.5]} />
          <meshStandardMaterial color="#39424e" roughness={0.3} metalness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** the drum's horizontal panel joints, every 1.7 m */
function Joints({ r, top }: { r: number; top: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.floor(top / 1.7);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m.makeTranslation(0, (i + 1) * 1.7, 0));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [n]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]}>
      <cylinderGeometry args={[r + 0.02, r + 0.02, 0.06, 24, 1, true]} />
      <meshLambertMaterial color="#a3a9af" />
    </instancedMesh>
  );
}

/** the Center-gai gate: two silver posts with crooks over the street, name plaques and a banner */
function CenterGaiGate() {
  const { c, u, half } = GATE;
  const n: Pt = [-u[1], u[0]];
  const yaw = Math.atan2(-n[1], n[0]); // local x runs across the street
  const TOP = 8.6;
  const R = 1.3;
  return (
    <group position={[c[0], 0, c[1]]} rotation-y={yaw}>
      {[-1, 1].map((side) => (
        <group key={side} position-x={side * half}>
          <mesh position-y={TOP / 2} castShadow>
            <cylinderGeometry args={[0.2, 0.24, TOP, 6]} />
            <meshStandardMaterial color="#d9dcdf" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* the crook, bending in over the street */}
          <mesh position={[-side * R, TOP, 0]} rotation-y={side > 0 ? 0 : Math.PI}>
            <torusGeometry args={[R, 0.18, 5, 8, Math.PI * 0.75]} />
            <meshStandardMaterial color="#d9dcdf" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[-side * R * (1 - Math.cos(Math.PI * 0.75)), TOP + R * Math.sin(Math.PI * 0.75), 0]}>
            <sphereGeometry args={[0.28, 12, 8]} />
            <meshBasicMaterial color="#fff3c4" toneMapped={false} />
          </mesh>
          {/* the vertical name plaque */}
          <mesh position={[-side * 0.45, 6.6, 0.25]}>
            <boxGeometry args={[0.76, 3.4, 0.08]} />
            <meshStandardMaterial color="#f3f3f0" emissive="#fff8e8" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
      {/* the banner between the posts (colours illustrative) */}
      <mesh position={[-half / 2, 6.6, 0.1]}>
        <boxGeometry args={[half - 0.4, 1.8, 0.05]} />
        <meshStandardMaterial color="#f2c230" emissive="#f2c230" emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[half / 2, 6.6, 0.1]}>
        <boxGeometry args={[half - 0.4, 1.8, 0.05]} />
        <meshStandardMaterial color="#2b2b2b" />
      </mesh>
    </group>
  );
}

/** Hachikō: the bronze Akita sitting on its granite pedestal, facing the station exit (east) */
function Hachiko() {
  const { c, f, scale } = HACHIKO;
  const yaw = Math.atan2(-f[1], f[0]); // local +x is the way the dog faces
  const bronze = useMemo(() => new THREE.MeshStandardMaterial({ color: '#6b5844', metalness: 0.5, roughness: 0.45, flatShading: true }), []);
  const P = 1.25; // pedestal height
  return (
    <group position={[c[0], 0, c[1]]} rotation-y={yaw}>
      <mesh position-y={P / 2} castShadow receiveShadow>
        <boxGeometry args={[1.6, P, 1.05]} />
        <meshStandardMaterial color="#3a3f4d" roughness={0.7} flatShading />
      </mesh>
      <mesh position-y={P + 0.04}>
        <boxGeometry args={[1.7, 0.08, 1.15]} />
        <meshStandardMaterial color="#46474c" roughness={0.6} />
      </mesh>
      {/* a warm uplight so the statue reads at night */}
      <pointLight position={[1.6, P + 0.6, 0]} color="#ffd9a0" intensity={6} distance={6} decay={1.6} />
      {/* the plaque on the front */}
      <mesh position={[0.81, 0.75, 0]}>
        <boxGeometry args={[0.02, 0.5, 0.3]} />
        <meshStandardMaterial color="#8a7a5a" metalness={0.6} roughness={0.4} />
      </mesh>
      <group position-y={P + 0.08} scale={scale}>
        {/* haunches and body, sitting up */}
        <mesh position={[-0.22, 0.28, 0]} scale={[1.25, 1, 1]} material={bronze} castShadow>
          <sphereGeometry args={[0.26, 7, 5]} />
        </mesh>
        <mesh position={[-0.02, 0.5, 0]} rotation-z={-0.75} material={bronze} castShadow>
          <capsuleGeometry args={[0.17, 0.34, 2, 6]} />
        </mesh>
        {/* front legs */}
        {[-0.1, 0.1].map((s) => (
          <mesh key={s} position={[0.2, 0.27, s]} rotation-z={0.12} material={bronze} castShadow>
            <cylinderGeometry args={[0.045, 0.055, 0.56, 8]} />
          </mesh>
        ))}
        {/* hind feet */}
        {[-0.17, 0.17].map((s) => (
          <mesh key={s} position={[-0.05, 0.04, s]} scale={[1.8, 0.6, 1]} material={bronze}>
            <sphereGeometry args={[0.07, 8, 6]} />
          </mesh>
        ))}
        {/* neck, head, muzzle, ears */}
        <mesh position={[0.16, 0.8, 0]} rotation-z={-0.35} material={bronze}>
          <cylinderGeometry args={[0.1, 0.13, 0.22, 10]} />
        </mesh>
        <mesh position={[0.2, 0.95, 0]} material={bronze} castShadow>
          <sphereGeometry args={[0.14, 7, 5]} />
        </mesh>
        <mesh position={[0.35, 0.91, 0]} rotation-z={-Math.PI / 2 - 0.15} material={bronze}>
          <cylinderGeometry args={[0.045, 0.075, 0.18, 10]} />
        </mesh>
        <mesh position={[0.44, 0.9, 0]} material={bronze}>
          <sphereGeometry args={[0.035, 8, 6]} />
        </mesh>
        {[-0.075, 0.075].map((s) => (
          <mesh key={s} position={[0.17, 1.1, s]} rotation-x={s * 2} material={bronze}>
            <coneGeometry args={[0.045, 0.12, 6]} />
          </mesh>
        ))}
        {/* the tail curled over the back */}
        <mesh position={[-0.42, 0.42, 0]} rotation-y={Math.PI / 2} material={bronze}>
          <torusGeometry args={[0.08, 0.035, 6, 12, Math.PI * 1.4]} />
        </mesh>
      </group>
    </group>
  );
}

export default function Landmarks({ low }: { low: boolean }) {
  void low;
  return (
    <>
      <group name="Landmark: QFRONT screen corner">
        <ScreenCorner />
      </group>
      <group name="Landmark: 109 drum tower">
        <CylinderTower />
      </group>
      <group name="Landmark: Center Gai gate">
        <CenterGaiGate />
      </group>
      <group name="Landmark: Hachiko statue">
        <Hachiko />
      </group>
      <group name="Construction site (west exit)">
        <ConstructionSite />
      </group>
    </>
  );
}
