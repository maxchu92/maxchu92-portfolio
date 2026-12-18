'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Award, BookOpen, Bug, BugOff, Check, ExternalLink, CloudRain, Eye, Flag, Gamepad2, Moon, Navigation, PersonStanding, Signpost, Store, Sun, Ticket, Tv, Volume2, VolumeX, ImageIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fill } from '@/components/ai/rich-text';
import copy from '@/data/game-page.json';
import { game, type DebugLook } from './state';
import { BOUNDS, DISTRICTS, ITEMS, type DistrictId, type Info } from './world-data';
import { NEON, CLEAR_KEYS, type Weather } from './palette';
import { env } from './env';
import { MAP as CITY } from './world';
import { isMuted, onMuted, setMuted } from '@/lib/sfx';

const H = copy.hud;
const M = copy.menu;
const Q = copy.missions;

/* ---------------------------------------------------------- info panel */

export function InfoPanel({ it, onClose }: { it: Info; onClose: () => void }) {
  const color = NEON[it.district];
  return (
    <div className="pointer-events-auto absolute inset-0 grid place-items-center p-3 md:p-8" onClick={onClose}>
      <div
        key={it.id}
        role="dialog"
        aria-modal="true"
        aria-label={it.title}
        onClick={(e) => e.stopPropagation()}
        style={{ '--glitch': color } as React.CSSProperties}
        className="game-glitch relative max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl overflow-y-auto rounded-xl border border-white/15 bg-[#0b0c12]/80 text-white shadow-[0_0_60px_-10px_var(--glitch)] backdrop-blur-md"
      >
        {/* corner brackets and a status strip, like a HUD readout */}
        <span aria-hidden className="game-corner left-2 top-2 border-l-2 border-t-2" />
        <span aria-hidden className="game-corner right-2 top-2 border-r-2 border-t-2" />
        <span aria-hidden className="game-corner bottom-2 left-2 border-b-2 border-l-2" />
        <span aria-hidden className="game-corner bottom-2 right-2 border-b-2 border-r-2" />
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-2 cy-mono text-[0.65rem] uppercase tracking-[0.2em] text-white/50">
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
            {it.subtitle}
          </span>
          <button type="button" onClick={onClose} className="rounded border border-white/25 px-2.5 py-1 font-sans text-[0.7rem] normal-case tracking-normal text-white/80 hover:bg-white hover:text-black">
            {H.close} · Esc
          </button>
        </div>
        <div className={cn('grid gap-5 p-5 md:p-6', it.image && 'md:grid-cols-[1.25fr_1fr]')}>
          {it.image && (
            <div className="game-glitch-img relative aspect-[16/10] overflow-hidden rounded-lg border border-white/10 bg-white/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.image.replace(/&w=\d+/, '&w=1080')} alt={it.title} className="h-full w-full object-cover" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="game-glitch-text text-3xl font-semibold leading-tight tracking-tight md:text-4xl" data-text={it.title}>
              {it.title}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-white/75">{it.body}</p>
            {it.tags && it.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {it.tags.map((t) => (
                  <li key={t} className="rounded border border-white/20 px-2 py-0.5 cy-mono text-[0.7rem] text-white/70">
                    {t}
                  </li>
                ))}
              </ul>
            )}
            {it.links && it.links.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {it.links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md px-4 py-2 text-sm font-medium text-black hover:brightness-110"
                    style={{ background: color }}
                  >
                    {l.label} ↗
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- map */

const MAP = 150;
/** the map's height over its width, from the town's bounds */
const MAP_RATIO = (BOUNDS.maxZ - BOUNDS.minZ) / (BOUNDS.maxX - BOUNDS.minX);
const sx = (x: number, k = 1) => ((x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX)) * MAP * k;
const sz = (z: number, k = 1) => ((z - BOUNDS.minZ) / (BOUNDS.maxZ - BOUNDS.minZ)) * MAP * MAP_RATIO * k;
/** the buildings' footprints and the roads, as SVG paths for a map drawn k times the base size */
const footprints = (k: number) =>
  CITY.buildings.filter((b) => b.min < 2.2).map((b) => 'M' + b.r.map((p) => `${sx(p[0], k).toFixed(1)},${sz(p[1], k).toFixed(1)}`).join('L') + 'Z').join('');
const roadPath = (k: number) =>
  CITY.roads.flatMap((poly) => poly.map((r) => 'M' + r.map((p) => `${sx(p[0], k).toFixed(1)},${sz(p[1], k).toFixed(1)}`).join('L') + 'Z')).join('');

/** the map drawn in cyan: the walkable square, the areas outlined, fast-travel pins and you as an arrow */

/** N/E/S/W round the edge of a map, north up */
function Compass({ big }: { big?: boolean }) {
  const cls = cn('cy-mono pointer-events-none absolute font-semibold leading-none', big ? 'text-xs' : 'text-[0.55rem] md:text-[0.65rem]');
  return (
    <>
      <span className={cn(cls, 'left-1/2 top-0.5 -translate-x-1/2 text-[#ff5a54]')}>▲ N</span>
      <span className={cn(cls, 'bottom-0.5 left-1/2 -translate-x-1/2 text-[#d8fbff]/80')}>S</span>
      <span className={cn(cls, 'left-1 top-1/2 -translate-y-1/2 text-[#d8fbff]/80')}>W</span>
      <span className={cn(cls, 'right-1 top-1/2 -translate-y-1/2 text-[#d8fbff]/80')}>E</span>
    </>
  );
}

function MapSvg({
  k = 1,
  onPick,
  onMarker,
  picked,
  follow,
  className,
}: {
  k?: number;
  onPick?: (id: DistrictId) => void;
  onMarker?: (id: DistrictId) => void;
  picked?: DistrictId | null;
  /** navigator mode: a window of this size (in map units) that follows you around */
  follow?: number;
  className?: string;
}) {
  const dot = useRef<SVGGElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const { x, z, heading } = game.player;
      dot.current?.setAttribute('transform', `translate(${sx(x, k)} ${sz(z, k)}) rotate(${(-heading * 180) / Math.PI + 180}) scale(${k > 1 ? (follow ? 1.6 : 2) : 1})`);
      if (follow) svg.current?.setAttribute('viewBox', `${sx(x, k) - follow / 2} ${sz(z, k) - follow / 2} ${follow} ${follow}`);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [k, follow]);
  const W = MAP * k;
  const Hh = MAP * MAP_RATIO * k;
  return (
    <svg
      ref={svg}
      width={follow ? undefined : W}
      height={follow ? undefined : Hh}
      viewBox={follow ? `0 0 ${follow} ${follow}` : `0 0 ${W} ${Hh}`}
      aria-hidden={!onPick}
      className={cn('block', className)}
    >
      <defs>
        <pattern id={`grid${k}`} width={8 * k} height={8 * k} patternUnits="userSpaceOnUse">
          <path d={`M ${8 * k} 0 L 0 0 0 ${8 * k}`} fill="none" stroke="rgb(94 246 255 / 0.06)" />
        </pattern>
      </defs>
      <rect width={W} height={Hh} fill={`url(#grid${k})`} />
      {/* the walkable square */}
      <rect x={sx(BOUNDS.minX, k)} y={sz(BOUNDS.minZ, k)} width={sx(BOUNDS.maxX, k) - sx(BOUNDS.minX, k)} height={sz(BOUNDS.maxZ, k) - sz(BOUNDS.minZ, k)} fill="rgb(94 246 255 / 0.05)" stroke="rgb(94 246 255 / 0.45)" strokeWidth={k > 1 ? 1.2 : 0.6} />
      <path d={roadPath(k)} fill="rgb(94 246 255 / 0.08)" fillRule="evenodd" />
      <path d={footprints(k)} fill="rgb(94 246 255 / 0.16)" stroke="rgb(94 246 255 / 0.35)" strokeWidth={k > 1 ? 0.6 : 0.3} />
      {DISTRICTS.map((d) => (
        <g key={d.id} className={onPick ? 'cursor-pointer' : undefined} onClick={onPick ? () => onPick(d.id) : undefined}>
          <rect
            x={sx(d.x - d.w / 2, k)}
            y={sz(d.z - d.d / 2, k)}
            width={sx(d.x + d.w / 2, k) - sx(d.x - d.w / 2, k)}
            height={sz(d.z + d.d / 2, k) - sz(d.z - d.d / 2, k)}
            fill={onPick ? 'rgb(0 0 0 / 0.001)' : 'transparent'}
            stroke={NEON[d.id]}
            strokeOpacity={0.75}
            strokeDasharray={k > 1 ? '6 4' : '3 2'}
          />
          <text x={sx(d.x, k)} y={sz(d.z, k) + 3 * k} textAnchor="middle" fill={NEON[d.id]} style={{ fontSize: 7 * Math.min(k, 2) }} className="uppercase tracking-wider">
            {k > 1 ? d.name : d.name.split(' ')[0]}
          </text>
        </g>
      ))}
      {/* fast-travel points: a blue map pin with a hexagon in it, its tip on the spot */}
      {DISTRICTS.map((d) => {
        const cx = sx(d.spawn[0], k);
        const cy = sz(d.spawn[1], k);
        const r = k > 1 ? 9 : 4.5; // radius of the pin's head
        const hy = cy - r * 1.55; // centre of the head
        const pin = `M ${cx} ${cy} C ${cx - r * 0.45} ${cy - r * 0.6} ${cx - r} ${hy + r * 0.55} ${cx - r} ${hy} A ${r} ${r} 0 1 1 ${cx + r} ${hy} C ${cx + r} ${hy + r * 0.55} ${cx + r * 0.45} ${cy - r * 0.6} ${cx} ${cy} Z`;
        const hr = r * 0.52;
        const hex = Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          return `${cx + Math.cos(a) * hr},${hy + Math.sin(a) * hr}`;
        }).join(' ');
        const on = picked === d.id;
        return (
          <g
            key={`tp-${d.id}`}
            className={onMarker ? 'cursor-pointer' : undefined}
            onClick={
              onMarker
                ? (e) => {
                    e.stopPropagation();
                    onMarker(d.id);
                  }
                : undefined
            }
          >
            {k > 1 && (
              <ellipse cx={cx} cy={cy} rx={r * 0.6} ry={r * 0.25} fill="none" stroke="#4aa8ff" strokeOpacity={0.7}>
                <animate attributeName="rx" from={r * 0.4} to={r * 1.6} dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="ry" from={r * 0.16} to={r * 0.64} dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="stroke-opacity" from="0.8" to="0" dur="1.6s" repeatCount="indefinite" />
              </ellipse>
            )}
            <path d={pin} fill={on ? '#8fd0ff' : '#3a8eea'} stroke={on ? '#ffffff' : '#bfe3ff'} strokeWidth={k > 1 ? 1.4 : 0.7} style={{ filter: 'drop-shadow(0 0 4px rgb(74 168 255 / 0.7))' }} />
            <polygon points={hex} fill="none" stroke={on ? '#0b2a4a' : '#e6f4ff'} strokeWidth={k > 1 ? 2 : 1} />
          </g>
        );
      })}
      <g ref={dot}>
        <path d="M0 -6 L4 4 L0 1.8 L-4 4 Z" fill="#7dff6a" stroke="#0b0f14" strokeWidth={0.8} />
      </g>
    </svg>
  );
}

/** the corner navigator: zoomed in and following you, north up; click it for the big map */
const NAV_ZOOM = 3.2;
export function Minimap({ onOpen, debug }: { onOpen: () => void; debug?: boolean }) {
  return (
    <button type="button" onClick={onOpen} aria-label={H.map} title={H.map} className="cy-panel pointer-events-auto block p-1.5 transition-[filter] hover:brightness-125 md:p-2">
      <span className="relative block">
        <MapSvg k={NAV_ZOOM} follow={150} className="h-[104px] w-[104px] md:h-[150px] md:w-[150px]" />
        <Compass />
      </span>
      {debug && <DebugCoords />}
    </button>
  );
}

/**
 * Debug mode, under the minimap: where you are (X across the map, Y down it, as the minimap draws them: world x and
 * z, in metres) and which way you face, in degrees clockwise from the minimap's north.
 */
function DebugCoords() {
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      const { x, z } = game.player;
      const deg = ((((-game.cam.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const t = `X ${x.toFixed(1)}  Y ${z.toFixed(1)}  ${Math.round(deg) % 360}°`;
      if (t !== last && text.current) {
        text.current.textContent = t;
        last = t;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <span ref={text} className="cy-mono cy-yellow mt-1 block whitespace-pre text-center text-[0.6rem] tabular-nums md:text-[0.7rem]" />;
}

/** debug mode, by the crosshair: the model it's on, which building, how far, and the hit point */
export function DebugLookTip() {
  const [look, setLook] = useState<DebugLook | null>(null);
  useEffect(() => {
    game.onDebugLook = setLook;
    return () => {
      game.onDebugLook = null;
    };
  }, []);
  return (
    <div className="cy-mono pointer-events-none absolute left-1/2 top-1/2 mt-5 -translate-x-1/2 whitespace-nowrap text-center text-[0.65rem] leading-tight [text-shadow:0_1px_3px_rgba(0,0,0,0.95)] md:text-xs">
      <p className="uppercase tracking-[0.2em] text-[#5ef6ff]/70">{M.debugLooking}</p>
      <p className="cy-yellow text-sm font-semibold">{look ? look.name : M.debugNothing}</p>
      {look && (
        <>
          {look.detail && <p className="text-[#d8fbff]/85">{look.detail}</p>}
          <p className="tabular-nums text-[#d8fbff]/70">
            {look.dist.toFixed(1)} m · ({look.x.toFixed(1)}, {look.y.toFixed(1)}, {look.z.toFixed(1)})
          </p>
        </>
      )}
    </div>
  );
}

const fmtHour = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
};

/** the game clock under the map, ticking with the world */
export function Clock({ onClick }: { onClick?: () => void }) {
  const text = useRef<HTMLSpanElement>(null);
  const [isDay, setIsDay] = useState(false);
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      const t = fmtHour(env.hour);
      if (t !== last && text.current) {
        text.current.textContent = t;
        last = t;
        setIsDay(env.hour >= 6 && env.hour < 18);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  const Icon = isDay ? Sun : Moon;
  return (
    <button type="button" onClick={onClick} title={H.clockHint} aria-label={H.clockHint} tabIndex={onClick ? 0 : -1} className="pointer-events-auto mt-1 flex w-[116px] items-center gap-1 self-end pl-1 md:w-[166px] [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
      <Icon aria-hidden className="h-3 w-3 cy-yellow" />
      <span ref={text} className="cy-mono cy-cyan text-xs font-semibold tabular-nums" aria-live="off" />
    </button>
  );
}

/** the whole town, big, over the view: click a travel point (or an area) for its menu, then Fast Travel */
export function BigMap({ onClose, onTravel, touch }: { onClose: () => void; onTravel: (id: DistrictId) => void; touch: boolean }) {
  const [k, setK] = useState(3);
  const [pick, setPick] = useState<DistrictId | null>(null);
  useEffect(() => {
    const fit = () => setK(Math.max(1.6, Math.min(4, (window.innerHeight - 170) / (MAP * MAP_RATIO), (window.innerWidth - 60) / MAP)));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  // F (or Enter) fast travels to the picked point
  useEffect(() => {
    if (!pick) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'KeyF' || e.code === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onTravel(pick);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [pick, onTravel]);
  const d = pick ? DISTRICTS.find((x) => x.id === pick)! : null;
  // open the menu on the side of the marker with more room
  const flip = d ? sx(d.spawn[0], k) > (MAP * k) / 2 : false;
  return (
    <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/55 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={H.map} onClick={(e) => e.stopPropagation()} className="game-zap cy-panel relative p-4">
        <div className="mb-3 flex items-center justify-between gap-6">
          <p className="cy-cyan cy-mono text-xs uppercase tracking-[0.3em]">{H.map}</p>
          <p className="cy-mono text-[0.65rem] uppercase tracking-widest text-[#d8fbff]/60">{H.mapHint}</p>
          <button type="button" onClick={onClose} className="cy-btn px-3 py-1 text-xs">
            {H.close} <span className="cy-key ml-1 !h-5 !min-w-5 text-[0.6rem]">M</span>
          </button>
        </div>
        <div className="relative" onClick={() => setPick(null)}>
          <Compass big />
          <MapSvg
            k={k}
            picked={pick}
            onPick={(id) => setPick(id)}
            onMarker={(id) => setPick((p) => (p === id ? null : id))}
          />
          {d && (
            <div
              className={cn(
                'absolute z-10 flex -translate-y-1/2 flex-col animate-in fade-in duration-150',
                flip ? '-translate-x-full items-end pr-5 slide-in-from-right-2' : 'items-start pl-5 slide-in-from-left-2'
              )}
              style={{ left: sx(d.spawn[0], k), top: sz(d.spawn[1], k) }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="cy-mono mb-1 whitespace-nowrap bg-[#04101a]/90 px-1 text-[0.6rem] uppercase tracking-[0.25em] text-[#d8fbff]/80">
                {H.travelPoint} · <span style={{ color: NEON[d.id] }}>{d.name}</span>
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => onTravel(d.id)}
                className="flex items-center gap-2.5 whitespace-nowrap border border-[#5ef6ff]/40 bg-[#04101a] py-1 pl-1 pr-3 shadow-[0_0_14px_rgba(94,246,255,0.25)] [clip-path:polygon(0_0,calc(100%-8px)_0,100%_8px,100%_100%,0_100%)] hover:bg-[#0a2230]"
              >
                <span className="cy-key">{touch ? <Navigation className="h-4 w-4" /> : 'F'}</span>
                <span className="cy-red flex items-center gap-1.5 text-base font-medium tracking-wide">
                  {!touch && <Navigation aria-hidden className="h-4 w-4" />}
                  {H.fastTravel}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- touch joystick */

export function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);

  const update = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    const R = r.width / 2;
    let dx = e.clientX - (r.left + R);
    let dy = e.clientY - (r.top + R);
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    setKnob({ x: dx, y: dy });
    game.joy.x = dx / R;
    game.joy.y = -dy / R;
  };
  const end = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    game.joy.x = game.joy.y = 0;
  };

  return (
    <div
      ref={base}
      className="pointer-events-auto relative h-32 w-32 touch-none rounded-full border border-[#5ef6ff]/40 bg-[#04101a]/50 backdrop-blur"
      onPointerDown={(e) => {
        active.current = e.pointerId;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => active.current === e.pointerId && update(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div
        className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full border-2 border-[#5ef6ff] bg-[#5ef6ff]/25 shadow-[0_0_12px_rgba(94,246,255,0.5)]"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
}

/* ------------------------------------------------------------- prompt */

const ICONS = { kiosk: Eye, frame: ImageIcon, eotm: Flag, bench: Gamepad2, milestone: Flag, podium: Award, board: Ticket, book: BookOpen } as const;

export type Action = { id: string; label: string; link?: boolean };

/** what you can do with a stand: view it, then open each of its links */
export function actionsFor(it: Info | null): Action[] {
  if (!it) return [];
  return [{ id: 'view', label: H.actions[it.kind] }, ...(it.links ?? []).map((l, i) => ({ id: `link-${i}`, label: l.label, link: true }))];
}

/**
 * Just right of the aiming dot, like an action-RPG interact menu: the object's name, then its actions.
 * F does the highlighted one; with more than one, the scroll wheel moves the highlight, or hold Alt and click.
 */
export function Prompt({ it, actions, selected, touch, onPick }: { it: Info | null; actions: Action[]; selected: number; touch: boolean; onPick: (i: number) => void }) {
  if (!it || !actions.length) return null;
  const Icon = ICONS[it.kind] ?? BookOpen;
  return (
    <div key={it.id} className="absolute left-1/2 top-1/2 ml-6 flex -translate-y-1/2 flex-col items-start gap-1 animate-in fade-in slide-in-from-left-2 duration-200">
      <span className="cy-mono max-w-[16rem] truncate pl-11 text-[0.65rem] uppercase tracking-[0.18em] text-[#d8fbff]/70 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">{it.title}</span>
      <ul className="flex flex-col gap-1" role="menu">
        {actions.map((a, i) => {
          const on = i === selected;
          const ActionIcon = a.link ? ExternalLink : Icon;
          return (
            <li key={a.id}>
              <button
                type="button"
                role="menuitem"
                onClick={() => onPick(i)}
                aria-label={`${a.label}: ${it.title}`}
                className={cn('pointer-events-auto flex items-center gap-2.5 transition-opacity', on ? 'opacity-100' : 'opacity-55 hover:opacity-90')}
              >
                <span className={cn('cy-key', !on && 'invisible')}>{touch ? <ActionIcon className="h-4 w-4" /> : 'F'}</span>
                <span
                  className={cn(
                    'flex items-center gap-1.5 py-0.5 pl-2 pr-3 font-medium tracking-wide [clip-path:polygon(0_0,calc(100%-8px)_0,100%_8px,100%_100%,0_100%)]',
                    on ? 'cy-red bg-[#2a0808]/70 text-lg shadow-[0_0_14px_rgba(255,90,84,0.25)]' : 'bg-[#04101a]/60 text-base text-[#d8fbff]'
                  )}
                >
                  {!touch && <ActionIcon aria-hidden className="h-4 w-4" strokeWidth={2.25} />}
                  {a.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {actions.length > 1 && !touch && (
        <span className="cy-mono pl-11 text-[0.6rem] uppercase tracking-[0.2em] text-[#d8fbff]/55 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">{H.actionHint}</span>
      )}
    </div>
  );
}

/** the tooltip by the cursor for signs and billboards: a red label, then a framed bar with an icon and the name */
/** something you're pointing at that isn't a stand (a sign, a screen): the new map reports these through game.onPointing */
export type Pointing = { id: string; kind: 'shop' | 'street' | 'billboard'; name: string; sub: string; about: string };

export function PointTip({ p }: { p: Pointing | null }) {
  if (!p) return null;
  const P = copy.pointing;
  const Icon = p.kind === 'street' ? Signpost : p.kind === 'billboard' ? Tv : Store;
  return (
    <div
      key={p.id}
      aria-live="polite"
      className="pointer-events-none absolute left-1/2 top-1/2 ml-7 mt-3 max-w-[min(22rem,calc(50vw-2rem))] animate-in fade-in slide-in-from-left-2 duration-200 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]"
    >
      <p className="cy-red pl-8 text-xs font-semibold uppercase tracking-[0.2em]">{P.kinds[p.kind]}</p>
      <div className="mt-1 flex items-stretch gap-2">
        <span aria-hidden className="w-6 shrink-0 border-y border-l border-[#ff5a54]/60" />
        <div className="flex items-center gap-2.5 border border-[#ff5a54]/70 bg-[#2a0808]/70 px-3 py-1.5 shadow-[0_0_14px_rgba(255,90,84,0.25)] backdrop-blur-[2px] [clip-path:polygon(0_0,calc(100%-8px)_0,100%_8px,100%_100%,0_100%)]">
          <Icon aria-hidden className="h-4 w-4 shrink-0 text-[#ff5a54]" />
          <span className="cy-red truncate text-lg font-semibold uppercase tracking-wider">{p.name}</span>
        </div>
      </div>
      {(p.sub || p.about) && (
        <div className="ml-8 mt-1.5 space-y-0.5">
          {p.sub && <p className="cy-mono text-[0.65rem] uppercase tracking-widest text-[#ff9a94]/80">{p.sub}</p>}
          {p.about && <p className="text-sm text-[#ffd9d6]">{p.about}</p>}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- missions */

export type MissionState = { areas: number; weather: boolean; visited: number };

/** like a quest tracker: the mission set in red, the current objective in yellow with a "!" badge */
export function Missions({ state }: { state: MissionState }) {
  void state.visited; // re-render when progress changes
  void state.areas;
  const per = (id: DistrictId) => {
    const all = ITEMS.filter((x) => x.district === id);
    return { n: all.filter((x) => game.visited.has(x.id)).length, total: all.length };
  };
  const list = [
    // a mission for each area on the map, and one to visit them all when there is more than one
    ...(['works', 'journey', 'library', 'awards', 'hobby'] as const).filter((id) => DISTRICTS.some((d) => d.id === id)).map((id) => ({ key: id, label: Q[id], ...per(id) })),
    ...(DISTRICTS.length > 1 ? [{ key: 'explore', label: Q.explore, n: DISTRICTS.filter((d) => game.areas.has(d.id)).length, total: DISTRICTS.length }] : []),
    { key: 'weather', label: Q.weather, n: state.weather ? 1 : 0, total: 1 },
  ];
  const done = list.filter((m) => m.n >= m.total).length;
  const next = list.find((m) => m.n < m.total);
  // the sections still to visit, in map order; the objective line names the next one
  const sections = DISTRICTS.map((d) => ({ id: d.id, name: d.name, ok: game.areas.has(d.id) }));
  const nextSection = sections.find((s) => !s.ok);
  const shadow = '[text-shadow:0_1px_3px_rgba(0,0,0,0.9)]';
  return (
    <div className={cn('pointer-events-auto w-full', shadow)}>
      <div className="flex w-full items-center justify-between gap-3 text-left">
        <span className="cy-red text-sm font-semibold uppercase tracking-[0.12em]">{Q.title}</span>
        <span className="cy-mono text-[0.65rem] tabular-nums text-[#ff5a54]/80">{fill(Q.done, { n: done, total: list.length })}</span>
      </div>
      {next && (
        <p className="mt-1 flex items-start gap-2 text-sm leading-snug text-[#f3e600]">
          <span aria-hidden className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[3px] bg-[#f3e600] text-[0.6rem] font-black text-[#0b0f14] shadow-[0_0_8px_rgba(243,230,0,0.5)]">!</span>
          <span>
            {next.label}
            {next.total > 1 && <span className="cy-mono ml-1.5 text-xs text-[#f3e600]/75">({next.n}/{next.total})</span>}
            {next.key === 'explore' && nextSection && <span className="block text-xs text-[#f3e600]/80">{fill(Q.go, { name: nextSection.name })}</span>}
          </span>
        </p>
      )}
      {(
        // always open; on a short window it stops above the bottom of the screen and scrolls (hold Alt to use the mouse)
        <ul className="cy-scroll mt-2 flex max-h-[max(4.5rem,calc(100dvh-24rem))] flex-col gap-0.5 overflow-y-auto overscroll-contain border-l border-[#ff5a54]/40 pl-2.5 pr-1">
          {list.map((m) => {
            const ok = m.n >= m.total;
            return (
              <li key={m.key} className={cn('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.75rem]', ok ? 'text-[#5ef6ff]/45' : m === next ? 'text-[#f3e600]' : 'text-[#d8fbff]/80')}>
                <span aria-hidden className={cn('grid h-3 w-3 shrink-0 place-items-center border', ok ? 'border-[#5ef6ff]/50 bg-[#5ef6ff]/50' : 'border-current')}>
                  {ok && <Check className="h-2 w-2 text-[#0b0f14]" strokeWidth={4} />}
                </span>
                <span className={cn('flex-1 truncate', ok && 'line-through decoration-[#5ef6ff]/40')}>{m.label}</span>
                {m.total > 1 && <span className="cy-mono text-[0.6rem] tabular-nums opacity-70">{m.n}/{m.total}</span>}
                {m.key === 'explore' && (
                  <ul className="basis-full pl-5">
                    {sections.map((s) => (
                      <li key={s.id} className={cn('flex items-center gap-1.5 text-[0.7rem]', s.ok ? 'text-[#5ef6ff]/45 line-through decoration-[#5ef6ff]/40' : 'text-[#d8fbff]/75')}>
                        <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', s.ok ? 'bg-[#5ef6ff]/60' : 'border border-current')} />
                        {s.name}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** the controls, bottom left: a red action name and a cyan key badge, one per row */
export function Legends({ items }: { items: { key: string; label: string }[] }) {
  return (
    <ul className="flex flex-col gap-1.5 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
      {items.map((l) => (
        <li key={l.label} className="flex items-center gap-2.5">
          <span className="cy-legend-key">{l.key}</span>
          <span className="cy-red text-sm font-medium tracking-wide">{l.label}</span>
        </li>
      ))}
    </ul>
  );
}

/* ----------------------------------------------------------- pause menu */

const CONTROLS = H.controls;

/** the clock face colour for an hour: the horizon colour of the sky at that time */
function skyAt(h: number) {
  for (let i = 0; i < CLEAR_KEYS.length - 1; i++) {
    if (h >= CLEAR_KEYS[i][0] && h < CLEAR_KEYS[i + 1][0]) {
      const t = (h - CLEAR_KEYS[i][0]) / (CLEAR_KEYS[i + 1][0] - CLEAR_KEYS[i][0]);
      return t < 0.5 ? CLEAR_KEYS[i][1] : CLEAR_KEYS[i + 1][1];
    }
  }
  return CLEAR_KEYS[0][1];
}

/**
 * A 24-hour clock face: noon (the day, with a sun) at the top, midnight (the night, with a moon) at the bottom,
 * the rim coloured like the sky at each hour.
 * Click or drag round it to pick an hour (one-hour steps); letting go sets the time.
 */
function TimeDial({ onHour }: { onHour: (h: number) => void }) {
  const [hour, setHourState] = useState(() => Math.floor(env.hour));
  const dragging = useRef(false);
  const svg = useRef<SVGSVGElement>(null);
  const R = 84;
  const C = 100;
  const at = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2);
    const y = e.clientY - (r.top + r.height / 2);
    // noon is at the top, so the angle from the top counts on from 12
    const a = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
    return (Math.round((a / (Math.PI * 2)) * 24) + 12) % 24;
  };
  const pos = (h: number, r: number) => {
    const a = ((h - 12) / 24) * Math.PI * 2;
    return [C + Math.sin(a) * r, C - Math.cos(a) * r] as const;
  };
  const [hx, hy] = pos(hour, R - 22);
  const isDay = hour >= 6 && hour < 18;
  return (
    <div className="flex items-center gap-4">
      <svg
        ref={svg}
        viewBox="0 0 200 200"
        className="h-44 w-44 shrink-0 cursor-pointer touch-none select-none"
        role="slider"
        aria-label={M.time}
        aria-valuemin={0}
        aria-valuemax={23}
        aria-valuenow={hour}
        aria-valuetext={fmtHour(hour)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setHourState((h) => (h + 1) % 24);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setHourState((h) => (h + 23) % 24);
          else if (e.key === 'Enter' || e.key === ' ') onHour(hour);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setHourState(at(e));
        }}
        onPointerMove={(e) => dragging.current && setHourState(at(e))}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current = false;
          const h = at(e);
          setHourState(h);
          onHour(h);
        }}
      >
        {/* sky-coloured rim, one wedge per hour */}
        {Array.from({ length: 24 }, (_, h) => {
          const a0 = ((h - 12.5) / 24) * Math.PI * 2;
          const a1 = ((h - 11.5) / 24) * Math.PI * 2;
          const p = (a: number, r: number) => `${C + Math.sin(a) * r} ${C - Math.cos(a) * r}`;
          const look = skyAt(h);
          return (
            <path
              key={h}
              d={`M ${p(a0, R)} A ${R} ${R} 0 0 1 ${p(a1, R)} L ${p(a1, R - 12)} A ${R - 12} ${R - 12} 0 0 0 ${p(a0, R - 12)} Z`}
              fill={look.horizon}
              stroke={look.skyTop}
              strokeWidth={0.6}
              opacity={h === hour ? 1 : 0.75}
            />
          );
        })}
        <circle cx={C} cy={C} r={R - 14} fill="rgb(4 10 16 / 0.85)" stroke="rgb(94 246 255 / 0.35)" />
        {/* hour ticks and labels */}
        {Array.from({ length: 24 }, (_, h) => {
          const [x0, y0] = pos(h, R - 16);
          const [x1, y1] = pos(h, R - (h % 6 === 0 ? 24 : 20));
          return <line key={h} x1={x0} y1={y0} x2={x1} y2={y1} stroke={h === hour ? '#ff5a54' : 'rgb(94 246 255 / 0.5)'} strokeWidth={h % 6 === 0 ? 2 : 1} />;
        })}
        {[0, 6, 12, 18].map((h) => {
          const [x, y] = pos(h, R - 34);
          return (
            <text key={h} x={x} y={y + 3.5} textAnchor="middle" className="cy-mono" fill="#5ef6ff" style={{ fontSize: 10 }}>
              {String(h).padStart(2, '0')}
            </text>
          );
        })}
        {/* the sun by noon at the top, the moon by midnight at the bottom */}
        <g transform={`translate(${C} ${C - R + 50})`} aria-hidden>
          <circle r={5.5} fill="#ffcf2e" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <line key={i} x1={Math.cos(a) * 8} y1={Math.sin(a) * 8} x2={Math.cos(a) * 11} y2={Math.sin(a) * 11} stroke="#ffcf2e" strokeWidth={1.6} strokeLinecap="round" />;
          })}
        </g>
        <g transform={`translate(${C} ${C + R - 50})`} aria-hidden>
          <path d="M 2 -7.5 A 7.5 7.5 0 1 0 7.5 3 A 6 6 0 1 1 2 -7.5 Z" fill="#cfe9ff" />
        </g>
        {/* the hand */}
        <line x1={C} y1={C} x2={hx} y2={hy} stroke="#ff5a54" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={hx} cy={hy} r={6} fill="#ff5a54" />
        <circle cx={C} cy={C} r={4} fill="#ff5a54" />
      </svg>
      <div>
        <p className="cy-mono cy-cyan text-2xl font-semibold tabular-nums">{fmtHour(hour)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#d8fbff]/60">
          {isDay ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          {M.dialHint}
        </p>
      </div>
    </div>
  );
}

/** the clock's popup: the analog time picker and the weather, under the map */
export function TimePopup({ weather, onHour, onWeather, onClose }: { weather: Weather; onHour: (h: number) => void; onWeather: (w: Weather) => void; onClose: () => void }) {
  const heading = 'cy-mono mb-2 text-[0.65rem] uppercase tracking-[0.25em] text-[#5ef6ff]/70';
  return (
    <div className="pointer-events-auto absolute inset-0" onClick={onClose}>
      <div
        role="dialog"
        aria-label={M.timeWeather}
        onClick={(e) => e.stopPropagation()}
        className="game-zap cy-panel absolute right-2 top-[9.5rem] w-[min(22rem,calc(100vw-1rem))] p-4 md:right-4 md:top-[13rem]"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="cy-red text-lg font-semibold uppercase tracking-wide">{M.timeWeather}</h2>
          <button type="button" onClick={onClose} aria-label={M.close} className="cy-key !h-6 text-[0.65rem]">
            ESC
          </button>
        </div>
        <h3 className={heading}>{M.time}</h3>
        <TimeDial onHour={onHour} />
        <h3 className={cn(heading, 'mt-4')}>{M.weather}</h3>
        <div className="flex gap-1.5">
          {(
            [
              ['rain', CloudRain],
              ['clear', Sun],
            ] as const
          ).map(([w, Icon]) => (
            <button key={w} type="button" aria-pressed={weather === w} onClick={() => onWeather(w)} className="cy-btn flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm">
              <Icon className="h-4 w-4" /> {M[w]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({
  view,
  onView,
  visited,
  onResume,
  onTeleport,
  leave,
  debug,
  onDebug,
}: {
  view: 'first' | 'third';
  onView: (v: 'first' | 'third') => void;
  debug: boolean;
  onDebug: (on: boolean) => void;
  visited: number;
  onResume: () => void;
  onTeleport: (id: DistrictId) => void;
  leave: (href: string, variant: 'ai' | 'classic') => (e: React.MouseEvent) => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const [mute, setMute] = useState(isMuted);
  useEffect(() => onMuted(setMute), []);
  const heading = 'cy-mono mb-2 text-[0.65rem] uppercase tracking-[0.25em] text-[#5ef6ff]/70';
  return (
    <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]" onClick={onResume}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={M.title}
        onClick={(e) => e.stopPropagation()}
        className="game-zap cy-panel relative max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto p-5 md:p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="cy-mono text-[0.65rem] uppercase tracking-[0.3em] text-[#5ef6ff]/60">{H.title}</p>
            <h2 className="cy-red text-3xl font-semibold uppercase tracking-wide">{M.title}</h2>
          </div>
          {ITEMS.length > 0 && <span className="cy-mono cy-yellow text-xs tabular-nums">{fill(M.progress, { n: Math.min(visited, ITEMS.length), total: ITEMS.length })}</span>}
        </div>

        <button ref={first} type="button" onClick={onResume} className="cy-btn mt-5 flex w-full items-center justify-between px-4 py-3 text-base font-medium">
          <span>▶ {M.resume}</span>
          <span className="cy-key !h-6 text-[0.65rem]">ESC</span>
        </button>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section>
            <h3 className={heading}>{M.camera}</h3>
            <div className="mb-5 flex gap-1.5">
              {(
                [
                  ['first', Eye],
                  ['third', PersonStanding],
                ] as const
              ).map(([v, Icon]) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)} className="cy-btn flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm">
                  <Icon className="h-4 w-4" /> {M[v]}
                </button>
              ))}
            </div>

            <h3 className={heading}>{M.sound}</h3>
            <div className="mb-5 flex gap-1.5">
              {(
                [
                  [false, Volume2, M.soundOn],
                  [true, VolumeX, M.soundOff],
                ] as const
              ).map(([m, Icon, label]) => (
                <button key={label} type="button" aria-pressed={mute === m} onClick={() => setMuted(m)} className="cy-btn flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm">
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            <h3 className={heading}>{M.debug}</h3>
            <div className="mb-5 flex gap-1.5">
              {(
                [
                  [true, Bug, M.debugOn],
                  [false, BugOff, M.debugOff],
                ] as const
              ).map(([on, Icon, label]) => (
                <button key={label} type="button" aria-pressed={debug === on} onClick={() => onDebug(on)} className="cy-btn flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-sm">
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            <h3 className={heading}>{M.goTo}</h3>
            <ul className="grid grid-cols-2 gap-1.5">
              {DISTRICTS.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => onTeleport(d.id)} className="cy-btn flex w-full items-center gap-2 px-2.5 py-2 text-left text-sm">
                    <span aria-hidden className="h-2 w-2 shrink-0 rotate-45" style={{ background: NEON[d.id], boxShadow: `0 0 6px ${NEON[d.id]}` }} />
                    <span className="truncate">{d.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className={heading}>{M.controls}</h3>
            <ul className="grid gap-1.5">
              {CONTROLS.map((c) => (
                <li key={c.label} className="flex items-center gap-3">
                  <span className="cy-legend-key min-w-[4.2rem] justify-center">{c.key}</span>
                  <span className="text-sm text-[#d8fbff]/85">{c.label}</span>
                </li>
              ))}
            </ul>

            <h3 className={cn(heading, 'mt-5')}>{M.leave}</h3>
            <div className="flex flex-col gap-1.5">
              <Link href="/ai" onClick={leave('/ai', 'ai')} className="cy-btn px-3 py-2 text-sm">
                ← {M.backAi}
              </Link>
              <Link href="/" onClick={leave('/', 'classic')} className="cy-btn px-3 py-2 text-sm">
                ← {M.backClassic}
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
