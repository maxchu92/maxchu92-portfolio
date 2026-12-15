import * as THREE from 'three';

/* Text for signs and cards is drawn on canvases (no font files to fetch for WebGL). */

const cache = new Map<string, THREE.CanvasTexture>();

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth && last.length) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function finish(canvas: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** a one-line label, e.g. a project name above its kiosk or a signpost arm */
export function labelTexture(text: string, font: string, fg: string, bg: string | null, w = 1024, h = 160) {
  const key = `l|${text}|${font}|${fg}|${bg}|${w}|${h}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  let size = Math.round(h * 0.5);
  ctx.font = `600 ${size}px ${font}`;
  while (ctx.measureText(text).width > w * 0.92 && size > 12) {
    size -= 2;
    ctx.font = `600 ${size}px ${font}`;
  }
  ctx.fillText(text, w / 2, h / 2);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** a text card for stands without a picture: small accent line, then the title */
export function cardTexture(title: string, subtitle: string, font: string, fg: string, bg: string, accent: string) {
  const key = `c|${title}|${subtitle}|${font}|${fg}|${bg}|${accent}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const w = 1024;
  const h = 600;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(56, 64, 80, 8);
  ctx.textBaseline = 'top';
  ctx.font = `500 36px ${font}`;
  ctx.fillStyle = accent;
  wrap(ctx, subtitle, w - 112, 2).forEach((l, i) => ctx.fillText(l, 56, 100 + i * 46));
  ctx.fillStyle = fg;
  ctx.font = `600 76px ${font}`;
  wrap(ctx, title, w - 112, 4).forEach((l, i) => ctx.fillText(l, 56, 230 + i * 88));
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** a neon sign: dark backing box, glowing border and glowing letters (horizontal, or CJK stacked vertically) */
export function neonTexture(text: string, color: string, vertical: boolean, font: string) {
  const key = `n|${text}|${color}|${vertical}|${font}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const chars = [...text];
  const unit = 128;
  const w = vertical ? unit + 40 : Math.max(2, chars.length) * unit * (/[一-鿿]/.test(text) ? 1 : 0.62) + 80;
  const h = vertical ? chars.length * unit + 60 : unit + 40;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(16,8,14,0.92)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.fillStyle = '#fff6ef';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${unit * 0.82}px ${font}, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif`;
  const draw = (t: string, x: number, y: number) => {
    ctx.shadowBlur = 26;
    ctx.fillStyle = color;
    ctx.fillText(t, x, y);
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fff6ef';
    ctx.globalAlpha = 0.85;
    ctx.fillText(t, x, y);
    ctx.globalAlpha = 1;
  };
  if (vertical) chars.forEach((ch, i) => draw(ch, c.width / 2, 30 + unit * (i + 0.5)));
  else {
    let size = unit * 0.82;
    while (ctx.measureText(text).width > c.width - 60 && size > 20) {
      size -= 4;
      ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${size}px`);
    }
    draw(text, c.width / 2, c.height / 2 + 4);
  }
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** small tileable textures for props, drawn once */
export function propTexture(kind: 'crate' | 'barrel' | 'paving' | 'rail' | 'tiles') {
  const key = `p|${kind}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  if (kind === 'crate') {
    ctx.fillStyle = '#d6a15c';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#9b6a32';
    ctx.lineWidth = 3;
    for (let x = 0; x < 256; x += 32) ctx.strokeRect(x, 0, 32, 256);
    ctx.fillStyle = '#e8b673';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillRect(0, 230, 256, 26);
    ctx.fillRect(0, 0, 26, 256);
    ctx.fillRect(230, 0, 26, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(-Math.PI / 4);
    ctx.fillRect(-170, -14, 340, 28);
    ctx.restore();
  } else if (kind === 'barrel') {
    ctx.fillStyle = '#c8241f';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#eeeeee';
    ctx.fillRect(0, 100, 256, 56);
    ctx.fillStyle = '#9d1915';
    for (let y = 12; y < 100; y += 22) ctx.fillRect(0, y, 256, 5);
    for (let y = 168; y < 256; y += 22) ctx.fillRect(0, y, 256, 5);
  } else if (kind === 'paving') {
    // big uneven slabs with dark joints, like the wet street in the reference
    ctx.fillStyle = '#7d7f8a';
    ctx.fillRect(0, 0, 256, 256);
    const rnd = mulberry(7);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rnd() * 4) * 64;
      const y = Math.floor(rnd() * 4) * 64;
      const v = 110 + Math.floor(rnd() * 40);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 12})`;
      ctx.fillRect(x + 3, y + 3, (1 + Math.floor(rnd() * 2)) * 64 - 6, 64 - 6);
    }
    ctx.strokeStyle = '#5d606c';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, x);
      ctx.lineTo(256, x);
      ctx.stroke();
    }
  } else if (kind === 'rail') {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#1c1d22';
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillRect(0, 238, 256, 18);
    for (let x = 4; x < 256; x += 22) ctx.fillRect(x, 0, 7, 256);
  } else if (kind === 'tiles') {
    // green glazed roof tiles: ridges across, ends at the bottom
    ctx.fillStyle = '#1f9c86';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) {
      const g = ctx.createLinearGradient(x, 0, x + 32, 0);
      g.addColorStop(0, '#147563');
      g.addColorStop(0.5, '#3fd4b4');
      g.addColorStop(1, '#147563');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 32, 256);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < 256; y += 64) ctx.fillRect(0, y, 256, 6);
  }
  const tex = finish(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cache.set(key, tex);
  return tex;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';

/** shop signboard backgrounds: [background, text, accent] */
export const SIGNBOARD_STYLES: [string, string, string][] = [
  ['#0f8f86', '#ffffff', '#ffe26a'], // teal
  ['#f4f1ea', '#c41e1e', '#1d5fbf'], // white with red letters
  ['#c41e1e', '#fff4d6', '#ffd24a'], // red
  ['#ffd23f', '#1a1a1a', '#c41e1e'], // yellow
  ['#1f6f3a', '#ffffff', '#ffd24a'], // green
  ['#1d3f9c', '#ffffff', '#7fe3ff'], // blue
];

export function signboardTexture(name: string, sub: string, style: number, font: string) {
  const key = `sb|${name}|${sub}|${style}|${font}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [bg, fg, acc] = SIGNBOARD_STYLES[style % SIGNBOARD_STYLES.length];
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 270;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 270);
  ctx.fillStyle = acc;
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 258, 1024, 12);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 128;
  ctx.font = `800 ${size}px ${font}, ${FONT_STACK}`;
  while (ctx.measureText(name).width > 940 && size > 40) {
    size -= 4;
    ctx.font = `800 ${size}px ${font}, ${FONT_STACK}`;
  }
  ctx.fillText(name, 512, 112);
  ctx.font = `600 44px ${font}, ${FONT_STACK}`;
  ctx.fillStyle = acc === '#ffe26a' || acc === '#ffd24a' || acc === '#7fe3ff' ? acc : fg;
  ctx.fillText(sub, 512, 212);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** LED billboard adverts (original copy): gradient, big line, small line */
export const ADS: { bg: [string, string]; title: string; sub: string }[] = [
  { bg: ['#ff6a1f', '#ff2d6f'], title: 'MAX CHU', sub: 'CTO · BUILDER · SINCE 2010' },
  { bg: ['#2a1cff', '#00d0ff'], title: 'BUILD. SHIP. REPEAT.', sub: 'FLUTTER · NEXT.JS · AI' },
  { bg: ['#00a86b', '#b8ff3a'], title: 'JOM MAKAN!', sub: 'NASI LEMAK · SATAY · CENDOL' },
  { bg: ['#9b00ff', '#ff3fd1'], title: 'PASAR MALAM', sub: 'SETIAP MALAM · 6PM - 12AM' },
  { bg: ['#111111', '#d10000'], title: 'AI-FIRST', sub: 'NOW SHOWING ON /ai' },
  { bg: ['#ffcc00', '#ff7a00'], title: 'SELAMAT DATANG', sub: 'WELCOME · 欢迎 · வணக்கம்' },
];

export function adTexture(i: number, font: string) {
  const key = `ad|${i}|${font}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const ad = ADS[i % ADS.length];
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 500;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 900, 500);
  g.addColorStop(0, ad.bg[0]);
  g.addColorStop(1, ad.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 900, 500);
  // LED pixel grid
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let x = 0; x < 900; x += 6) ctx.fillRect(x, 0, 1, 500);
  for (let y = 0; y < 500; y += 6) ctx.fillRect(0, y, 900, 1);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 120;
  ctx.font = `900 ${size}px ${font}, ${FONT_STACK}`;
  while (ctx.measureText(ad.title).width > 820 && size > 40) {
    size -= 4;
    ctx.font = `900 ${size}px ${font}, ${FONT_STACK}`;
  }
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  ctx.fillText(ad.title, 450, 220);
  ctx.font = `700 40px ${font}, ${FONT_STACK}`;
  ctx.fillText(ad.sub, 450, 350);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/**
 * A Malaysian street-name sign: green board, white border, the name in white capitals, the Jawi
 * spelling beneath, and a small line saying where it leads.
 */
export function streetSignTexture(name: string, malay: string, jawi: string, hint: string, font: string) {
  const key = `ss|${name}|${malay}|${jawi}|${hint}|${font}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 330;
  const ctx = c.getContext('2d')!;
  const r = 34;
  const rr = (x: number, y: number, w: number, h: number, rad: number) => {
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  };
  ctx.fillStyle = '#ffffff';
  rr(0, 0, 1024, 330, r + 8);
  ctx.fill();
  ctx.fillStyle = '#0c7a3e';
  rr(12, 12, 1000, 306, r);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // the English name is the big line
  let size = 118;
  ctx.font = `800 ${size}px ${font}, Arial, sans-serif`;
  while (ctx.measureText(name).width > 930 && size > 50) {
    size -= 4;
    ctx.font = `800 ${size}px ${font}, Arial, sans-serif`;
  }
  ctx.fillText(name, 512, 104);
  // the Malay name and its Jawi spelling share the second line
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, 168);
  ctx.lineTo(964, 168);
  ctx.stroke();
  ctx.font = `700 46px ${font}, Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(malay, 62, 214);
  ctx.font = `500 52px "Geeza Pro", "Noto Naskh Arabic", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText(jawi, 962, 210);
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.font = `600 36px ${font}, ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(hint, 512, 282);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}

/** black-and-white kerb stripes */
export function kerbTexture() {
  const key = 'kerb';
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#e8e8e8' : '#1b1b1f';
    ctx.fillRect(i * 64, 0, 64, 16);
  }
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}
