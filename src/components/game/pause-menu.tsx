"use client";

/*
 * The pause menu: a player menu with five pages (Missions, Game, Sound, Controls, Graphics). On a wide screen it is a
 * panel with the pages listed down the left, the resume button above them and the links out of the game below; on a
 * phone it fills the screen, the pages become a row of tabs under the header, and the links out sit at the foot of
 * each page. Settings take effect at once and are remembered (settings.ts; volumes in lib/sfx.ts).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Home,
  Keyboard,
  Monitor,
  Play,
  Volume2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fill } from "@/components/ai/rich-text";
import copy from "@/data/game-page.json";
import {
  getVolumes,
  isMuted,
  onMuted,
  onVolumes,
  setMuted,
  setVolume,
  type Volumes,
} from "@/lib/sfx";
import { game } from "./state";
import { BOUNDS, DISTRICTS, ITEMS, type DistrictId } from "./world-data";
import { CURRENT } from "./maps";
import { setSettings, useSettings, type Settings } from "./settings";
import type { MissionState } from "./hud";

const P = copy.pause;
const Q = copy.missions;
const KEYS = copy.hud.controls;

type Page = keyof typeof P.pages;
const PAGES: { id: Page; Icon: typeof Home }[] = [
  { id: "missions", Icon: Home },
  { id: "game", Icon: Crosshair },
  { id: "sound", Icon: Volume2 },
  { id: "controls", Icon: Keyboard },
  { id: "graphics", Icon: Monitor },
];

/* ---------------------------------------------------------------- the missions, with their objectives */

type Mission = {
  key: string;
  title: string;
  objectives: { label: string; done: boolean }[];
  /** where Travel takes you (none for the weather) */
  to?: DistrictId;
};

function missions(): Mission[] {
  const list: Mission[] = (
    ["works", "journey", "library", "awards", "hobby"] as const
  )
    .filter((id) => DISTRICTS.some((d) => d.id === id))
    .map((id) => ({
      key: id,
      title: Q[id],
      to: id,
      objectives: ITEMS.filter((x) => x.district === id).map((x) => ({
        label: x.title,
        done: game.visited.has(x.id),
      })),
    }));
  if (DISTRICTS.length > 1) {
    const sections = DISTRICTS.map((d) => ({
      id: d.id,
      label: d.name,
      done: game.areas.has(d.id),
    }));
    list.push({
      key: "explore",
      title: Q.explore,
      to: sections.find((s) => !s.done)?.id,
      objectives: sections,
    });
  }
  list.push({
    key: "weather",
    title: Q.weather,
    objectives: [{ label: Q.weather, done: game.weatherChanged }],
  });
  return list;
}

const progress = (m: Mission) => ({
  n: m.objectives.filter((o) => o.done).length,
  total: m.objectives.length,
});

/** a small map of the town: the areas, where you are, and the mission's place with a dashed line to it */
function MissionMap({ to }: { to?: DistrictId }) {
  const W = BOUNDS.maxX - BOUNDS.minX;
  const D = BOUNDS.maxZ - BOUNDS.minZ;
  const target = DISTRICTS.find((d) => d.id === to);
  const px = game.player.x;
  const pz = game.player.z;
  const lines = [];
  for (let i = 1; i < 8; i++) {
    const x = BOUNDS.minX + (W * i) / 8;
    const z = BOUNDS.minZ + (D * i) / 8;
    lines.push(
      <line key={`x${i}`} x1={x} y1={BOUNDS.minZ} x2={x} y2={BOUNDS.maxZ} />,
      <line key={`z${i}`} x1={BOUNDS.minX} y1={z} x2={BOUNDS.maxX} y2={z} />,
    );
  }
  return (
    <svg
      viewBox={`${BOUNDS.minX} ${BOUNDS.minZ} ${W} ${D}`}
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
      aria-hidden
    >
      <rect
        x={BOUNDS.minX}
        y={BOUNDS.minZ}
        width={W}
        height={D}
        fill="#0a141a"
      />
      <g stroke="#1b2e37" strokeWidth={0.8}>
        {lines}
      </g>
      <g fill="none" stroke="#2d5866" strokeWidth={2}>
        {DISTRICTS.map((d) => (
          <rect
            key={d.id}
            x={d.x - d.w / 2}
            y={d.z - d.d / 2}
            width={d.w}
            height={d.d}
            rx={3}
          />
        ))}
      </g>
      {target && (
        <>
          <line
            x1={px}
            y1={pz}
            x2={target.x}
            y2={target.z}
            stroke="#5ef6ff"
            strokeWidth={2.2}
            strokeDasharray="5 5"
          />
          <circle
            cx={target.x}
            cy={target.z}
            r={16}
            fill="rgb(255 90 84 / 0.12)"
            stroke="rgb(255 90 84 / 0.6)"
            strokeWidth={1.5}
          />
          <rect
            x={target.x - 6}
            y={target.z - 6}
            width={12}
            height={12}
            fill="#ff5a54"
            transform={`rotate(45 ${target.x} ${target.z})`}
          />
        </>
      )}
      <circle cx={px} cy={pz} r={4.5} fill="#5ef6ff" />
    </svg>
  );
}

