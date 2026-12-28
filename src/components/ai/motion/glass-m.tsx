'use client';

import { useEffect, useRef } from 'react';
import { clamp, onFrame, reducedMotion } from './ticker';
import { heroTimeline, INTRO_END, lean, M_BOX, M_FOCAL, markSize } from './hero-timeline';
import { solidM } from './m-geometry';

/*
 * The M once AI has taken over: dark glass with a liquid skin. The reflections (soft white lamps and an orange one that
 * follows the pointer) are worked out per pixel, and streams of data run on layers inside the glass.
 * It only exists to the left of the wave, so the wave seems to turn the sketch into it.
 */

/** the canvas is this much larger than the M's box, so nothing is cut off as the M starts to fly */
const ROOM = 1.9;

const VERT = `
attribute vec3 aP, aN;
uniform float uYaw, uTilt, uScale;
varying vec3 vN, vP, vO, vON;
vec3 turn(vec3 p, float ry, float rx) {
  float c = cos(ry), s = sin(ry);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  c = cos(rx); s = sin(rx);
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
void main() {
  vO = aP; vON = aN;
  vP = turn(aP, uYaw, uTilt);
  vN = turn(aN, uYaw, uTilt);
  float w = ${M_FOCAL}. + vP.z;
  gl_Position = vec4(vP.xy * uScale * ${M_FOCAL}., vP.z / 120. * w, w);
}`;

const FRAG = `
precision highp float;
uniform float uTime, uWave, uBody, uPx;
uniform vec3 uCam, uLamp; uniform float uLampOn;
varying vec3 vN, vP, vO, vON;

float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float flow(vec2 p) { return noise(p) * .65 + noise(p * 2.1 + 7.) * .35; }

const vec3 ORANGE = vec3(.95, .33, .07);

// the room the glass stands in
vec3 room(vec3 r) {
  vec3 c = mix(vec3(.012, .012, .014), vec3(.1, .1, .11), smoothstep(-.5, 1., r.y));
  float w = r.x * 2.2 + r.y * 1.1 + flow(r.xy * 2.2 + uTime * .12) * 1.6;
  c += vec3(1., .95, .88) * smoothstep(.2, .02, abs(r.y - .62 + .12 * sin(r.x * 3. + uTime * .25))) * .85; // long lamp overhead
  c += vec3(.8, .84, .9) * smoothstep(.1, .0, abs(r.x + .78)) * .55;                                       // tall lamp, left
  c += ORANGE * pow(.5 + .5 * sin(w * 2.4 - uTime * .5), 26.) * 1.5;                                       // molten streaks
  float l = max(dot(r, uLamp), 0.);
  c += (ORANGE * pow(l, 26.) * 1.5 + vec3(1., .86, .7) * pow(l, 90.) * 1.6) * (.45 + .55 * uLampOn);        // the pointer's lamp
  return c;
}

// lines of data running along a layer inside
vec3 stream(vec2 q, float seed) {
  float row = floor(q.y / 3.4), y = fract(q.y / 3.4);
  float h = hash(vec2(row, seed));
  float x = q.x / 8. + uTime * (.25 + h * .9) * (h > .5 ? 1. : -1.) + h * 40.;
  float cell = floor(x), fx = fract(x);
  float on = step(.5, hash(vec2(cell, row + seed)));
  float len = .25 + .6 * hash(vec2(cell + 3., row));
  float a = on * smoothstep(0., .06, fx) * smoothstep(len, len - .08, fx) * smoothstep(.24, .34, y) * smoothstep(.7, .6, y);
  float hot = step(.35, hash(vec2(cell + 9., row)));
  return mix(vec3(.75, .72, .66) * .55, ORANGE * 1.25, hot) * a * (.45 + .55 * sin(uTime * 1.5 + h * 30.) * .5 + .3);
}

void main() {
  float edge = uWave - gl_FragCoord.x + (noise(vec2(gl_FragCoord.y / uPx * .05, uTime * 2.)) - .5) * 16. * uPx;
  if (edge < 0.) discard;

  vec3 V = normalize(vec3(0., 0., -${M_FOCAL}.) - vP);
  vec3 N = normalize(vN);
  vec2 s = vO.xy * .035 + vO.z * .02;
  float t = uTime * .16;
  float f0 = flow(s + t);
  N = normalize(N + vec3(flow(s + vec2(.06, 0.) + t) - f0, flow(s + vec2(0., .06) + t) - f0, 0.) * 1.7);
  float nv = max(dot(N, V), 0.);
  float fres = .06 + .94 * pow(1. - nv, 3.);
  vec3 refl = room(reflect(-V, N));

  // look into the glass: follow the bent ray to layers inside
  vec3 dir = refract(normalize(vO - uCam), normalize(vON), .66);
  vec3 deep = vec3(.016, .015, .016);
#ifndef LITE
  deep += stream((vO + dir * 16.).xy, 5.) * .4;
#endif
  deep += stream((vO + dir * 6.).xy, 1.) * .8;
  deep += ORANGE * .1 * smoothstep(60., -50., vO.y);

  vec3 c = deep * (1. - fres) + refl * mix(.5, 1.25, fres);
  c += ORANGE * exp(-edge / (34. * uPx)) * 1.7 + vec3(1., .85, .65) * exp(-edge / (7. * uPx)) * 1.3; // still hot from the wave
  c = c / (1. + max(c - .75, 0.) * .6);
  gl_FragColor = vec4(pow(c, vec3(.86)) * uBody, uBody);
}`;

