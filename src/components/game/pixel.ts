/*
 * Pixel-art surfaces: chunky, low-res texture noise painted onto materials in world space, so every surface in
 * the town reads like a 16/32-px texture blown up with nearest-neighbour filtering: grainy speckle, bigger
 * blotches and stains, and per-material patterns (brick courses, wood grain, paving joints). Done in the shader,
 * so there are no image files, no seams between neighbouring pieces and nothing to line up per object.
 */
import * as THREE from 'three';
import { INTERIORS } from './city-data';
import { glslLocal } from './layout';

/*
 * There are no shadow maps, so the sun/moon (a directional light) would shine straight through the walls of
 * the library and the hobby store and light their floors. Surfaces that face into one of these interiors
 * get no sun/moon; their own lamps (point lights) and the sky's soft ambient still light them.
 */
const SUN_MASK_GLSL = `
  float pxSunMask(vec3 p, vec3 n){
    vec3 q = p + n * 0.2;
    vec2 l;
    ${INTERIORS.map((b) => `l = ${glslLocal(b.f, 'q')}; if (l.x > ${b.x0.toFixed(2)} && l.x < ${b.x1.toFixed(2)} && l.y > ${b.z0.toFixed(2)} && l.y < ${b.z1.toFixed(2)} && q.y < ${b.h.toFixed(2)}) return 0.0;`).join('\n    ')}
    return 1.0;
  }
`;
const LIGHTS_MASKED = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= pxSunMask( vPxPos, normalize( vPxN ) );'
);

/**
 * The art direction is smooth, stylised low-poly (clean colours, bevelled shapes), not blown-up pixels, so
 * the texel grain is off. The shader still runs for its other job: keeping the sun and moon out of the
 * buildings. Set to 1 to bring the pixel-art grain back.
 */
const GRAIN = 0;

export type PixelKind = 'stone' | 'asphalt' | 'brick' | 'wood' | 'metal' | 'fabric' | 'tile';

/** shared GLSL: hashes and the patterns, each returning a brightness/tint multiplier for one texel */
export const PIXEL_GLSL = /* glsl */ `
#ifndef PX_GLSL
#define PX_GLSL
  float pxh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // speckle per texel, blotches over a few texels, and a slight colour wobble: the base of every pattern
  vec3 pxBase(vec2 t, float amt){
    float n = pxh(t);
    float b = pxh(floor(t / 4.0) + 17.3);
    float c = pxh(floor(t / 11.0) + 5.1);
    float v = 1.0 + (n - 0.5) * 0.26 * amt + (b - 0.5) * 0.18 * amt + (c - 0.5) * 0.14 * amt;
    if (n > 0.955) v += 0.12 * amt;
    if (n < 0.04) v -= 0.16 * amt;
    vec3 tint = vec3(1.0 + (pxh(t + 3.7) - 0.5) * 0.07 * amt, 1.0, 1.0 + (pxh(t + 9.1) - 0.5) * 0.07 * amt);
    return v * tint;
  }
  vec3 pxPattern(vec2 uv, float texel, float kind, float amt){
    vec2 t = floor(uv / texel);
    vec3 c = pxBase(t, amt);
    if (kind < 0.5) {
      // stone / concrete: base plus rare cracks of dark texels
      if (pxh(floor(t / vec2(1.0, 6.0)) + 41.0) > 0.985) c *= 1.0 - 0.25 * amt;
    } else if (kind < 1.5) {
      // asphalt: finer grit, a few pale stones
      float g = pxh(t * 1.31 + 2.0);
      c *= 1.0 + (g > 0.93 ? 0.2 : g < 0.08 ? -0.12 : 0.0) * amt;
    } else if (kind < 2.5) {
      // brick: courses 2 texels high, bricks 4 long, offset every other row, a pale mortar texel line
      float row = floor(t.y / 2.0);
      float bx = floor((t.x + mod(row, 2.0) * 2.0) / 4.0);
      float bv = pxh(vec2(bx, row) + 7.0);
      c *= 0.88 + bv * 0.24;
      if (mod(t.y, 2.0) < 0.5 || mod(t.x + mod(row, 2.0) * 2.0, 4.0) < 0.5) c *= 1.0 + 0.22 * amt;
    } else if (kind < 3.5) {
      // wood: grain runs along u; streaks per row, plank seams every 5 rows
      float streak = pxh(vec2(floor(t.x / 6.0), t.y) + 11.0);
      c = vec3(1.0 + (streak - 0.5) * 0.32 * amt) * (1.0 + (pxh(t) - 0.5) * 0.08 * amt);
      if (mod(t.y, 5.0) < 1.0) c *= 1.0 - 0.28 * amt;
      if (pxh(vec2(floor(t.x / 9.0), floor(t.y / 5.0))) > 0.93 && pxh(t) > 0.6) c *= 1.0 - 0.3 * amt; // knot
    } else if (kind < 4.5) {
      // metal: brushed streaks down v, a few rust/dirt texels
      c = vec3(1.0 + (pxh(vec2(t.x, floor(t.y / 8.0))) - 0.5) * 0.18 * amt);
      if (pxh(t + 5.5) > 0.97) c *= vec3(1.0 + 0.2 * amt, 1.0, 1.0 - 0.15 * amt);
    } else if (kind < 5.5) {
      // fabric: a woven checker of light/dark texels
      c *= 1.0 + (mod(t.x + t.y, 2.0) - 0.5) * 0.12 * amt;
    } else {
      // paving tiles: 6-texel squares with dark joints, each tile a little different
      vec2 tile = floor(t / 6.0);
      c *= 0.92 + pxh(tile + 3.0) * 0.16;
      if (mod(t.x, 6.0) < 1.0 || mod(t.y, 6.0) < 1.0) c *= 1.0 - 0.3 * amt;
    }
    return c;
  }
  // pick the face's plane from its normal, so the pattern wraps round boxes without stretching
  vec3 pxSurface(vec3 p, vec3 n, float texel, float kind, float amt){
    vec3 a = abs(n);
    vec2 uv = a.y > 0.6 ? p.xz : a.x > a.z ? vec2(p.z, p.y) : p.xy;
    return pxPattern(uv, texel, kind, amt);
  }
#endif
`;

