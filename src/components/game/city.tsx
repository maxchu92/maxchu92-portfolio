'use client';

/*
 * The streets of the Bukit Bintang crossing: wet asphalt, pavements a kerb higher with ramps down at the
 * crossings, lane markings and Malaysian yellow zebras, motorcycle stop boxes, red bus lanes, the raised
 * median under the monorail, traffic lights that change, street lamps, road-name signs, and the holographic
 * road blocks closing each road's end. Stylised low-poly: clean flat colours, bevelled kerbs.
 *
 * Road markings are drawn in each road's own frame (roadFrame: local x across the road, local z down it).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { game } from './state';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { labelTexture, propTexture } from './textures';
import { cyl, disc, hood, lampArm, lampHead, rbox } from './shapes';
import { CROSSINGS, KERB, ZEBRA, type Box, type Circle } from './city-data';
import {
  BB,
  CORNERS,
  ROADS,
  SI,
  MONORAIL_PILLARS,
  PLAZA,
  STATION,
  cornerPoint,
  cornerSide,
  edgePoint,
  roadFrame,
  roadPoint,
  type Corner,
  type Road,
} from './layout';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const RAMP = 1.6;

/* ---------------------------------------------------------------- instanced helpers */

export function Boxes({
  items,
  children,
  geometry,
  material,
  transform,
}: {
  items: Box[];
  children?: React.ReactNode;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material;
  /** extra rotation/offset per item */
  transform?: (b: Box, o: THREE.Object3D) => void;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => geometry ?? new THREE.BoxGeometry(1, 1, 1), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    items.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.rotation.set(0, b.rot, 0);
      o.scale.set(b.sx, b.sy, b.sz);
      transform?.(b, o);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, transform]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[geo, material, items.length]}>
      {children}
    </instancedMesh>
  );
}

/** a flat 1x1 plane lying on the ground, for painted markings */
const flatPlane = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
})();

/** a plane facing the way a Box with this rotation faces: its local +z */
const unitPlane = new THREE.PlaneGeometry(1, 1);

/** the turn (rotation.y) that makes local +z point along world (x, z) */
const yawTo = (x: number, z: number) => Math.atan2(x, z);

/* ---------------------------------------------------------------- pavements */

const END = 90; // pavements run on past the road blocks, under the far buildings

/** a corner's pavement: the band between the kerbs and the building fronts, with ramps notched in at the crossings */
function pavementOutline(k: Corner): [number, number][] {
  const side1 = cornerSide(k, 'a1');
  const side2 = cornerSide(k, 'a2');
  const notch = (which: 'a1' | 'a2', side: number, reverse: boolean) => {
    const arm = k[which];
    const c = CROSSINGS.find((x) => x.road === arm.road && x.side === arm.side)!;
    const r = arm.road;
    const pts: [number, number][] = [
      roadPoint(r, c.from * arm.side, side * r.carriage),
      roadPoint(r, c.from * arm.side, side * (r.carriage + RAMP)),
      roadPoint(r, (c.from + ZEBRA) * arm.side, side * (r.carriage + RAMP)),
      roadPoint(r, (c.from + ZEBRA) * arm.side, side * r.carriage),
    ];
    return reverse ? pts.reverse() : pts;
  };
  return [
    cornerPoint(k, 'carriage'),
    ...notch('a1', side1, false),
    edgePoint(k, 'a1', 'carriage', END),
    edgePoint(k, 'a1', 'street', END),
    // Lot 10's corner is cut back into a plaza: the paving runs in round it
    ...(k.id === 'east' ? [PLAZA.a1, PLAZA.back, PLAZA.a2] : [cornerPoint(k, 'street')]),
    edgePoint(k, 'a2', 'street', END),
    edgePoint(k, 'a2', 'carriage', END),
    ...notch('a2', side2, true),
  ];
}

