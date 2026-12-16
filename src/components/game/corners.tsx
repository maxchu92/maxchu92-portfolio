'use client';

/*
 * The blocks on the junction's four corners. Each corner is a wedge between two building lines (layout.ts);
 * its block is that wedge's outline extruded, with a notch cut where one of the walk-in buildings stands
 * (its front on the building line, its own walls and door showing through).
 *
 *   east (Lot 10's corner): the works gallery mall, built out in full: a chamfered corner with an LED
 *     screen, a glass ground floor under a long canopy, green cladding with red bands, a crown on top.
 *   north, south-west, west: plain stand-in blocks for now, framed round the library, the hall of fame,
 *     MaxDonald's and the hobby store, until each corner is rebuilt after its real building.
 *
 * Stylised low-poly: extruded outlines with a small bevel, flat colours, and the detail (window ribbons,
 * mullions, AC units, fins) added as simple instanced boxes along each street face.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { Boxes } from './city';
import type { Box } from './city-data';
import { game } from './state';
import { labelTexture } from './textures';
import { CORNERS, cornerPoint, edgePoint, frontNormal, PLAZA, PLAZA_ITEMS, siteCorners, toLocal, type Corner, type CornerId, type Site } from './layout';
import { KERB } from './city-data';
import { cyl, disc, rbox } from './shapes';
import copy from '@/data/game-page.json';

type P = [number, number];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
const len = (a: P) => Math.hypot(a[0], a[1]);
const norm = (a: P): P => [a[0] / len(a), a[1] / len(a)];

/** which walk-in buildings stand on each corner, and along which of its two building lines */
const SITES_ON: Record<CornerId, { site: Site; edge: 'a1' | 'a2' }[]> = {
  east: [{ site: 'works', edge: 'a1' }],
  north: [{ site: 'library', edge: 'a1' }],
  southwest: [{ site: 'awards', edge: 'a2' }],
  west: [
    { site: 'journey', edge: 'a1' },
    { site: 'hobby', edge: 'a2' },
  ],
};

/** a street face of a corner block: from p to q along the building line, facing n (out into the street) */
type Face = { p: P; q: P; n: P; skip: [number, number][] };

/**
 * A corner block's outline: the wedge from the corner point out `depth` along each building line, chamfered
 * by `chamfer` at the corner, notched round its walk-in buildings. Also returns its two street faces.
 */
function outline(k: Corner, depth: number, chamfer: number, notch: boolean, plaza = false, deep = 0) {
  const corner = cornerPoint(k, 'street');
  const far1 = edgePoint(k, 'a1', 'street', depth);
  const far2 = edgePoint(k, 'a2', 'street', depth);
  // with the plaza, the fronts start where it ends, and the corner between is its two walls
  const c1: P = plaza ? PLAZA.a1 : add(corner, norm(sub(far1, corner)), chamfer);
  const c2: P = plaza ? PLAZA.a2 : add(corner, norm(sub(far2, corner)), chamfer);
  // the notch for each building: its two front corners (on the line) and two back corners, near end first
  const notches = { a1: [] as P[], a2: [] as P[] };
  const skips = { a1: [] as [number, number][], a2: [] as [number, number][] };
  for (const { site, edge } of SITES_ON[k.id]) {
    const start = edge === 'a1' ? c1 : c2;
    const dir = norm(sub(edge === 'a1' ? far1 : far2, start));
    const pts = siteCorners(site).map((p) => ({ p, t: dot(sub(p, start), dir), off: Math.abs((p[0] - start[0]) * dir[1] - (p[1] - start[1]) * dir[0]) }));
    const front = pts.filter((x) => x.off < 0.05).sort((a, b) => a.t - b.t);
    const back = pts.filter((x) => x.off >= 0.05).sort((a, b) => a.t - b.t);
    skips[edge].push([front[0].t, front[1].t]);
    if (notch) notches[edge].push(front[0].p, back[0].p, back[1].p, front[1].p);
  }
  const shape: P[] = plaza ? [c2, PLAZA.back, c1] : chamfer > 0 ? [c2, c1] : [corner];
  // `deep`: the back runs straight in from line 1's far end first, so a deep building behind line 1 (the
  // gallery) stays inside the block instead of poking out through its back edge
  const n1 = frontNormal(k, 'a1');
  const back1: P[] = deep ? [[far1[0] - n1[0] * deep, far1[1] - n1[1] * deep]] : [];
  shape.push(...notches.a1, far1, ...back1, far2, ...[...notches.a2].reverse());
  // (traversal: corner → along line 1 → across the back → back along line 2)
  const faces: Face[] = [
    { p: c1, q: far1, n: frontNormal(k, 'a1'), skip: skips.a1 },
    { p: c2, q: far2, n: frontNormal(k, 'a2'), skip: skips.a2 },
  ];
  if (plaza) {
    // [2]: the long wall facing the plaza and the junction; [3]: the short return wall by the gallery
    faces.push({ p: PLAZA.back, q: c2, n: facing(PLAZA.back, c2, corner), skip: [] });
    faces.push({ p: c1, q: PLAZA.back, n: facing(c1, PLAZA.back, corner), skip: [] });
  } else if (chamfer > 0) {
    const m: P = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    faces.push({ p: c2, q: c1, n: norm(sub(corner, m)), skip: [] });
  }
  return { shape, faces, corner, c1, c2 };
}