const KINDS: Record<PixelKind, number> = { stone: 0, asphalt: 1, brick: 2, wood: 3, metal: 4, fabric: 5, tile: 6 };

/** inject the pixel surface into a lit material (keeps any onBeforeCompile it already had) */
export function pixelate(m: THREE.Material, kind: PixelKind, texel = 0.125, amount = 1) {
  const mat = m as THREE.MeshStandardMaterial;
  if (mat.userData.pixelDone) return;
  mat.userData.pixelDone = true;
  if (mat.map && GRAIN > 0) {
    mat.map.magFilter = THREE.NearestFilter;
    mat.map.needsUpdate = true;
  }
  const prev = mat.onBeforeCompile?.bind(mat);
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    if (shader.vertexShader.includes('vPxPos') || shader.fragmentShader.includes('PX_GLSL') || !shader.vertexShader.includes('#include <worldpos_vertex>') || !shader.fragmentShader.includes('#include <color_fragment>')) return;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPxPos; varying vec3 vPxN;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        {
          vec4 pxw = vec4(transformed, 1.0);
          mat3 pxm = mat3(modelMatrix);
          #ifdef USE_INSTANCING
            pxw = instanceMatrix * pxw;
            pxm = mat3(modelMatrix * instanceMatrix);
          #endif
          vPxPos = (modelMatrix * pxw).xyz;
          vPxN = normalize(pxm * objectNormal);
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPxPos; varying vec3 vPxN;\n${PIXEL_GLSL}\n${SUN_MASK_GLSL}`)
      .replace('#include <lights_fragment_begin>', LIGHTS_MASKED)
      .replace(
        '#include <color_fragment>',
        GRAIN > 0
          ? `#include <color_fragment>
        diffuseColor.rgb *= pxSurface(vPxPos, vPxN, ${texel.toFixed(4)}, ${KINDS[kind].toFixed(1)}, ${(amount * GRAIN).toFixed(3)});`
          : '#include <color_fragment>'
      );
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|px2-${kind}-${texel}-${amount}-${GRAIN}`;
  mat.needsUpdate = true;
}

/**
 * Guess a surface for a material from its colour when it hasn't been told one (material.userData.pixel):
 * warm browns are wood, everything else concrete/stone. Unlit (glowing) materials are left alone.
 */
export function pixelateAuto(m: THREE.Material) {
  if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.pixelDone || m.userData.pixel === 'none') return;
  const ud = m.userData as { pixel?: PixelKind; pixelTexel?: number; pixelAmount?: number };
  if (ud.pixel) return pixelate(m, ud.pixel, ud.pixelTexel ?? 0.125, ud.pixelAmount ?? 1);
  const hsl = { h: 0, s: 0, l: 0 };
  m.color.getHSL(hsl);
  const wood = hsl.h > 0.02 && hsl.h < 0.13 && hsl.s > 0.25 && hsl.l < 0.62 && hsl.l > 0.08;
  pixelate(m, wood ? 'wood' : m.metalness > 0.45 ? 'metal' : 'stone', wood ? 0.07 : 0.1, m.map ? 0.55 : 0.9);
}
