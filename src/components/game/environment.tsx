'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { BloomEffect, DepthOfFieldEffect, VignetteEffect } from 'postprocessing';
import { getSettings, useSettings } from './settings';
import { game } from './state';
import { env, onEnv, stepEnv, sunDirection } from './env';

/* Sky dome, sun and moon on one turning arc, stars, rain, lights and the glow pass, all driven by env. */

const SKY_R = 480;

/*
 * The sky: a gradient from the horizon up, a soft glow band along the horizon and round the sun, sun rays
 * when the sun is low, and a layer of blocky, pixel-art clouds drifting overhead. The clouds take their
 * colour from the time of day (white by day, pink at sunset, gold at sunrise, deep blue at night) and
 * thicken with the weather. Now and then a shooting star at night.
 */
function Dome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color() },
          horizon: { value: new THREE.Color() },
          cloudCol: { value: new THREE.Color() },
          glowCol: { value: new THREE.Color() },
          sunDir: { value: new THREE.Vector3() },
          sunUp: { value: 0 },
          cover: { value: 0.4 },
          night: { value: 0 },
          time: { value: 0 },
        },
        vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform vec3 top; uniform vec3 horizon; uniform vec3 cloudCol; uniform vec3 glowCol; uniform vec3 sunDir;
          uniform float sunUp; uniform float cover; uniform float night; uniform float time;
          varying vec3 vPos;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p){
            vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
          }
          float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
          void main(){
            vec3 d = normalize(vPos);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 c = mix(horizon, top, pow(h, 0.5));
            // glow hugging the horizon, stronger toward the sun
            float toward = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
            float band = exp(-h * 9.0) * (0.35 + 0.65 * pow(toward, 3.0) * (1.0 - night * 0.6));
            c = mix(c, glowCol, band * 0.75);
            // the sun's halo, and rays fanning out from it when it is low (sunrise / sunset)
            float s = max(dot(d, sunDir), 0.0);
            c += glowCol * (pow(s, 12.0) * 0.6 + pow(s, 120.0) * 1.2) * sunUp;
            float low = sunUp * smoothstep(0.45, 0.0, sunDir.y);
            vec3 side = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0)));
            vec3 upv = cross(side, sunDir);
            float ang = atan(dot(d, upv), dot(d, side));
            float rays = step(0.55, fract(ang * 2.1)) * smoothstep(0.75, 0.98, s);
            c += glowCol * rays * low * 0.22;
            // pixel clouds: project onto a ceiling, snap to blocks, and threshold fbm
            if (d.y > 0.02) {
              vec2 uv = d.xz / (d.y + 0.12) * 1.4;
              uv += vec2(time * 0.012, time * 0.004);
              vec2 px = floor(uv * 26.0) / 26.0;
              float n = fbm(px * 1.6);
              float edge = 0.62 - cover * 0.32;
              float m = smoothstep(edge, edge + 0.025, n);
              // lighter on top and toward the sun, darker underneath: chunky pixel shading
              float shade = floor(clamp((n - edge) * 4.0, 0.0, 1.0) * 3.0) / 3.0;
              vec3 cc = mix(cloudCol * 0.72, cloudCol * 1.08, shade) + glowCol * pow(s, 4.0) * 0.25 * sunUp;
              float fade = smoothstep(0.02, 0.16, d.y);
              c = mix(c, cc, m * fade * 0.95);
            }
            // a shooting star every so often at night
            float slot = floor(time / 9.0);
            float tt = fract(time / 9.0);
            if (night > 0.5 && hash(vec2(slot, 3.0)) > 0.45 && tt < 0.12) {
              vec3 a0 = normalize(vec3(hash(vec2(slot, 1.0)) - 0.5, 0.55 + hash(vec2(slot, 2.0)) * 0.3, hash(vec2(slot, 5.0)) - 0.5));
              vec3 dir = normalize(cross(a0, vec3(0.3, 1.0, 0.2)));
              vec3 head = normalize(a0 + dir * tt * 2.5);
              vec3 tail = normalize(a0 + dir * max(tt * 2.5 - 0.12, 0.0));
              vec3 ab = head - tail;
              float k = clamp(dot(d - tail, ab) / dot(ab, ab), 0.0, 1.0);
              float dist = length(d - (tail + ab * k));
              c += vec3(0.75, 0.95, 1.0) * smoothstep(0.004, 0.0, dist) * k * (1.0 - tt / 0.12) * 2.0;
            }
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    []
  );
  useEffect(
    () =>
      onEnv(() => {
        const u = material.uniforms;
        u.top.value.copy(env.col.skyTop);
        u.horizon.value.copy(env.col.horizon);
        u.cloudCol.value.copy(env.col.cloud);
        u.glowCol.value.copy(env.col.sunGlow);
        u.sunDir.value.copy(sunDirection(env.hour));
        u.sunUp.value = smooth01((env.sunHeight + 0.12) / 0.3) * (1 - env.cloud * 0.75);
        u.cover.value = 0.35 + env.cloud * 0.65;
        u.night.value = 1 - env.day;
      }),
    [material]
  );
  useFrame(({ clock }) => {
    material.uniforms.time.value = clock.elapsedTime;
  });
  return (
    <mesh material={material} renderOrder={-2}>
      <sphereGeometry args={[SKY_R, 48, 24]} />
    </mesh>
  );
}

