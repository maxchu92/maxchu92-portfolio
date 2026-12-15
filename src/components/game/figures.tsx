'use client';

/*
 * Collectible figures for the hobby store's display shelves, all original designs: mecha robot model kits,
 * anime-style figures on clear stands, and spinning battle tops (some whirling round little arenas, the rest
 * on stands next to their launchers). Each design is built once from simple shapes, merged into one geometry
 * with its colours baked in as vertex colours, and drawn as an instanced mesh, so a whole shelf of figures
 * is a handful of draw calls.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type FigureKind = 'robotA' | 'robotB' | 'animeA' | 'animeB' | 'arena' | 'topStand' | 'launcher';
export type FigureSlot = { kind: FigureKind; x: number; y: number; z: number; rot: number; tint: string };

/* ---------------------------------------------------------------- building blocks */

type Part = THREE.BufferGeometry;
function paint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  // keep the attribute set identical across parts so they merge
  if (!g.index) return g;
  return g.toNonIndexed();
}
function place(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, rx = 0, ry = 0, rz = 0): Part =>
  paint(place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), color);
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 16, rx = 0, ry = 0, rz = 0): Part =>
  paint(place(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz), color);
const ball = (r: number, x: number, y: number, z: number, color: string, sx = 1, sy = 1, sz = 1): Part => {
  const g = new THREE.SphereGeometry(r, 16, 12);
  g.scale(sx, sy, sz);
  return paint(place(g, x, y, z), color);
};
/** mirrored pair on ±x */
const pair = (make: (s: number) => Part) => [make(-1), make(1)];
function merge(parts: Part[]) {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute('uv');
    return g;
  });
  const m = mergeGeometries(clean, false)!;
  m.computeVertexNormals();
  return m;
}

/* ---------------------------------------------------------------- designs (base at y = 0, facing +z) */

const STAND = '#1a1b22';
const GLOW_CYAN = '#7ff8ff';
const GLOW_RED = '#ff4a4a';

/** a slim mecha model kit: white and teal armour with magenta trim, a visor and a single crest blade, a backpack with thrusters, a rifle */
function robotA() {
  const W = '#eef0f4';
  const B = '#178a86';
  const R = '#c2306e';
  const G = '#4a4f5c';
  const Y = '#ff8a2e';
  return merge([
    cyl(0.12, 0.12, 0.016, 0, 0.008, 0, STAND, 6),
    ...pair((s) => box(0.058, 0.03, 0.095, s * 0.045, 0.031, 0.01, R)),
    ...pair((s) => box(0.056, 0.11, 0.062, s * 0.045, 0.1, 0, W)),
    ...pair((s) => box(0.062, 0.036, 0.04, s * 0.045, 0.16, 0.02, B)),
    ...pair((s) => box(0.046, 0.09, 0.052, s * 0.042, 0.215, 0, G)),
    box(0.1, 0.045, 0.065, 0, 0.27, 0, R),
    box(0.13, 0.09, 0.085, 0, 0.335, 0, B),
    box(0.07, 0.04, 0.012, 0, 0.345, 0.045, Y),
    ...pair((s) => box(0.075, 0.06, 0.075, s * 0.098, 0.36, 0, W)),
    ...pair((s) => box(0.04, 0.12, 0.042, s * 0.1, 0.27, 0, W)),
    ...pair((s) => box(0.046, 0.044, 0.046, s * 0.1, 0.2, 0.005, G)),
    box(0.058, 0.055, 0.06, 0, 0.408, 0.002, W),
    box(0.05, 0.013, 0.006, 0, 0.412, 0.034, GLOW_CYAN),
    box(0.008, 0.05, 0.03, 0, 0.452, 0.006, Y, -0.35),
    box(0.1, 0.09, 0.05, 0, 0.34, -0.065, G),
    ...pair((s) => cyl(0.018, 0.024, 0.08, s * 0.03, 0.29, -0.09, B, 10)),
    box(0.022, 0.032, 0.15, 0.1, 0.205, 0.06, G),
  ]);
}

