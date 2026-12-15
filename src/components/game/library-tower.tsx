'use client';

/*
 * The library's tower: a tall dark-glass block rising over the two-storey reading room, with giant vertical
 * LED screens on the faces that look onto the junction, glowing corner lines and a slanted crown.
 * Drawn in the library's own coordinates (LIBRARY_BASE); library.tsx moves the whole thing into place.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import copy from '@/data/game-page.json';
import { env, onEnv } from './env';
import { useGlowMaterial } from './glow';
import { LIBRARY_BASE as L } from './layout';

const TOP = 66;
const IN = 0.6; // the tower is set in a little from the reading room's walls
const X0 = L.x0 + IN;
const X1 = L.x1 - IN;
const Z0 = L.z0 + IN;
const Z1 = L.z1 - IN;
const CX = (X0 + X1) / 2;
const CZ = (Z0 + Z1) / 2;
const H = TOP - L.h;

/** dark curtain-wall glass: mullions and floor lines on near-black blue */
function glassTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0e1320';
  g.fillRect(0, 0, 128, 128);
  const grad = g.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, 'rgba(120,150,200,0.10)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#2a3244';
  g.fillRect(0, 0, 128, 4); // floor line
  g.fillRect(0, 0, 3, 128); // mullion
  g.fillRect(64, 0, 2, 128);
  // a few lit offices
  g.fillStyle = 'rgba(255,224,170,0.5)';
  g.fillRect(8, 20, 50, 30);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** a vertical LED screen: the name stacked down a slow colour wash */
function screenTexture(font: string, hue: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1280;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 1280);
  grad.addColorStop(0, `hsl(${hue} 90% 22%)`);
  grad.addColorStop(0.5, `hsl(${hue + 40} 85% 12%)`);
  grad.addColorStop(1, `hsl(${hue + 80} 90% 20%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 1280);
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < 1280; y += 8) g.fillRect(0, y, 256, 2);
  for (let x = 0; x < 256; x += 8) g.fillRect(x, 0, 2, 1280);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 150px ${font}`;
  const word = copy.library.tower;
  [...word].forEach((ch, i) => g.fillText(ch, 128, 150 + i * ((1280 - 300) / Math.max(1, word.length - 1))));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function Screen({ font, hue, position, rot, w, h }: { font: string; hue: number; position: [number, number, number]; rot: number; w: number; h: number }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: screenTexture(font, hue), toneMapped: false }), [font, hue]);
  useEffect(() => onEnv(() => mat.color.setScalar(0.55 + env.num.glow * 0.55)), [mat]);
  return (
    <mesh position={position} rotation-y={rot} material={mat}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

export default function LibraryTower({ font }: { font: string }) {
  const glass = useMemo(() => {
    const t = glassTexture();
    t.repeat.set((X1 - X0) / 3.2, H / 3.6);
    const m = new THREE.MeshStandardMaterial({ map: t, metalness: 0.55, roughness: 0.18, color: '#ffffff' });
    m.userData.pixel = 'none';
    return m;
  }, []);
  const edge = useGlowMaterial('#5ef6ff', 0.8);
  const crown = useGlowMaterial('#ff3fd1', 0.7);
  return (
    <group>
      <mesh position={[CX, L.h + H / 2 + 0.3, CZ]} material={glass}>
        <boxGeometry args={[X1 - X0, H, Z1 - Z0]} />
      </mesh>
      {/* a slanted crown, higher on the junction side */}
      <mesh position={[CX, TOP + 2.4, CZ]} rotation-x={0.12} material={glass}>
        <boxGeometry args={[X1 - X0 - 0.4, 4.6, Z1 - Z0 - 0.4]} />
      </mesh>
      {/* glowing lines up the corners and round the crown */}
      {[
        [X0, Z0],
        [X0, Z1],
        [X1, Z0],
        [X1, Z1],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, L.h + H / 2 + 0.3, z]} material={edge}>
          <boxGeometry args={[0.12, H, 0.12]} />
        </mesh>
      ))}
      <mesh position={[CX, TOP + 0.35, Z0 - 0.02]} material={crown}>
        <boxGeometry args={[X1 - X0, 0.14, 0.1]} />
      </mesh>
      <mesh position={[CX, TOP + 0.35, Z1 + 0.02]} material={crown}>
        <boxGeometry args={[X1 - X0, 0.14, 0.1]} />
      </mesh>
      {/* giant LED screens on the two faces that look onto the junction (west and south) */}
      <Screen font={font} hue={200} position={[X0 - 0.06, L.h + 6 + 18, CZ]} rot={-Math.PI / 2} w={7.5} h={36} />
      <Screen font={font} hue={300} position={[CX, L.h + 6 + 18, Z1 + 0.06]} rot={0} w={7.5} h={36} />
    </group>
  );
}
