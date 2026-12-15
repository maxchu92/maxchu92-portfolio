'use client';

/*
 * Gives every lit surface in the town the pixel-art look: walks the scene and pixelates each standard material
 * it hasn't seen yet (see pixel.ts). Runs a few times early on, then now and then, to catch things that load
 * later (stand images, the library, the avatar).
 */
import { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { pixelateAuto } from './pixel';

export default function PixelTown() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pass = () =>
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.pixel === 'none') return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m && pixelateAuto(m));
      });
    const timers = [0, 400, 1500, 4000].map((ms) => window.setTimeout(pass, ms));
    const id = window.setInterval(pass, 6000);
    return () => {
      timers.forEach(clearTimeout);
      window.clearInterval(id);
    };
  }, [scene]);
  return null;
}