/** a heavy mecha: bulky sand-and-navy armour, a slit visor, a big shoulder shield and a heavy blade */
function robotB() {
  const A = '#24304f';
  const L = '#cdb98e';
  const O = '#e0761c';
  const G = '#2c2f36';
  return merge([
    cyl(0.13, 0.13, 0.016, 0, 0.008, 0, STAND, 6),
    ...pair((s) => box(0.07, 0.035, 0.1, s * 0.05, 0.034, 0.01, G)),
    ...pair((s) => box(0.07, 0.12, 0.075, s * 0.05, 0.11, 0, L)),
    ...pair((s) => box(0.06, 0.08, 0.06, s * 0.048, 0.21, 0, G)),
    box(0.12, 0.05, 0.075, 0, 0.27, 0, A),
    box(0.16, 0.1, 0.1, 0, 0.34, 0, L),
    box(0.06, 0.05, 0.01, 0, 0.33, 0.052, O),
    ...pair((s) => box(0.085, 0.06, 0.09, s * 0.115, 0.375, 0, A, 0, 0, s * -0.2)),
    ...pair((s) => box(0.05, 0.13, 0.05, s * 0.115, 0.27, 0, L)),
    ...pair((s) => box(0.056, 0.05, 0.056, s * 0.115, 0.19, 0.004, G)),
    box(0.07, 0.06, 0.07, 0, 0.415, 0, A),
    box(0.074, 0.012, 0.006, 0, 0.418, 0.036, GLOW_RED),
    box(0.03, 0.02, 0.05, 0, 0.452, -0.005, L),
    box(0.012, 0.16, 0.11, -0.155, 0.3, 0.01, O),
    box(0.024, 0.2, 0.012, 0.13, 0.16, 0.05, '#c9ced8', 0.25),
    box(0.11, 0.1, 0.06, 0, 0.35, -0.07, A),
  ]);
}

/** an anime-style figure: twin tails, a sailor-style top and pleated skirt, mid-pose on a clear round stand */
function animeA() {
  const SK = '#f6d7c3';
  const H = '#ff6fae';
  const N = '#22264a';
  const WH = '#f5f6fa';
  const RD = '#e2324a';
  return merge([
    cyl(0.085, 0.085, 0.012, 0, 0.006, 0, '#cfe9ff', 32),
    ...pair((s) => box(0.03, 0.025, 0.05, s * 0.022, 0.025, 0.008, N)),
    ...pair((s) => cyl(0.012, 0.011, 0.1, s * 0.022, 0.085, 0, WH, 10)),
    ...pair((s) => cyl(0.013, 0.012, 0.05, s * 0.022, 0.155, 0, SK, 10)),
    cyl(0.03, 0.068, 0.06, 0, 0.19, 0, N, 14),
    box(0.065, 0.075, 0.042, 0, 0.255, 0, WH),
    box(0.068, 0.02, 0.044, 0, 0.29, 0.002, N),
    box(0.02, 0.025, 0.006, 0, 0.27, 0.024, RD, 0, 0, Math.PI / 4),
    ...pair((s) => cyl(0.01, 0.009, 0.09, s * 0.045, 0.24, 0, SK, 8, 0, 0, s * 0.35)),
    cyl(0.01, 0.01, 0.02, 0, 0.3, 0, SK, 8),
    ball(0.05, 0, 0.345, 0.004, SK, 1, 1.05, 0.95),
    ball(0.056, 0, 0.358, -0.006, H, 1.02, 1, 1),
    box(0.09, 0.028, 0.03, 0, 0.375, 0.035, H),
    ...pair((s) => box(0.014, 0.018, 0.004, s * 0.02, 0.338, 0.05, '#3a7bff')),
    ...pair((s) => cyl(0.022, 0.006, 0.17, s * 0.075, 0.29, -0.01, H, 10, 0, 0, s * -0.25)),
    ...pair((s) => ball(0.013, s * 0.052, 0.385, 0.0, RD)),
  ]);
}

