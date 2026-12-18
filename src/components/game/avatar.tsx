'use client';

/*
 * Your avatar for the third-person view: an original chunky, voxel-style runner in a neon-trimmed orange
 * techwear jacket, navy track pants with a stripe, glowing sneaker soles and a cyan line in the undercut.
 * It swings its arms and legs as it walks or runs, tucks up when it jumps, and when you sprint it leaves a
 * trail of afterimages fading from blue through teal to green.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { game } from './state';
import { TRAVEL_IN, TRAVEL_OUT } from './travel';

const SCALE = 0.88;
const GHOSTS = 5;
const GHOST_EVERY = 0.055;
const GHOST_LIFE = 0.32;
const GHOST_COLOURS = ['#2f6bff', '#1fa8ff', '#14d9d0', '#2be89a', '#6dff7a'];

type Rig = {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  meshes: THREE.Mesh[];
};

function buildRig(): Rig {
  const std = (c: string, rough = 0.7) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.05 });
    m.userData = { pixel: 'fabric', pixelTexel: 0.035, pixelAmount: 0.9 };
    return m;
  };
  const glow = (c: string, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
  const M = {
    skin: std('#d89a74'),
    hair: std('#16161f', 0.5),
    hairSide: std('#2b2b38', 0.8),
    jacket: std('#ff6a1f', 0.55),
    jacketDark: std('#c2410c', 0.6),
    shirt: std('#14151c'),
    pants: std('#252b4a'),
    stripe: std('#e9e6df'),
    shoe: std('#e9e6df', 0.5),
    shoeDark: std('#2a2d3a'),
    eye: std('#101018'),
    neon: glow('#5ef6ff'),
    sole: glow('#5ef6ff', 2.6),
    pink: glow('#ff3fd1', 2),
  };
  const meshes: THREE.Mesh[] = [];
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const group = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = 'Player';
  root.userData.noPick = true;
  const body = group(root, 0, 0, 0);
  body.scale.setScalar(SCALE);

  // legs: pivot at the hip, the front of the avatar is -z
  const leg = (side: number) => {
    const g = group(body, side * 0.12, 0.92, 0);
    box(g, 0.19, 0.5, 0.21, M.pants, 0, -0.25, 0);
    box(g, 0.17, 0.32, 0.19, M.pants, 0, -0.62, 0);
    box(g, 0.02, 0.78, 0.06, M.stripe, side * 0.1, -0.42, 0);
    // chunky sneaker with a glowing sole
    box(g, 0.2, 0.13, 0.32, M.shoe, 0, -0.85, -0.05);
    box(g, 0.2, 0.05, 0.12, M.shoeDark, 0, -0.8, 0.07);
    box(g, 0.21, 0.035, 0.33, M.sole, 0, -0.915, -0.05);
    return g;
  };
  const legL = leg(-1);
  const legR = leg(1);

  // torso: pivots at the hips so it can lean into a run
  const torso = group(body, 0, 0.92, 0);
  box(torso, 0.52, 0.6, 0.32, M.jacket, 0, 0.32, 0);
  box(torso, 0.2, 0.5, 0.02, M.shirt, 0, 0.3, -0.165);
  box(torso, 0.015, 0.52, 0.03, M.neon, 0.11, 0.3, -0.17);
  box(torso, 0.54, 0.08, 0.34, M.jacketDark, 0, 0.04, 0); // hem
  box(torso, 0.4, 0.1, 0.36, M.jacketDark, 0, 0.62, 0); // collar
  box(torso, 0.12, 0.12, 0.02, M.pink, -0.16, 0.42, -0.165); // a little glowing patch
  box(torso, 0.46, 0.04, 0.02, M.neon, 0, 0.18, 0.165); // stripe across the back

  const arm = (side: number) => {
    const g = group(torso, side * 0.34, 0.56, 0);
    box(g, 0.17, 0.32, 0.18, M.jacket, 0, -0.14, 0);
    box(g, 0.02, 0.3, 0.19, M.neon, side * 0.09, -0.14, 0);
    const fore = group(g, 0, -0.3, 0);
    box(fore, 0.15, 0.24, 0.16, M.jacket, 0, -0.1, 0);
    box(fore, 0.16, 0.06, 0.17, M.jacketDark, 0, -0.22, 0); // cuff
    box(fore, 0.12, 0.12, 0.12, M.skin, 0, -0.31, 0); // hand
    return { g, fore };
  };
  const A = arm(-1);
  const B = arm(1);

  // big head (chunky, toy-like proportions), undercut hair with a glowing line
  const head = group(torso, 0, 0.66, 0);
  box(head, 0.12, 0.08, 0.12, M.skin, 0, 0.03, 0); // neck
  box(head, 0.42, 0.42, 0.4, M.skin, 0, 0.27, 0);
  box(head, 0.44, 0.12, 0.44, M.hair, 0, 0.52, 0.01); // top
  box(head, 0.36, 0.1, 0.18, M.hair, 0.02, 0.48, -0.17); // fringe
  box(head, 0.44, 0.3, 0.1, M.hair, 0, 0.38, 0.19); // back
  box(head, 0.03, 0.2, 0.34, M.hairSide, -0.215, 0.33, 0.02); // shaved sides
  box(head, 0.03, 0.2, 0.34, M.hairSide, 0.215, 0.33, 0.02);
  box(head, 0.035, 0.025, 0.3, M.neon, 0.218, 0.37, 0.02); // the line in the undercut
  box(head, 0.035, 0.025, 0.14, M.neon, 0.218, 0.31, 0.1);
  box(head, 0.06, 0.07, 0.02, M.eye, -0.09, 0.27, -0.205);
  box(head, 0.06, 0.07, 0.02, M.eye, 0.09, 0.27, -0.205);
  box(head, 0.025, 0.025, 0.01, M.neon, -0.08, 0.28, -0.217);
  box(head, 0.025, 0.025, 0.01, M.neon, 0.1, 0.28, -0.217);
  box(head, 0.1, 0.06, 0.06, M.neon, -0.235, 0.24, 0.02); // earpiece

  return { root, torso, head, legL, legR, armL: A.g, armR: B.g, foreL: A.fore, foreR: B.fore, meshes };
}

export default function Avatar() {
  const rig = useMemo(buildRig, []);
  // afterimages: copies of every part, positioned from snapshots of the avatar while sprinting
  const ghosts = useMemo(
    () =>
      GHOST_COLOURS.slice(0, GHOSTS).map((c) => {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.15), transparent: true, depthWrite: false, depthFunc: THREE.LessDepth, toneMapped: false });
        const g = new THREE.Group();
        g.visible = false;
        g.userData.noPick = true;
        const parts = rig.meshes.map((m) => {
          const gm = new THREE.Mesh(m.geometry, mat);
          gm.matrixAutoUpdate = false;
          g.add(gm);
          return gm;
        });
        return { g, mat, parts, age: 99 };
      }),
    [rig]
  );
  const st = useMemo(() => ({ next: 0, slot: 0, t: 0, air: 0 }), []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    st.t += dt;
    const pl = game.player;
    const third = game.view === 'third' && game.mode !== 'intro' && game.mode !== 'outro';
    // fast travel: you break up into the particles going out and are rebuilt from them coming in
    const tr = game.travel;
    const gone =
      tr.phase === 'hold' || (tr.phase === 'out' && tr.t > TRAVEL_OUT * 0.55) || (tr.phase === 'in' && tr.t < TRAVEL_IN * 0.6);
    const flick = (tr.phase === 'out' && tr.t > TRAVEL_OUT * 0.3) || (tr.phase === 'in' && tr.t < TRAVEL_IN * 0.85);
    rig.root.visible = third && !gone && !(flick && Math.random() < 0.35);
    rig.root.position.set(pl.x, pl.ground + pl.y, pl.z);
    rig.root.rotation.y = pl.face;

    // limbs: swing with the stride, harder when running; tuck up in the air; breathe when idle
    const run = pl.running && pl.moving;
    const amp = pl.moving ? (run ? 1.05 : 0.6) : 0;
    const s = Math.sin(game.bob);
    const airborne = pl.y > 0.02;
    st.air += ((airborne ? 1 : 0) - st.air) * Math.min(1, dt * 14);
    const a = st.air;
    rig.legL.rotation.x = s * amp * (1 - a) + a * -0.9;
    rig.legR.rotation.x = -s * amp * (1 - a) + a * 0.35;
    rig.armL.rotation.x = -s * amp * 0.9 * (1 - a) + a * -2.4;
    rig.armR.rotation.x = s * amp * 0.9 * (1 - a) + a * 0.6;
    rig.armL.rotation.z = -0.08 - a * 0.25;
    rig.armR.rotation.z = 0.08 + a * 0.25;
    rig.foreL.rotation.x = -(run ? 1.3 : 0.35) * (pl.moving ? 1 : 0.4);
    rig.foreR.rotation.x = -(run ? 1.3 : 0.35) * (pl.moving ? 1 : 0.4);
    rig.torso.rotation.x = -(run ? 0.32 : pl.moving ? 0.08 : 0) + Math.sin(st.t * 2) * 0.015;
    rig.torso.position.y = 0.92 + (pl.moving ? Math.abs(Math.cos(game.bob)) * 0.05 : 0);
    rig.head.rotation.x = run ? 0.22 : 0;

    // afterimages
    rig.root.updateMatrixWorld(true);
    if (third && run && st.t >= st.next) {
      st.next = st.t + GHOST_EVERY;
      const gh = ghosts[st.slot];
      st.slot = (st.slot + 1) % ghosts.length;
      rig.meshes.forEach((m, i) => gh.parts[i].matrix.copy(m.matrixWorld));
      gh.parts.forEach((p) => p.matrixWorld.copy(p.matrix));
      gh.age = 0;
    }
    // the newest one is blue, older ones shift toward green as they fade
    const order = [...ghosts].sort((x, y) => x.age - y.age);
    order.forEach((gh, i) => {
      gh.age += dt;
      const life = 1 - gh.age / GHOST_LIFE;
      gh.g.visible = third && life > 0;
      // fade in as you pull away from it, so the newest one never sits on top of you
      gh.mat.opacity = Math.max(0, life) * 0.55 * Math.min(1, gh.age / 0.07);
      gh.mat.color.set(GHOST_COLOURS[Math.min(i, GHOST_COLOURS.length - 1)]).multiplyScalar(1.15);
    });
  });

  return (
    <>
      <primitive object={rig.root} />
      {ghosts.map((gh, i) => (
        <primitive key={i} object={gh.g} />
      ))}
    </>
  );
}