/** the normal of the wall p→q that points towards `to` */
function facing(p: P, q: P, to: P): P {
  const d = norm(sub(q, p));
  const n: P = [-d[1], d[0]];
  const m: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  return dot(n, sub(to, m)) >= 0 ? n : [-n[0], -n[1]];
}

/** an extruded outline from y0 to y1, with a small bevel round the top and bottom edges */
function extrude(pts: P[], y0: number, y1: number, bevel = 0.12) {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const b = Math.min(bevel, (y1 - y0) / 4);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, steps: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + b, 0);
  return g;
}

/** inset an outline towards its middle (for set-back upper floors) */
function inset(pts: P[], d: number): P[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, z]) => {
    const v: P = [cx - x, cz - z];
    const l = len(v);
    return [x + (v[0] / l) * d, z + (v[1] / l) * d];
  });
}

/** boxes spaced along a face, `every` metres apart, skipping the notched stretches; f gives each box */
function along(face: Face, every: number, from: number, to: number, f: (at: P, rot: number, t: number) => Box | Box[] | null) {
  const dir = norm(sub(face.q, face.p));
  const total = Math.min(to, len(sub(face.q, face.p)));
  const rot = Math.atan2(face.n[0], face.n[1]);
  const out: Box[] = [];
  for (let t = from; t <= total - every / 2; t += every) {
    if (face.skip.some(([a, b]) => t > a - 1 && t < b + 1)) continue;
    const r = f(add(face.p, dir, t), rot, t);
    if (r) out.push(...(Array.isArray(r) ? r : [r]));
  }
  return out;
}
/** move a point out from a face along its normal */
const out = (face: Face, at: P, d: number): P => add(at, face.n, d);

/* ---------------------------------------------------------------- Lot 10's corner: the works gallery mall */

const L10 = { podium: 7.5, top: 31, crown: 35, depth: 64, chamfer: 9, deep: 56 };

