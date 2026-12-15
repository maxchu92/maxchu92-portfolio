import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { env, onEnv } from './env';

/**
 * An unlit material that glows: its colour is the base colour times the current glow level (brighter at
 * night), so it follows the day/night blend. Above 1 it is picked up by the bloom pass.
 */
export function useGlowMaterial(hex: string, k = 1, opts: THREE.MeshBasicMaterialParameters = NO_OPTS) {
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false, ...opts }), [opts]);
  useEffect(() => {
    const base = new THREE.Color(hex);
    return onEnv(() => material.color.copy(base).multiplyScalar(env.num.glow * k));
  }, [material, hex, k]);
  return material;
}

/** same, for a material made elsewhere (e.g. one per sign texture) */
export function bindGlow(material: THREE.MeshBasicMaterial, hex: string, k = 1) {
  const base = new THREE.Color(hex);
  return onEnv(() => material.color.copy(base).multiplyScalar(env.num.glow * k));
}

export const NO_OPTS: THREE.MeshBasicMaterialParameters = {};
