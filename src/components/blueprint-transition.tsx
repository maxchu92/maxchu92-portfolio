'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { shareTechMono as tech } from '@/fonts';
import copy from '@/data/ai-page.json';

/*
 * Transitions between the classic site and the AI site, as a transition out (only when a link or
 * button is clicked: the page is still there to animate) and a transition in (always, including
 * browser back/forward, which change page directly).
 *
 *   Classic → AI   out: rainbow glow (ai-transition.tsx)      in: blueprint drafting of the AI page
 *   AI → Classic   out: blueprint drafting of the AI page     in: blueprint drafting of the classic page
 *
 * The sheet is plain DOM on <body>, so it survives the route change. On the destination,
 * BlueprintArrival erases any outgoing drawing, traces the real page under the sheet, drafts it
 * line by line, then fades the sheet away so the page fades in.
 */

// technical-drawing lettering for the title block
const ID = 'blueprint-sheet';
export const SHEET_MS = 650; // sheet (and the fading page under it) fully in, then navigate
const LEAVING_AI = 'bp-leaving-ai'; // on <html> while the AI site fades out under the sheet
const DRAW_SPREAD_MS = 650; // top-to-bottom stagger of the drafted lines (transition in)
const OUT_SPREAD_MS = 450; // quicker stagger when drafting the page we are leaving (transition out)
const ERASE_MS = 350; // the outgoing page's drawing is erased before the new one is drafted
const DRAW_MS = 460; // one line
const REVEAL_MS = 950;
const LETTER_GAP_MS = 80; // big lettering: from one letter to the next
const LETTERING_HOLD_MS = 450; // and a little longer on the sheet, to be read
const MAX_SHAPES = 140;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const r1 = (n: number) => Math.round(n * 10) / 10;

export type SheetVariant = 'classic' | 'ai';

const TITLES = { classic: copy.nav.blueprint, ai: copy.nav.blueprintAi };

function sheetMarkup(variant: SheetVariant) {
  const t = TITLES[variant];
  return `
    <div class="bp-bg"><div class="bp-grid"></div></div>
    <div class="bp-frame"></div>
    <div class="bp-title ${tech.className}">
      <div class="bp-title__name">${esc(t.title)}</div>
      <div class="bp-title__row"><span>${esc(t.sheet)}</span><span>${esc(t.rev)}</span></div>
      <div class="bp-title__row"><span>${esc(t.drawn)}</span><span>${esc(t.scale)}</span></div>
    </div>`;
}

/**
 * Lay a drafting sheet over the current page. It is plain DOM on <body>, so it survives the route
 * change; <BlueprintArrival target=…/> on the destination page drafts that page and lifts it off.
 */
export function openSheet(variant: SheetVariant, target: string, opts: { instant?: boolean; morph?: boolean } = {}) {
  const existing = document.getElementById(ID);
  // reuse a sheet already heading to the same page; replace one that is fading out or going elsewhere
  if (existing && existing.dataset.target === target && !existing.classList.contains('is-revealing')) return existing;
  existing?.remove();
  const el = document.createElement('div');
  el.id = ID;
  el.className = `blueprint-sheet blueprint-sheet--${variant}${opts.instant ? ' is-instant' : ''}${opts.morph ? ' is-morph' : ''}`;
  el.dataset.target = target;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = sheetMarkup(variant);
  document.body.appendChild(el);
  // safety net: never leave the sheet up if navigation fails
  setTimeout(() => document.getElementById(ID) === el && !el.classList.contains('is-revealing') && reveal(el), 8000);
  return el;
}

type Shape = { d: string; y: number; x: number; cls: string };

/* checks ancestors too (opacity-0 drawers, hidden menus); falls back to the element itself */
const visible = (el: Element) => {
  if ('checkVisibility' in el) return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const cs = getComputedStyle(el as Element);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
};

/* jump the classic page's entrance animations to their end state (it is hidden under the sheet),
   so we trace where things will settle, not where they are mid-slide */
function settleAnimations() {
  for (const a of document.getAnimations()) {
    try {
      if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    } catch {}
  }
}