function Lot10({ font }: { font: string }) {
  const k = CORNERS.find((c) => c.id === 'east')!;
  const o = useMemo(() => outline(k, L10.depth, L10.chamfer, true, true, L10.deep), [k]);
  const body = useMemo(() => outline(k, L10.depth, L10.chamfer, false, true, L10.deep), [k]);
  const geos = useMemo(
    () => ({
      podium: extrude(o.shape, 0, L10.podium),
      body: extrude(body.shape, L10.podium, L10.top),
      crown: extrude(inset(body.shape, 4), L10.top, L10.crown),
      cap: extrude(inset(body.shape, 4.6), L10.crown, L10.crown + 0.4),
    }),
    [o, body]
  );
  const faces = body.faces;

  // ground floor: glass between slim mullions, a deep canopy over the pavement with a light strip under it
  const glass = useMemo<Box[]>(() => faces.flatMap((f) => along(f, 3, 1.5, L10.depth, (at, rot) => ({ x: out(f, at, 0.02)[0], y: 2.4, z: out(f, at, 0.02)[1], rot, sx: 2.9, sy: 4.4, sz: 0.06 }))), [faces]);
  const mullions = useMemo<Box[]>(() => faces.flatMap((f) => along(f, 3, 0, L10.depth, (at, rot) => ({ x: out(f, at, 0.08)[0], y: 2.4, z: out(f, at, 0.08)[1], rot, sx: 1, sy: 1, sz: 1 }))), [faces]);
  const canopy = useMemo<Box[]>(
    () =>
      faces.flatMap((f) => {
        const full = { ...f, skip: [] };
        return along(full, 4, 2, L10.depth, (at, rot) => {
          const c = out(f, at, 1.5);
          return { x: c[0], y: 5.2, z: c[1], rot, sx: 1, sy: 1, sz: 1 };
        });
      }),
    [faces]
  );
  const canopyLight = useMemo<Box[]>(() => canopy.map((b) => ({ ...b, y: 5.03, sx: 4.02, sy: 0.02, sz: 0.4, x: b.x + Math.sin(b.rot) * 1.2, z: b.z + Math.cos(b.rot) * 1.2 })), [canopy]);
  // body: green cladding with vertical fins, two red bands wrapping it, ribbon windows between
  const fins = useMemo<Box[]>(
    () =>
      faces.flatMap((f) =>
        along({ ...f, skip: [] }, 1.5, 0.75, L10.depth, (at, rot) => {
          const c = out(f, at, 0.25);
          return { x: c[0], y: (L10.podium + L10.top) / 2, z: c[1], rot, sx: 1, sy: 1, sz: 1 };
        })
      ),
    [faces]
  );
  const ribbons = useMemo<Box[]>(
    () =>
      faces.flatMap((f) =>
        [10.4, 14, 21.6, 25.2].flatMap((y) =>
          along({ ...f, skip: [] }, 6, 3, L10.depth, (at, rot) => {
            const c = out(f, at, 0.03);
            return { x: c[0], y, z: c[1], rot, sx: 6.02, sy: 1.5, sz: 0.06 };
          })
        )
      ),
    [faces]
  );
  const bands = useMemo<Box[]>(
    () =>
      faces.flatMap((f) =>
        [17.8, 28.8].flatMap((y) =>
          along({ ...f, skip: [] }, 4, 2, L10.depth, (at, rot) => {
            const c = out(f, at, 0.45);
            return { x: c[0], y, z: c[1], rot, sx: 1, sy: 1, sz: 1 };
          })
        )
      ),
    [faces]
  );
  // AC units and service boxes on the crown's roof
  const roofUnits = useMemo<Box[]>(() => {
    const ins = inset(body.shape, 9);
    return ins.map(([x, z], i) => ({ x, y: L10.crown + 1, z, rot: i * 0.7, sx: 1, sy: 1, sz: 1 }));
  }, [body]);

  const windowGlow = useGlowMaterial('#ffe6b8', 0.55);
  const band = useGlowMaterial('#e0303a', 0.45);
  const canopyGlow = useGlowMaterial('#fff2d6', 0.9);

  // the big screen on the wall facing the plaza and the junction, and the name
  const chamfer = faces[2];
  const mid: P = [(chamfer.p[0] + chamfer.q[0]) / 2, (chamfer.p[1] + chamfer.q[1]) / 2];
  const chamferRot = Math.atan2(chamfer.n[0], chamfer.n[1]);
  const chamferW = Math.min(18, len(sub(chamfer.q, chamfer.p)) - 4);
  const screen = useScreen(font, 1024, 768);
  const name = useMemo(() => new THREE.MeshBasicMaterial({ map: labelTexture(copy.gallery.name, font, '#ffffff', null, 1536, 200), transparent: true, toneMapped: false }), [font]);
  useEffect(() => onEnv(() => name.color.setScalar(0.8 + env.num.glow * 0.4)), [name]);
  const a1 = faces[0];
  const a1Rot = Math.atan2(a1.n[0], a1.n[1]);
  const a1Sign = out(a1, add(a1.p, norm(sub(a1.q, a1.p)), 30), 0.75);
  const a2 = faces[1];
  const a2Rot = Math.atan2(a2.n[0], a2.n[1]);
  const a2Sign = out(a2, add(a2.p, norm(sub(a2.q, a2.p)), 22), 0.75);

  return (
    <group>
      <mesh geometry={geos.podium}>
        <meshStandardMaterial color="#2a2f36" roughness={0.6} />
      </mesh>
      <mesh geometry={geos.body}>
        <meshStandardMaterial color="#1d5c3e" roughness={0.55} />
      </mesh>
      <mesh geometry={geos.crown}>
        <meshStandardMaterial color="#d7dbe0" roughness={0.6} />
      </mesh>
      <mesh geometry={geos.cap}>
        <meshStandardMaterial color="#8e959f" roughness={0.6} />
      </mesh>
      <Boxes items={glass}>
        <meshStandardMaterial color="#0c1620" metalness={0.6} roughness={0.06} emissive="#ffcf9a" emissiveIntensity={0.1} />
      </Boxes>
      <Boxes items={mullions} geometry={rbox(0.14, 4.8, 0.14, 0.05, 2)}>
        <meshStandardMaterial color="#c8ccd2" metalness={0.5} roughness={0.35} />
      </Boxes>
      <Boxes items={canopy} geometry={rbox(4.02, 0.32, 3, 0.12, 3)}>
        <meshStandardMaterial color="#e6e8ea" roughness={0.5} />
      </Boxes>
      <Boxes items={canopyLight} material={canopyGlow} />
      <Boxes items={ribbons} material={windowGlow} />
      <Boxes items={fins} geometry={rbox(0.22, L10.top - L10.podium - 0.4, 0.5, 0.09, 2)}>
        <meshStandardMaterial color="#3fa46a" roughness={0.5} />
      </Boxes>
      <Boxes items={bands} geometry={rbox(4.02, 1.1, 0.3, 0.12, 3)} material={band} />
      <Boxes items={roofUnits} geometry={rbox(2.4, 1.6, 1.6, 0.18, 3)}>
        <meshStandardMaterial color="#b8bec6" roughness={0.6} metalness={0.3} />
      </Boxes>
      {/* the LED screen on the wall over the plaza, looking out at the junction */}
      <mesh position={[out(chamfer, mid, 0.9)[0], 17.5, out(chamfer, mid, 0.9)[1]]} rotation-y={chamferRot} geometry={rbox(chamferW + 0.8, 14.6, 0.6, 0.22, 3)}>
        <meshStandardMaterial color="#121318" roughness={0.5} />
      </mesh>
      <mesh position={[out(chamfer, mid, 1.22)[0], 17.5, out(chamfer, mid, 1.22)[1]]} rotation-y={chamferRot} material={screen}>
        <planeGeometry args={[chamferW, 13.8]} />
      </mesh>
      <Plaza font={font} />
      {/* the name, big, on both street faces between the bands */}
      <mesh position={[a1Sign[0], 23.3, a1Sign[1]]} rotation-y={a1Rot} material={name}>
        <planeGeometry args={[24, 3.1]} />
      </mesh>
      <mesh position={[a2Sign[0], 23.3, a2Sign[1]]} rotation-y={a2Rot} material={name}>
        <planeGeometry args={[24, 3.1]} />
      </mesh>
    </group>
  );
}