function MissionCard({
  m,
  i,
  featured,
  onTravel,
}: {
  m: Mission;
  i: number;
  featured: boolean;
  onTravel: (id: DistrictId) => void;
}) {
  const { n, total } = progress(m);
  const status =
    n >= total ? P.missions.done : n > 0 ? P.missions.progress : P.missions.new;
  const where = DISTRICTS.find((d) => d.id === m.to)?.name;
  const shown = featured ? 4 : 2;
  const travel = m.to && (
    <button
      type="button"
      onClick={() => onTravel(m.to!)}
      className="pm-chip inline-flex items-center gap-2 px-4 py-2 text-sm font-medium hover:bg-[#5ef6ff]/10"
    >
      {featured && where
        ? fill(P.missions.travel, { name: where })
        : P.missions.travelShort}{" "}
      <span aria-hidden>→</span>
    </button>
  );
  return (
    <li
      className={cn(
        "pm-card flex flex-col gap-4 p-4 sm:p-5 desk:flex-row desk:items-center",
        featured && "border-[#2f5563]",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="cy-mono text-[0.68rem] uppercase tracking-[0.2em] text-[#8fb3bd]">
          {String(i + 1).padStart(2, "0")} /{" "}
          <span
            className={
              n >= total ? "text-[#5ef6ff]" : n > 0 ? "text-[#f3e600]" : ""
            }
          >
            {status}
          </span>{" "}
          · {fill(P.missions.objectives, { n, total })}
        </p>
        <h3
          className={cn(
            "mt-1.5 font-semibold text-[#eef8fa]",
            featured ? "text-xl sm:text-2xl" : "text-lg sm:text-xl",
          )}
        >
          {m.title}
        </h3>
        <ul className="mt-2 grid gap-1">
          {m.objectives.slice(0, shown).map((o, k) => (
            <li
              key={k}
              className={cn(
                "flex items-center gap-2.5 text-sm",
                o.done ? "text-[#8fb3bd]" : "text-[#d8e9ee]",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border",
                  o.done
                    ? "border-[#5ef6ff] text-[#5ef6ff]"
                    : "border-[#4d6873]",
                )}
              >
                {o.done && (
                  <svg
                    viewBox="0 0 10 10"
                    className="h-2.5 w-2.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                  >
                    <path d="M2 5.2l2 2 4-4.4" />
                  </svg>
                )}
              </span>
              <span className="truncate">{o.label}</span>
              <span className="sr-only">{o.done ? P.missions.done : ""}</span>
            </li>
          ))}
          {m.objectives.length > shown && (
            <li className="pl-6 text-xs text-[#8fb3bd]">
              {fill(P.missions.more, { n: m.objectives.length - shown })}
            </li>
          )}
        </ul>
        {m.key === "weather" && n < total && (
          <p className="mt-2 text-xs text-[#8fb3bd]">
            {P.missions.weatherHint}
          </p>
        )}
        {featured && travel && <div className="mt-4">{travel}</div>}
      </div>
      {featured ? (
        m.to && (
          <div className="h-36 w-full shrink-0 overflow-hidden rounded-md border border-[#1d3440] sm:h-40 desk:w-[min(46%,22rem)]">
            <MissionMap to={m.to} />
          </div>
        )
      ) : (
        <div className="flex shrink-0 flex-col items-start gap-2 desk:items-end">
          {where && (
            <span className="cy-mono text-[0.68rem] uppercase tracking-[0.2em] text-[#8fb3bd]">
              {where}
            </span>
          )}
          {travel}
        </div>
      )}
    </li>
  );
}

/* ---------------------------------------------------------------- controls */

function Row({
  label,
  hint,
  children,
  disabled,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5",
        disabled && "opacity-55",
      )}
    >
      <div className="min-w-[12rem] flex-1">
        <p className="text-base text-[#eef8fa]">{label}</p>
        {hint && <p className="mt-0.5 text-sm text-[#93aeb6]">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "cy-mono w-7 text-right text-xs tracking-widest",
          on ? "text-[#5ef6ff]" : "text-[#93aeb6]",
        )}
      >
        {on ? "ON" : "OFF"}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="pm-switch shrink-0 disabled:cursor-not-allowed"
      />
    </div>
  );
}

