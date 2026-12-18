'use client';

/*
 * The superhero landing at the end of the drop: the street cracks open in a crater with cyan light glowing
 * in the cracks, a shockwave rolls out, chunks of road fly up, your fist is planted on the ground in view,
 * and electricity crackles round your arm and over the ground before fading.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { game } from './state';
import { CURRENT } from './maps';

/** pavements and plazas are slabs 12-15 cm up; the roads are at 0 */
const PAVING_TOP = 0.155;

const CRATER = 7.5;
const ZAP_S = 2.6; // how long the electricity lasts
const CRACK_S = 14; // how long the crater stays before fading away

/** jagged cracks running out from the centre, with branches; drawn twice from the same seed (dark, and glow) */
function crackCanvas(glow: boolean) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const C = S / 2;
  if (!glow) {
    // a scorched, crushed dip in the middle
    const g = ctx.createRadialGradient(C, C, 0, C, C, S * 0.22);
    g.addColorStop(0, 'rgba(10,10,14,0.85)');
    g.addColorStop(0.6, 'rgba(20,20,26,0.45)');
    g.addColorStop(1, 'rgba(20,20,26,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const crack = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    let px = x;
    let py = y;
    const steps = Math.max(3, Math.floor(len / 14));
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.7;
      px += Math.cos(a) * (len / steps);
      py += Math.sin(a) * (len / steps);
      ctx.lineTo(px, py);
      if (depth < 2 && rnd() < 0.22) {
        ctx.stroke();
        crack(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * (0.35 + rnd() * 0.3), w * 0.6, depth + 1);
        ctx.beginPath();
        ctx.moveTo(px, py);
      }
      ctx.lineWidth = Math.max(1, w * (1 - i / steps));
    }
    ctx.stroke();
  };
  ctx.strokeStyle = glow ? '#ffffff' : 'rgba(6,6,10,0.95)';
  if (glow) {
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 0;
  }
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.4;
    crack(C + Math.cos(a) * 20, C + Math.sin(a) * 20, a, S * (0.24 + rnd() * 0.2), glow ? 1.6 : 9, 0);
  }
  // a broken ring where the road buckled
  ctx.lineWidth = glow ? 2 : 6;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = S * 0.13 * (0.85 + rnd() * 0.3);
    if (rnd() < 0.2) ctx.moveTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
    else ctx.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
  }
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** a lightning bolt from a to b: a jagged line, displaced at random across its length */
function bolt(a: THREE.Vector3, b: THREE.Vector3, segs: number, jitter: number, out: number[]) {
  out.length = 0;
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(d, side).normalize();
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const env = Math.sin(f * Math.PI); // ends stay pinned
    const j = jitter * len * env;
    out.push(
      a.x + d.x * f + side.x * (Math.random() - 0.5) * j + up.x * (Math.random() - 0.5) * j,
      a.y + d.y * f + side.y * (Math.random() - 0.5) * j + up.y * (Math.random() - 0.5) * j,
      a.z + d.z * f + side.z * (Math.random() - 0.5) * j + up.z * (Math.random() - 0.5) * j
    );
  }
  return out;
}

/** the arm, in camera space: from a shoulder off the bottom right of the view to a fist low in the middle,
    which (crouched, looking down) is right on the road */
const SHOULDER = new THREE.Vector3(0.34, -0.5, -0.12);
const FIST = new THREE.Vector3(0.12, -0.25, -0.72);
const ARM = (() => {
  const d = new THREE.Vector3().subVectors(FIST, SHOULDER);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize());
  return { mid: SHOULDER.clone().lerp(FIST, 0.5), q, len: d.length() };
})();

const ARCS = 7;
const SEGS = 12;
const DEBRIS = 40;

/**
 * The broken ground of the crater, in 3D: rings of jagged slabs, each a thick plate tilted on its own. The inner
 * rings slope down into a dark hole in the middle (a bowl), the next ring heaves up into a broken rim, and the outer
 * pieces settle back to the street, so the crater reads as having depth though the street itself is flat. The gaps
 * between slabs are the cracks; a glowing disc under them lights them from below.
 */