/** an LED screen: a slow loop of the gallery's name and three wings, in bold colour blocks; w × h pixels */
function useScreen(font: string, w = 1024, h = 768, offset = 0) {
  const c = useMemo(() => {
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    return el;
  }, [w, h]);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [c]);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), [tex]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.7 + env.num.glow * 0.5)), [mat]);
  const slides = useMemo(
    () => [
      { bg: ['#ff3fd1', '#5b1bd6'], words: [copy.gallery.name.split(' ')[0], copy.gallery.name.split(' ').slice(1).join(' ')] },
      { bg: ['#26e3ff', '#0b4fd6'], words: [copy.gallery.wings.mobile] },
      { bg: ['#ffc531', '#ff5a1f'], words: [copy.gallery.wings.web] },
      { bg: ['#5dff8a', '#0b8a6a'], words: [copy.gallery.wings.systems] },
    ],
    []
  );
  const shown = useRef(-1);
  useFrame(({ clock }) => {
    const n = (Math.floor(clock.elapsedTime / 4) + offset) % slides.length;
    if (n === shown.current) return;
    shown.current = n;
    const sl = slides[n];
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, sl.bg[0]);
    grad.addColorStop(1, sl.bg[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // soft diagonal light bands
    g.fillStyle = 'rgba(255,255,255,0.1)';
    for (let i = -2; i < 8; i++) {
      g.beginPath();
      g.moveTo(i * w * 0.22, 0);
      g.lineTo(i * w * 0.22 + w * 0.1, 0);
      g.lineTo(i * w * 0.22 + w * 0.1 - h * 0.5, h);
      g.lineTo(i * w * 0.22 - h * 0.5, h);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = sl.words.flatMap((x) => x.split(' '));
    const lh = Math.min(h / (lines.length + 1), w / 4.2);
    lines.forEach((word, i) => {
      let size = Math.floor(lh * 0.9);
      g.font = `800 ${size}px ${font}`;
      // shrink a long word until it fits with a margin
      const width = g.measureText(word).width;
      if (width > w * 0.84) size = Math.floor((size * w * 0.84) / width);
      g.font = `800 ${size}px ${font}`;
      g.fillText(word, w / 2, h / 2 + (i - (lines.length - 1) / 2) * lh);
    });
    // LED rows
    g.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
    tex.needsUpdate = true;
  });
  return mat;
}

/* ---------------------------------------------------------------- the plaza in front of Lot 10 */

/** granite paving: big pale slabs with thin joints and a darker border course */
function plazaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a7abb4';
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const v = 160 + ((x * 7 + y * 13) % 5) * 6;
      g.fillStyle = `rgb(${v},${v + 3},${v + 10})`;
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.25, 0.25); // a slab is 1 m
  t.anisotropy = 4;
  return t;
}

