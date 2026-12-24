'use client';

/*
 * A small performance readout for checking the game on phones: frames per second, draw calls and triangles per
 * frame (every render pass counted, the glow pass included) and the pixel ratio. Shown by the debug overlay when its
 * "Show FPS" is on (pause menu > Game); ?debug in the address or F3 (or the backquote key) turns it on too. While the
 * debug overlay is on, `window.__three` holds the scene, renderer, camera, game clock (env) and game state, for
 * poking at from the browser console.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { env } from './env';
import { game } from './state';
import { getSettings, onSettings, setSettings } from './settings';


export default function PerfCounter() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const el = useRef<HTMLDivElement | null>(null);
  const on = useRef(false);
  const frames = useRef({ n: 0, t0: 0, fps: 0 });

  useEffect(() => {
    const div = document.createElement('div');
    div.style.cssText =
      'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:60;pointer-events:none;padding:3px 8px;border-radius:4px;' +
      'font:11px/1.3 ui-monospace,Menlo,monospace;color:#9ff3ff;background:rgba(3,8,26,0.72);white-space:pre;display:none';
    document.body.appendChild(div);
    el.current = div;
    const show = () => {
      const st = getSettings();
      const v = st.debug && st.showFps;
      on.current = v;
      div.style.display = v ? 'block' : 'none';
      // count every pass of a frame together: reset by hand at the start of each frame (below), not per render
      gl.info.autoReset = !v;
      const w = window as unknown as { __three?: object };
      if (st.debug) w.__three = { scene, gl, camera, env, game };
      else delete w.__three;
    };
    show();
    const off = onSettings(show);
    const key = (e: KeyboardEvent) => {
      if (e.code === 'F3' || e.code === 'Backquote') {
        e.preventDefault();
        const st = getSettings();
        setSettings(st.debug && st.showFps ? { showFps: false } : { debug: true, showFps: true });
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      off();
      gl.info.autoReset = true;
      delete (window as unknown as { __three?: object }).__three;
      div.remove();
    };
  }, [gl, scene, camera]);

  // runs first in each frame: the counters still hold the whole of the frame before, so read them, then reset
  useFrame(({ clock }) => {
    if (!on.current || !el.current) return;
    const f = frames.current;
    const now = clock.elapsedTime;
    f.n++;
    if (now - f.t0 >= 0.5) {
      f.fps = Math.round(f.n / (now - f.t0));
      f.n = 0;
      f.t0 = now;
      const r = gl.info.render;
      const m = gl.info.memory;
      el.current.textContent = `${f.fps} fps · ${r.calls} calls · ${(r.triangles / 1000).toFixed(1)}k tris · ${m.geometries} geo ${m.textures} tex · dpr ${gl.getPixelRatio().toFixed(2)}`;
    }
    gl.info.reset();
  }, -1000);

  return null;
}