/** Trace what is on screen right now on the classic page into drafting strokes. */
function traceLayout(sheet: HTMLElement): Shape[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const inView = (r: DOMRect) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  const shapes: Shape[] = [];

  // header rule
  const header = document.querySelector('header');
  if (header) {
    const r = header.getBoundingClientRect();
    if (inView(r)) shapes.push({ d: `M0 ${r1(r.bottom)} H${vw}`, y: r.bottom, x: 0, cls: 'bp-faint' });
  }

  // images: frame with construction diagonals
  document.querySelectorAll('img').forEach((img) => {
    if (sheet.contains(img) || !visible(img)) return;
    const r = img.getBoundingClientRect();
    // only images that sit fully across the screen width (skips off-canvas drawers and carousels)
    if (!inView(r) || r.left < -1 || r.right > vw + 1) return;
    const { left: x, top: y, width: w, height: h } = r;
    if (w < 28 && h < 28) return; // icons are covered by their buttons
    // decorative images (empty alt) get a light outline only; real pictures get a frame and diagonals
    if (img.getAttribute('alt') === '') {
      shapes.push({ d: `M${r1(x)} ${r1(y)} h${r1(w)} v${r1(h)} h${r1(-w)} Z`, y, x, cls: 'bp-faint' });
      return;
    }
    shapes.push({ d: `M${r1(x)} ${r1(y)} h${r1(w)} v${r1(h)} h${r1(-w)} Z`, y, x, cls: 'bp-base' });
    shapes.push({ d: `M${r1(x)} ${r1(y)} l${r1(w)} ${r1(h)} M${r1(x + w)} ${r1(y)} l${r1(-w)} ${r1(h)}`, y: y + 20, x, cls: 'bp-faint' });
  });

  // buttons and pill links: rounded outlines (small square ones as circles)
  document.querySelectorAll('button, a').forEach((el) => {
    if (sheet.contains(el) || !visible(el)) return;
    const r = el.getBoundingClientRect();
    if (!inView(r) || r.width > vw * 0.6 || r.left < -1 || r.right > vw + 1) return;
    const { left: x, top: y, width: w, height: h } = r;
    if (Math.abs(w - h) < 4 && w <= 56) {
      const c = w / 2 - 2;
      shapes.push({ d: `M${r1(x + w / 2 - c)} ${r1(y + h / 2)} a${r1(c)} ${r1(c)} 0 1 0 ${r1(2 * c)} 0 a${r1(c)} ${r1(c)} 0 1 0 ${r1(-2 * c)} 0`, y, x, cls: 'bp-base' });
      return;
    }
    const cs = getComputedStyle(el);
    const outlined = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderTopLeftRadius) > 8 || cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
    if (!outlined || h > 80) return;
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 6, h / 2);
    shapes.push({
      d: `M${r1(x + rad)} ${r1(y)} H${r1(x + w - rad)} A${r1(rad)} ${r1(rad)} 0 0 1 ${r1(x + w)} ${r1(y + rad)} V${r1(y + h - rad)} A${r1(rad)} ${r1(rad)} 0 0 1 ${r1(x + w - rad)} ${r1(y + h)} H${r1(x + rad)} A${r1(rad)} ${r1(rad)} 0 0 1 ${r1(x)} ${r1(y + h - rad)} V${r1(y + rad)} A${r1(rad)} ${r1(rad)} 0 0 1 ${r1(x + rad)} ${r1(y)} Z`,
      y,
      x,
      cls: 'bp-faint',
    });
  });

  // text: lettering guide lines (cap line + baseline) for every rendered line of text
  const lines: { x1: number; x2: number; top: number; bottom: number }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.textContent?.trim() && n.parentElement && !sheet.contains(n) && !n.parentElement.closest('[data-blueprint-text]') && visible(n.parentElement)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });
  const range = document.createRange();
  for (let n = walker.nextNode(); n && lines.length < MAX_SHAPES; n = walker.nextNode()) {
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) {
      if (!inView(r) || r.width < 3) continue;
      const same = lines.find((l) => Math.abs(l.top - r.top) < 3 && Math.abs(l.bottom - r.bottom) < 3 && r.left - l.x2 < 14 && l.x1 - r.right < 14);
      if (same) {
        same.x1 = Math.min(same.x1, r.left);
        same.x2 = Math.max(same.x2, r.right);
      } else lines.push({ x1: r.left, x2: r.right, top: r.top, bottom: r.bottom });
    }
  }
  for (const l of lines) {
    const h = l.bottom - l.top;
    const cap = l.top + h * 0.22;
    const base = l.top + h * 0.8;
    shapes.push({ d: `M${r1(l.x1)} ${r1(cap)} H${r1(l.x2)}`, y: l.top, x: l.x1, cls: 'bp-guide' });
    shapes.push({ d: `M${r1(l.x1)} ${r1(base)} H${r1(l.x2)}`, y: l.top + 1, x: l.x1, cls: 'bp-base' });
  }

  return shapes.slice(0, MAX_SHAPES * 2);
}