function Plaza({ font }: { font: string }) {
  const f = PLAZA.frame;
  const I = PLAZA_ITEMS;
  const Y = KERB;
  // the paving, in the plaza's frame, with a dark ring set in round the cube
  const floor = useMemo(() => {
    const pts = PLAZA.poly.map(([x, z]) => toLocal(f, x, z));
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    // planar uvs in metres
    const p = g.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = p.getX(i);
      uv[i * 2 + 1] = p.getZ(i);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }, [f]);
  const paving = useMemo(plazaTexture, []);
  const ring = useMemo(() => {
    const g = new THREE.RingGeometry(I.cube.plinth * 0.85, I.cube.plinth * 0.85 + 0.35, 48);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [I.cube.plinth]);

  // the LED cube: turning slowly on a lit plinth, a screen on each side
  const cube = useRef<THREE.Group>(null);
  const faces = [useScreen(font, 512, 512, 0), useScreen(font, 512, 512, 1), useScreen(font, 512, 512, 2), useScreen(font, 512, 512, 3)];
  const edgeGlow = useGlowMaterial('#5ef6ff', 1.1);
  const S = I.cube.size;
  useFrame((_, dt) => {
    if (cube.current) cube.current.rotation.y += dt * 0.18;
  });

  // the MRT entrance: glass pavilion with a curved roof, an escalator dropping away into the dark
  const M = I.mrt;
  const mw = M.x1 - M.x0;
  const md = M.z1 - M.z0;
  const mx = (M.x0 + M.x1) / 2;
  const mz = (M.z0 + M.z1) / 2;
  const roof = useMemo(() => {
    const g = new THREE.CylinderGeometry(md / 2 + 0.35, md / 2 + 0.35, mw + 0.6, 24, 1, false, 0, Math.PI); // the upper half, once it's laid along x
    g.rotateZ(Math.PI / 2);
    g.scale(1, 0.32, 1);
    return g;
  }, [mw, md]);
  const pit = useMemo(() => {
    // stair treads fading into black: the escalator going down
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#5b6170');
    grad.addColorStop(0.75, '#0b0d12');
    grad.addColorStop(1, '#020203');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 128);
    for (let x = 0; x < 512; x += 16) {
      g.fillStyle = `rgba(255,255,255,${0.22 * (1 - x / 512)})`;
      g.fillRect(x, 0, 3, 128);
    }
    g.fillStyle = '#f3c518';
    g.fillRect(0, 0, 10, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const mrtSign = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 640;
    const g = c.getContext('2d')!;
    g.fillStyle = '#10141c';
    g.fillRect(0, 0, 512, 640);
    // a plain roundel: ring and bar, the letters in white
    g.strokeStyle = '#2fb36a';
    g.lineWidth = 34;
    g.beginPath();
    g.arc(256, 210, 150, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `800 120px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MRT', 256, 214);
    g.font = `700 54px ${font}`;
    g.fillText('BUKIT', 256, 450);
    g.fillText('BINTANG', 256, 520);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [font]);
  const signMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mrtSign, toneMapped: false }), [mrtSign]);
  useEffect(() => onEnv(() => signMat.color.setScalar(0.75 + env.num.glow * 0.4)), [signMat]);
  const rail = useGlowMaterial('#7fd8ff', 0.9);

  // trees: a tapered trunk and two or three faceted crowns (an icosahedron, not a cube)
  const crown = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);

  return (
    <group position={[f.ox, 0, f.oz]} rotation-y={f.rot}>
      <mesh geometry={floor} position-y={Y + 0.006}>
        <meshStandardMaterial map={paving} roughness={0.55} />
      </mesh>
      <mesh geometry={ring} position={[I.cube.x, Y + 0.01, I.cube.z]}>
        <meshStandardMaterial color="#2a2e36" roughness={0.4} metalness={0.4} />
      </mesh>

      {/* cube display */}
      <group position={[I.cube.x, Y, I.cube.z]}>
        <mesh position-y={0.3} geometry={rbox(I.cube.plinth, 0.6, I.cube.plinth, 0.12, 3)}>
          <meshStandardMaterial color="#2a2e36" roughness={0.45} metalness={0.4} />
        </mesh>
        <mesh position-y={0.62} geometry={rbox(I.cube.plinth - 0.2, 0.04, I.cube.plinth - 0.2, 0.02, 2)} material={edgeGlow} />
        <group ref={cube} position-y={0.75 + S / 2}>
          <mesh geometry={rbox(S, S, S, 0.12, 3)}>
            <meshStandardMaterial color="#0d0f14" roughness={0.4} metalness={0.5} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} rotation-y={(i * Math.PI) / 2} position={[Math.sin((i * Math.PI) / 2) * (S / 2 + 0.01), 0, Math.cos((i * Math.PI) / 2) * (S / 2 + 0.01)]} material={faces[i]}>
              <planeGeometry args={[S - 0.22, S - 0.22]} />
            </mesh>
          ))}
          <mesh position-y={S / 2 + 0.01} rotation-x={-Math.PI / 2} material={faces[0]}>
            <planeGeometry args={[S - 0.22, S - 0.22]} />
          </mesh>
        </group>
      </group>

      {/* MRT entrance */}
      <group position={[mx, Y, mz]}>
        {/* posts at the corners and midway */}
        {[-1, 0, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh key={`${sx}${sz}`} position={[(sx * mw) / 2, 1.45, (sz * md) / 2]} geometry={rbox(0.16, 2.9, 0.16, 0.05, 2)}>
              <meshStandardMaterial color="#c8ccd2" metalness={0.6} roughness={0.3} />
            </mesh>
          ))
        )}
        {/* glass: the long front, the far end and the back */}
        {[
          { p: [0, 1.4, md / 2], r: 0, w: mw },
          { p: [0, 1.4, -md / 2], r: Math.PI, w: mw },
          { p: [mw / 2, 1.4, 0], r: Math.PI / 2, w: md },
        ].map((g, i) => (
          <mesh key={i} position={g.p as [number, number, number]} rotation-y={g.r}>
            <planeGeometry args={[g.w - 0.1, 2.7]} />
            <meshPhysicalMaterial color="#bfe6ff" transparent opacity={0.22} roughness={0.05} metalness={0.1} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        ))}
        {/* the curved roof, with a lit edge */}
        <mesh geometry={roof} position-y={2.9}>
          <meshStandardMaterial color="#d9dde3" roughness={0.35} metalness={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 2.88, md / 2 + 0.3]} geometry={rbox(mw + 0.6, 0.06, 0.08, 0.02, 2)} material={rail} />
        {/* the escalator well: treads fading away into the dark, with lit handrails */}
        <mesh position={[0.4, 0.012, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[mw - 1.4, md - 0.5]} />
          <meshBasicMaterial map={pit} toneMapped={false} />
        </mesh>
        {[-1, 1].map((sz) => (
          <mesh key={sz} position={[0.4, 0.5, sz * (md / 2 - 0.35)]} rotation-z={-0.2} geometry={rbox(mw - 1.6, 0.06, 0.08, 0.02, 2)} material={rail} />
        ))}
        {/* the sign totem by the open end */}
        <group position={[-mw / 2 - 0.9, 0, md / 2 - 0.2]}>
          <mesh position-y={1.6} geometry={rbox(0.9, 3.2, 0.3, 0.1, 3)}>
            <meshStandardMaterial color="#1a1e26" roughness={0.45} metalness={0.4} />
          </mesh>
          {[1, -1].map((s) => (
            <mesh key={s} position={[0, 2.25, s * 0.16]} rotation-y={s > 0 ? 0 : Math.PI} material={signMat}>
              <planeGeometry args={[0.8, 1.0]} />
            </mesh>
          ))}
        </group>
      </group>

      {/* planters with trees */}
      {I.planters.map((p, i) => (
        <group key={i} position={[p.x, Y, p.z]}>
          <mesh position-y={0.32} geometry={cyl(p.r, p.r * 1.06, 0.64, 28)}>
            <meshStandardMaterial color="#8d929c" roughness={0.75} />
          </mesh>
          <mesh position-y={0.65} rotation-x={Math.PI / 2}>
            <torusGeometry args={[p.r - 0.06, 0.07, 8, 28]} />
            <meshStandardMaterial color="#b9bec6" roughness={0.6} />
          </mesh>
          <mesh position-y={0.62} geometry={disc(p.r - 0.1, 0.02, 28)} rotation-x={-Math.PI / 2}>
            <meshStandardMaterial color="#3a2a1e" roughness={1} />
          </mesh>
          <mesh position-y={1.9} geometry={cyl(0.08, 0.14, 2.6, 8)}>
            <meshStandardMaterial color="#5a4030" roughness={0.9} />
          </mesh>
          {[
            [0, 3.6, 0, 1.25],
            [0.55, 3.1, 0.3, 0.85],
            [-0.5, 3.25, -0.35, 0.8],
          ].map(([x, y, z, r], j) => (
            <mesh key={j} geometry={crown} position={[x, y, z]} scale={[r * 1.05, r * 0.85, r]} rotation-y={i + j}>
              <meshStandardMaterial color={j ? '#3f8f4e' : '#2f7a43'} roughness={0.8} flatShading />
            </mesh>
          ))}
        </group>
      ))}

      {/* benches: slatted seats on two steel legs */}
      {I.benches.map((b, i) => (
        <group key={i} position={[b.x, Y, b.z]} rotation-y={b.rot}>
          {[-0.14, 0, 0.14].map((dz) => (
            <mesh key={dz} position={[0, 0.45, dz]} geometry={rbox(1.8, 0.05, 0.11, 0.02, 2)}>
              <meshStandardMaterial color="#9a6a42" roughness={0.6} />
            </mesh>
          ))}
          {[-0.7, 0.7].map((dx) => (
            <mesh key={dx} position={[dx, 0.22, 0]} geometry={rbox(0.08, 0.44, 0.42, 0.03, 2)}>
              <meshStandardMaterial color="#3a3e47" metalness={0.6} roughness={0.35} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/* ---------------------------------------------------------------- the other three corners, for now */

const PLAIN: Record<Exclude<CornerId, 'east'>, { color: string; h: number; tower: number }> = {
  north: { color: '#3b3f4a', h: 13, tower: 0 },
  southwest: { color: '#6d5a4c', h: 15, tower: 26 },
  west: { color: '#4a4f5c', h: 12, tower: 22 },
};

function PlainCorner({ id }: { id: Exclude<CornerId, 'east'> }) {
  const k = CORNERS.find((c) => c.id === id)!;
  const spec = PLAIN[id];
  const o = useMemo(() => outline(k, 70, 3, true), [k]);
  const geos = useMemo(() => {
    const list = [extrude(o.shape, 0, spec.h)];
    // a set-back tower block further from the corner
    if (spec.tower) {
      const far = outline(k, 70, 3, false).shape;
      const back = inset(far, 14);
      list.push(extrude(back, spec.h, spec.h + spec.tower));
    }
    return list;
  }, [o, k, spec]);
  // window ribbons and AC units on each floor of the street faces
  const ribbons = useMemo<Box[]>(
    () =>
      o.faces.slice(0, 2).flatMap((f) =>
        [5.6, 9.2].filter((y) => y < spec.h - 1).flatMap((y) =>
          along(f, 3.2, 2, 70, (at, rot) => {
            const c = out(f, at, 0.03);
            return { x: c[0], y, z: c[1], rot, sx: 2.6, sy: 1.6, sz: 0.06 };
          })
        )
      ),
    [o, spec]
  );
  const acs = useMemo<Box[]>(
    () =>
      o.faces.slice(0, 2).flatMap((f, fi) =>
        along(f, 6.4, 3.6, 70, (at, rot, t) => {
          if ((Math.floor(t) * 7 + fi) % 3 === 0) return null;
          const c = out(f, at, 0.3);
          return { x: c[0], y: 7.6, z: c[1], rot, sx: 0.95, sy: 0.65, sz: 0.55 };
        })
      ),
    [o]
  );
  const windowGlow = useGlowMaterial('#ffe0a8', 0.5);
  return (
    <group>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={spec.color} roughness={0.7} />
        </mesh>
      ))}
      <Boxes items={ribbons} material={windowGlow} />
      <Boxes items={acs}>
        <meshStandardMaterial color="#e4e6ea" roughness={0.5} />
      </Boxes>
    </group>
  );
}

export default function Corners({ font }: { font: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.2) / 0.45));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });
  return (
    <group ref={ref}>
      <Lot10 font={font} />
      <PlainCorner id="north" />
      <PlainCorner id="southwest" />
      <PlainCorner id="west" />
    </group>
  );
}