function Slider({
  value,
  min,
  max,
  step,
  onChange,
  text,
  label,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  text: string;
  label: string;
  disabled?: boolean;
}) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex w-full items-center gap-4 xl:w-auto">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        className="pm-range w-full flex-1 xl:w-64 xl:flex-none"
        style={{ ["--p" as string]: `${p}%` }}
      />
      <span className="cy-mono w-14 text-right text-sm tabular-nums text-[#eef8fa]">
        {text}
      </span>
    </div>
  );
}

function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label={label}
      value={String(value)}
      disabled={disabled}
      onChange={(e) =>
        onChange(options.find(([v]) => String(v) === e.target.value)![0])
      }
      className="pm-select w-full text-sm sm:w-60"
    >
      {options.map(([v, t]) => (
        <option key={String(v)} value={String(v)}>
          {t}
        </option>
      ))}
    </select>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="pm-kicker mb-3 text-[0.7rem]">{title}</h3>
      <div className="pm-card">{children}</div>
    </section>
  );
}

function Heading({
  kicker,
  title,
  intro,
  cursor,
}: {
  kicker: string;
  title: string;
  intro: string;
  cursor?: boolean;
}) {
  return (
    <header>
      <p className="pm-kicker cy-mono">{kicker}</p>
      <h2
        className={cn(
          "mt-2 text-3xl font-bold tracking-tight text-[#f3fbfd] sm:text-4xl desk:text-[2.75rem]",
          cursor && "pm-cursor",
        )}
      >
        {title}
      </h2>
      <p className="mt-3 text-sm text-[#a9c0c6] sm:text-base">{intro}</p>
    </header>
  );
}

/* ---------------------------------------------------------------- the pages */

function GamePage({
  view,
  onView,
  s,
}: {
  view: "first" | "third";
  onView: (v: "first" | "third") => void;
  s: Settings;
}) {
  const G = P.game;
  return (
    <>
      <Heading kicker={G.kicker} title={G.title} intro={G.intro} cursor />
      <Group title={G.camera}>
        <Row label={G.view} hint={G.viewHint}>
          <div
            className="pm-seg flex w-full p-1 sm:w-auto"
            role="group"
            aria-label={G.view}
          >
            {(["first", "third"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => onView(v)}
                className="flex-1 whitespace-nowrap px-4 py-2 text-sm sm:flex-none"
              >
                {copy.menu[v]}
              </button>
            ))}
          </div>
        </Row>
      </Group>
      <Group title={G.overlay}>
        <Row label={G.debug} hint={G.debugHint}>
          <Toggle
            label={G.debug}
            on={s.debug}
            onChange={(v) => setSettings({ debug: v })}
          />
        </Row>
        {(
          [
            ["showFps", G.fps, G.fpsHint],
            ["showCoords", G.coords, G.coordsHint],
            ["showLook", G.look, G.lookHint],
          ] as const
        ).map(([k, label, hint]) => (
          <Row key={k} label={label} hint={hint} disabled={!s.debug}>
            <Toggle
              label={label}
              on={s[k]}
              disabled={!s.debug}
              onChange={(v) => setSettings({ [k]: v })}
            />
          </Row>
        ))}
      </Group>
      <p className="mt-4 text-sm text-[#93aeb6]">{G.note}</p>
    </>
  );
}