const UNIFORMS = ['uYaw', 'uTilt', 'uScale', 'uTime', 'uWave', 'uBody', 'uPx', 'uCam', 'uLamp', 'uLampOn'] as const;

function setup(canvas: HTMLCanvasElement, lite: boolean) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, (lite ? '#define LITE\n' : '') + FRAG],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('glass M:', gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const data = solidM();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  ['aP', 'aN'].forEach((name, i) => {
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, i * 12);
  });
  gl.enable(gl.DEPTH_TEST);
  const u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)])) as Record<
    (typeof UNIFORMS)[number],
    WebGLUniformLocation | null
  >;
  return { gl, u, count: data.length / 6 };
}

/** `onFail` runs when the browser can't draw it, so the hero can show the plain M instead */
export default function GlassM({ onFail }: { onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const still = reducedMotion();
    const small = window.innerWidth < 768;
    let ctx = setup(canvas, small);
    if (!ctx) {
      onFail();
      return;
    }
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
    let shown = true;

    const draw = (vw: number, vh: number, t: number, dt: number) => {
      const top = document.getElementById('top');
      if (!ctx || !top) return;
      const { gl, u } = ctx;
      const r = top.getBoundingClientRect();
      const tl = heroTimeline(still ? INTRO_END : clamp(-r.top / Math.max(1, r.height - vh)));
      const body = 1 - clamp((tl.exit - 0.04) / 0.2);
      const show = tl.wave > 0 && body > 0 && r.bottom > 0;
      if (!show) {
        if (shown) gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        lean.yaw = lean.tilt = 0;
        shown = false;
        return;
      }
      shown = true;

      const box = markSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.round(box * ROOM * dpr);
      if (canvas.width !== size) {
        canvas.width = canvas.height = size;
        gl.viewport(0, 0, size, size);
      }

      const ease = 1 - Math.exp(-dt / 160);
      mouse.x += (mouse.tx - mouse.x) * ease;
      mouse.y += (mouse.ty - mouse.y) * ease;
      mouse.on += (mouse.ton - mouse.on) * ease;

      // at rest it sways a little and leans toward the pointer; it straightens up before the flight
      const s = t / 1000;
      const free = still ? 0 : clamp((tl.wave - 0.85) / 0.15) * (1 - clamp(tl.exit / 0.06));
      lean.yaw = free * (Math.sin(s * 0.6) * 5 + mouse.x * 13 * mouse.on);
      lean.tilt = free * (Math.sin(s * 0.47) * 2.5 + mouse.y * 9 * mouse.on);
      const yaw = ((tl.yaw + lean.yaw) * Math.PI) / 180;
      const tilt = ((tl.tilt + lean.tilt) * Math.PI) / 180;

      // the viewer, seen from the M: undo the tilt, then the turn
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(tilt), sx = Math.sin(tilt);
      const camY = -M_FOCAL * sx;
      const camZ = -M_FOCAL * cx;
      gl.uniform3f(u.uCam, -camZ * sy, camY, camZ * cy);

      const lx = mouse.x * mouse.on + Math.sin(s * 0.5) * 0.55 * (1 - mouse.on);
      const ly = -mouse.y * mouse.on + (0.25 + Math.cos(s * 0.4) * 0.25) * (1 - mouse.on);
      const ll = Math.hypot(lx, ly, 0.75);
      gl.uniform3f(u.uLamp, lx / ll, ly / ll, -0.75 / ll);
      gl.uniform1f(u.uLampOn, mouse.on);
      gl.uniform1f(u.uYaw, yaw);
      gl.uniform1f(u.uTilt, tilt);
      gl.uniform1f(u.uScale, (tl.scale * tl.zoom * 2) / (M_BOX * ROOM));
      gl.uniform1f(u.uTime, still ? 4 : s % 2000);
      gl.uniform1f(u.uPx, dpr);
      // the canvas is centred on the screen: the wave's place on it, in its own pixels
      gl.uniform1f(u.uWave, tl.wave >= 1 ? 1e5 : (tl.waveX * vw - vw / 2 + (box * ROOM) / 2) * dpr);
      gl.uniform1f(u.uBody, body);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, ctx.count);
    };

    const once = () => draw(document.documentElement.clientWidth, window.innerHeight, 4000, 16);
    const onLost = (e: Event) => {
      e.preventDefault();
      ctx = null;
    };
    const onRestored = () => {
      ctx = setup(canvas, small);
      if (still) once();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    if (still) {
      once();
      window.addEventListener('resize', once);
      return () => {
        window.removeEventListener('resize', once);
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
      };
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
      mouse.ton = 1;
    };
    const onLeave = () => (mouse.ton = 0);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    const off = onFrame(({ vw, vh, t, dt }) => draw(vw, vh, t, dt));
    return () => {
      off();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [onFail]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 [--box:min(64vw,40dvh)] md:[--box:min(34vw,54dvh)]"
      style={{ width: `calc(var(--box) * ${ROOM})`, height: `calc(var(--box) * ${ROOM})` }}
    />
  );
}