/** an anime-style hero: spiky hair, a long coat, a sword over the shoulder */
function animeB() {
  const SK = '#f1cdb4';
  const H = '#46e3ff';
  const C = '#1d1f2b';
  const T = '#e9eef6';
  const AC = '#ffcf2e';
  const spikes = Array.from({ length: 7 }, (_, i) => {
    const a = -1.2 + (i / 6) * 2.4;
    return cyl(0, 0.022, 0.07, Math.sin(a) * 0.035, 0.395 + Math.cos(a) * 0.01, -0.01 - Math.cos(a) * 0.02, H, 6, -0.9 + Math.cos(a) * 0.3, 0, -a * 0.9);
  });
  return merge([
    cyl(0.09, 0.09, 0.012, 0, 0.006, 0, '#cfe9ff', 32),
    ...pair((s) => box(0.034, 0.03, 0.055, s * 0.026, 0.027, 0.008, C)),
    ...pair((s) => box(0.026, 0.13, 0.03, s * 0.026, 0.11, 0, '#39405a')),
    cyl(0.045, 0.075, 0.14, 0, 0.16, -0.005, C, 12),
    box(0.075, 0.08, 0.045, 0, 0.26, 0, T),
    box(0.08, 0.085, 0.05, 0, 0.26, -0.004, C),
    box(0.03, 0.07, 0.006, 0, 0.26, 0.024, T),
    box(0.06, 0.01, 0.046, 0, 0.225, 0.001, AC),
    ...pair((s) => box(0.024, 0.1, 0.026, s * 0.054, 0.245, 0, C, 0, 0, s * 0.15)),
    ball(0.045, 0, 0.34, 0.004, SK, 0.95, 1.08, 0.95),
    ball(0.05, 0, 0.36, -0.008, H, 1, 0.85, 1),
    ...spikes,
    ...pair((s) => box(0.012, 0.012, 0.004, s * 0.018, 0.338, 0.046, '#ff3b5c')),
    box(0.008, 0.26, 0.014, -0.02, 0.3, -0.05, '#c9d4e4', 0, 0, 0.7),
    box(0.03, 0.008, 0.02, 0.05, 0.21, -0.05, AC, 0, 0, 0.7),
  ]);
}

/** a battle top: performance tip, heavy disc, a bladed attack ring and a bright face bolt. Centred on y = 0. */
function top(main: string, accent: string) {
  const blades = Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * Math.PI * 2;
    return box(0.03, 0.012, 0.016, Math.cos(a) * 0.055, 0.008, Math.sin(a) * 0.055, accent, 0, -a + 0.5, 0);
  });
  return merge([
    cyl(0.004, 0.016, 0.022, 0, -0.022, 0, '#2a2c33', 12),
    cyl(0.046, 0.046, 0.012, 0, -0.006, 0, '#b9c0cc', 24),
    cyl(0.054, 0.05, 0.014, 0, 0.007, 0, main, 10),
    ...blades,
    cyl(0.02, 0.022, 0.01, 0, 0.019, 0, accent, 16),
    cyl(0.008, 0.008, 0.004, 0, 0.026, 0, '#ffffff', 12),
  ]);
}

/** a battle-top arena: a shallow dish with a coloured rim on a black plinth */
function arena() {
  const pts = [
    new THREE.Vector2(0, 0.012),
    new THREE.Vector2(0.12, 0.016),
    new THREE.Vector2(0.22, 0.04),
    new THREE.Vector2(0.27, 0.075),
    new THREE.Vector2(0.285, 0.085),
    new THREE.Vector2(0.29, 0.04),
    new THREE.Vector2(0.29, 0),
  ];
  const dish = paint(new THREE.LatheGeometry(pts, 32), '#d9dde6');
  return merge([cyl(0.31, 0.31, 0.012, 0, 0.006, 0, STAND, 32), dish, paint(place(new THREE.TorusGeometry(0.287, 0.008, 6, 40), 0, 0.087, 0, Math.PI / 2), '#ff3b5c')]);
}

/** a clear stand for a top */
function topStand() {
  return merge([cyl(0.04, 0.05, 0.012, 0, 0.006, 0, STAND, 16), cyl(0.012, 0.016, 0.05, 0, 0.037, 0, '#cfe9ff', 12)]);
}

/** a ripcord launcher lying on the shelf */
function launcher() {
  return merge([
    box(0.12, 0.035, 0.06, 0, 0.018, 0, '#2f6bff'),
    cyl(0.03, 0.03, 0.03, -0.035, 0.05, 0, '#1b1d25', 16),
    box(0.04, 0.05, 0.022, 0.06, 0.03, 0, '#ffcf2e', 0, 0, -0.5),
    box(0.16, 0.012, 0.014, 0.0, 0.03, 0.05, '#e7e9ef', 0, 0.2, 0),
  ]);
}

const BUILDERS: Record<FigureKind, () => THREE.BufferGeometry> = {
  robotA,
  robotB,
  animeA,
  animeB,
  arena,
  topStand,
  launcher,
};