function SoundPage() {
  const S = P.sound;
  const [vol, setVol] = useState<Volumes>(getVolumes);
  const [mute, setMute] = useState(isMuted);
  useEffect(() => onVolumes(setVol), []);
  useEffect(() => onMuted(setMute), []);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <>
      <Heading kicker={S.kicker} title={S.title} intro={S.intro} />
      <Group title={S.mix}>
        {(
          [
            ["master", S.master, S.masterHint],
            ["fx", S.fx, S.fxHint],
            ["ambient", S.ambient, S.ambientHint],
          ] as const
        ).map(([k, label, hint]) => (
          <Row key={k} label={label} hint={hint}>
            <Slider
              label={label}
              value={vol[k]}
              min={0}
              max={1}
              step={0.05}
              text={pct(vol[k])}
              onChange={(v) => setVolume(k, v)}
            />
          </Row>
        ))}
      </Group>
      <Group title={S.playback}>
        <Row label={S.mute} hint={S.muteHint}>
          <Toggle label={S.mute} on={mute} onChange={setMuted} />
        </Row>
      </Group>
    </>
  );
}

function ControlsPage({ touch }: { touch: boolean }) {
  const C = P.controls;
  const groups = touch
    ? [
        { title: C.touch, list: C.touchList },
        { title: C.keyboard, list: KEYS },
      ]
    : [{ title: C.group, list: KEYS }];
  return (
    <>
      <Heading
        kicker={C.kicker}
        title={C.title}
        intro={touch ? C.introTouch : C.intro}
      />
      {groups.map((g) => (
        <Group key={g.title} title={g.title}>
          {g.list.map((c) => (
            <div
              key={c.label}
              className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
            >
              <span className="text-base text-[#eef8fa]">{c.label}</span>
              <span className="pm-chip cy-mono shrink-0 px-3 py-1.5 text-xs tracking-[0.2em]">
                {c.key === "WASD" ? "W A S D" : c.key}
              </span>
            </div>
          ))}
        </Group>
      ))}
    </>
  );
}