const SHARD_RINGS = [0.38, 1.0, 1.65, 2.35, 3.0];
/** per ring: the height at its inner and outer edge (metres) */
const SHARD_LIFT: [number, number][] = [
  [-0.02, 0.3],
  [0.26, 0.5],
  [0.46, 0.14],
  [0.16, 0.0],
];
function buildShards(ground: string) {
  const sectors = 11;
  const rnd = Math.random;
  // a shared, jittered polar grid, so neighbouring slabs share broken edges
  const grid: [number, number][][] = SHARD_RINGS.map((r, i) =>
    Array.from({ length: sectors }, (_, j) => {
      const a = ((j + (i === 0 ? 0 : (rnd() - 0.5) * 0.6)) / sectors) * Math.PI * 2;
      const rr = r * (i === 0 ? 1 : 0.88 + rnd() * 0.24);
      return [Math.cos(a) * rr, Math.sin(a) * rr];
    }),
  );
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const top = new THREE.Color(ground);
  const side = top.clone().multiplyScalar(0.45);
  const v = new THREE.Vector3();
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, col: THREE.Color) => {
    const nn = v.copy(b).sub(a).cross(d.clone().sub(a)).normalize();
    for (const q of [a, b, d]) {
      p.push(q.x, q.y, q.z);
      n.push(nn.x, nn.y, nn.z);
      c.push(col.r, col.g, col.b);
    }
  };
  for (let i = 0; i < SHARD_RINGS.length - 1; i++)
    for (let j = 0; j < sectors; j++) {
      // the outer rings break into more, smaller pieces: split the cell in two along the ring now and then
      const corners = [grid[i][j], grid[i][(j + 1) % sectors], grid[i + 1][(j + 1) % sectors], grid[i + 1][j]];
      const cx = corners.reduce((t, q) => t + q[0], 0) / 4;
      const cz = corners.reduce((t, q) => t + q[1], 0) / 4;
      // shrink toward the middle of the slab: the gap is the crack
      const gap = 0.07 + rnd() * 0.05;
      const pts = corners.map(([x, z]) => {
        const dx = cx - x;
        const dz = cz - z;
        const L = Math.hypot(dx, dz) || 1;
        return [x + (dx / L) * gap, z + (dz / L) * gap] as [number, number];
      });
      // the slab's tilt: radial (from the ring's lift) plus a random roll and lift of its own
      const [hi, ho] = SHARD_LIFT[i];
      const r0 = SHARD_RINGS[i];
      const r1 = SHARD_RINGS[i + 1];
      const roll = (rnd() - 0.5) * 0.35;
      const lift = (rnd() - 0.5) * 0.1;
      const ca = Math.hypot(cx, cz) || 1;
      const tx = -cz / ca;
      const tz = cx / ca;
      const height = (x: number, z: number) => {
        const k = THREE.MathUtils.clamp((Math.hypot(x, z) - r0) / (r1 - r0), 0, 1);
        return Math.max(0.005, hi + (ho - hi) * k + roll * ((x - cx) * tx + (z - cz) * tz) + lift);
      };
      const T = pts.map(([x, z]) => new THREE.Vector3(x, height(x, z), z));
      const thick = 0.16;
      const B = T.map((q) => new THREE.Vector3(q.x, Math.max(-0.02, q.y - thick), q.z));
      // top (anticlockwise seen from above), and the four broken sides
      tri(T[0], T[2], T[1], top);
      tri(T[0], T[3], T[2], top);
      for (let k = 0; k < 4; k++) {
        const a = k;
        const b = (k + 1) % 4;
        tri(T[a], T[b], B[b], side);
        tri(T[a], B[b], B[a], side);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/** the hole in the middle: black, softening to dark at its edge */
function pitTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.6, 'rgba(4,6,10,0.95)');
  grad.addColorStop(1, 'rgba(10,12,18,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function HeroLanding() {
  const { camera } = useThree();
  const crater = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const flash = useRef<THREE.PointLight>(null);
  const arm = useRef<THREE.Group>(null);
  const debris = useRef<THREE.InstancedMesh>(null);
  const shards = useRef<THREE.Group>(null);
  const shardMesh = useRef<THREE.Mesh>(null);

  const mats = useMemo(() => {
    const dark = new THREE.MeshBasicMaterial({ map: crackCanvas(false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const glow = new THREE.MeshBasicMaterial({
      map: crackCanvas(true),
      color: new THREE.Color('#8ff8ff'),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const ring = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9ffaff').multiplyScalar(2.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
    const suit = new THREE.MeshStandardMaterial({ color: '#191b24', roughness: 0.55, metalness: 0.4 });
    const stripe = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5ef6ff').multiplyScalar(2.2), toneMapped: false });
    const rock = new THREE.MeshStandardMaterial({ color: '#5a5d68', roughness: 0.9 });
    const slab = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true, side: THREE.DoubleSide });
    const pit = new THREE.MeshBasicMaterial({ map: pitTexture(), transparent: true, depthWrite: false });
    // light from inside the cracks, seen through the gaps between slabs
    const under = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5ef6ff').multiplyScalar(2.2), toneMapped: false, transparent: true });
    return { dark, glow, ring, suit, stripe, rock, slab, pit, under };
  }, []);

  // lightning: fat lines (screen-space width) in bright cyan, violet and white
  const arcs = useMemo(() => {
    const cols = ['#9ffaff', '#5ef6ff', '#ffffff', '#b58cff', '#5ef6ff'];
    return Array.from({ length: ARCS }, (_, i) => {
      const g = new LineGeometry();
      g.setPositions(new Array((SEGS + 1) * 3).fill(0));
      const m = new LineMaterial({ linewidth: i < 3 ? 2.2 : 1.6, transparent: true, depthWrite: false, toneMapped: false });
      m.color.set(cols[i % cols.length]).multiplyScalar(3);
      const l = new Line2(g, m);
      l.frustumCulled = false;
      l.visible = false;
      l.renderOrder = 5;
      return l;
    });
  }, []);
  const arcGroup = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = arcGroup.current;
    if (!g) return;
    arcs.forEach((l) => g.add(l));
    return () => {
      arcs.forEach((l) => g.remove(l));
    };
  }, [arcs]);

  const rocks = useMemo(
    () =>
      Array.from({ length: DEBRIS }, () => ({
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        r: new THREE.Euler(),
        w: new THREE.Vector3(),
        s: 0.06 + Math.random() * 0.16,
      })),
    []
  );

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), pts: [] as number[] }), []);
  const nextZap = useRef(0);
  const started = useRef(false);
  /** the top of whatever you landed on: road or paving, so the crater and stones sit on it, not under it */
  const gy = useRef(0);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const L = game.land;
    const on = L.t >= 0;
    if (crater.current) crater.current.visible = on && L.t < CRACK_S;
    if (shards.current) shards.current.visible = on && L.t < CRACK_S;
    if (arm.current) arm.current.visible = false;
    if (!on) {
      started.current = false;
      arcs.forEach((l) => (l.visible = false));
      if (ring.current) ring.current.visible = false;
      if (debris.current) debris.current.visible = false;
      if (flash.current) flash.current.intensity = 0;
      return;
    }
    L.t += dt;
    const t = L.t;

    // first frame of the impact: place everything and throw the debris
    if (!started.current) {
      started.current = true;
      gy.current = CURRENT.collision.onRoad(L.x, L.z) ? 0 : PAVING_TOP;
      const y0 = gy.current;
      crater.current?.position.set(L.x, y0 + 0.035, L.z);
      crater.current?.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      // a fresh set of broken slabs, in the colour of what you landed on
      if (shardMesh.current) {
        shardMesh.current.geometry.dispose();
        shardMesh.current.geometry = buildShards(y0 > 0 ? '#5b6376' : '#2b303d');
      }
      shards.current?.position.set(L.x, y0, L.z);
      shards.current?.rotation.set(0, Math.random() * Math.PI * 2, 0);
      ring.current?.position.set(L.x, y0 + 0.08, L.z);
      flash.current?.position.set(L.x, y0 + 1.2, L.z);
      for (const r of rocks) {
        const a = Math.random() * Math.PI * 2;
        const d = 0.3 + Math.random() * 1.4;
        r.p.set(L.x + Math.cos(a) * d, y0 + 0.05, L.z + Math.sin(a) * d);
        const sp = 2 + Math.random() * 4.5;
        r.v.set(Math.cos(a) * sp * 0.6, 3 + Math.random() * 5, Math.sin(a) * sp * 0.6);
        r.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        r.w.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
      }
    }

    // crater: the dark cracks stay a while then fade; the glow in them dies down with the electricity
    const fadeOut = 1 - THREE.MathUtils.smoothstep(t, CRACK_S - 3, CRACK_S);
    mats.dark.opacity = Math.min(1, t / 0.05) * fadeOut;
    mats.glow.opacity = Math.min(1, t / 0.05) * (0.25 + 0.75 * (1 - THREE.MathUtils.smoothstep(t, 0.2, ZAP_S + 0.6))) * fadeOut * (0.85 + Math.random() * 0.15);
    if (crater.current) crater.current.scale.setScalar(0.7 + 0.3 * Math.min(1, t / 0.12));
    // the slabs burst up in the first instant, then at the end settle flat back into the street
    if (shards.current) {
      const up = Math.min(1, t / 0.08);
      shards.current.scale.set(1, Math.max(0.001, up * (1 + 0.25 * Math.max(0, 1 - t / 0.25)) * fadeOut), 1);
    }
    mats.under.opacity = Math.min(1, t / 0.05) * (0.35 + 0.65 * (1 - THREE.MathUtils.smoothstep(t, 0.3, ZAP_S + 1))) * fadeOut;

    // shockwave
    if (ring.current) {
      const k = t / 0.7;
      ring.current.visible = k < 1;
      const r = 0.5 + 11 * (1 - (1 - Math.min(k, 1)) ** 3);
      ring.current.scale.set(r, r, 1);
      mats.ring.opacity = (1 - k) * 0.9;
    }
    if (flash.current) flash.current.intensity = t < 1.2 ? 60 * (1 - t / 1.2) ** 2 : 0;

    // debris: thrown up, falls back, rests on the road, then sinks away
    if (debris.current) {
      debris.current.visible = t < 6;
      rocks.forEach((r, i) => {
        if (r.p.y > gy.current + 0.02 || r.v.y > 0) {
          r.v.y -= 15 * dt;
          r.p.addScaledVector(r.v, dt);
          r.r.x += r.w.x * dt;
          r.r.y += r.w.y * dt;
          r.r.z += r.w.z * dt;
          if (r.p.y < gy.current + r.s / 2) {
            r.p.y = gy.current + r.s / 2;
            r.v.set(r.v.x * 0.3, Math.abs(r.v.y) > 2 ? -r.v.y * 0.25 : 0, r.v.z * 0.3);
            r.w.multiplyScalar(0.4);
          }
        }
        const sink = THREE.MathUtils.smoothstep(t, 4.5, 6);
        tmp.q.setFromEuler(r.r);
        tmp.s.setScalar(r.s * (1 - sink));
        tmp.m.compose(r.p, tmp.q, tmp.s);
        debris.current!.setMatrixAt(i, tmp.m);
      });
      debris.current.instanceMatrix.needsUpdate = true;
    }

    // your arm, fist planted on the road, while crouched (it pulls back out of view as you stand)
    const k = game.intro;
    if (arm.current && game.mode === 'intro' && k < 0.97) {
      arm.current.visible = true;
      arm.current.position.copy(camera.position);
      arm.current.quaternion.copy(camera.quaternion);
      const back = THREE.MathUtils.smoothstep(k, 0.8, 0.95);
      const punch = 1 - Math.min(1, t / 0.08);
      arm.current.translateY(-back * 0.6 + punch * 0.15);
      arm.current.translateZ(back * 0.3);
    }

    // electricity: re-drawn every ~45 ms, fewer and fewer arcs as it fades
    const zap = t < ZAP_S ? 1 - THREE.MathUtils.smoothstep(t, ZAP_S * 0.5, ZAP_S) : 0;
    if (t > nextZap.current || zap === 0) {
      nextZap.current = t + 0.045;
      const fist = tmp.a;
      const armOn = arm.current?.visible;
      arcs.forEach((l, i) => {
        const show = zap > 0 && Math.random() < 0.25 + zap * 0.75;
        l.visible = show;
        if (!show) return;
        const ang = Math.random() * Math.PI * 2;
        if (i < 3 && armOn && arm.current) {
          // crawling along the arm, down to the road by the fist
          fist.copy(FIST).lerp(SHOULDER, Math.random() * 0.5);
          arm.current.localToWorld(fist);
          tmp.b.set(fist.x + Math.cos(ang) * (0.4 + Math.random() * 1.1), gy.current + 0.02, fist.z + Math.sin(ang) * (0.4 + Math.random() * 1.1));
          l.geometry.setPositions(bolt(fist, tmp.b, SEGS, 0.45, tmp.pts));
        } else if (i < 6) {
          // up round your body
          const r0 = 0.45 + Math.random() * 0.3;
          fist.set(L.x + Math.cos(ang) * r0, gy.current + 0.02, L.z + Math.sin(ang) * r0);
          const a2 = ang + (Math.random() - 0.5) * 1.2;
          tmp.b.set(L.x + Math.cos(a2) * 0.4, 0.6 + Math.random() * 0.9, L.z + Math.sin(a2) * 0.4);
          l.geometry.setPositions(bolt(fist, tmp.b, SEGS, 0.5, tmp.pts));
        } else {
          // racing along the cracks over the road
          const r0 = 0.3 + Math.random() * 0.6;
          const r1 = r0 + 1.2 + Math.random() * 2.2 * (0.4 + zap * 0.6);
          fist.set(L.x + Math.cos(ang) * r0, gy.current + 0.04, L.z + Math.sin(ang) * r0);
          tmp.b.set(L.x + Math.cos(ang) * r1, gy.current + 0.04, L.z + Math.sin(ang) * r1);
          l.geometry.setPositions(bolt(fist, tmp.b, SEGS, 0.35, tmp.pts));
        }
        (l.material as LineMaterial).opacity = 0.4 + 0.5 * zap;
      });
    }
  });

  return (
    <>
      <group ref={crater} visible={false}>
        <mesh material={mats.dark} renderOrder={2}>
          <planeGeometry args={[CRATER, CRATER]} />
        </mesh>
        <mesh material={mats.glow} renderOrder={3}>
          <planeGeometry args={[CRATER, CRATER]} />
        </mesh>
      </group>
      <group ref={shards} visible={false}>
        <mesh ref={shardMesh} material={mats.slab} name="Crater slabs" />
        <mesh material={mats.under} rotation-x={-Math.PI / 2} position={[0, 0.012, 0]}>
          <circleGeometry args={[2.45, 32]} />
        </mesh>
        <mesh material={mats.pit} rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} renderOrder={2}>
          <circleGeometry args={[0.75, 24]} />
        </mesh>
      </group>
      <mesh ref={ring} material={mats.ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={4}>
        <ringGeometry args={[0.92, 1, 64]} />
      </mesh>
      <pointLight ref={flash} color="#7ff6ff" intensity={0} distance={16} decay={1.6} />
      <instancedMesh ref={debris} args={[undefined, undefined, DEBRIS]} material={mats.rock} visible={false} frustumCulled={false}>
        <dodecahedronGeometry args={[0.6, 0]} />
      </instancedMesh>
      <group ref={arcGroup} />

      {/* your right arm, in camera space: shoulder off the bottom right of the view, fist on the road */}
      <group ref={arm} visible={false}>
        <group position={ARM.mid} quaternion={ARM.q}>
          <mesh material={mats.suit}>
            <boxGeometry args={[0.085, 0.08, ARM.len]} />
          </mesh>
          <mesh material={mats.stripe} position={[0, 0.042, 0]}>
            <boxGeometry args={[0.014, 0.005, ARM.len * 0.92]} />
          </mesh>
        </group>
        <group position={FIST} quaternion={ARM.q}>
          <mesh material={mats.suit}>
            <boxGeometry args={[0.11, 0.1, 0.1]} />
          </mesh>
          <mesh material={mats.stripe} position={[0, 0.052, 0]}>
            <boxGeometry args={[0.08, 0.005, 0.016]} />
          </mesh>
        </group>
      </group>
    </>
  );
}
