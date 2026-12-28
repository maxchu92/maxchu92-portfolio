'use client';

import { useEffect, useRef } from 'react';
import { clamp, isWide, onFrame, reducedMotion, smooth, type Frame } from './ticker';
import { heroTimeline, lean, M_BOX, M_DEPTH, M_FOCAL, M_OUTLINE, markSize } from './hero-timeline';

/*
 * One cloud of particles that lives behind the whole page and changes shape as you scroll:
 *   hero     your name -> a galaxy -> pulled in to form the M -> blown past the camera
 *   journey  a double helix
 *   contact  a question mark -> a tick
 * It shows wherever a section has no background of its own (hero, journey, contact); the light sections cover
 * it, and it stops drawing while they do. Plain WebGL, one draw call: all the movement is in the vertex shader.
 */

const VERT = `
attribute vec3 aM; attribute vec2 aAsk; attribute vec2 aTick; attribute vec2 aName; attribute vec4 aR;
uniform vec2 uView; uniform float uTime, uDpr, uVel;
uniform float uForm, uBurst, uHelix, uAsk, uTick;
uniform vec4 uName; uniform float uWave;
uniform float uUnit, uYaw, uTilt, uHeroY, uZoom;
uniform vec3 uHelixAt; uniform vec4 uGlyph; uniform vec3 uMouse;
uniform float uTurn, uSize, uAlpha;
varying float vA; varying float vHot;

vec3 turn(vec3 p, float ry, float rx) {
  float c = cos(ry), s = sin(ry);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  c = cos(rx); s = sin(rx);
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
// each particle leaves at its own moment, so shapes dissolve instead of sliding
float own(float t, float r) { float k = clamp(t * 1.6 - r * .6, 0., 1.); return k * k * (3. - 2. * k); }

void main() {
  float big = max(uView.x, uView.y);
  float F = uUnit * ${M_FOCAL}.;
  float ring = step(.84, aR.w); // these never join a shape: they keep orbiting it

  // galaxy: two arms on a tilted disc
  float rad = pow(aR.x, .8) * big * .66 + big * .05;
  float ang = floor(aR.y * 2.) * 3.1416 + rad / big * 5.2 + (aR.z - .5) * 1.5 + uTime * (.05 + .05 * (1. - aR.x)) + uYaw * .35;
  vec3 gal = vec3(cos(ang) * rad, (aR.w - .5) * big * .1 * (1.2 - aR.x), sin(ang) * rad);
  gal = turn(gal, 0., -.95 + .1 * sin(uTime * .1));
  gal.z = gal.z * .55 + F * .12;

  // the M, turned exactly like the drawn one
  vec3 m = turn(aM, uYaw, uTilt) * uUnit;
  m += (aR.xyz - .5) * uUnit * 2.2;

  float f = own(uForm, aR.y) * (1. - ring);
  vec3 p = mix(gal, m, f);
  // swirl on the way in
  float mid = f * (1. - f) * 4.;
  p = turn(p, mid * 1.4 * (aR.z - .2), mid * .5);
  p.xy *= mix(1., uZoom, .6 * (1. - ring));

  // the name on the first screen (in em, from its middle); most of them hold its letters
  vec3 nm = vec3(uName.xy + aName * uName.z, 0.);
  nm.xy += vec2(sin(uTime * .9 + aR.x * 40.), cos(uTime * .8 + aR.y * 40.)) * 1.6;
  float held = (1. - own(uName.w, aR.x)) * step(aR.y, .8);
  float let = held * (1. - held) * 4.;
  p = mix(p, nm, held);
  p += vec3(aR.z - .3, aR.w - .5, aR.y - .6) * let * big * .22;

  // the burst: a tunnel of stars streaming past
  float a2 = aR.y * 6.2832;
  float r2 = (.12 + aR.x * .9) * big * .6;
  float zz = fract(aR.z + uTime * .1 + uBurst * 1.3);
  vec3 warp = vec3(cos(a2) * r2, sin(a2) * r2, mix(F * 4., -F * .96, zz));
  float b = own(uBurst, aR.x);
  p = mix(p, warp, b);
  p.y += uHeroY * (1. - uHelix);

  // double helix
  float k = aR.x;
  float strand = step(.5, aR.y);
  float a3 = k * 15. + strand * 3.1416 + uTurn;
  float rung = step(.7, aR.z);
  float across = mix(1., aR.w * 2. - 1., rung);
  float kk = mix(k, floor(k * 46.) / 46., rung);
  a3 = mix(a3, kk * 15. + uTurn, rung);
  vec3 hx = vec3(cos(a3) * uHelixAt.y * across, (kk - .5) * uView.y * 1.5, sin(a3) * uHelixAt.y * across);
  hx += (vec3(aR.w, aR.z, aR.y) - .5) * uHelixAt.y * .09;
  hx = vec3(hx.x * .966 - hx.y * .26, hx.x * .26 + hx.y * .966, hx.z);
  hx.x += uHelixAt.x;
  float h = own(uHelix, aR.w);
  p = mix(p, hx, h);

  // question mark, then a tick
  float g = own(uAsk, aR.z);
  float tk = own(uTick, aR.y);
  vec2 gl = mix(aAsk, aTick, tk);
  float wob = tk * (1. - tk) * 4.;
  vec3 q = vec3(gl, (aR.w - .5) * .16);
  q += (aR.xyz - .5) * (.03 + wob * .9);
  q = turn(q, sin(uTime * .5) * .35 + tk * 6.2832, 0.);
  vec3 halo = vec3(cos(a2 + uTime * .12), (aR.x - .5) * .35, sin(a2 + uTime * .12)) * (.75 + aR.x * .35);
  q = mix(q, turn(halo, 0., -.4), ring) * uGlyph.z;
  q.xy += uGlyph.xy;
  p = mix(p, q, g);

  float pk = F / max(F + p.z, F * .03);
  vec2 s = p.xy * pk;

  // the pointer pushes them aside, but hardly those that make up the M: they stay inside its drawing
  vec2 d = s - uMouse.xy;
  float near = exp(-dot(d, d) / (150. * 150.)) * uMouse.z;
  s += normalize(d + .001) * near * mix(70., 5., f * (1. - b) * (1. - h) * (1. - g));
  // the wave throws them forward and lights them up
  float lit = exp(-pow((s.x - uWave) / 46., 2.));
  s += vec2(.6 + aR.x, aR.y - .5) * lit * 46.;
  s.y += uVel * (aR.x - .5) * 60.; // smear with scroll speed

  gl_Position = vec4(s / (uView * .5), 0., 1.);
  float size = uSize * (.55 + aR.z * 1.1) * clamp(pk, .35, 7.) * (1. + .35 * (1. - f) * (1. - b));
  gl_PointSize = max(1., size * uDpr);
  vHot = max(step(.8, fract(aR.w * 7. + aR.x * 3.)), lit);
  float tw = .75 + .25 * sin(uTime * (1. + aR.y * 2.) + aR.x * 40.);
  float depth = clamp(pk * .8, .12, 1.);
  float starFade = mix(1., smoothstep(0., .12, zz), b * (1. - h));
  float lone = (1. - f) * (1. - b) * (1. - h) * (1. - g); // still in the galaxy: brighter toward its middle
  depth = mix(depth, 1.5 - .75 * aR.x, lone * (1. - ring * uForm));
  depth = mix(depth, .85, held);
  vA = min(1., (uAlpha + lit) * tw * depth * starFade * mix(.55, 1., vHot));
}`;