/** the ramps down to the road in each notch: a sloped quad from the kerb line (road level) up to the pavement */
function rampGeometry() {
  const pos: number[] = [];
  for (const c of CROSSINGS)
    for (const side of [-1, 1]) {
      const r = c.road;
      const a0 = c.from * c.side;
      const a1 = (c.from + ZEBRA) * c.side;
      const p = [
        [...roadPoint(r, a0, side * r.carriage), 0.005],
        [...roadPoint(r, a1, side * r.carriage), 0.005],
        [...roadPoint(r, a1, side * (r.carriage + RAMP)), KERB],
        [...roadPoint(r, a0, side * (r.carriage + RAMP)), KERB],
      ].map(([x, z, y]) => [x, y, z]);
      // two triangles, both windings so it shows from above whichever way the notch runs
      for (const [i, j, k] of [
        [0, 1, 2],
        [0, 2, 3],
        [0, 2, 1],
        [0, 3, 2],
      ])
        pos.push(...p[i], ...p[j], ...p[k]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function Pavements() {
  const geometry = useMemo(() => {
    const geos = CORNERS.map((k) => {
      const shape = new THREE.Shape(pavementOutline(k).map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: KERB - 0.03, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.04, bevelSegments: 3, steps: 1 });
      g.rotateX(-Math.PI / 2);
      return g;
    });
    return geos;
  }, []);
  const ramps = useMemo(rampGeometry, []);
  const paving = useMemo(() => {
    const t = propTexture('paving').clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(0.5, 0.5);
    t.needsUpdate = true;
    return t;
  }, []);
  const top = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8d93a3', map: paving, roughness: 0.7 }), [paving]);
  const kerb = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.6 }), []);
  return (
    <>
      {geometry.map((g, i) => (
        <mesh key={i} geometry={g} material={[top, kerb]} />
      ))}
      <mesh geometry={ramps}>
        <meshStandardMaterial color="#d9c25a" roughness={0.75} />
      </mesh>
    </>
  );
}

/* ---------------------------------------------------------------- road markings */

/** markings for one road, in its frame: x across, z down the road (z = -along) */
function roadMarkings(r: Road) {
  const white: Box[] = [];
  const yellow: Box[] = [];
  const red: Box[] = [];
  const zebra: Box[] = [];
  const box: Box[] = [];
  const other = r === SI ? BB : SI;
  const mark = (list: Box[], x: number, z: number, sx: number, sz: number, y = 0.012) => list.push({ x, y, z, rot: 0, sx, sy: 1, sz });
  /** is local (x, z) out on this road clear of the junction (the other road's carriageway)? */
  const clear = (x: number, z: number, pad: number) => {
    const [wx, wz] = roadPoint(r, -z, x);
    const c = Math.abs(wx * -other.dz + wz * other.dx);
    return c > other.carriage + pad;
  };
  const lanes = r === SI ? [-SI.median - 3.95, SI.median + 3.95] : [-BB.carriage / 2, BB.carriage / 2];
  for (const side of [1, -1] as const) {
    const cross = CROSSINGS.find((c) => c.road === r && c.side === side)!;
    const a0 = cross.from;
    // zebra: yellow bars across the whole carriageway
    for (let x = -r.carriage + 0.5; x < r.carriage - 0.3; x += 1.1) mark(zebra, x + 0.3, -side * (a0 + ZEBRA / 2), 0.62, ZEBRA - 0.3, 0.013);
    // the inbound half (traffic drives on the left, heading back towards the junction): stop line, motorcycle box
    const inX = side === 1 ? -1 : 1; // which half of x is inbound
    const halfFrom = r.median;
    const halfTo = r.carriage;
    const mid = (inX * (halfFrom + halfTo)) / 2;
    const w = halfTo - halfFrom;
    const boxFrom = a0 + ZEBRA + 0.6;
    mark(box, mid, -side * (boxFrom + 1.6), w - 0.2, 3.2, 0.012);
    mark(white, mid, -side * (boxFrom + 3.4), w, 0.35);
    mark(white, mid, -side * (boxFrom - 0.1), w, 0.18);
    // lane dashes and edge lines out to the road block
    for (let a = boxFrom + 6; a < r.length - 2; a += 6) for (const x of lanes) if (clear(x, -side * a, 2)) mark(white, x, -side * a, 0.14, 2.6);
    for (const x of [-r.carriage + 0.35, r.carriage - 0.35]) mark(white, x, -side * ((boxFrom + r.length) / 2), 0.14, r.length - boxFrom);
    if (r === BB) {
      // double yellow centre line, and red bus lanes along both kerbs
      for (const x of [-0.16, 0.16]) mark(yellow, x, -side * ((boxFrom + r.length) / 2), 0.12, r.length - boxFrom);
      for (const x of [-r.carriage + 1.6, r.carriage - 1.6]) mark(red, x, -side * ((boxFrom + 8 + r.length) / 2), 2.4, r.length - boxFrom - 8, 0.011);
    }
  }
  return { white, yellow, red, zebra, box };
}