/**
 * Text marked data-blueprint-text is drawn as real lettering: guide lines, the outline of every letter, then pencil
 * hatching. Each letter is measured on the page, so the drawing lies exactly on what the sheet uncovers.
 * `pace` below 1 draws it faster, for the shorter transition out.
 */
function drawLettering(layer: HTMLElement, pace: number) {
  const vh = window.innerHeight;
  const pen = document.createElement('canvas').getContext('2d');
  document.querySelectorAll<HTMLElement>('[data-blueprint-text]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const node = el.firstChild;
    if (!pen || !(node instanceof Text) || r.width < 2 || r.bottom < 0 || r.top > vh || !visible(el)) return;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    pen.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = pen.measureText('M');
    const base = r.top + (r.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    const cap = base - m.actualBoundingBoxAscent;

    const range = document.createRange();
    const letters = Array.from(node.data).map((c, i) => {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      return { c, x: range.getBoundingClientRect().left };
    }).filter(({ c }) => c.trim());
    const from = letters[0]?.x ?? r.left;
    range.selectNodeContents(node);
    const to = range.getBoundingClientRect().right;

    const rules = [cap, (cap + base) / 2, base]
      .map((y, i) => `<path d="M${r1(from - size * 0.12)} ${r1(y)} H${r1(to + size * 0.12)}" pathLength="1" class="bp-line ${i === 1 ? 'bp-faint' : 'bp-guide'}" style="animation-delay:${i * 60}ms"/>`)
      .join('');
    const glyphs = letters
      .map(({ c, x }, i) => {
        const at = (dx: number, dy: number, cls: string, wait: number) =>
          `<text x="${r1(x + dx)}" y="${r1(base + dy)}" class="${cls}" style="animation-delay:${Math.round((120 + i * LETTER_GAP_MS + wait) * pace)}ms">${esc(c)}</text>`;
        // hatching underneath, a second looser stroke, then the outline
        return at(0, 0, 'bp-hatch', 480) + at(size * 0.008, -size * 0.006, 'bp-letter bp-letter--loose', 140) + at(0, 0, 'bp-letter', 0);
      })
      .join('');
    const step = r1(Math.max(5, size * 0.035));
    layer.insertAdjacentHTML(
      'beforeend',
      `<svg class="bp-lettering" aria-hidden="true">
        <defs><pattern id="bp-hatching" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V${step}" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.5"/></pattern></defs>
        ${rules}<g>${glyphs}</g></svg>`
    );
    const g = layer.lastElementChild!.querySelector('g')!;
    // the dash must be longer than the longest outline of any letter
    g.style.setProperty('--pace', String(pace));
    g.style.setProperty('--pen', `${Math.ceil(size * 7)}px`);
    for (const k of ['font-family', 'font-size', 'font-weight', 'font-stretch', 'font-style', 'font-variation-settings', 'font-feature-settings'])
      g.style.setProperty(k, cs.getPropertyValue(k));
  });
}

/** Trace the page currently on screen and draft it on the sheet, as one layer. */
function draft(sheet: HTMLElement, spread = DRAW_SPREAD_MS) {
  const shapes = traceLayout(sheet);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const layer = document.createElement('div');
  layer.className = 'bp-layer';
  sheet.appendChild(layer);
  const paths = shapes
    .map((s) => {
      const delay = Math.round((Math.max(0, s.y) / vh) * spread + (Math.max(0, s.x) / vw) * 120);
      return `<path d="${s.d}" pathLength="1" class="bp-line ${s.cls}" style="animation-delay:${delay}ms"/>`;
    })
    .join('');
  layer.insertAdjacentHTML(
    'beforeend',
    `<svg class="bp-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`
  );

  drawLettering(layer, spread / DRAW_SPREAD_MS);

  // artwork marked data-blueprint is copied onto the sheet and its outlines drawn line by line
  document.querySelectorAll<SVGSVGElement>('svg[data-blueprint]').forEach((art) => {
    const r = art.getBoundingClientRect();
    if (r.width < 2 || r.bottom < 0 || r.top > vh || !visible(art)) return;
    const copyEl = art.cloneNode(true) as SVGSVGElement;
    copyEl.removeAttribute('class');
    copyEl.setAttribute('class', 'bp-art');
    copyEl.setAttribute('style', `left:${r1(r.left)}px;top:${r1(r.top)}px;width:${r1(r.width)}px;height:${r1(r.height)}px`);
    const originals = art.querySelectorAll('polygon, path, circle, line, polyline, rect, ellipse');
    copyEl.querySelectorAll('polygon, path, circle, line, polyline, rect, ellipse').forEach((shape, i) => {
      const cs = getComputedStyle(originals[i]);
      const shown = Number(cs.strokeOpacity) * (cs.stroke === 'none' ? 0 : 1) > 0.05 || Number(cs.fillOpacity) * (cs.fill === 'none' ? 0 : 1) > 0.05;
      if (!shown) return shape.remove();
      ['fill', 'stroke', 'style', 'fill-opacity', 'stroke-opacity', 'stroke-width', 'opacity'].forEach((a) => shape.removeAttribute(a));
      shape.setAttribute('pathLength', '1');
      shape.setAttribute('class', 'bp-line');
      shape.setAttribute('style', `animation-delay:${Math.round(((r.top + r.height / 2) / vh) * spread * 0.6 + i * 25)}ms`);
    });
    copyEl.querySelectorAll('animate, animateTransform, animateMotion, text').forEach((n) => n.remove());
    layer.appendChild(copyEl);
  });
}