function GraphicsPage({ s, autoLow }: { s: Settings; autoLow: boolean }) {
  const G = P.graphics;
  const low = s.quality === "auto" ? autoLow : s.quality === "low";
  // full screen where the browser allows it (not on iPhone Safari)
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const f = () => setFull(!!document.fullscreenElement);
    f();
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const setMode = (m: "windowed" | "full") => {
    if (m === "full" && !document.fullscreenElement)
      void document.documentElement.requestFullscreen?.().catch(() => {});
    if (m === "windowed" && document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
  };
  return (
    <>
      <Heading kicker={G.kicker} title={G.title} intro={G.intro} />
      <Group title={G.display}>
        {canFull && (
          <Row label={G.mode} hint={G.modeHint}>
            <Select
              label={G.mode}
              value={full ? "full" : "windowed"}
              options={[
                ["windowed", G.windowed],
                ["full", G.fullscreen],
              ]}
              onChange={setMode}
            />
          </Row>
        )}
        <Row label={G.fps} hint={G.fpsHint}>
          <Select<Settings["fpsCap"]>
            label={G.fps}
            value={s.fpsCap}
            options={[
              [30, "30 FPS"],
              [60, "60 FPS"],
              [0, G.unlimited],
            ]}
            onChange={(v) => setSettings({ fpsCap: v })}
          />
        </Row>
        <Row label={G.dof} hint={low ? G.dofOff : G.dofHint} disabled={low}>
          <Toggle
            label={G.dof}
            on={s.dof && !low}
            disabled={low}
            onChange={(v) => setSettings({ dof: v })}
          />
        </Row>
        <Row label={G.focus} hint={G.focusHint} disabled={low || !s.dof}>
          <Slider
            label={G.focus}
            value={s.focus}
            min={0}
            max={150}
            step={5}
            disabled={low || !s.dof}
            text={s.focus ? `${s.focus} m` : G.auto}
            onChange={(v) => setSettings({ focus: v })}
          />
        </Row>
        <Row label={G.aperture} hint={G.apertureHint} disabled={low || !s.dof}>
          <Slider
            label={G.aperture}
            value={s.aperture}
            min={0.5}
            max={6}
            step={0.25}
            disabled={low || !s.dof}
            text={s.aperture.toFixed(2)}
            onChange={(v) => setSettings({ aperture: v })}
          />
        </Row>
      </Group>
      <Group title={G.quality}>
        <Row label={G.preset} hint={G.presetHint}>
          <Select<Settings["quality"]>
            label={G.preset}
            value={s.quality}
            options={[
              ["auto", fill(G.autoDev, { q: autoLow ? G.low : G.high })],
              ["high", G.high],
              ["low", G.low],
            ]}
            onChange={(v) => setSettings({ quality: v })}
          />
        </Row>
      </Group>
    </>
  );
}

function MissionsPage({
  onTeleport,
}: {
  onTeleport: (id: DistrictId) => void;
}) {
  const M = P.missions;
  const list = missions();
  const featured = list.findIndex((m) => progress(m).n < progress(m).total);
  return (
    <>
      <Heading kicker={M.kicker} title={M.title} intro={M.intro} cursor />
      <div className="mb-3 mt-7 flex items-baseline justify-between">
        <h3 className="pm-kicker text-[0.7rem]">{M.list}</h3>
        <span className="pm-kicker cy-mono text-[0.7rem]">
          {fill(M.count, { n: String(list.length).padStart(2, "0") })}
        </span>
      </div>
      <ol className="grid gap-3">
        {list.map((m, i) => (
          <MissionCard
            key={m.key}
            m={m}
            i={i}
            featured={i === featured}
            onTravel={onTeleport}
          />
        ))}
      </ol>
    </>
  );
}

/* ---------------------------------------------------------------- the menu */

export default function PauseMenu({
  view,
  onView,
  missions: progressState,
  onResume,
  onTeleport,
  leave,
  touch,
}: {
  view: "first" | "third";
  onView: (v: "first" | "third") => void;
  /** progress, so the mission log re-renders when it changes */
  missions: MissionState;
  onResume: () => void;
  onTeleport: (id: DistrictId) => void;
  leave: (
    href: string,
    variant: "ai" | "classic",
  ) => (e: React.MouseEvent) => void;
  touch: boolean;
}) {
  void progressState;
  const [page, setPage] = useState<Page>("missions");
  const s = useSettings();
  const resume = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    resume.current?.focus();
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [page]);
  // the phone tab row: which edges have more tabs past them, and keeping the chosen tab in view
  const tabs = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const edges = () => {
    const el = tabs.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) =>
      m.left === left && m.right === right ? m : { left, right },
    );
  };
  useEffect(() => {
    edges();
    window.addEventListener("resize", edges);
    return () => window.removeEventListener("resize", edges);
  }, []);
  useEffect(() => {
    const el = tabs.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    const l = tab.offsetLeft - 48;
    const r = tab.offsetLeft + tab.offsetWidth + 48 - el.clientWidth;
    if (el.scrollLeft > l) el.scrollTo({ left: l });
    else if (el.scrollLeft < r) el.scrollTo({ left: r });
  }, [page]);
  const [autoLow, setAutoLow] = useState(false);
  useEffect(() => {
    setAutoLow(
      window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 700,
    );
  }, []);

  const leaveLinks = (
    <div className="grid gap-2.5">
      {(
        [
          ["/ai", "ai", copy.menu.backAi],
          ["/", "classic", copy.menu.backClassic],
        ] as const
      ).map(([href, v, label]) => (
        <Link
          key={v}
          href={href}
          onClick={leave(href, v)}
          className="pm-out flex items-center justify-between px-4 py-3 text-[0.95rem]"
        >
          {label} <ArrowUpRight className="h-4 w-4 opacity-80" />
        </Link>
      ))}
    </div>
  );

  return (
    <div
      className="pm-root pointer-events-auto absolute inset-0 z-30 flex flex-col text-[#d8fbff] desk:p-6 desk:lg:px-12 desk:lg:py-8"
      onClick={onResume}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="game-zap mx-auto flex h-full min-h-0 w-full max-w-[1200px] flex-col"
      >
        {/* top bar: the world, and the paused badge (a close button on phones) */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1d3440] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] desk:border-0 desk:px-0 desk:pb-6 desk:pt-0">
          <div className="flex min-w-0 items-center gap-3 desk:gap-4">
            <span className="cy-mono grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[#2a4552] bg-[#0f1d26] text-sm text-[#5ef6ff] desk:h-12 desk:w-12">
              {P.badge}
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold uppercase tracking-[0.18em] text-[#f3fbfd] desk:text-lg">
                {CURRENT.name}
              </p>
              <p className="cy-mono truncate text-[0.62rem] uppercase tracking-[0.18em] text-[#93aeb6] desk:text-xs">
                {P.world} / {P.worldSub}
              </p>
            </div>
          </div>
          <p className="cy-mono hidden items-center gap-2.5 rounded-md border border-[#2a4552] bg-[#0f1d26] px-4 py-2.5 text-xs uppercase tracking-[0.2em] text-[#d8e9ee] desk:flex">
            <span
              aria-hidden
              className="h-2 w-2 rounded-full bg-[#ff5a54] shadow-[0_0_8px_#ff5a54]"
            />
            {P.status}
          </p>
          <button
            type="button"
            onClick={onResume}
            aria-label={P.resume}
            className="pm-out grid h-10 w-10 shrink-0 place-items-center desk:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="pm-panel flex min-h-0 flex-1 flex-col overflow-hidden desk:flex-row desk:rounded-2xl">
          {/* the page list: a sidebar on a wide screen, a row of tabs on a phone */}
          <nav className="pm-side cy-scroll flex shrink-0 flex-col desk:w-[17rem] desk:overflow-y-auto desk:border-r desk:border-[#1d3440] desk:p-6 desk:lg:w-[19rem] desk:lg:p-8">
            <div className="hidden desk:block">
              <p className="pm-kicker cy-mono">{P.kicker}</p>
              <h1
                id={titleId}
                className="cy-red mt-2 text-4xl font-bold uppercase desk:lg:text-5xl"
              >
                {copy.menu.title}
              </h1>
            </div>
            <div className="flex items-center gap-3 px-4 pt-3 desk:mt-6 desk:block desk:px-0 desk:pt-0 [@media(min-height:860px)]:desk:mt-10">
              <h1
                className="cy-red text-xl font-bold uppercase desk:hidden"
                aria-hidden
              >
                {copy.menu.title}
              </h1>
              <button
                ref={resume}
                type="button"
                onClick={onResume}
                className="pm-resume ml-auto flex items-center gap-3 px-4 py-2.5 text-base font-semibold desk:ml-0 desk:w-full desk:py-3.5 desk:text-lg"
              >
                <Play className="h-4 w-4 fill-current" />
                <span className="flex-1 text-left">{P.resume}</span>
                <span className="cy-mono hidden text-xs opacity-80 desk:inline">
                  ESC
                </span>
              </button>
            </div>
            <div className="relative mt-3 desk:mt-4">
              <ul
                ref={tabs}
                role="tablist"
                aria-label={P.kicker}
                onScroll={edges}
                onWheel={(e) => {
                  // on a phone layout in a desktop browser, the mouse wheel scrolls the row sideways
                  const el = tabs.current;
                  if (
                    !el ||
                    el.scrollWidth <= el.clientWidth ||
                    Math.abs(e.deltaX) > Math.abs(e.deltaY)
                  )
                    return;
                  el.scrollLeft += e.deltaY;
                }}
                className="pm-tabs flex touch-pan-x snap-x scroll-px-4 gap-1.5 overflow-x-auto scroll-smooth px-4 pb-3 desk:flex-col desk:gap-1 desk:overflow-visible desk:p-0"
              >
                {PAGES.map(({ id, Icon }) => (
                  <li key={id} className="shrink-0 snap-start">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={page === id}
                      aria-current={page === id ? "page" : undefined}
                      onClick={() => setPage(id)}
                      className="pm-nav flex w-full items-center gap-2.5 whitespace-nowrap px-3.5 py-2 text-sm desk:gap-3.5 desk:px-4 desk:py-3 desk:text-lg"
                    >
                      <Icon className="h-4 w-4 desk:h-5 desk:w-5" />
                      <span className="flex-1 text-left">{P.pages[id]}</span>
                      {page === id && (
                        <ChevronRight className="hidden h-4 w-4 desk:block" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              {/* phones: fades and arrows at an edge with more tabs past it */}
              {(
                [
                  [
                    "left",
                    more.left,
                    ChevronLeft,
                    "left-0 bg-gradient-to-r pl-1.5",
                  ],
                  [
                    "right",
                    more.right,
                    ChevronRight,
                    "right-0 justify-end bg-gradient-to-l pr-1.5",
                  ],
                ] as const
              ).map(([side, show, Icon, pos]) => (
                <button
                  key={side}
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  onClick={() =>
                    tabs.current?.scrollBy({
                      left:
                        (side === "left" ? -1 : 1) *
                        tabs.current.clientWidth *
                        0.6,
                    })
                  }
                  className={cn(
                    "absolute top-0 flex h-[calc(100%-0.75rem)] w-12 items-center from-[#0c1820] via-[#0c1820]/90 to-transparent text-[#5ef6ff] transition-opacity desk:hidden",
                    pos,
                    show ? "opacity-100" : "pointer-events-none opacity-0",
                  )}
                >
                  <Icon className="h-5 w-5" />
                </button>
              ))}
            </div>
            <div className="mt-auto hidden pt-6 desk:block">
              <p className="pm-kicker cy-mono mb-3">{P.leave}</p>
              {leaveLinks}
            </div>
          </nav>

          {/* the page */}
          <div
            ref={body}
            role="tabpanel"
            aria-label={P.pages[page]}
            className="cy-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[#1d3440] px-4 py-6 sm:px-6 desk:border-0 desk:px-8 desk:py-8 desk:lg:px-12 desk:lg:py-10"
          >
            {page === "missions" && <MissionsPage onTeleport={onTeleport} />}
            {page === "game" && <GamePage view={view} onView={onView} s={s} />}
            {page === "sound" && <SoundPage />}
            {page === "controls" && <ControlsPage touch={touch} />}
            {page === "graphics" && <GraphicsPage s={s} autoLow={autoLow} />}
            <div className="mt-10 border-t border-[#1d3440] pt-6 desk:hidden">
              <p className="pm-kicker cy-mono mb-3">{P.leave}</p>
              {leaveLinks}
            </div>
          </div>
        </div>

        {/* the foot: how to resume */}
        <div className="hidden items-center justify-between pt-5 desk:flex">
          <p className="flex items-center gap-3 text-sm text-[#d8e9ee]">
            <span className="cy-mono rounded-md border border-[#2a4552] px-3 py-1.5 text-xs text-[#5ef6ff]">
              ESC
            </span>
            {P.resume}
          </p>
          <p className="cy-mono text-xs uppercase tracking-[0.2em] text-[#93aeb6]">
            {P.footer}
          </p>
        </div>
      </div>
    </div>
  );
}
