'use client';

/*
 * The building site south of Hachikō Square (data.ts SITE, from OpenStreetMap): a 3 m white hoarding round it,
 * its outside painted with a naive mural of big leaves, stems and flowers (as the real hoarding by the station is,
 * drawn here from scratch), steel posts behind it, a yellow tactile strip along the walkway, and inside a bare
 * concrete ground, a steel frame going up and a red tower crane slowly turning. You can't walk in (data.ts adds the
 * outline to the collision).
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { inside } from '../kit/map-data';
import { box, newMesh, toGeometry } from '../kit/town';
import { SITE } from './data';

const BASE = 0.155; // the paving's top
const HIGH = 3.0; // the hoarding
const TILE = 12; // metres of wall one mural tile covers

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** the mural: white panels with seams, and plants drawn in thick black outline and flat bright colour */
function muralTexture() {
  const W = 1024;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(808);
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, 0, W, H);
  // panel seams every 1.5 m
  g.fillStyle = '#d9d9d3';
  for (let x = 0; x < W; x += W / 8) g.fillRect(x, 0, 2, H);
  // a little road grime along the foot
  const grime = g.createLinearGradient(0, H - 24, 0, H);
  grime.addColorStop(0, 'rgba(120,115,105,0)');
  grime.addColorStop(1, 'rgba(120,115,105,0.35)');
  g.fillStyle = grime;
  g.fillRect(0, H - 24, W, 24);

  g.lineJoin = 'round';
  g.lineCap = 'round';
  const outline = (fill: string, path: () => void, w = 3.5) => {
    g.beginPath();
    path();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = w;
    g.strokeStyle = '#151515';
    g.stroke();
  };
  const leaf = (x: number, y: number, len: number, ang: number) =>
    outline('#3f9a4a', () => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.moveTo(0, 0);
      g.quadraticCurveTo(len * 0.5, -len * 0.42, len, 0);
      g.quadraticCurveTo(len * 0.5, len * 0.42, 0, 0);
      g.restore();
    });
  const flower = (x: number, y: number, s: number, col: string) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      outline(col, () => g.arc(x + Math.cos(a) * s * 0.75, y + Math.sin(a) * s * 0.75, s * 0.55, 0, Math.PI * 2), 2.5);
    }
    outline('#ffd23a', () => g.arc(x, y, s * 0.45, 0, Math.PI * 2), 2.5);
  };
  const FLOWERS = ['#2f6fe0', '#e8323c', '#f2b81c', '#e85fb0', '#7a4fd0', '#5ab8f0'];
  // six plants across the tile, each its own kind, kept clear of the tile's ends so it repeats cleanly
  for (let p = 0; p < 6; p++) {
    const x0 = 80 + p * 150 + (r() - 0.5) * 40;
    const kind = Math.floor(r() * 3);
    const top = 30 + r() * 60;
    if (kind === 0) {
      // a tree: a thick orange trunk forking, big leaves round the branches
      outline('#f06a1c', () => {
        g.moveTo(x0 - 9, H - 10);
        g.lineTo(x0 - 6, top + 50);
        g.lineTo(x0 - 40, top + 20);
        g.lineTo(x0 - 32, top + 12);
        g.lineTo(x0 + 2, top + 38);
        g.lineTo(x0 + 4, top);
        g.lineTo(x0 + 14, top);
        g.lineTo(x0 + 12, top + 60);
        g.lineTo(x0 + 9, H - 10);
        g.closePath();
      });
      for (let k = 0; k < 9; k++) leaf(x0 + (r() - 0.5) * 70, top + 10 + r() * 90, 38 + r() * 22, r() * Math.PI * 2);
    } else if (kind === 1) {
      // a stem of flowers: green stalks, leaves, a few heads
      const heads = 2 + Math.floor(r() * 3);
      for (let k = 0; k < heads; k++) {
        const hx = x0 + (k - heads / 2) * 26 + (r() - 0.5) * 10;
        const hy = top + r() * 60;
        g.beginPath();
        g.moveTo(x0, H - 12);
        g.quadraticCurveTo((x0 + hx) / 2 + (r() - 0.5) * 30, (H + hy) / 2, hx, hy);
        g.lineWidth = 7;
        g.strokeStyle = '#151515';
        g.stroke();
        g.lineWidth = 4;
        g.strokeStyle = '#3f9a4a';
        g.stroke();
        flower(hx, hy, 13 + r() * 6, FLOWERS[Math.floor(r() * FLOWERS.length)]);
      }
      for (let k = 0; k < 3; k++) leaf(x0, H - 40 - k * 30, 34 + r() * 12, -Math.PI / 2 + (r() - 0.5) * 2.2);
    } else {
      // a pot with a bushy plant in it
      outline('#d8462e', () => {
        g.moveTo(x0 - 32, H - 70);
        g.lineTo(x0 + 32, H - 70);
        g.lineTo(x0 + 24, H - 12);
        g.lineTo(x0 - 24, H - 12);
        g.closePath();
      });
      for (let k = 0; k < 5; k++) {
        g.fillStyle = '#9e2a1c';
        g.fillRect(x0 - 26 + k * 12, H - 66, 3, 50);
      }
      for (let k = 0; k < 8; k++) leaf(x0 + (r() - 0.5) * 30, H - 74 - r() * 30, 40 + r() * 25, -Math.PI / 2 + (r() - 0.5) * 2.4);
      flower(x0 + (r() - 0.5) * 40, H - 150 - r() * 30, 15, FLOWERS[Math.floor(r() * FLOWERS.length)]);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** the hoarding, the mural on its outer face, the strip along its foot, and the site's ground */
function buildHoarding() {
  const body = newMesh();
  const strip = newMesh();
  const mp: number[] = [];
  const mn: number[] = [];
  const mu: number[] = [];
  let run = 0;
  const n = SITE.length;
  for (let i = 0; i < n; i++) {
    const a = SITE[i];
    const b = SITE[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    if (L < 0.1) continue;
    const ux = dx / L;
    const uz = dz / L;
    // outward: the side of the edge that isn't in the site
    let nx = -uz;
    let nz = ux;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    if (inside(SITE, mx + nx * 0.5, mz + nz * 0.5)) {
      nx = -nx;
      nz = -nz;
    }
    const yaw = Math.atan2(-dz, dx);
    box(body, mx, BASE + HIGH / 2, mz, L + 0.12, HIGH, 0.12, yaw, '#eeeeea');
    // a grey cap along the top, and steel posts every 3 m on the inside
    box(body, mx, BASE + HIGH + 0.04, mz, L + 0.16, 0.08, 0.2, yaw, '#8c9098');
    for (let d = 0; d <= L; d += 3) box(body, a[0] + ux * d - nx * 0.14, BASE + HIGH / 2, a[1] + uz * d - nz * 0.14, 0.14, HIGH, 0.14, yaw, '#6c7380');
    // the yellow tactile paving along the walkway
    box(strip, mx + nx * 0.75, BASE + 0.012, mz + nz * 0.75, L, 0.024, 0.32, yaw, '#f0c21a');
    // the mural, a hair proud of the outer face; u runs along the wall in metres / TILE
    const o = 0.07;
    const p0 = [a[0] + nx * o, a[1] + nz * o];
    const p1 = [b[0] + nx * o, b[1] + nz * o];
    const u0 = run / TILE;
    const u1 = (run + L) / TILE;
    // seen from the walkway (looking along -n), "right" is (nz, -nx): keep u growing to the right so the pictures
    // aren't mirrored, and continuous round the corners
    const aToRight = ux * nz - uz * nx > 0;
    const [l, rr, ul, ur] = aToRight ? [p0, p1, u0, u1] : [p1, p0, -u1, -u0];
    const y0 = BASE;
    const y1 = BASE + HIGH;
    const quad = [
      [l[0], y0, l[1], ul, 0],
      [rr[0], y0, rr[1], ur, 0],
      [rr[0], y1, rr[1], ur, 1],
      [l[0], y0, l[1], ul, 0],
      [rr[0], y1, rr[1], ur, 1],
      [l[0], y1, l[1], ul, 1],
    ];
    for (const q of quad) {
      mp.push(q[0], q[1], q[2]);
      mn.push(nx, 0, nz);
      mu.push(q[3], q[4]);
    }
    run += L;
  }
  const mural = new THREE.BufferGeometry();
  mural.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
  mural.setAttribute('normal', new THREE.Float32BufferAttribute(mn, 3));
  mural.setAttribute('uv', new THREE.Float32BufferAttribute(mu, 2));
  // the site's ground: bare concrete, a little above the paving
  const tris = THREE.ShapeUtils.triangulateShape(SITE.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const gp: number[] = [];
  for (const t of tris) for (const k of [t[0], t[2], t[1]]) gp.push(SITE[k][0], BASE + 0.01, SITE[k][1]);
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  ground.computeVertexNormals();
  return { body: toGeometry(body), strip: toGeometry(strip), mural, ground };
}

/** a steel frame going up in part of the site: columns on a grid, beams at each floor, the top floor unfinished */
function buildFrame() {
  const m = newMesh();
  const r = rng(77);
  const STEEL = '#7d8794';
  const pts: [number, number][] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) pts.push([100 + i * 6, 63 + j * 6]);
  const ok = pts.filter(([x, z]) => inside(SITE, x, z) && inside(SITE, x + 1, z + 1) && inside(SITE, x - 1, z - 1));
  const floors = 4;
  for (const [x, z] of ok) {
    const h = (floors - (r() < 0.3 ? 1 : 0)) * 4;
    box(m, x, BASE + h / 2, z, 0.4, h, 0.4, 0, STEEL);
  }
  for (let f = 1; f <= floors - 1; f++)
    for (const [x, z] of ok) {
      if (ok.some(([a, b]) => a === x + 6 && b === z)) box(m, x + 3, BASE + f * 4, z, 6, 0.35, 0.3, 0, STEEL);
      if (ok.some(([a, b]) => a === x && b === z + 6)) box(m, x, BASE + f * 4, z + 3, 0.3, 0.35, 6, 0, STEEL);
    }
  return toGeometry(m);
}

/** a red tower crane: a lattice mast, and the turning top (jib, counter-jib, weights, cab, the A-frame) */
const CRANE = { x: 120, z: 55, mast: 42, jib: 34, counter: 11 };
function buildCrane() {
  const mast = newMesh();
  const top = newMesh();
  const RED = '#d8402c';
  const s = 1.8;
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(mast, (cx * s) / 2, CRANE.mast / 2, (cz * s) / 2, 0.2, CRANE.mast, 0.2, 0, RED);
  // lattice rings, with a diagonal-ish cross bar on each face (offset boxes read as bracing from a distance)
  for (let y = 1; y < CRANE.mast; y += 1.8) {
    box(mast, 0, y, s / 2, s, 0.1, 0.1, 0, RED);
    box(mast, 0, y, -s / 2, s, 0.1, 0.1, 0, RED);
    box(mast, s / 2, y, 0, 0.1, 0.1, s, 0, RED);
    box(mast, -s / 2, y, 0, 0.1, 0.1, s, 0, RED);
    box(mast, 0, y + 0.9, s / 2, 0.1, 0.9, 0.1, 0, RED);
    box(mast, s / 2, y + 0.9, 0, 0.1, 0.9, 0.1, 0, RED);
  }
  const H0 = CRANE.mast;
  // the turntable and cab
  box(top, 0, H0 + 0.4, 0, 2.6, 0.8, 2.6, 0, '#4a4f5a');
  box(top, 1.5, H0 + 1.5, 1.3, 1.6, 1.8, 1.6, 0, '#eeeeee');
  // the jib along +x: two bottom chords and a top chord, with cross bars
  const J = CRANE.jib;
  for (const z of [-0.6, 0.6]) box(top, J / 2, H0 + 1.0, z, J, 0.18, 0.18, 0, RED);
  box(top, J / 2, H0 + 2.2, 0, J, 0.18, 0.18, 0, RED);
  for (let x = 1; x < J; x += 2) {
    box(top, x, H0 + 1.0, 0, 0.12, 0.12, 1.2, 0, RED);
    box(top, x, H0 + 1.6, 0.3, 0.1, 1.2, 0.1, 0, RED);
    box(top, x, H0 + 1.6, -0.3, 0.1, 1.2, 0.1, 0, RED);
  }
  // the counter-jib along -x with its concrete weights
  const C = CRANE.counter;
  for (const z of [-0.7, 0.7]) box(top, -C / 2, H0 + 1.0, z, C, 0.2, 0.2, 0, RED);
  for (let x = 1; x < C; x += 2) box(top, -x, H0 + 1.0, 0, 0.14, 0.14, 1.4, 0, RED);
  box(top, -C + 1.6, H0 + 0.2, 0, 2.6, 2.2, 2.0, 0, '#9a9ea6');
  // the A-frame over the mast, and the hook block hanging from a trolley out on the jib
  box(top, 0, H0 + 4.5, 0, 0.3, 7, 0.3, 0, RED);
  box(top, 22, H0 + 0.7, 0, 1, 0.4, 1, 0, '#2a2e36');
  box(top, 22, H0 - 7, 0, 0.05, 15, 0.05, 0, '#2a2e36');
  box(top, 22, H0 - 14.8, 0, 0.6, 0.9, 0.5, 0, '#f2b81c');
  return { mast: toGeometry(mast), top: toGeometry(top) };
}

export default function ConstructionSite() {
  const parts = useMemo(() => {
    const h = buildHoarding();
    const c = buildCrane();
    return { ...h, frame: buildFrame(), mast: c.mast, top: c.top };
  }, []);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      mural: new THREE.MeshStandardMaterial({ map: muralTexture(), roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
      ground: new THREE.MeshLambertMaterial({ color: '#6e6a62' }),
      light: new THREE.MeshBasicMaterial({ color: '#ff3b3b', toneMapped: false }),
    }),
    [],
  );
  const top = useRef<THREE.Group>(null);
  // the crane turns slowly to and fro; its warning light blinks
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (top.current) top.current.rotation.y = 2.4 + Math.sin(t * 0.05) * 1.1;
    mats.light.color.set('#ff3b3b').multiplyScalar(Math.sin(t * 1.6) > 0.2 ? 2.4 : 0.1);
  });
  useEffect(
    () => () => {
      for (const g of Object.values(parts)) g.dispose();
      mats.mural.map?.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
    [parts, mats],
  );
  return (
    <>
      <mesh name="Construction site ground" geometry={parts.ground} material={mats.ground} />
      <mesh name="Construction hoarding" geometry={parts.body} material={mats.body} />
      <mesh name="Construction hoarding mural" geometry={parts.mural} material={mats.mural} />
      <mesh name="Tactile paving" geometry={parts.strip} material={mats.body} />
      <mesh name="Steel frame (under construction)" geometry={parts.frame} material={mats.body} />
      <group position={[CRANE.x, BASE, CRANE.z]}>
        <mesh name="Tower crane mast" geometry={parts.mast} material={mats.body} />
        <group ref={top}>
          <mesh name="Tower crane jib" geometry={parts.top} material={mats.body} />
          <mesh material={mats.light} position={[0, CRANE.mast + 8.2, 0]}>
            <boxGeometry args={[0.4, 0.4, 0.4]} />
          </mesh>
        </group>
      </group>
    </>
  );
}