const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** a soft round glow, for the sun's and the moon's halos */
function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** the moon: a pale disc with a few darker seas, and a blue halo */
function moonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f1e6';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,170,190,0.45)';
  for (const [x, y, r] of [[44, 48, 14], [78, 40, 9], [70, 78, 17], [40, 86, 8], [92, 66, 7]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

function SunMoon() {
  const sun = useRef<THREE.Group>(null);
  const moon = useRef<THREE.Group>(null);
  const halo = useMemo(haloTexture, []);
  const sunMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4cf').multiplyScalar(3), toneMapped: false, fog: false, transparent: true }), []);
  const sunHalo = useMemo(() => new THREE.SpriteMaterial({ map: halo, color: new THREE.Color('#ffd27a').multiplyScalar(1.6), toneMapped: false, fog: false, transparent: true, depthWrite: false }), [halo]);
  const moonMat = useMemo(() => new THREE.SpriteMaterial({ map: moonTexture(), color: new THREE.Color('#ffffff').multiplyScalar(1.9), toneMapped: false, fog: false, transparent: true }), []);
  const moonHalo = useMemo(() => new THREE.SpriteMaterial({ map: halo, color: new THREE.Color('#7fd8ff').multiplyScalar(1.1), toneMapped: false, fog: false, transparent: true, depthWrite: false }), [halo]);
  useEffect(
    () =>
      onEnv(() => {
        const d = sunDirection(env.hour);
        sun.current?.position.copy(d).multiplyScalar(SKY_R * 0.8);
        // the moon rides opposite the sun, a little to the south so it isn't straight overhead at midnight
        moon.current?.position.copy(d).negate().setZ(0.45).normalize().multiplyScalar(SKY_R * 0.8);
        const sunVis = smooth01((env.sunHeight + 0.08) / 0.12) * (1 - env.cloud * 0.85);
        const moonVis = smooth01((-env.sunHeight + 0.05) / 0.2) * (1 - env.cloud * 0.6);
        sunMat.opacity = sunVis;
        sunHalo.opacity = sunVis * 0.9;
        sunHalo.color.set(env.col.sunGlow).multiplyScalar(1.6);
        moonMat.opacity = moonVis;
        moonHalo.opacity = moonVis * 0.55;
        if (sun.current) sun.current.visible = sunVis > 0.01;
        if (moon.current) moon.current.visible = moonVis > 0.01;
      }),
    [sunMat, sunHalo, moonMat, moonHalo]
  );
  return (
    <>
      <group ref={sun}>
        <mesh material={sunMat} renderOrder={-1}>
          <sphereGeometry args={[11, 24, 16]} />
        </mesh>
        <sprite material={sunHalo} scale={[90, 90, 1]} renderOrder={-1} />
      </group>
      <group ref={moon}>
        <sprite material={moonHalo} scale={[70, 70, 1]} renderOrder={-1} />
        <sprite material={moonMat} scale={[16, 16, 1]} renderOrder={-1} />
      </group>
    </>
  );
}

/** colourful, twinkling pixel stars (some drawn as little plus-shaped sparkles), fading out as the sky brightens or clouds over */
const STAR_COLOURS = ['#ffffff', '#ffffff', '#9ff3ff', '#5ef6ff', '#ff9ad8', '#fff07a', '#b8a8ff'];
function NightStars() {
  const { geometry, material } = useMemo(() => {
    const n = 1500;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const info = new Float32Array(n * 2); // size, twinkle phase
    const c = new THREE.Color();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      // spread over the sky, thinning toward the horizon
      const y = 0.06 + Math.pow(rnd(), 0.8) * 0.94;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 430, y * 430, Math.sin(a) * r * 430], i * 3);
      c.set(STAR_COLOURS[Math.floor(rnd() * STAR_COLOURS.length)]);
      const bright = rnd() < 0.06;
      col.set([c.r, c.g, c.b], i * 3);
      info.set([bright ? 9 + rnd() * 4 : 1.6 + rnd() * 2.2, rnd() * 6.28], i * 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geometry.setAttribute('info', new THREE.BufferAttribute(info, 2));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
      uniforms: { time: { value: 0 }, opacity: { value: 1 }, dpr: { value: 1 } },
      vertexShader: `
        attribute vec3 color; attribute vec2 info;
        uniform float time; uniform float dpr;
        varying vec3 vCol; varying float vTw; varying float vBig;
        void main(){
          vCol = color;
          vBig = step(6.0, info.x);
          vTw = 0.55 + 0.45 * sin(time * (1.2 + fract(info.y) * 2.5) + info.y * 7.0);
          gl_PointSize = info.x * dpr * (vBig > 0.5 ? (0.8 + 0.25 * vTw) : 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float opacity;
        varying vec3 vCol; varying float vTw; varying float vBig;
        void main(){
          vec2 p = abs(gl_PointCoord - 0.5);
          float a;
          if (vBig > 0.5) {
            // a pixel plus: thin arms and a bright centre
            float arm = step(min(p.x, p.y), 0.07);
            float core = step(max(p.x, p.y), 0.14);
            a = max(arm * (1.0 - max(p.x, p.y) * 1.6), core);
          } else {
            a = step(max(p.x, p.y), 0.5); // square pixel
          }
          if (a <= 0.0) discard;
          gl_FragColor = vec4(vCol * (vBig > 0.5 ? 2.2 : 1.3) * vTw * a * opacity, 1.0);
        }`,
    });
    return { geometry, material };
  }, []);
  const ref = useRef<THREE.Points>(null);
  useFrame(({ clock, gl }) => {
    const p = ref.current;
    if (!p) return;
    const o = smooth01((-env.sunHeight + 0.02) / 0.25) * (1 - env.cloud * 0.8);
    p.visible = o > 0.02;
    material.uniforms.opacity.value = o;
    material.uniforms.time.value = clock.elapsedTime;
    material.uniforms.dpr.value = gl.getPixelRatio();
  });
  return <points ref={ref} geometry={geometry} material={material} renderOrder={-1} frustumCulled={false} />;
}

