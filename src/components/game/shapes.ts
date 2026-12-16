/*
 * Shared, cached geometries with a few more polygons than a plain box: rounded boxes, smooth cylinders,
 * discs facing +z. Built once per size, so instanced lists (Boxes) can use them at scale 1.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cache = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) {
    g = make();
    cache.set(key, g);
  }
  return g;
};

/** a box with rounded edges and corners, centred, w × h × d, edge radius r */
export const rbox = (w: number, h: number, d: number, r = 0.05, seg = 2) =>
  once(`rb${w},${h},${d},${r},${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));

/** an upright cylinder, centred, radius top/bottom, height h */
export const cyl = (rt: number, rb: number, h: number, seg = 16) => once(`cy${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));

/** a round disc lying in the xy-plane, facing +z, depth d (a lens, a button) */
export const disc = (r: number, d: number, seg = 18) =>
  once(`di${r},${d},${seg}`, () => {
    const g = new THREE.CylinderGeometry(r, r, d, seg);
    g.rotateX(Math.PI / 2);
    return g;
  });

/** a half tube hood over a disc facing +z (a traffic-light visor): open at the bottom */
export const hood = (r: number, d: number, seg = 12) =>
  once(`ho${r},${d},${seg}`, () => {
    const g = new THREE.CylinderGeometry(r, r, d, seg, 1, true, -Math.PI / 2, Math.PI);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, d / 2);
    return g;
  });

/** a capsule-ended lamp head: a flattened rounded box (length along +z) */
export const lampHead = () => once('lamphead', () => new RoundedBoxGeometry(0.42, 0.14, 0.95, 3, 0.06));

/** an arm that rises then curves out over the road: a tube along +z from the pole top, out `reach` m */
export const lampArm = (reach: number, rise = 0.6) =>
  once(`arm${reach},${rise}`, () => {
    const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, -rise, 0), new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, 0.25, reach * 0.4), new THREE.Vector3(0, 0.15, reach));
    return new THREE.TubeGeometry(curve, 16, 0.055, 8, false);
  });