/** Erase drawings left from the transition out, so the new page is drafted on a clean sheet. */
function erase(sheet: HTMLElement) {
  const old = sheet.querySelectorAll('.bp-layer');
  old.forEach((l) => {
    l.classList.add('is-erasing');
    setTimeout(() => l.remove(), ERASE_MS);
  });
  return old.length > 0;
}

function reveal(sheet: HTMLElement) {
  document.documentElement.classList.remove(LEAVING_AI);
  sheet.classList.add('is-revealing');
  setTimeout(() => sheet.remove(), REVEAL_MS);
}

/** AI site: the "Back to Classic Site" link, with the drawing-board transition. */
export function BackToClassicLink({
  className,
  title,
  onNavigate,
}: {
  className?: string;
  title?: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    router.prefetch('/');
  }, [router]);

  const onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // let new-tab / new-window clicks behave normally
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    if (document.getElementById(ID)) return;
    onNavigate?.();
    // transition out: draft the AI page on the sheet (traced before it starts fading),
    // while the AI site fades away under the sheet, then change page
    // all three start in the same frame: the sheet fades in slowly, the AI site fades out, and the
    // drafting lines (drawn on top) trace it, so the page looks like it turns into its blueprint
    const sheet = openSheet('classic', '/', { morph: true });
    draft(sheet, OUT_SPREAD_MS);
    document.documentElement.classList.add(LEAVING_AI);
    setTimeout(() => router.push('/'), OUT_SPREAD_MS + 120 + DRAW_MS + 200);
  };

  return (
    <Link href="/" onClick={onClick} className={className} title={title}>
      {copy.nav.classicSite}
    </Link>
  );
}

/** Destination page: if we arrived under a sheet meant for this page, draft the real page on it, then reveal it. */
export function BlueprintArrival({ target }: { target: string }) {
  useEffect(() => {
    const sheet = document.getElementById(ID);
    if (!sheet || sheet.dataset.target !== target) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // wait for fonts and a settled layout so the tracing matches what will be revealed
    document.fonts.ready.then(() =>
      requestAnimationFrame(() =>
        timers.push(
          setTimeout(() => {
            if (cancelled) return;
            settleAnimations();
            const wait = erase(sheet) ? ERASE_MS : 0;
            timers.push(
              setTimeout(() => {
                if (cancelled) return;
                draft(sheet);
                const hold = sheet.querySelector('.bp-lettering') ? LETTERING_HOLD_MS : 0;
                timers.push(setTimeout(() => reveal(sheet), DRAW_SPREAD_MS + 120 + DRAW_MS + 250 + hold));
              }, wait)
            );
          }, 120)
        )
      )
    );
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [target]);
  return null;
}

const isAi = (path: string) => path === '/ai' || path.startsWith('/ai/');

/**
 * Browser back/forward between the classic site and the AI site. The browser changes page at once,
 * so there is no transition out (no glow, no drafting of the page being left): we only lay a blank
 * sheet over it so the destination can play its transition in (BlueprintArrival).
 * Mounted once in the root layout.
 */
export function BlueprintHistory() {
  const pathname = usePathname();
  const current = useRef(pathname);
  useEffect(() => {
    current.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const onPop = () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const from = current.current;
      const to = window.location.pathname;
      // runs before React renders the new route; the sheet goes up at once (no fade-in), because
      // the old page is about to be swapped out and would otherwise flash the new one
      if (!isAi(from) && isAi(to)) openSheet('ai', '/ai', { instant: true });
      else if ((isAi(from) || from === '/game') && to === '/') openSheet('classic', '/', { instant: true });
      // into /game the town's own swoop-in is the in-phase; nothing to open here
      document.documentElement.classList.remove('to-game');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return null;
}