/** streaks of rain in a box that follows the player; how many fall follows the weather */
function Rain({ count }: { count: number }) {
  const ref = useRef<THREE.LineSegments>(null);
  const BOX = 36;
  const TOP = 26;
  const { geometry, speeds } = useMemo(() => {
    const pos = new Float32Array(count * 6);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * BOX * 2;
      const y = Math.random() * TOP;
      const z = (Math.random() - 0.5) * BOX * 2;
      pos.set([x, y, z, x + 0.04, y - 0.55, z + 0.02], i * 6);
      speeds[i] = 22 + Math.random() * 10;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { geometry: g, speeds };
  }, [count]);
  const material = useMemo(() => {
    const m = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
    // no rain inside the buildings you can walk into: drops below a roof, within its footprint, aren't drawn
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRainW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRainW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRainW;')
        .replace(
          'void main() {',
          `void main() {
          // map-v2: no roofs yet. The new map's interiors go here: discard rain drawn under a roof
          `
        );
    };
    m.customProgramCacheKey = () => 'rain-indoors';
    return m;
  }, []);
  useEffect(
    () =>
      onEnv(() => {
        material.color.copy(env.col.rain);
        material.opacity = env.rain * (0.32 + env.day * 0.08);
      }),
    [material]
  );

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const l = ref.current;
    if (!l) return;
    l.visible = env.rain > 0.02;
    if (!l.visible) return;
    l.position.set(game.player.x, 0, game.player.z);
    // draw only a share of the drops as the rain eases off
    geometry.setDrawRange(0, Math.floor(count * env.rain) * 2);
    const a = geometry.attributes.position as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const o = i * 6;
      const dy = speeds[i] * dt;
      arr[o + 1] -= dy;
      arr[o + 4] -= dy;
      if (arr[o + 4] < 0) {
        const y = TOP - Math.random() * 3;
        arr[o + 1] = y;
        arr[o + 4] = y - 0.55;
      }
    }
    a.needsUpdate = true;
  });

  return <lineSegments ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