const FRAG = `
precision mediump float;
uniform vec3 uBase, uHot; varying float vA; varying float vHot;
void main() {
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .12, d) * vA;
  gl_FragColor = vec4(mix(uBase, uHot, vHot) * a, a);
}`;

/** points spread over the surface of the extruded M, more of them along its edges */
function sampleM(n: number) {
  const out = new Float32Array(n * 3);
  const O = M_OUTLINE;
  const inside = (x: number, y: number) => {
    let hit = false;
    for (let i = 0, j = O.length - 1; i < O.length; j = i++) {
      const [xi, yi] = O[i];
      const [xj, yj] = O[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const edges = O.map((a, i) => ({ a, b: O[(i + 1) % O.length] }));
  const lens = edges.map(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const total = lens.reduce((s, l) => s + l, 0);
  const onOutline = () => {
    let r = Math.random() * total;
    let i = 0;
    while (i < lens.length - 1 && r > lens[i]) r -= lens[i++];
    const { a, b } = edges[i];
    const k = Math.min(1, r / lens[i]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  for (let i = 0; i < n; i++) {
    const kind = Math.random();
    let x: number;
    let y: number;
    let z = Math.random() < 0.5 ? -M_DEPTH / 2 : M_DEPTH / 2;
    if (kind < 0.4) [x, y] = onOutline();
    else if (kind < 0.62) {
      [x, y] = onOutline();
      z = (Math.random() - 0.5) * M_DEPTH;
    } else {
      do {
        x = Math.random() * 100;
        y = Math.random() * 100;
      } while (!inside(x, y));
    }
    out.set([x - 50, 50 - y, z], i * 3);
  }
  return out;
}

/** points inside whatever `draw` paints on a square, as -0.5..0.5 with y up */
function sampleDrawing(n: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const S = 220;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  draw(g, S);
  const px = g.getImageData(0, 0, S, S).data;
  const hits: number[] = [];
  for (let i = 0; i < S * S; i++) if (px[i * 4 + 3] > 128) hits.push(i);
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n && hits.length; i++) {
    const h = hits[Math.floor(Math.random() * hits.length)];
    out[i * 2] = ((h % S) + Math.random()) / S - 0.5;
    out[i * 2 + 1] = 0.5 - (Math.floor(h / S) + Math.random()) / S;
  }
  return out;
}

const drawAsk = (g: CanvasRenderingContext2D, s: number) => {
  g.font = `700 ${s * 1.2}px "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('?', s / 2, s * 0.94);
};
const drawTick = (g: CanvasRenderingContext2D, s: number) => {
  g.lineWidth = s * 0.17;
  g.beginPath();
  g.moveTo(s * 0.1, s * 0.55);
  g.lineTo(s * 0.38, s * 0.82);
  g.lineTo(s * 0.92, s * 0.2);
  g.stroke();
};

const UNIFORMS = [
  'uView', 'uTime', 'uDpr', 'uVel', 'uForm', 'uBurst', 'uHelix', 'uAsk', 'uTick', 'uUnit', 'uYaw', 'uTilt', 'uHeroY', 'uZoom',
  'uHelixAt', 'uName', 'uWave', 'uGlyph', 'uMouse', 'uTurn', 'uSize', 'uAlpha', 'uBase', 'uHot',
] as const;

/** points inside the letters of the name as it stands on the first screen, in em from its middle */
function sampleName(n: number) {
  const out = new Float32Array(n * 2);
  const el = document.querySelector<HTMLElement>('[data-hero-name]');
  if (!el) return out;
  const css = getComputedStyle(el);
  const S = 200; // px per em
  const cv = document.createElement('canvas');
  cv.width = S * 6;
  cv.height = S * 1.6;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.font = `${css.fontWeight} ${S}px ${css.fontFamily}`;
  g.textBaseline = 'alphabetic';
  // letter by letter, so the tight spacing of the page is kept in every browser
  const gap = (parseFloat(css.letterSpacing) / parseFloat(css.fontSize)) * S || 0;
  const text = el.textContent ?? '';
  const x = (i: number) => g.measureText(text.slice(0, i)).width + gap * i;
  const width = x(text.length);
  const m = g.measureText(text);
  const base = cv.height / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  const left = (cv.width - width) / 2;
  [...text].forEach((c, i) => g.fillText(c, left + x(i), base));
  const px = g.getImageData(0, 0, cv.width, cv.height).data;
  const hits: number[] = [];
  for (let i = 0; i < cv.width * cv.height; i++) if (px[i * 4 + 3] > 128) hits.push(i);
  for (let i = 0; i < n && hits.length; i++) {
    const h = hits[Math.floor(Math.random() * hits.length)];
    out[i * 2] = ((h % cv.width) + Math.random() - cv.width / 2) / S;
    out[i * 2 + 1] = (cv.height / 2 - Math.floor(h / cv.width) - Math.random()) / S;
  }
  return out;
}

function setup(canvas: HTMLCanvasElement, count: number) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl) return null;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('particle field:', gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const rand = new Float32Array(count * 4).map(() => Math.random());
  const attrs: [string, Float32Array, number][] = [
    ['aM', sampleM(count), 3],
    ['aAsk', sampleDrawing(count, drawAsk), 2],
    ['aTick', sampleDrawing(count, drawTick), 2],
    ['aR', rand, 4],
    ['aName', sampleName(count), 2],
  ];
  let nameBuf: WebGLBuffer | null = null;
  attrs.forEach(([name, data, size]) => {
    const loc = gl.getAttribLocation(prog, name);
    nameBuf = gl.createBuffer(); // aName is last, so this ends as its buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, nameBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  });
  gl.enable(gl.BLEND);
  const u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)])) as Record<
    (typeof UNIFORMS)[number],
    WebGLUniformLocation | null
  >;
  /** sample the letters again, once their font has loaded */
  const rename = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, nameBuf);
    gl.bufferData(gl.ARRAY_BUFFER, sampleName(count), gl.STATIC_DRAW);
  };
  return { gl, u, rename };
}

export default function ParticleField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || reducedMotion()) return;
    const small = window.innerWidth < 768;
    const count = small ? 9000 : 26000;
    let ctx = setup(canvas, count);
    if (!ctx) return;

    const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouse.tx = e.clientX;
      mouse.ty = e.clientY;
      mouse.ton = 1;
    };
    const onLeave = () => (mouse.ton = 0);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    const onLost = (e: Event) => {
      e.preventDefault();
      ctx = null;
    };
    const onRestored = () => (ctx = setup(canvas, count));
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    const top = document.getElementById('top');
    const journey = document.getElementById('journey');
    const contact = document.getElementById('contact');
    const title = document.querySelector<HTMLElement>('[data-hero-name]');
    document.fonts.ready.then(() => ctx?.rename());
    let drawn = true;
    let born = 0;

    const draw = ({ v, vw, vh, t, dt }: Frame) => {
      if (!ctx || !top || !journey || !contact) return;
      const { gl, u } = ctx;
      const hr = top.getBoundingClientRect();
      const jr = journey.getBoundingClientRect();
      const cr = contact.getBoundingClientRect();
      const on = (r: DOMRect) => r.top < vh && r.bottom > 0;
      if (!on(hr) && !on(jr) && !on(cr)) {
        if (drawn) gl.clear(gl.COLOR_BUFFER_BIT);
        drawn = false;
        return;
      }
      drawn = true;
      born ||= t;

      const dpr = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.5);
      const W = Math.round(vw * dpr);
      const H = Math.round(vh * dpr);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
        gl.viewport(0, 0, W, H);
      }

      const past = -hr.top;
      const total = Math.max(1, hr.height - vh);
      const tl = heroTimeline(clamp(past / total));
      const helix = clamp((vh * 1.1 - jr.top) / (vh * 0.9));
      const ask = clamp((vh * 1.05 - cr.top) / (vh * 0.6));
      const tick = clamp(1 - (cr.bottom - vh) / (vh * 0.45));
      const wide = isWide();
      const dark = document.documentElement.classList.contains('dark');

      const ease = 1 - Math.exp(-dt / 120);
      mouse.x += (mouse.tx - mouse.x) * ease;
      mouse.y += (mouse.ty - mouse.y) * ease;
      mouse.on += (mouse.ton - mouse.on) * ease;

      // bright on their own, quieter behind text
      let alpha = 1 - (0.62 * smooth(clamp(tl.sketch * 1.6)) * (1 - tl.wave) + 0.35 * tl.hero) * (1 - tl.exit);
      alpha += ((wide ? 0.45 : 0.26) - alpha) * smooth(helix);
      alpha += ((wide ? 0.8 : 0.4) - alpha) * smooth(ask);
      alpha *= smooth(clamp((t - born) / 1400)) * (dark ? 1 : 0.85);

      gl.uniform2f(u.uView, vw, vh);
      gl.uniform1f(u.uTime, t / 1000);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uVel, v);
      gl.uniform1f(u.uForm, tl.form);
      const nr = title && tl.scatter < 1 ? title.getBoundingClientRect() : null;
      if (nr) gl.uniform4f(u.uName, (nr.left + nr.right) / 2 - vw / 2, vh / 2 - (nr.top + nr.bottom) / 2, parseFloat(getComputedStyle(title!).fontSize), tl.scatter);
      else gl.uniform4f(u.uName, 0, 0, 0, 1);
      gl.uniform1f(u.uWave, tl.wave > 0 && tl.wave < 1 ? (tl.waveX - 0.5) * vw : 1e5);
      gl.uniform1f(u.uBurst, clamp(tl.exit / 0.75) + Math.max(0, tl.fly - 0.4) * 1.6);
      gl.uniform1f(u.uHelix, helix);
      gl.uniform1f(u.uAsk, ask);
      gl.uniform1f(u.uTick, tick);
      gl.uniform1f(u.uUnit, (markSize() * tl.scale) / M_BOX);
      gl.uniform1f(u.uYaw, ((tl.yaw + lean.yaw) * Math.PI) / 180);
      gl.uniform1f(u.uTilt, ((tl.tilt + lean.tilt) * Math.PI) / 180);
      gl.uniform1f(u.uHeroY, Math.max(0, past - total));
      gl.uniform1f(u.uZoom, tl.zoom);
      gl.uniform3f(u.uHelixAt, wide ? vw * 0.11 : vw * 0.2, Math.min(vw * 0.1, vh * 0.17), 0);
      const g = wide ? Math.min(vw * 0.42, vh * 0.62) : vw * 0.8;
      gl.uniform4f(u.uGlyph, wide ? vw * 0.27 : 0, vh * (0.04 + 0.16 * tick), g * (1 - 0.22 * tick), 0);
      gl.uniform3f(u.uMouse, mouse.x - vw / 2, vh / 2 - mouse.y, mouse.on);
      gl.uniform1f(u.uTurn, jr.top / 420 + t / 6000);
      gl.uniform1f(u.uSize, wide ? 2.5 : 2.2);
      gl.uniform1f(u.uAlpha, alpha);
      if (dark) gl.uniform3f(u.uBase, 0.91, 0.9, 0.87);
      else gl.uniform3f(u.uBase, 0.05, 0.05, 0.05);
      gl.uniform3f(u.uHot, 0.95, 0.376, 0.11);
      // dark: light adds up and glows; light: ink on paper
      gl.blendFunc(gl.ONE, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, count);
    };

    const off = onFrame(draw);
    return () => {
      off();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 h-full w-full" />;
}