/** the motorcycle stop box: red paint with a white motorbike */
function motoTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a8302a';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#f2f2f2';
  g.fillStyle = '#f2f2f2';
  g.lineWidth = 7;
  // wheels, frame, rider's seat and handlebar: a simple side-on motorbike
  g.beginPath();
  g.arc(78, 84, 22, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(178, 84, 22, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(78, 84);
  g.lineTo(120, 58);
  g.lineTo(160, 58);
  g.lineTo(178, 84);
  g.moveTo(150, 58);
  g.lineTo(162, 34);
  g.lineTo(178, 34);
  g.stroke();
  g.fillRect(98, 48, 42, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function RoadMarkings({ r }: { r: Road }) {
  const f = useMemo(() => roadFrame(r), [r]);
  const m = useMemo(() => roadMarkings(r), [r]);
  const moto = useMemo(motoTexture, []);
  return (
    <group rotation-y={f.rot}>
      <Boxes items={m.white} geometry={flatPlane}>
        <meshStandardMaterial color="#eef0f2" roughness={0.6} transparent opacity={0.9} />
      </Boxes>
      <Boxes items={m.yellow} geometry={flatPlane}>
        <meshStandardMaterial color="#f2c230" roughness={0.6} transparent opacity={0.92} />
      </Boxes>
      <Boxes items={m.zebra} geometry={flatPlane}>
        <meshStandardMaterial color="#f5c518" roughness={0.55} />
      </Boxes>
      <Boxes items={m.red} geometry={flatPlane}>
        <meshStandardMaterial color="#9c2a24" roughness={0.65} transparent opacity={0.85} />
      </Boxes>
      <Boxes items={m.box} geometry={flatPlane}>
        <meshStandardMaterial map={moto} roughness={0.6} />
      </Boxes>
    </group>
  );
}

/** the raised median under the monorail, cut at the junction and the crossings */
function Median() {
  const f = useMemo(() => roadFrame(SI), []);
  const pieces = useMemo<Box[]>(() => {
    const out: Box[] = [];
    for (const side of [1, -1] as const) {
      const c = CROSSINGS.find((x) => x.road === SI && x.side === side)!;
      const a0 = c.from + ZEBRA + 0.3;
      const a1 = SI.length + 8;
      out.push({ x: 0, y: 0.11, z: -side * ((a0 + a1) / 2), rot: 0, sx: SI.median * 2, sy: 0.22, sz: a1 - a0 });
    }
    return out;
  }, []);
  const tops = useMemo<Box[]>(() => pieces.map((p) => ({ ...p, y: 0.225, sx: p.sx - 0.3, sy: 0.01 })), [pieces]);
  return (
    <group rotation-y={f.rot}>
      <Boxes items={pieces}>
        <meshStandardMaterial color="#c9ccd2" roughness={0.6} />
      </Boxes>
      <Boxes items={tops}>
        <meshStandardMaterial color="#5b7a4a" roughness={0.9} />
      </Boxes>
    </group>
  );
}

/* ---------------------------------------------------------------- traffic lights */

type Light = { x: number; z: number; rot: number; road: Road };
/** a light at each end of each crossing, on the kerb at the crossing's junction side, facing the traffic coming in */
const LIGHTS: Light[] = CROSSINGS.flatMap((c) =>
  [-1, 1].map((s) => {
    const [x, z] = roadPoint(c.road, (c.from - 0.4) * c.side, s * (c.road.carriage + 0.6));
    // faces out along the arm, at the cars coming in
    const [ox, oz] = roadPoint(c.road, c.side, 0);
    return { x, z, rot: yawTo(ox, oz), road: c.road };
  })
);

function TrafficLights() {
  const one = (l: Light, y: number, out = 0): Box => ({ x: l.x + Math.sin(l.rot) * out, y, z: l.z + Math.cos(l.rot) * out, rot: l.rot, sx: 1, sy: 1, sz: 1 });
  const poles = useMemo<Box[]>(() => LIGHTS.map((l) => one(l, 2.1)), []);
  const bases = useMemo<Box[]>(() => LIGHTS.map((l) => one(l, 0.2)), []);
  const housings = useMemo<Box[]>(() => LIGHTS.map((l) => one(l, 3.7)), []);
  const visors = useMemo<Box[]>(() => LIGHTS.flatMap((l) => [0.33, 0, -0.33].map((dy) => one(l, 3.7 + dy, 0.165))), []);
  const lens = (road: Road, dy: number) => LIGHTS.filter((l) => l.road === road).map((l) => one(l, 3.7 + dy, 0.165));
  // each road's red, amber and green; SI and BB take turns
  const mats = {
    si: [useGlowMaterial('#ff2a1a', 1.2), useGlowMaterial('#ffb21a', 1.2), useGlowMaterial('#2aff7a', 1.2)],
    bb: [useGlowMaterial('#ff2a1a', 1.2), useGlowMaterial('#ffb21a', 1.2), useGlowMaterial('#2aff7a', 1.2)],
  };
  const items = useMemo(() => ({ si: [lens(SI, 0.33), lens(SI, 0), lens(SI, -0.33)], bb: [lens(BB, 0.33), lens(BB, 0), lens(BB, -0.33)] }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const phase = useRef('');
  useFrame(({ clock }) => {
    // 14 s cycle: SI green 6 s, amber 1 s, then BB green 6 s, amber 1 s
    const t = clock.elapsedTime % 14;
    const si = t < 6 ? 2 : t < 7 ? 1 : 0;
    const bb = t >= 7 && t < 13 ? 2 : t >= 13 ? 1 : 0;
    const key = `${si}${bb}`;
    if (key === phase.current) return;
    phase.current = key;
    mats.si.forEach((m, i) => (m.opacity = i === si ? 1 : 0.12));
    mats.bb.forEach((m, i) => (m.opacity = i === bb ? 1 : 0.12));
  });
  useEffect(() => {
    for (const m of [...mats.si, ...mats.bb]) m.transparent = true;
  }, [mats.si, mats.bb]);
  return (
    <>
      <Boxes items={poles} geometry={cyl(0.065, 0.08, 4.2, 14)}>
        <meshStandardMaterial color="#2e3138" metalness={0.5} roughness={0.45} />
      </Boxes>
      <Boxes items={bases} geometry={cyl(0.13, 0.17, 0.4, 14)}>
        <meshStandardMaterial color="#2e3138" metalness={0.5} roughness={0.45} />
      </Boxes>
      <Boxes items={housings} geometry={rbox(0.42, 1.12, 0.3, 0.08, 3)}>
        <meshStandardMaterial color="#17181c" roughness={0.5} />
      </Boxes>
      <Boxes items={visors} geometry={hood(0.13, 0.16)}>
        <meshStandardMaterial color="#17181c" roughness={0.5} side={THREE.DoubleSide} />
      </Boxes>
      {(['si', 'bb'] as const).map((k) => items[k].map((list, i) => <Boxes key={`${k}${i}`} items={list} geometry={disc(0.1, 0.02)} material={mats[k][i]} />))}
    </>
  );
}

/* ---------------------------------------------------------------- street lamps */

type Lamp = { x: number; z: number; rot: number };
/** tall double-armed lamps down both pavements of each road, skipping the junction, crossings and station stairs */
const LAMPS: Lamp[] = (() => {
  const out: Lamp[] = [];
  for (const r of ROADS)
    for (const side of [1, -1] as const) {
      const c = CROSSINGS.find((x) => x.road === r && x.side === side)!;
      for (let a = c.from + ZEBRA + 9; a < r.length - 4; a += 17)
        for (const s of [-1, 1]) {
          const [x, z] = roadPoint(r, a * side, s * (r.carriage + 0.75));
          // the monorail station's stairs are on SI's south pavements
          if (r === SI && side === -1 && a > STATION.z0 - 2 && a < STATION.z1 + 2) continue;
          const [ix, iz] = roadPoint(r, 0, -s); // the arm reaches over the road
          out.push({ x, z, rot: yawTo(ix, iz) });
        }
    }
  return out;
})();

function Lamps() {
  const at = (l: Lamp, y: number, out = 0): Box => ({ x: l.x + Math.sin(l.rot) * out, y, z: l.z + Math.cos(l.rot) * out, rot: l.rot, sx: 1, sy: 1, sz: 1 });
  const poles = useMemo<Box[]>(() => LAMPS.map((l) => at(l, 3.8)), []);
  const bases = useMemo<Box[]>(() => LAMPS.map((l) => at(l, 0.3)), []);
  const arms = useMemo<Box[]>(() => LAMPS.map((l) => at(l, 7.6)), []);
  const heads = useMemo<Box[]>(() => LAMPS.map((l) => at(l, 7.72, 1.85)), []);
  const lights = useMemo<Box[]>(() => LAMPS.map((l) => at(l, 7.64, 1.85)), []);
  const glow = useGlowMaterial('#ffd9a0', 1.1);
  return (
    <>
      <Boxes items={poles} geometry={cyl(0.07, 0.11, 7.6, 14)}>
        <meshStandardMaterial color="#4a4f5a" metalness={0.55} roughness={0.4} />
      </Boxes>
      <Boxes items={bases} geometry={cyl(0.16, 0.2, 0.6, 14)}>
        <meshStandardMaterial color="#3a3e47" metalness={0.5} roughness={0.45} />
      </Boxes>
      <Boxes items={arms} geometry={lampArm(1.85, 0.6)}>
        <meshStandardMaterial color="#4a4f5a" metalness={0.55} roughness={0.4} />
      </Boxes>
      <Boxes items={heads} geometry={lampHead()}>
        <meshStandardMaterial color="#2b2e35" metalness={0.4} roughness={0.5} />
      </Boxes>
      <Boxes items={lights} geometry={rbox(0.3, 0.03, 0.75, 0.012, 2)} material={glow} />
    </>
  );
}

/* ---------------------------------------------------------------- road name signs */

type NameSign = { x: number; z: number; blades: { text: string; rot: number }[] };
/** a post on each corner of the junction with a blade for each road, each blade running along its road */
const NAME_SIGNS: NameSign[] = CORNERS.map((k) => {
  const [cx, cz] = cornerPoint(k, 'carriage');
  const [fx, fz] = cornerPoint(k, 'street');
  const x = cx + (fx - cx) * 0.28;
  const z = cz + (fz - cz) * 0.28;
  return {
    x,
    z,
    blades: [k.a1, k.a2].map((a) => ({ text: a.road.name, rot: yawTo(-a.road.dz, a.road.dx) })),
  };
});

function NameSigns({ font }: { font: string }) {
  const posts = useMemo<Box[]>(() => NAME_SIGNS.map((s) => ({ x: s.x, y: 1.75, z: s.z, rot: 0, sx: 1, sy: 1, sz: 1 })), []);
  return (
    <>
      <Boxes items={posts} geometry={cyl(0.045, 0.05, 3.5, 12)}>
        <meshStandardMaterial color="#9aa0aa" metalness={0.6} roughness={0.35} />
      </Boxes>
      {NAME_SIGNS.flatMap((s, i) =>
        s.blades.map((b, j) => {
          const tex = labelTexture(b.text, font, '#ffffff', '#1d6b3c', 1024, 140);
          // the blade's middle sits over the post, the higher one for the second road
          return (
            <group key={`${i}-${j}`} position={[s.x, 3.05 + j * 0.42, s.z]} rotation-y={b.rot}>
              <mesh geometry={rbox(2.3, 0.34, 0.045, 0.02, 2)}>
                <meshStandardMaterial color="#1d6b3c" roughness={0.5} />
              </mesh>
              {[0.025, -0.025].map((dz) => (
                <mesh key={dz} position={[0, 0, dz]} rotation-y={dz > 0 ? 0 : Math.PI}>
                  <planeGeometry args={[2.2, 0.3]} />
                  <meshBasicMaterial map={tex} toneMapped={false} />
                </mesh>
              ))}
            </group>
          );
        })
      )}
    </>
  );
}

/* ---------------------------------------------------------------- road blocks */

/** the CAUTION! panel art: stripes, the word, chevrons */
function cautionTexture(font: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 256);
  g.strokeStyle = '#ff3b3b';
  g.fillStyle = '#ff3b3b';
  g.lineWidth = 6;
  for (let x = -256; x < 512; x += 22) {
    g.beginPath();
    g.moveTo(x, 40);
    g.lineTo(x + 26, 12);
    g.stroke();
    g.beginPath();
    g.moveTo(x, 156);
    g.lineTo(x + 26, 128);
    g.stroke();
  }
  g.font = `800 92px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('CAUTION!', 256, 86);
  for (const x of [196, 276])
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(x, 172 + i * 18);
      g.lineTo(x + 20, 186 + i * 18);
      g.lineTo(x + 40, 172 + i * 18);
      g.stroke();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Block = { x: number; z: number; rot: number };
/** a line of barriers right across each road's end, building front to building front */
const BLOCKS: Block[] = ROADS.flatMap((r) =>
  ([1, -1] as const).flatMap((side) => {
    const out: Block[] = [];
    const [ox, oz] = roadPoint(r, -side, 0); // facing back down the road, at you
    for (let c = -r.street + 1.1; c <= r.street - 1.1; c += 2.3) {
      const [x, z] = roadPoint(r, (r.length + 0.9) * side, c);
      out.push({ x, z, rot: yawTo(ox, oz) });
    }
    return out;
  })
);
/** and a big hologram floating over the middle of each */
const HOLOS = ROADS.flatMap((r) =>
  ([1, -1] as const).map((side) => {
    const [x, z] = roadPoint(r, (r.length + 1.4) * side, 0);
    const [ox, oz] = roadPoint(r, -side, 0);
    return { x, z, rot: yawTo(ox, oz) };
  })
);

function RoadBlocks({ font }: { font: string }) {
  const art = useMemo(() => cautionTexture(font), [font]);
  // the barrier body: a slab, wider at the foot
  const body = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-1.1, 0);
    s.lineTo(1.1, 0);
    s.lineTo(1.0, 1.25);
    s.lineTo(0.75, 1.4);
    s.lineTo(-1.0, 1.4);
    s.lineTo(-1.0, 1.25);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -0.275);
    return g;
  }, []);
  const bodies = useMemo<Box[]>(() => BLOCKS.map((b) => ({ x: b.x, y: 0, z: b.z, rot: b.rot, sx: 1, sy: 1, sz: 1 })), []);
  const strips = useMemo<Box[]>(() => BLOCKS.map((b) => ({ x: b.x, y: 1.49, z: b.z, rot: b.rot, sx: 1, sy: 1, sz: 1 })), []);
  const faces = useMemo<Box[]>(() => BLOCKS.map((b) => ({ x: b.x + Math.sin(b.rot) * 0.32, y: 0.78, z: b.z + Math.cos(b.rot) * 0.32, rot: b.rot, sx: 1.8, sy: 0.9, sz: 1 })), []);
  const strip = useGlowMaterial('#ff2a2a', 1.4);
  const faceMat = useMemo(() => new THREE.MeshBasicMaterial({ map: art, transparent: true, toneMapped: false, depthWrite: false }), [art]);
  const holoMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: art, transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    [art]
  );
  const holos = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // a hologram: a slow bob, and a flicker now and then
    holoMat.opacity = 0.62 + Math.sin(t * 2.1) * 0.06 + (Math.sin(t * 37) > 0.97 ? -0.4 : 0);
    holos.current?.children.forEach((c, i) => (c.position.y = 3.4 + Math.sin(t * 1.3 + i) * 0.12));
  });
  return (
    <>
      <Boxes items={bodies} geometry={body}>
        <meshStandardMaterial color="#1e1a1d" metalness={0.5} roughness={0.45} />
      </Boxes>
      <Boxes items={strips} geometry={rbox(1.7, 0.08, 0.5, 0.035, 2)} material={strip} />
      <Boxes items={faces} geometry={unitPlane} material={faceMat} />
      <group ref={holos}>
        {HOLOS.map((h, i) => (
          <mesh key={i} position={[h.x, 3.4, h.z]} rotation-y={h.rot} material={holoMat}>
            <planeGeometry args={[9, 4.5]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/* ---------------------------------------------------------------- the ground */

function Street({ low }: { low: boolean }) {
  const mat = useRef<THREE.MeshStandardMaterial & { mixStrength?: number }>(null);
  useEffect(
    () =>
      onEnv(() => {
        const m = mat.current;
        if (!m) return;
        m.color.copy(env.col.street).multiplyScalar(0.7);
        // the wetter the street, the stronger the neon reflections and the glossier the surface
        if ('mixStrength' in m) m.mixStrength = env.wet * (4 - env.day * 2.4) + 0.2;
        m.roughness = 0.7 - env.wet * 0.35;
      }),
    []
  );
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
      <planeGeometry args={[400, 400]} />
      {low ? (
        <meshStandardMaterial ref={mat} roughness={0.5} metalness={0.2} />
      ) : (
        <MeshReflectorMaterial
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ref={mat as any}
          blur={[300, 80]}
          resolution={512}
          mixBlur={0.9}
          mixStrength={3}
          mixContrast={1.1}
          roughness={0.45}
          metalness={0.5}
          depthScale={0.6}
          minDepthThreshold={0.3}
          maxDepthThreshold={1.3}
        />
      )}
    </mesh>
  );
}

/* ---------------------------------------------------------------- city */

/** the posts you bump into: traffic lights, lamps, name signs */
export const POSTS: Circle[] = [
  ...LIGHTS.map((l) => ({ x: l.x, z: l.z, r: 0.2 })),
  ...LAMPS.map((l) => ({ x: l.x, z: l.z, r: 0.18 })),
  ...NAME_SIGNS.map((s) => ({ x: s.x, z: s.z, r: 0.15 })),
];
export { MONORAIL_PILLARS };

export default function City({ font, low }: { font: string; low: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = ease(clamp((game.intro - 0.18) / 0.5));
    g.scale.set(1, Math.max(0.0001, s), 1);
    g.visible = s > 0.001;
  });
  return (
    <>
      <Street low={low} />
      <Pavements />
      {ROADS.map((r) => (
        <RoadMarkings key={r.id} r={r} />
      ))}
      <Median />
      <group ref={ref}>
        <TrafficLights />
        <Lamps />
        <NameSigns font={font} />
        <RoadBlocks font={font} />
      </group>
    </>
  );
}
