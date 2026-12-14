'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Share_Tech_Mono } from 'next/font/google';
import copy from '@/data/ai-page.json';

/*
 * AI site → classic site, as if going back to the drawing board.
 *
 * 1. AI page: a sheet of drafting paper (in the classic site's own black/white colours) covers the
 *    page, its border and title block are drawn, then we navigate underneath it.
 * 2. Classic page: the sheet is plain DOM on <body>, so it survives the route change. We measure the
 *    real classic page under it and draft its actual layout (lettering guide lines for every line
 *    of text, outlines for images and buttons, the header rule), so the drawing lines up exactly.
 * 3. The paper fades away and the pencil lines linger on top of the real page before fading,
 *    so the drawing turns into the site.
 */

// technical-drawing lettering for the title block
const tech = Share_Tech_Mono({ subsets: ['latin'], weight: ['400'], display: 'swap' });

const ID = 'blueprint-sheet';
export const SHEET_MS = 450; // sheet in, then navigate
const DRAW_SPREAD_MS = 650; // top-to-bottom stagger of the drafted lines
const DRAW_MS = 460; // one line
const REVEAL_MS = 950;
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
export function openSheet(variant: SheetVariant, target: string) {
  const existing = document.getElementById(ID);
  if (existing) return existing;
  const el = document.createElement('div');
  el.id = ID;
  el.className = `blueprint-sheet blueprint-sheet--${variant}`;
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
      n.textContent?.trim() && n.parentElement && !sheet.contains(n) && visible(n.parentElement)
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

function draft(sheet: HTMLElement) {
  const shapes = traceLayout(sheet);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const paths = shapes
    .map((s) => {
      const delay = Math.round((Math.max(0, s.y) / vh) * DRAW_SPREAD_MS + (Math.max(0, s.x) / vw) * 120);
      return `<path d="${s.d}" pathLength="1" class="bp-line ${s.cls}" style="animation-delay:${delay}ms"/>`;
    })
    .join('');
  sheet.insertAdjacentHTML(
    'beforeend',
    `<svg class="bp-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`
  );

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
      shape.setAttribute('style', `animation-delay:${Math.round(((r.top + r.height / 2) / vh) * DRAW_SPREAD_MS * 0.6 + i * 25)}ms`);
    });
    copyEl.querySelectorAll('animate, animateTransform, animateMotion, text').forEach((n) => n.remove());
    sheet.appendChild(copyEl);
  });
}

function reveal(sheet: HTMLElement) {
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

    openSheet('classic', '/');
    setTimeout(() => router.push('/'), SHEET_MS);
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
            draft(sheet);
            timers.push(setTimeout(() => reveal(sheet), DRAW_SPREAD_MS + 120 + DRAW_MS + 250));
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