const TOP_COLOURS: [string, string][] = [
  ['#2a5bd7', '#7ff8ff'],
  ['#d8262b', '#ffcf2e'],
  ['#3ee37b', '#f5f6fa'],
  ['#7a5cff', '#ff6ad5'],
  ['#1d1f2b', '#ff8a2e'],
  ['#f5f6fa', '#2ec8ff'],
];

/* ---------------------------------------------------------------- rendering */

function useFigureMaterial() {
  return useMemo(() => {
    // double-sided so the inside of the arena dishes (seen from above) lights properly
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide });
    // small and detailed: keep them clean, no pixel-art surface
    m.userData.pixel = 'none';
    return m;
  }, []);
}

function Instanced({ kind, slots, material }: { kind: FigureKind; slots: FigureSlot[]; material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => BUILDERS[kind](), [kind]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    slots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(0, s.rot, 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(s.tint));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [slots]);
  if (!slots.length) return null;
  return <instancedMesh ref={ref} args={[geometry, material, slots.length]} />;
}

/** the tops: three whirling round each arena, the rest standing still on their stands */
function Tops({ arenas, stands, material }: { arenas: FigureSlot[]; stands: FigureSlot[]; material: THREE.Material }) {
  const geos = useMemo(() => TOP_COLOURS.map(([a, b]) => top(a, b)), []);
  const spinning = useMemo(
    () =>
      arenas.flatMap((a, ai) =>
        [0, 1, 2].map((k) => ({ a, colour: (ai * 3 + k) % TOP_COLOURS.length, phase: (k / 3) * Math.PI * 2 + ai, r: 0.08 + k * 0.05, speed: 1.6 + k * 0.5 }))
      ),
    [arenas]
  );
  const still = useMemo(() => stands.map((s, i) => ({ s, colour: (i + 2) % TOP_COLOURS.length })), [stands]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const o = useMemo(() => new THREE.Object3D(), []);

  // which top design each instance uses: one instanced mesh per colourway
  const groups = useMemo(
    () =>
      TOP_COLOURS.map((_, ci) => ({
        spin: spinning.filter((t) => t.colour === ci),
        still: still.filter((t) => t.colour === ci),
      })),
    [spinning, still]
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    groups.forEach((g, ci) => {
      const m = refs.current[ci];
      if (!m) return;
      let i = 0;
      for (const sp of g.spin) {
        const ang = sp.phase + t * sp.speed;
        // circling the bowl, riding a little up its slope, spinning fast with a slight wobble
        const r = sp.r + Math.sin(t * 0.9 + sp.phase) * 0.03;
        const lx = Math.cos(ang) * r;
        const lz = Math.sin(ang) * r;
        const cos = Math.cos(sp.a.rot);
        const sin = Math.sin(sp.a.rot);
        o.position.set(sp.a.x + lx * cos + lz * sin, sp.a.y + 0.04 + r * 0.12, sp.a.z - lx * sin + lz * cos);
        o.rotation.set(Math.sin(t * 7 + sp.phase) * 0.06, t * 40 + sp.phase, Math.cos(t * 7 + sp.phase) * 0.06);
        o.updateMatrix();
        m.setMatrixAt(i++, o.matrix);
      }
      for (const st of g.still) {
        o.position.set(st.s.x, st.s.y + 0.068, st.s.z);
        o.rotation.set(0.35, st.s.rot, 0);
        o.updateMatrix();
        m.setMatrixAt(i++, o.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <>
      {groups.map((g, ci) =>
        g.spin.length + g.still.length ? (
          <instancedMesh
            key={ci}
            ref={(m) => {
              refs.current[ci] = m;
            }}
            args={[geos[ci], material, g.spin.length + g.still.length]}
            frustumCulled={false}
          />
        ) : null
      )}
    </>
  );
}

export default function Figures({ slots }: { slots: FigureSlot[] }) {
  const material = useFigureMaterial();
  const by = (k: FigureKind) => slots.filter((s) => s.kind === k);
  const kinds: FigureKind[] = ['robotA', 'robotB', 'animeA', 'animeB', 'arena', 'topStand', 'launcher'];
  return (
    <>
      {kinds.map((k) => (
        <Instanced key={k} kind={k} slots={by(k)} material={material} />
      ))}
      <Tops arenas={by('arena')} stands={by('topStand')} material={material} />
    </>
  );
}