/**
 * Exponential fog thick enough to be all fog colour at the look's `fogFar`: far towers melt into the night instead of
 * stopping at a line, and whatever is out past it never pops in.
 */
const fogDensity = (far: number) => 1.6 / far;

/** advances env each frame and applies it to the scene-wide things: background, fog, lights (one moon or sun, one sky fill) */
function EnvDriver() {
  const { scene } = useThree();
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    scene.fog = new THREE.FogExp2(env.col.fog.getHex(), fogDensity(env.num.fogFar));
    scene.background = env.col.fog.clone();
    return onEnv(() => {
      const fog = scene.fog as THREE.FogExp2;
      fog.color.copy(env.col.fog);
      fog.density = fogDensity(env.num.fogFar);
      (scene.background as THREE.Color).copy(env.col.fog);
      if (hemi.current) {
        hemi.current.color.copy(env.col.hemiSky);
        hemi.current.groundColor.copy(env.col.hemiGround);
        hemi.current.intensity = env.num.hemi;
      }
      if (sun.current) {
        sun.current.color.copy(env.col.sun);
        sun.current.intensity = env.num.sunIntensity;
        const d = sunDirection(env.hour);
        // by night the "sun" light is the moon, from the other side; never from below the street
        const from = env.sunHeight > 0 ? d : d.clone().negate().setZ(0.45);
        from.y = Math.max(from.y, 0.25);
        sun.current.position.copy(from.normalize()).multiplyScalar(50);
      }
    });
  }, [scene]);
  useFrame((_, dt) => {
    stepEnv(Math.min(dt, 0.1));
  });
  return (
    <>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sun} />
    </>
  );
}

export function SkyAndLights({ low }: { low: boolean }) {
  return (
    <>
      <EnvDriver />
      <Dome />
      <SunMoon />
      <NightStars />
      <Rain count={low ? 900 : 2200} />
    </>
  );
}

/**
 * Glow, on desktop only (phones fake it with halos, maps/kit/street-props.tsx): the scene is drawn in HDR and only
 * what is brighter than white (neon, lit windows, lamps) blooms, at a reduced resolution, with a soft, moderate halo.
 */
export function Effects() {
  const bloom = useRef<BloomEffect>(null);
  const vignette = useRef<VignetteEffect>(null);
  const dof = useRef<DepthOfFieldEffect>(null);
  // depth of field: sharp from the camera out past the player (or ~25 m ahead in first person), softening with
  // distance, so the far streets and the world past the map edge melt into a blur
  // (pause menu > Graphics: it can be turned off, held at a set distance, and made stronger or softer)
  const { dof: dofOn } = useSettings();
  useFrame(({ camera }) => {
    const d = dof.current;
    if (!d) return;
    const s = getSettings();
    const toPlayer = Math.hypot(camera.position.x - game.player.x, camera.position.z - game.player.z);
    d.cocMaterial.focusDistance = s.focus > 0 ? s.focus : Math.max(25, toPlayer + 18);
    d.cocMaterial.focusRange = 70;
    d.bokehScale = s.aperture;
  });
  useEffect(
    () =>
      onEnv(() => {
        if (bloom.current) {
          bloom.current.intensity = env.num.bloom * 1.5;
          // at night only the bright windows and signs pass (~0.85); by day keep the sky and lit walls out of it
          bloom.current.luminanceMaterial.threshold = 1 - 0.15 * Math.min(1, env.num.litWindows / 0.55);
        }
        if (vignette.current) vignette.current.darkness = env.num.vignette;
      }),
    []
  );
  return (
    <EffectComposer multisampling={4}>
      {dofOn ? <DepthOfField ref={dof} focusDistance={30} focusRange={70} bokehScale={1} resolutionScale={0.5} /> : <></>}
      <Bloom ref={bloom} mipmapBlur luminanceThreshold={0.85} luminanceSmoothing={0.25} intensity={0.8} radius={0.78} levels={7} resolutionScale={0.5} />
      <Vignette ref={vignette} offset={0.3} darkness={0.5} />
    </EffectComposer>
  );
}
