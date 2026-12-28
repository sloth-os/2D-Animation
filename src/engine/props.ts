import { ACTION } from './action.ts';
import { clamp, lerp, random, shade, TAU } from './anim.ts';
import { heart } from './character.ts';
import { alpha, mix, paint as named } from './motion/theme.ts';
import type { Ctx } from './types.ts';

/**
 * The offline prop box: scenery, objects and weather drawn in code. Every prop fills a box centred on its anchor,
 * is recoloured through `colors`, and moves by itself with time `t` (seconds).
 */
interface Draw { ctx: Ctx; w: number; h: number; t: number; c: string[]; rnd: () => number; seed: number; /** How far its light is on, from 0 to 1. */ on: number }
export interface PropDef {
  group: 'scenery' | 'object' | 'weather' | 'motion' | 'action';
  label: string;
  size: [number, number];
  colors: string[];
  /** What each colour paints, in order. */
  parts: string[];
  draw: (d: Draw) => void;
  /** What whoever stages a scene has to know about it. */
  note?: string;
  /** Scenery that does not fill its box: how far down its upper edge lies, from 0 to 1. */
  edge?: number;
  /** It gives light, which can go out and be lit. */
  light?: boolean;
  /** Its time starts with its layer, not with the scene. */
  own?: boolean;
  /** Where a hand holds it, in parts of its box, and how it turns then. */
  held?: { grip: [number, number]; turn?: 'level' | 'swing' | 'hand'; both?: boolean };
}

const LINE = '#2a2433';
const line = (ctx: Ctx, width = 3.5, color = LINE) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); };
const disc = (ctx: Ctx, x: number, y: number, rx: number, ry = rx) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); };
const box = (ctx: Ctx, x: number, y: number, w: number, h: number, r = 0) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
/** From 0, black, to 1, white. */
const brightness = (color: string) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color); return m ? (parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11) / 255 : 1; };
const poly = (ctx: Ctx, points: number[]) => { ctx.beginPath(); for (let i = 0; i < points.length; i += 2) i ? ctx.lineTo(points[i], points[i + 1]) : ctx.moveTo(points[i], points[i + 1]); ctx.closePath(); };
const fill = (ctx: Ctx, color: string, outlined = false, width = 3.5) => { ctx.fillStyle = color; ctx.fill(); if (outlined) line(ctx, width); };

/** One bad colour must not stop the whole picture from being drawn. */
const stop = (g: CanvasGradient, at: number, color: string) => { try { g.addColorStop(at, color); } catch { g.addColorStop(at, 'rgba(0,0,0,0)'); } };
function gradient({ ctx, w, h }: Draw, stops: string[]) {
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  stops.forEach((s, i) => stop(g, i / Math.max(1, stops.length - 1), s));
  ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
}
/** A rolling silhouette from the left edge to the right, filled to the bottom of the box. */
function ridge(d: Draw, base: number, amp: number, waves: number, color: string, phase = d.rnd() * 9, jag = 0) {
  const { ctx, w, h } = d;
  ctx.beginPath(); ctx.moveTo(-w / 2, h / 2);
  for (let i = 0; i <= 48; i++) {
    const k = i / 48, a = k * waves * TAU + phase;
    const y = Math.sin(a) * 0.6 + Math.sin(a * 2.3 + phase) * 0.4 + (jag ? (Math.abs(((k * waves * 2 + phase) % 1) - 0.5) * 4 - 1) * jag : 0);
    ctx.lineTo(-w / 2 + k * w, -h / 2 + h * base - y * amp * h);
  }
  ctx.lineTo(w / 2, h / 2); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}
function tree({ ctx }: Draw, x: number, y: number, s: number, trunk: string, leaf: string, sway: number, outlined = true) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  poly(ctx, [-11, 0, -7, -80, 7, -80, 11, 0]); fill(ctx, trunk, outlined);
  ctx.translate(sway, 0);
  ctx.beginPath();
  for (const [cx, cy, r] of [[-32, -98, 34], [32, -98, 34], [0, -138, 42], [0, -100, 40]]) { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU); }
  if (outlined) line(ctx, 7);
  fill(ctx, leaf);
  disc(ctx, -12, -148, 15, 9); fill(ctx, shade(leaf, 0.25));
  ctx.restore();
}
function pine({ ctx }: Draw, x: number, y: number, s: number, trunk: string, leaf: string, outlined = true) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  box(ctx, -8, -26, 16, 26); fill(ctx, trunk, outlined);
  for (let i = 0; i < 3; i++) { poly(ctx, [-52 + i * 11, -22 - i * 40, 0, -100 - i * 40, 52 - i * 11, -22 - i * 40]); fill(ctx, shade(leaf, i * 0.07), outlined); }
  ctx.restore();
}
function puff(ctx: Ctx, x: number, y: number, s: number, color: string) {
  ctx.beginPath();
  for (const [cx, cy, r] of [[-46, 6, 26], [-14, -12, 36], [24, -6, 32], [52, 8, 22]]) { ctx.moveTo(x + (cx + r) * s, y + cy * s); ctx.arc(x + cx * s, y + cy * s, r * s, 0, TAU); }
  ctx.rect(x - 48 * s, y + 4 * s, 100 * s, 26 * s); ctx.fillStyle = color; ctx.fill();
}
function stars(d: Draw, count: number, until: number) {
  const { ctx, w, h, t } = d;
  ctx.fillStyle = '#fff8dc';
  for (let i = 0; i < count; i++) {
    const x = (d.rnd() - 0.5) * w, y = -h / 2 + d.rnd() * h * until, r = 0.8 + d.rnd() * 2, p = d.rnd() * 9;
    ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.3 + p)); disc(ctx, x, y, r); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function falling(d: Draw, count: number, speed: number, drift: number, each: (x: number, y: number, k: number, i: number) => void) {
  const { w, h, t } = d;
  for (let i = 0; i < count; i++) {
    const x0 = d.rnd(), y0 = d.rnd(), v = 0.7 + d.rnd() * 0.6;
    const y = (y0 + t * speed * v) % 1, x = (((x0 + (t * drift * v) + Math.sin(t * 1.4 + i) * 0.006) % 1) + 1) % 1;
    each((x - 0.5) * w, (y - 0.5) * h, v, i);
  }
}
const waves = (d: Draw, y0: number, rows: number, color: string) => {
  const { ctx, w, h, t } = d;
  for (let r = 0; r < rows; r++) {
    const y = -h / 2 + h * (y0 + ((1 - y0) * r) / rows), amp = 4 + r * 3;
    ctx.beginPath(); ctx.moveTo(-w / 2, h / 2);
    for (let i = 0; i <= 60; i++) ctx.lineTo(-w / 2 + (i / 60) * w, y + Math.sin(i * (0.9 - r * 0.1) + t * (1.1 + r * 0.25) * (r % 2 ? 1 : -1)) * amp);
    ctx.lineTo(w / 2, h / 2); ctx.closePath(); ctx.fillStyle = shade(color, 0.22 - r * 0.11); ctx.fill();
  }
};
const def = (group: PropDef['group'], label: string, size: [number, number], parts: string[], colors: string[], draw: PropDef['draw'], held?: PropDef['held']): PropDef =>
  ({ group, label, size, parts, colors, draw, ...(held && { held }) });
const FULL: [number, number] = [1600, 900];

export const PROPS: Record<string, PropDef> = {
  sky: def('scenery', 'Sky', FULL, ['top', 'horizon'], ['#6db9e8', '#e8f6fb'], (d) => gradient(d, d.c)),
  sunset: def('scenery', 'Sunset sky', FULL, ['top', 'middle', 'horizon', 'sun'], ['#3b2a63', '#d9566b', '#ffc27a', '#fff1c4'], (d) => {
    gradient(d, d.c.slice(0, 3)); disc(d.ctx, d.w * 0.18, d.h * 0.2, d.h * 0.1); fill(d.ctx, d.c[3]);
  }),
  night: def('scenery', 'Night sky', FULL, ['top', 'horizon', 'moon'], ['#0b1433', '#2f4274', '#fdf3cf'], (d) => {
    gradient(d, d.c.slice(0, 2)); stars(d, 110, 0.75);
    const x = d.w * 0.28, y = -d.h * 0.28, r = d.h * 0.075;
    d.ctx.globalAlpha = 0.14; disc(d.ctx, x, y, r * 1.7); fill(d.ctx, d.c[2]); d.ctx.globalAlpha = 1;
    disc(d.ctx, x, y, r); fill(d.ctx, d.c[2]); disc(d.ctx, x - r * 0.3, y - r * 0.2, r * 0.18); fill(d.ctx, shade(d.c[2], -0.1)); disc(d.ctx, x + r * 0.3, y + r * 0.3, r * 0.13); d.ctx.fill();
  }),
  space: def('scenery', 'Space', FULL, ['space', 'nebula', 'planet'], ['#0a0a1f', '#4b2a7b', '#e39b5a'], (d) => {
    gradient(d, [d.c[0], shade(d.c[0], 0.05)]); const { ctx, w, h } = d;
    const g = ctx.createRadialGradient(-w * 0.2, 0, 0, -w * 0.2, 0, w * 0.45); stop(g, 0, d.c[1]); stop(g, 1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.6; ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = 1; stars(d, 170, 1);
    disc(ctx, w * 0.3, -h * 0.2, h * 0.13); fill(ctx, d.c[2]);
    ctx.save(); ctx.translate(w * 0.3, -h * 0.2); ctx.rotate(-0.35); ctx.beginPath(); ctx.ellipse(0, 0, h * 0.21, h * 0.045, 0, 0, TAU); line(ctx, 7, shade(d.c[2], 0.4)); ctx.restore();
  }),
  underwater: def('scenery', 'Under the sea', FULL, ['light', 'deep', 'sand', 'weed'], ['#4fc3d9', '#0d3b66', '#d9b77e', '#2f8f6b'], (d) => {
    gradient(d, d.c.slice(0, 2)); const { ctx, w, h, t } = d; ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) { ctx.globalAlpha = 0.07; const x = -w * 0.4 + i * w * 0.2 + Math.sin(t * 0.4 + i) * 30; poly(ctx, [x, -h / 2, x + 70, -h / 2, x + 190, h / 2, x - 10, h / 2]); ctx.fill(); }
    ctx.globalAlpha = 1; ridge(d, 0.86, 0.025, 2, d.c[2]);
    for (let i = 0; i < 14; i++) { const x = (d.rnd() - 0.5) * w, tall = 60 + d.rnd() * 120, s = Math.sin(t * 1.2 + i) * 18; ctx.beginPath(); ctx.moveTo(x, h * 0.42); ctx.bezierCurveTo(x - 16, h * 0.42 - tall * 0.4, x + 20 + s, h * 0.42 - tall * 0.7, x + s, h * 0.42 - tall); line(ctx, 11, shade(d.c[3], -d.rnd() * 0.3)); }
    falling(d, 24, -0.09, 0, (x, y, k) => { disc(ctx, x, y, 4 * k); ctx.globalAlpha = 0.5; line(ctx, 2, '#ffffff'); ctx.globalAlpha = 1; });
  }),
  hills: def('scenery', 'Hills', FULL, ['far', 'middle', 'near'], ['#a5c9a1', '#7fb285', '#5c9a6b'], (d) => { ridge(d, 0.52, 0.06, 1.4, d.c[0]); ridge(d, 0.64, 0.05, 1.1, d.c[1]); ridge(d, 0.77, 0.03, 0.8, d.c[2]); }),
  ground: def('scenery', 'Ground', FULL, ['ground', 'detail'], ['#7ab06f', '#5d9157'], (d) => {
    const { ctx, w, h } = d; ctx.fillStyle = d.c[0]; ctx.fillRect(-w / 2, h * 0.26, w, h * 0.24 + 1);
    for (let i = 0; i < 46; i++) { const x = (d.rnd() - 0.5) * w, y = h * (0.29 + d.rnd() * 0.19); ctx.beginPath(); ctx.moveTo(x - 7, y - 8); ctx.lineTo(x, y); ctx.lineTo(x + 7, y - 9); line(ctx, 3, d.c[1]); }
  }),
  mountains: def('scenery', 'Mountains', FULL, ['far', 'near', 'snow'], ['#8fa3bf', '#5f7596', '#f6fbff'], (d) => {
    const { ctx, w, h } = d;
    for (const [n, color, base, tall] of [[5, d.c[0], 0.7, 0.36], [4, d.c[1], 0.8, 0.3]] as const) for (let i = 0; i <= n; i++) {
      const x = -w / 2 + (i / n) * w + (d.rnd() - 0.5) * 60, s = 0.75 + d.rnd() * 0.45, half = (w / n) * 0.75 * s, top = -h / 2 + h * (base - tall * s), foot = -h / 2 + h * base;
      poly(ctx, [x - half, foot, x, top, x + half, foot]); fill(ctx, color);
      const k = 0.26; poly(ctx, [x - half * k, lerp(top, foot, k), x, top, x + half * k, lerp(top, foot, k), x + half * 0.1, lerp(top, foot, k * 0.72), x - half * 0.06, lerp(top, foot, k * 1.05)]); fill(ctx, d.c[2]);
    }
    ctx.fillStyle = shade(d.c[1], -0.12); ctx.fillRect(-w / 2, h * 0.3, w, h * 0.2 + 1);
  }),
  sea: def('scenery', 'Sea', FULL, ['water'], ['#2e86ab'], (d) => waves(d, 0.6, 5, d.c[0])),
  beach: def('scenery', 'Beach', FULL, ['water', 'sand'], ['#3fa7c4', '#f0d9a4'], (d) => { waves(d, 0.5, 4, d.c[0]); ridge(d, 0.8, 0.02, 1, d.c[1], 1); }),
  forest: def('scenery', 'Forest', FULL, ['far trees', 'trees', 'ground'], ['#86ab8f', '#3f7d58', '#4c6b45'], (d) => {
    const { ctx, w, h, t } = d; ctx.fillStyle = shade(d.c[2], 0.15); ctx.fillRect(-w / 2, h * 0.22, w, h * 0.28 + 1);
    for (let i = 0; i < 13; i++) pine(d, -w / 2 + (i / 12) * w + (d.rnd() - 0.5) * 40, h * 0.24, 1.4 + d.rnd() * 0.6, shade(d.c[0], -0.3), d.c[0], false);
    for (let i = 0; i < 8; i++) tree(d, -w / 2 + (i / 7) * w + (d.rnd() - 0.5) * 70, h * 0.31, 1.7 + d.rnd() * 0.7, '#5b4636', shade(d.c[1], (d.rnd() - 0.5) * 0.25), Math.sin(t + i) * 3, false);
    ctx.fillStyle = d.c[2]; ctx.fillRect(-w / 2, h * 0.3, w, h * 0.2 + 1);
  }),
  city: def('scenery', 'City', FULL, ['far', 'near', 'windows', 'street'], ['#8b95b5', '#56607f', '#ffe08a', '#3d4257'], (d) => {
    const { ctx, w, h } = d;
    for (const [n, color, tall] of [[14, d.c[0], 0.5], [9, d.c[1], 0.42]] as const) for (let i = 0; i < n; i++) {
      const bw = (w / n) * (0.8 + d.rnd() * 0.35), bh = h * tall * (0.5 + d.rnd() * 0.65), x = -w / 2 + (i / n) * w, y = h * 0.32 - bh;
      ctx.fillStyle = color; ctx.fillRect(x, y, bw, bh);
      if (n === 9) for (let r = 0; r < Math.floor(bh / 44); r++) for (let k = 0; k < 3; k++) { ctx.fillStyle = d.rnd() > 0.45 ? d.c[2] : shade(color, -0.2); ctx.fillRect(x + bw * (0.17 + k * 0.26), y + 18 + r * 44, bw * 0.15, 24); }
    }
    ctx.fillStyle = d.c[3]; ctx.fillRect(-w / 2, h * 0.32, w, h * 0.18 + 1);
    ctx.fillStyle = shade(d.c[3], 0.5); for (let i = 0; i < 9; i++) ctx.fillRect(-w / 2 + i * (w / 8.5), h * 0.41, w / 17, 8);
  }),
  room: def('scenery', 'Room', FULL, ['wall', 'floor', 'window light', 'trim'], ['#e9d8c3', '#a9744f', '#bfe3f2', '#ffffff'], (d) => {
    const { ctx, w, h } = d; gradient(d, [d.c[0], d.c[0]]); ctx.fillStyle = d.c[1]; ctx.fillRect(-w / 2, h * 0.24, w, h * 0.26 + 1);
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-w / 2, h * (0.24 + i * 0.065)); ctx.lineTo(w / 2, h * (0.24 + i * 0.065)); line(ctx, 3, shade(d.c[1], -0.16)); }
    ctx.fillStyle = d.c[3]; ctx.fillRect(-w / 2, h * 0.215, w, h * 0.03);
    box(ctx, w * 0.12, -h * 0.34, w * 0.2, h * 0.34, 8); fill(ctx, d.c[2], true, 10); ctx.strokeStyle = d.c[3]; ctx.lineWidth = 8; ctx.strokeRect(w * 0.12, -h * 0.34, w * 0.2, h * 0.34);
    ctx.beginPath(); ctx.moveTo(w * 0.22, -h * 0.34); ctx.lineTo(w * 0.22, 0); ctx.moveTo(w * 0.12, -h * 0.17); ctx.lineTo(w * 0.32, -h * 0.17); line(ctx, 7, d.c[3]);
    box(ctx, -w * 0.34, -h * 0.3, w * 0.12, h * 0.17, 4); fill(ctx, shade(d.c[0], 0.5), true, 6);
  }),
  stage: def('scenery', 'Theatre stage', FULL, ['curtain', 'floor', 'backdrop'], ['#a8263c', '#8a5a3b', '#2f2440'], (d) => {
    const { ctx, w, h, t } = d; gradient(d, [d.c[2], shade(d.c[2], 0.15)]); ctx.fillStyle = d.c[1]; ctx.fillRect(-w / 2, h * 0.28, w, h * 0.22 + 1);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) { const x = side * (w / 2 - i * w * 0.036) - (side > 0 ? w * 0.04 : 0); box(ctx, x + Math.sin(t + i) * 2, -h / 2, w * 0.04, h * 0.82, 12); fill(ctx, shade(d.c[0], i % 2 ? -0.16 : 0)); }
    for (let i = 0; i < 9; i++) { disc(ctx, -w / 2 + (i + 0.5) * (w / 9), -h / 2, w / 17, h * 0.12); fill(ctx, shade(d.c[0], i % 2 ? -0.1 : 0.06)); }
  }),
  desert: def('scenery', 'Desert', FULL, ['far dunes', 'near dunes', 'cactus'], ['#e8b878', '#d99a54', '#4d8a5a'], (d) => {
    ridge(d, 0.6, 0.05, 1.2, d.c[0]); ridge(d, 0.75, 0.04, 0.8, d.c[1]); const { ctx, w, h } = d;
    for (const [x, s] of [[-0.32, 1], [0.36, 0.7]]) { ctx.save(); ctx.translate(w * x, h * 0.3); ctx.scale(s * 1.4, s * 1.4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -120); ctx.moveTo(0, -45); ctx.lineTo(-34, -45); ctx.lineTo(-34, -82); ctx.moveTo(0, -60); ctx.lineTo(32, -60); ctx.lineTo(32, -96); line(ctx, 27); line(ctx, 20, d.c[2]); ctx.restore(); }
  }),
  snowfield: def('scenery', 'Snowfield', FULL, ['far', 'snow', 'trees'], ['#cfe0ee', '#f7fbff', '#4f7f78'], (d) => {
    ridge(d, 0.58, 0.05, 1.3, d.c[0]); for (let i = 0; i < 9; i++) pine(d, (d.rnd() - 0.5) * d.w, d.h * (0.14 + d.rnd() * 0.05), 0.9 + d.rnd() * 0.7, '#5b4636', d.c[2], false); ridge(d, 0.72, 0.025, 0.9, d.c[1]);
  }),

  tree: def('object', 'Tree', [180, 260], ['leaves', 'trunk'], ['#4e9a62', '#7a5237'], (d) => tree(d, 0, d.h / 2, d.h / 190, d.c[1], d.c[0], Math.sin(d.t * 1.1 + d.seed) * 4)),
  pine: def('object', 'Pine', [150, 260], ['needles', 'trunk'], ['#2f7d5b', '#6b4a33'], (d) => pine(d, 0, d.h / 2, d.h / 190, d.c[1], d.c[0])),
  bush: def('object', 'Bush', [170, 90], ['leaves'], ['#5aa469'], ({ ctx, w, h, c, t }) => { const s = Math.sin(t) * 2; ctx.beginPath(); for (const [x, y, r] of [[-0.3, 0.12, 0.38], [0, -0.1, 0.5], [0.3, 0.12, 0.38]]) { ctx.moveTo(x * w + r * h + s, y * h); ctx.arc(x * w + s, y * h, r * h, 0, TAU); } line(ctx, 7); fill(ctx, c[0]); }),
  flower: def('object', 'Flower', [60, 120], ['petals', 'heart', 'stem'], ['#f07fa0', '#ffd166', '#4e9a62'], ({ ctx, h, c, t, seed }) => {
    const sway = Math.sin(t * 1.6 + seed) * 6; ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.quadraticCurveTo(0, 0, sway, -h * 0.22); line(ctx, 6, c[2]);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + t * 0.1; disc(ctx, sway + Math.cos(a) * 15, -h * 0.24 + Math.sin(a) * 15, 11); fill(ctx, c[0], true, 2.5); } disc(ctx, sway, -h * 0.24, 9); fill(ctx, c[1], true, 2.5);
  }, { grip: [0.5, 0.85], turn: 'hand' }),
  rock: def('object', 'Rock', [140, 90], ['stone'], ['#8d8f9c'], ({ ctx, w, h, c }) => { poly(ctx, [-w / 2, h / 2, -w * 0.42, 0, -w * 0.12, -h / 2, w * 0.24, -h * 0.36, w * 0.46, h * 0.05, w / 2, h / 2]); fill(ctx, c[0], true); poly(ctx, [-w * 0.3, -h * 0.05, -w * 0.1, -h * 0.36, w * 0.1, -h * 0.28, -w * 0.05, -h * 0.02]); fill(ctx, shade(c[0], 0.3)); }),
  cloud: def('object', 'Cloud', [220, 100], ['cloud'], ['#ffffff'], ({ ctx, w, c, t, seed }) => puff(ctx, Math.sin(t * 0.5 + seed) * 5, 0, w / 150, c[0])),
  sun: def('object', 'Sun', [180, 180], ['sun', 'rays'], ['#ffd166', '#ffb703'], ({ ctx, w, c, t }) => { ctx.save(); ctx.rotate(t * 0.2); for (let i = 0; i < 12; i++) { ctx.rotate(TAU / 12); poly(ctx, [w * 0.33, -9, w * (0.46 + 0.03 * Math.sin(t * 3 + i)), 0, w * 0.33, 9]); fill(ctx, c[1]); } ctx.restore(); disc(ctx, 0, 0, w * 0.28); fill(ctx, c[0]); }),
  moon: def('object', 'Moon', [140, 140], ['moon'], ['#fdf3cf'], ({ ctx, w, c }) => { ctx.beginPath(); ctx.arc(0, 0, w * 0.42, 0.35 * Math.PI, 1.65 * Math.PI); ctx.bezierCurveTo(-w * 0.2, -w * 0.25, -w * 0.2, w * 0.25, Math.cos(0.35 * Math.PI) * w * 0.42, Math.sin(0.35 * Math.PI) * w * 0.42); ctx.closePath(); fill(ctx, c[0]); }),
  house: def('object', 'House', [300, 280], ['wall', 'roof', 'door', 'window'], ['#f3dfc1', '#b5483a', '#6d4c41', '#ffe08a'], ({ ctx, w, h, c, t, seed }) => {
    box(ctx, w * 0.17, -h * 0.47, w * 0.09, h * 0.25); fill(ctx, shade(c[1], -0.2), true);
    for (let i = 0; i < 3; i++) { const k = ((t * 0.25 + i / 3 + seed) % 1); ctx.globalAlpha = 0.5 * (1 - k); disc(ctx, w * 0.215 + Math.sin(k * 6) * 9, -h * 0.5 - k * 70, 8 + k * 16); fill(ctx, '#ffffff'); } ctx.globalAlpha = 1;
    box(ctx, -w * 0.38, -h * 0.12, w * 0.76, h * 0.62); fill(ctx, c[0], true); poly(ctx, [-w * 0.48, -h * 0.1, 0, -h * 0.5, w * 0.48, -h * 0.1]); fill(ctx, c[1], true);
    box(ctx, -w * 0.08, h * 0.17, w * 0.17, h * 0.33, 6); fill(ctx, c[2], true); disc(ctx, w * 0.055, h * 0.34, 4); fill(ctx, '#ffd166');
    for (const x of [-0.29, 0.16]) { box(ctx, w * x, h * 0.03, w * 0.14, h * 0.15, 4); fill(ctx, c[3], true); ctx.beginPath(); ctx.moveTo(w * (x + 0.07), h * 0.03); ctx.lineTo(w * (x + 0.07), h * 0.18); line(ctx, 3); }
  }),
  calendar: def('object', 'Wall calendar', [150, 190], ['paper', 'head', 'marked day'], ['#fffaf0', '#d1495b', '#ffb703'], ({ ctx, w, h, c }) => {
    box(ctx, -w / 2, -h * 0.42, w, h * 0.9, 8); fill(ctx, c[0], true); ctx.save(); box(ctx, -w / 2, -h * 0.42, w, h * 0.9, 8); ctx.clip(); ctx.fillStyle = c[1]; ctx.fillRect(-w / 2, -h * 0.42, w, h * 0.2); ctx.restore();
    disc(ctx, w * 0.17, h * 0.17, w * 0.1); ctx.fillStyle = c[2]; ctx.fill(); ctx.fillStyle = LINE; for (let row = 0; row < 4; row++) for (let day = 0; day < 5; day++) { ctx.globalAlpha = 0.7; ctx.fillRect(w * (-0.36 + day * 0.175), h * (-0.13 + row * 0.145), w * 0.075, h * 0.045); } ctx.globalAlpha = 1;
    box(ctx, -w / 2, -h * 0.42, w, h * 0.9, 8); line(ctx); for (const x of [-0.25, 0.25]) { ctx.beginPath(); ctx.moveTo(w * x, -h * 0.49); ctx.lineTo(w * x, -h * 0.36); line(ctx, 6); }
  }),
  open_boat: def('object', 'Open boat', [760, 210], ['hull', 'stripe', 'rim'], ['#8a4b32', '#fbf7ef', '#5d3a28'], ({ ctx, w, h, c, t }) => {
    ctx.save(); ctx.translate(0, Math.sin(t * 1.3) * 4);
    const side = (top: number, low: number) => { ctx.beginPath(); ctx.moveTo(-w * 0.47, -h * 0.3 + top); ctx.quadraticCurveTo(0, h * 0.02 + top, w * 0.49, -h * 0.46 + top); ctx.quadraticCurveTo(w * 0.42, h * 0.2, w * 0.3, low); ctx.lineTo(-w * 0.36, low); ctx.quadraticCurveTo(-w * 0.45, h * 0.2, -w * 0.47, -h * 0.3 + top); ctx.closePath(); };
    side(0, h * 0.46); fill(ctx, c[0], true); ctx.save(); ctx.clip();
    for (const [y, wide, color] of [[0.1, 0.13, c[1]], [0.24, 0.02, shade(c[0], -0.25)], [0.36, 0.02, shade(c[0], -0.25)]] as const) { ctx.beginPath(); ctx.moveTo(-w / 2, h * (y - 0.24)); ctx.quadraticCurveTo(0, h * (y + 0.08), w / 2, h * (y - 0.36)); line(ctx, h * wide, color); }
    // Water laps at its foot.
    ctx.beginPath(); for (let x = -w / 2; x <= w / 2; x += 12) ctx.lineTo(x, h * 0.38 + Math.sin(x * 0.035 + t * 2) * 5); line(ctx, 5, '#e8f6fbb0'); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath(); ctx.fillStyle = '#12344d8c'; ctx.fill();
    ctx.restore(); ctx.beginPath(); ctx.moveTo(-w * 0.475, -h * 0.3); ctx.quadraticCurveTo(0, h * 0.02, w * 0.495, -h * 0.46); line(ctx, 17); ctx.beginPath(); ctx.moveTo(-w * 0.475, -h * 0.3); ctx.quadraticCurveTo(0, h * 0.02, w * 0.495, -h * 0.46); line(ctx, 10, c[2]); ctx.restore();
  }),
  lighthouse: def('object', 'Lighthouse', [220, 420], ['tower', 'stripes', 'light'], ['#fbf7ef', '#d1495b', '#ffe08a'], ({ ctx, w, h, c, t, on }) => {
    // A lamp shines bright, whatever dark colour somebody gives it.
    if (brightness(c[2]) < 0.55) c = [c[0], c[1], '#ffe08a'];
    const a = Math.sin(t * 0.9) * 0.5; ctx.save(); ctx.globalAlpha = on; ctx.translate(0, -h * 0.37); const glow = ctx.createLinearGradient(0, 0, h * 1.7, 0); stop(glow, 0, `${shade(c[2], 0)}8c`); stop(glow, 1, `${shade(c[2], 0)}00`); ctx.fillStyle = glow;
    for (const s of [0, Math.PI]) { ctx.save(); ctx.rotate(a + s); poly(ctx, [0, -8, h * 1.7, -h * 0.22, h * 1.7, h * 0.22, 0, 8]); ctx.fill(); ctx.restore(); } ctx.restore();
    const half = (k: number) => w * lerp(0.17, 0.3, k), y = (k: number) => lerp(-h * 0.28, h / 2, k);
    for (let i = 0; i < 5; i++) { const p = i / 5, q = (i + 1) / 5; poly(ctx, [-half(p), y(p), half(p), y(p), half(q), y(q), -half(q), y(q)]); fill(ctx, c[i % 2]); }
    poly(ctx, [-half(0), y(0), half(0), y(0), half(1), y(1), -half(1), y(1)]); line(ctx);
    box(ctx, -w * 0.21, -h * 0.3, w * 0.42, h * 0.025, 3); fill(ctx, '#4a4a5a', true); box(ctx, -w * 0.12, -h * 0.42, w * 0.24, h * 0.12, 3); fill(ctx, on < 1 ? mix(OUT, c[2], on) : c[2], true); poly(ctx, [-w * 0.16, -h * 0.42, 0, -h * 0.5, w * 0.16, -h * 0.42]); fill(ctx, c[1], true);
    box(ctx, -w * 0.07, h * 0.38, w * 0.14, h * 0.12, 9); fill(ctx, '#6d4c41', true);
  }),
  castle: def('object', 'Castle', [420, 340], ['stone', 'roofs', 'flags'], ['#c9c3d6', '#6f5aa8', '#f07167'], ({ ctx, w, h, c, t }) => {
    box(ctx, -w * 0.32, -h * 0.05, w * 0.64, h * 0.55); fill(ctx, c[0], true);
    for (const [x, tall, width] of [[-0.38, 0.72, 0.18], [0.2, 0.72, 0.18], [-0.11, 0.86, 0.22]]) { box(ctx, w * x, h * (0.5 - tall), w * width, h * tall); fill(ctx, c[0], true); const mid = w * (x + width / 2), top = h * (0.5 - tall); poly(ctx, [w * (x - 0.02), top, mid, top - h * 0.17, w * (x + width + 0.02), top]); fill(ctx, c[1], true); ctx.beginPath(); ctx.moveTo(mid, top - h * 0.17); ctx.lineTo(mid, top - h * 0.25); line(ctx, 3); poly(ctx, [mid, top - h * 0.25, mid + 28, top - h * 0.225 + Math.sin(t * 5) * 4, mid, top - h * 0.2]); fill(ctx, c[2]); box(ctx, mid - 7, top + h * 0.12, 14, 28, 7); fill(ctx, '#3b3550'); }
    box(ctx, -w * 0.07, h * 0.24, w * 0.14, h * 0.26, 24); fill(ctx, '#6d4c41', true);
  }),
  boat: def('object', 'Sailing boat', [240, 240], ['hull', 'sail', 'flag'], ['#8a4b32', '#fffaf0', '#e63946'], ({ ctx, w, h, c, t }) => { ctx.save(); ctx.translate(0, Math.sin(t * 1.3) * 5); ctx.rotate(Math.sin(t * 1.1) * 0.04); ctx.beginPath(); ctx.moveTo(0, h * 0.24); ctx.lineTo(0, -h * 0.46); line(ctx, 7, '#5d4037'); poly(ctx, [8, -h * 0.42, w * 0.36, h * 0.13, 8, h * 0.13]); fill(ctx, c[1], true); poly(ctx, [-8, -h * 0.3, -w * 0.25, h * 0.13, -8, h * 0.13]); fill(ctx, shade(c[1], -0.08), true); poly(ctx, [-w * 0.44, h * 0.2, w * 0.46, h * 0.2, w * 0.3, h * 0.46, -w * 0.3, h * 0.46]); fill(ctx, c[0], true); poly(ctx, [0, -h * 0.48, -30, -h * 0.45, 0, -h * 0.41]); fill(ctx, c[2]); ctx.restore(); }),
  car: def('object', 'Car', [260, 130], ['body', 'windows', 'wheels'], ['#e76f51', '#cbe8f3', '#2d2d38'], ({ ctx, w, h, c, t }) => { const j = Math.sin(t * 17) * 1.2; ctx.beginPath(); ctx.moveTo(-w * 0.26, -h * 0.06 + j); ctx.bezierCurveTo(-w * 0.2, -h * 0.55 + j, w * 0.14, -h * 0.55 + j, w * 0.24, -h * 0.06 + j); ctx.closePath(); fill(ctx, c[1], true); box(ctx, -w * 0.48, -h * 0.08 + j, w * 0.96, h * 0.36, 20); fill(ctx, c[0], true); ctx.beginPath(); ctx.moveTo(0, -h * 0.42 + j); ctx.lineTo(0, -h * 0.08 + j); line(ctx, 5); disc(ctx, w * 0.44, h * 0.05 + j, 8); fill(ctx, '#ffe08a', true); for (const x of [-0.27, 0.28]) { disc(ctx, w * x, h * 0.28, h * 0.21); fill(ctx, c[2], true); disc(ctx, w * x, h * 0.28, h * 0.09); fill(ctx, '#c9ccd6'); ctx.beginPath(); ctx.moveTo(w * x, h * 0.28); ctx.lineTo(w * x + Math.cos(t * 9) * h * 0.09, h * 0.28 + Math.sin(t * 9) * h * 0.09); line(ctx, 3); } }),
  rocket: def('object', 'Rocket', [140, 280], ['body', 'fins', 'window', 'flame'], ['#f4f4f8', '#e63946', '#8ecae6', '#ffb703'], ({ ctx, w, h, c, t }) => { const f = 1 + Math.sin(t * 40) * 0.18; ctx.beginPath(); ctx.moveTo(-w * 0.15, h * 0.24); ctx.quadraticCurveTo(0, h * (0.24 + 0.5 * f), w * 0.15, h * 0.24); fill(ctx, c[3]); ctx.beginPath(); ctx.moveTo(-w * 0.07, h * 0.24); ctx.quadraticCurveTo(0, h * (0.24 + 0.26 * f), w * 0.07, h * 0.24); fill(ctx, '#fff3b0'); for (const s of [-1, 1]) { poly(ctx, [s * w * 0.2, 0, s * w * 0.46, h * 0.28, s * w * 0.17, h * 0.22]); fill(ctx, c[1], true); } ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.bezierCurveTo(w * 0.38, -h * 0.25, w * 0.28, h * 0.12, w * 0.18, h * 0.24); ctx.lineTo(-w * 0.18, h * 0.24); ctx.bezierCurveTo(-w * 0.28, h * 0.12, -w * 0.38, -h * 0.25, 0, -h / 2); fill(ctx, c[0], true); disc(ctx, 0, -h * 0.13, w * 0.13); fill(ctx, c[2], true); }),
  balloon: def('object', 'Balloon', [100, 200], ['balloon'], ['#ef476f'], ({ ctx, w, h, c, t, seed }) => { const s = Math.sin(t * 1.2 + seed) * 7; ctx.beginPath(); ctx.moveTo(s, -h * 0.02); ctx.bezierCurveTo(s - 14, h * 0.2, 14, h * 0.3, 0, h / 2); line(ctx, 2.5); disc(ctx, s, -h * 0.26, w * 0.42, w * 0.5); fill(ctx, c[0], true); disc(ctx, s - w * 0.14, -h * 0.35, w * 0.08, w * 0.13); fill(ctx, shade(c[0], 0.6)); }, { grip: [0.5, 0.98] }),
  lamp: def('object', 'Street lamp', [90, 340], ['light', 'post'], ['#ffe08a', '#3b3f51'], ({ ctx, w, h, c, t, on }) => { ctx.globalAlpha = (0.22 + Math.sin(t * 5) * 0.02) * on; disc(ctx, 0, -h * 0.4, w * 0.95); fill(ctx, c[0]); ctx.globalAlpha = 1; box(ctx, -5, -h * 0.34, 10, h * 0.84); fill(ctx, c[1]); box(ctx, -20, h * 0.46, 40, h * 0.04, 4); ctx.fill(); disc(ctx, 0, -h * 0.4, w * 0.24); fill(ctx, on < 1 ? mix(OUT, c[0], on) : c[0], true); poly(ctx, [-w * 0.27, -h * 0.45, 0, -h * 0.5, w * 0.27, -h * 0.45]); fill(ctx, c[1]); }),
  floor_lamp: def('object', 'Floor lamp', [120, 330], ['shade', 'light', 'post'], ['#d9573f', '#ffe08a', '#6b4a36'], ({ ctx, w, h, c, t, on }) => { for (const [r, k] of [[1.7, 0.16], [1.05, 0.24]]) { ctx.globalAlpha = (k + Math.sin(t * 5) * 0.015) * on; disc(ctx, 0, -h * 0.3, w * r); fill(ctx, c[1]); } ctx.globalAlpha = 1; box(ctx, -4, -h * 0.28, 8, h * 0.75, 3); fill(ctx, c[2], true); box(ctx, -w * 0.24, h * 0.46, w * 0.48, h * 0.04, 5); fill(ctx, c[2], true); disc(ctx, 0, -h * 0.29, w * 0.11); fill(ctx, on < 1 ? mix(OUT, c[1], on) : c[1], true); poly(ctx, [-w * 0.24, -h * 0.47, w * 0.24, -h * 0.47, w * 0.42, -h * 0.29, -w * 0.42, -h * 0.29]); fill(ctx, on > 0.02 ? mix(c[0], c[1], 0.6 * on) : c[0], true); }),
  table: def('object', 'Table', [260, 140], ['wood'], ['#a9744f'], ({ ctx, w, h, c }) => { for (const x of [-0.42, 0.36]) { box(ctx, w * x, -h * 0.3, w * 0.06, h * 0.8); fill(ctx, shade(c[0], -0.18), true); } box(ctx, -w / 2, -h * 0.46, w, h * 0.17, 8); fill(ctx, c[0], true); }),
  chair: def('object', 'Chair', [110, 190], ['wood', 'seat'], ['#8a5a3b', '#d9a05b'], ({ ctx, w, h, c }) => { box(ctx, -w * 0.45, -h / 2, w * 0.13, h); fill(ctx, c[0], true); box(ctx, w * 0.28, h * 0.08, w * 0.13, h * 0.42); fill(ctx, c[0], true); box(ctx, -w * 0.45, h * 0.02, w * 0.9, h * 0.1, 6); fill(ctx, c[1], true); }),
  bed: def('object', 'Bed', [340, 150], ['frame', 'blanket', 'pillow'], ['#8a5a3b', '#6a8caf', '#ffffff'], ({ ctx, w, h, c }) => { box(ctx, -w / 2, -h / 2, w * 0.05, h, 6); fill(ctx, c[0], true); box(ctx, w * 0.45, -h * 0.2, w * 0.05, h * 0.7, 6); fill(ctx, c[0], true); box(ctx, -w * 0.46, h * 0.05, w * 0.92, h * 0.27, 6); fill(ctx, shade(c[0], 0.1), true); box(ctx, -w * 0.44, -h * 0.2, w * 0.22, h * 0.25, 16); fill(ctx, c[2], true); box(ctx, -w * 0.24, -h * 0.16, w * 0.69, h * 0.3, 14); fill(ctx, c[1], true); }),
  fence: def('object', 'Fence', [360, 110], ['wood'], ['#f3ead8'], ({ ctx, w, h, c }) => { for (const y of [-0.15, 0.2]) { box(ctx, -w / 2, h * y, w, h * 0.12); fill(ctx, shade(c[0], -0.1), true); } for (let i = 0; i < 8; i++) { const x = -w / 2 + (i + 0.5) * (w / 8); poly(ctx, [x - 11, h / 2, x - 11, -h * 0.34, x, -h / 2, x + 11, -h * 0.34, x + 11, h / 2]); fill(ctx, c[0], true); } }),
  campfire: def('object', 'Campfire', [130, 130], ['flame', 'core', 'logs'], ['#f77f00', '#ffd166', '#6d4c41'], ({ ctx, w, h, c, t, on }) => { ctx.globalAlpha = 0.18 * on; disc(ctx, 0, h * 0.1, w * 0.75 + Math.sin(t * 9) * 5); fill(ctx, c[1]); ctx.globalAlpha = 1; if (on > 0.02) for (const [k, color] of [[on, c[0]], [0.58 * on, c[1]]] as const) { const s = Math.sin(t * 11 + k * 3) * 8; ctx.beginPath(); ctx.moveTo(-w * 0.28 * k, h * 0.36); ctx.bezierCurveTo(-w * 0.42 * k, 0, -w * 0.05 + s, -h * 0.1, s, -h * 0.5 * k + h * 0.1 * (1 - k)); ctx.bezierCurveTo(w * 0.1 + s, -h * 0.05, w * 0.42 * k, 0, w * 0.28 * k, h * 0.36); ctx.closePath(); fill(ctx, color); } for (const a of [-0.25, 0.25]) { ctx.save(); ctx.translate(0, h * 0.4); ctx.rotate(a); box(ctx, -w * 0.42, -8, w * 0.84, 16, 8); fill(ctx, c[2], true); ctx.restore(); } }),
  star: def('object', 'Star', [100, 100], ['star'], ['#ffd166'], ({ ctx, w, c, t }) => { const s = 1 + Math.sin(t * 3) * 0.06, p: number[] = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = w * (i % 2 ? 0.21 : 0.48) * s; p.push(Math.cos(a) * r, Math.sin(a) * r); } poly(ctx, p); fill(ctx, c[0], true); }, { grip: [0.5, 0.75] }),
  heart: def('object', 'Heart', [100, 100], ['heart'], ['#e63960'], ({ ctx, w, c, t }) => { ctx.fillStyle = c[0]; heart(ctx, 0, 0, w * 0.4 * (1 + Math.max(0, Math.sin(t * 6)) * 0.1)); line(ctx); }, { grip: [0.5, 0.75] }),
  bird: def('object', 'Bird', [120, 90], ['body', 'wing', 'beak'], ['#4d9de0', '#2f6fa8', '#ffb703'], ({ ctx, w, h, c, t, seed }) => { const f = Math.sin(t * 11 + seed); ctx.save(); ctx.translate(0, f * 4); poly(ctx, [-w * 0.28, 0, -w * 0.5, -h * 0.16, -w * 0.46, h * 0.12]); fill(ctx, c[1], true); disc(ctx, 0, 0, w * 0.3, h * 0.28); fill(ctx, c[0], true); poly(ctx, [w * 0.27, -h * 0.08, w * 0.47, 0, w * 0.27, h * 0.09]); fill(ctx, c[2], true); disc(ctx, w * 0.16, -h * 0.07, 4.5); fill(ctx, LINE); ctx.beginPath(); ctx.moveTo(w * 0.08, -h * 0.02); ctx.quadraticCurveTo(-w * 0.1, -h * 0.75 * f, -w * 0.24, -h * 0.06 - h * 0.35 * f); ctx.quadraticCurveTo(-w * 0.14, h * 0.12, w * 0.08, -h * 0.02); fill(ctx, c[1], true); ctx.restore(); }),
  fish: def('object', 'Fish', [130, 80], ['body', 'fins'], ['#ff9f1c', '#f26b21'], ({ ctx, w, h, c, t, seed }) => { const s = Math.sin(t * 7 + seed) * h * 0.12; poly(ctx, [-w * 0.24, 0, -w * 0.5, -h * 0.34 + s, -w * 0.43, s * 0.6, -w * 0.5, h * 0.34 + s]); fill(ctx, c[1], true); disc(ctx, w * 0.05, 0, w * 0.34, h * 0.36); fill(ctx, c[0], true); poly(ctx, [0, -h * 0.02, -w * 0.13, h * 0.2 + s * 0.4, w * 0.08, h * 0.13]); fill(ctx, c[1], true, 2.5); disc(ctx, w * 0.23, -h * 0.08, 7); fill(ctx, '#ffffff', true, 2.5); disc(ctx, w * 0.245, -h * 0.08, 3); fill(ctx, LINE); }),
  butterfly: def('object', 'Butterfly', [90, 80], ['wings', 'body'], ['#b388eb', '#2a2433'], ({ ctx, w, h, c, t, seed }) => { const k = Math.abs(Math.sin(t * 9 + seed)) * 0.85 + 0.15; for (const s of [-1, 1]) { disc(ctx, s * w * 0.24 * k, -h * 0.15, w * 0.24 * k, h * 0.3); fill(ctx, c[0], true, 2.5); disc(ctx, s * w * 0.18 * k, h * 0.2, w * 0.17 * k, h * 0.2); fill(ctx, shade(c[0], 0.25), true, 2.5); } box(ctx, -3, -h * 0.32, 6, h * 0.62, 3); fill(ctx, c[1]); }),
  lantern: def('object', 'Lantern', [110, 190], ['metal', 'glass', 'flame'], ['#5b4a44', '#ffd98a', '#fff3c4'], ({ ctx, w, h, c: [metal, glass, flame], t, seed, on }) => {
    const c = on < 1 ? [metal, mix(OUT, glass, on), mix(shade(OUT, 0.12), flame, on)] : [metal, glass, flame];
    const f = 1 + Math.sin(t * 9 + seed) * 0.05 + Math.sin(t * 23) * 0.03, glow = ctx.createRadialGradient(0, h * 0.16, 0, 0, h * 0.16, w * 1.5 * f); stop(glow, 0, alpha(c[1], 0.55 * on)); stop(glow, 0.35, alpha(c[1], 0.2 * on)); stop(glow, 1, alpha(c[1], 0)); ctx.fillStyle = glow; ctx.fillRect(-w * 1.6, h * 0.16 - w * 1.6, w * 3.2, w * 3.2);
    ctx.beginPath(); ctx.arc(0, -h * 0.3, w * 0.27, Math.PI * 0.86, Math.PI * 0.14); line(ctx, 8.5); ctx.beginPath(); ctx.arc(0, -h * 0.3, w * 0.27, Math.PI * 0.86, Math.PI * 0.14); line(ctx, 4, shade(c[0], 0.25));
    poly(ctx, [-w * 0.34, -h * 0.06, w * 0.34, -h * 0.06, w * 0.29, h * 0.38, -w * 0.29, h * 0.38]); const lit = ctx.createRadialGradient(0, h * 0.2, 0, 0, h * 0.2, w * 0.6); stop(lit, 0, c[2]); stop(lit, 1, c[1]); ctx.fillStyle = lit; ctx.fill(); line(ctx);
    if (on > 0.02) { ctx.globalAlpha = on; ctx.beginPath(); ctx.moveTo(0, h * (0.2 - 0.13 * f)); ctx.bezierCurveTo(w * 0.17, h * 0.2, w * 0.12, h * 0.31, 0, h * 0.31); ctx.bezierCurveTo(-w * 0.12, h * 0.31, -w * 0.17, h * 0.2, 0, h * (0.2 - 0.13 * f)); fill(ctx, '#ff9d3c'); disc(ctx, 0, h * 0.27, w * 0.055, h * 0.045); fill(ctx, c[2]); ctx.globalAlpha = 1; }
    for (const x of [-0.12, 0.12]) { ctx.beginPath(); ctx.moveTo(w * x * 1.05, -h * 0.05); ctx.lineTo(w * x * 0.95, h * 0.38); line(ctx, 3, shade(c[0], -0.1)); }
    box(ctx, -w * 0.4, h * 0.37, w * 0.8, h * 0.11, 5); fill(ctx, c[0], true); poly(ctx, [-w * 0.43, -h * 0.05, -w * 0.2, -h * 0.2, w * 0.2, -h * 0.2, w * 0.43, -h * 0.05]); fill(ctx, c[0], true); poly(ctx, [-w * 0.3, -h * 0.075, -w * 0.15, -h * 0.17, -w * 0.02, -h * 0.17, -w * 0.08, -h * 0.075]); fill(ctx, shade(c[0], 0.22));
  }, { grip: [0.5, 0.075], turn: 'swing' }),
  mug: def('object', 'Mug', [120, 110], ['mug', 'band', 'drink'], ['#c8452f', '#f6ead2', '#5a3423'], ({ ctx, w, h, c, t, seed }) => {
    for (let i = 0; i < 3; i++) { const k = (t * 0.3 + i / 3 + seed * 0.13) % 1; ctx.globalAlpha = 0.5 * Math.sin(k * Math.PI); ctx.beginPath(); const x = w * (-0.27 + i * 0.13), y = -h * (0.42 + k * 0.5); ctx.moveTo(x, y); ctx.bezierCurveTo(x + 9, y - 9, x - 9, y - 17, x + Math.sin(t * 2 + i) * 4, y - 27); line(ctx, 5, '#ffffff'); } ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.ellipse(w * 0.27, h * 0.06, w * 0.17, h * 0.23, 0, 0, TAU); line(ctx, 19); ctx.beginPath(); ctx.ellipse(w * 0.27, h * 0.06, w * 0.17, h * 0.23, 0, 0, TAU); line(ctx, 12, c[0]);
    ctx.beginPath(); ctx.moveTo(-w * 0.44, -h * 0.34); ctx.lineTo(-w * 0.4, h * 0.36); ctx.quadraticCurveTo(-w * 0.39, h * 0.47, -w * 0.29, h * 0.47); ctx.lineTo(w * 0.09, h * 0.47); ctx.quadraticCurveTo(w * 0.19, h * 0.47, w * 0.2, h * 0.36); ctx.lineTo(w * 0.24, -h * 0.34); ctx.closePath(); fill(ctx, c[0], true); ctx.save(); ctx.clip(); ctx.fillStyle = c[1]; ctx.fillRect(-w / 2, h * 0.02, w, h * 0.15); ctx.fillStyle = 'rgba(0,0,0,.13)'; ctx.fillRect(w * 0.08, -h / 2, w, h); ctx.restore(); ctx.beginPath(); ctx.moveTo(-w * 0.44, -h * 0.34); ctx.lineTo(-w * 0.4, h * 0.36); ctx.quadraticCurveTo(-w * 0.39, h * 0.47, -w * 0.29, h * 0.47); ctx.lineTo(w * 0.09, h * 0.47); ctx.quadraticCurveTo(w * 0.19, h * 0.47, w * 0.2, h * 0.36); ctx.lineTo(w * 0.24, -h * 0.34); line(ctx);
    disc(ctx, -w * 0.1, -h * 0.34, w * 0.34, h * 0.1); fill(ctx, shade(c[0], 0.2), true); disc(ctx, -w * 0.1, -h * 0.325, w * 0.28, h * 0.065); fill(ctx, c[2]);
  }, { grip: [0.8, 0.56] }),
  candy_cane: def('object', 'Candy cane', [80, 190], ['cane', 'stripes'], ['#fff6ea', '#d6293e'], ({ ctx, w, h, c }) => {
    const way = () => { ctx.beginPath(); ctx.moveTo(w * 0.2, h * 0.45); ctx.lineTo(w * 0.2, -h * 0.28); ctx.arc(-w * 0.04, -h * 0.28, w * 0.24, 0, Math.PI, true); ctx.lineTo(-w * 0.28, -h * 0.17); }; way(); line(ctx, 25); way(); line(ctx, 18, c[0]); ctx.save(); ctx.lineCap = 'butt'; way(); ctx.setLineDash([11, 15]); ctx.strokeStyle = c[1]; ctx.lineWidth = 18; ctx.stroke(); ctx.restore();
  }, { grip: [0.75, 0.8], turn: 'hand' }),
  umbrella: def('object', 'Umbrella', [200, 200], ['canopy', 'handle'], ['#e63946', '#4a4a5a'], ({ ctx, w, h, c }) => { ctx.beginPath(); ctx.moveTo(0, -h * 0.4); ctx.lineTo(0, h * 0.4); ctx.arc(13, h * 0.4, 13, Math.PI, 0, true); line(ctx, 6, c[1]); ctx.beginPath(); ctx.arc(0, -h * 0.02, w * 0.47, Math.PI, 0); for (let i = 3; i >= -2; i--) ctx.quadraticCurveTo(((i - 0.5) / 3) * w * 0.47, -h * 0.13, ((i - 1) / 3) * w * 0.47, -h * 0.02); ctx.closePath(); fill(ctx, c[0], true); }, { grip: [0.5, 0.82] }),
  kite: def('object', 'Kite', [130, 260], ['kite', 'tail'], ['#06d6a0', '#ef476f'], ({ ctx, w, h, c, t }) => { const s = Math.sin(t * 2) * 12; poly(ctx, [0, -h / 2, w * 0.4, -h * 0.24, 0, h * 0.06, -w * 0.4, -h * 0.24]); fill(ctx, c[0], true); ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h * 0.06); ctx.moveTo(-w * 0.4, -h * 0.24); ctx.lineTo(w * 0.4, -h * 0.24); line(ctx, 2.5); ctx.beginPath(); ctx.moveTo(0, h * 0.06); ctx.bezierCurveTo(30 + s, h * 0.2, -30 + s, h * 0.32, s, h / 2); line(ctx, 3); for (let i = 1; i < 4; i++) { const y = h * (0.06 + i * 0.12); poly(ctx, [s * i / 4 - 13, y - 7, s * i / 4 + 13, y + 7, s * i / 4 + 13, y - 7, s * i / 4 - 13, y + 7]); fill(ctx, c[1]); } }, { grip: [0.5, 0.98] }),
  book: def('object', 'Open book', [170, 90], ['cover', 'pages'], ['#6a4c93', '#fffaf0'], ({ ctx, w, h, c }) => { poly(ctx, [-w / 2, -h * 0.3, 0, -h * 0.2, w / 2, -h * 0.3, w / 2, h * 0.42, 0, h / 2, -w / 2, h * 0.42]); fill(ctx, c[0], true); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -h * 0.24); ctx.quadraticCurveTo(s * w * 0.22, -h * 0.52, s * w * 0.45, -h * 0.36); ctx.lineTo(s * w * 0.45, h * 0.3); ctx.quadraticCurveTo(s * w * 0.22, h * 0.14, 0, h * 0.38); ctx.closePath(); fill(ctx, c[1], true); } }, { grip: [0.5, 0.6], both: true }),
  gift: def('object', 'Gift', [120, 120], ['box', 'ribbon'], ['#3a86ff', '#ffbe0b'], ({ ctx, w, h, c }) => { box(ctx, -w * 0.42, -h * 0.14, w * 0.84, h * 0.64, 6); fill(ctx, c[0], true); box(ctx, -w * 0.48, -h * 0.28, w * 0.96, h * 0.2, 6); fill(ctx, shade(c[0], 0.15), true); box(ctx, -w * 0.08, -h * 0.28, w * 0.16, h * 0.78); fill(ctx, c[1]); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * w * 0.14, -h * 0.38, w * 0.15, h * 0.09, s * -0.5, 0, TAU); fill(ctx, c[1], true, 2.5); } }, { grip: [0.5, 0.5], both: true }),
  letter: def('object', 'Letter', [90, 60], ['paper', 'seal'], ['#fffaf0', '#c8452f'], ({ ctx, w, h, c }) => { box(ctx, -w * 0.48, -h * 0.46, w * 0.96, h * 0.92, 4); fill(ctx, c[0], true); ctx.beginPath(); ctx.moveTo(-w * 0.46, -h * 0.42); ctx.lineTo(0, h * 0.1); ctx.lineTo(w * 0.46, -h * 0.42); line(ctx, 3); disc(ctx, 0, h * 0.08, h * 0.13); fill(ctx, c[1], true, 2.5); }, { grip: [0.5, 0.8] }),
  basket: def('object', 'Basket of bread', [130, 120], ['basket', 'bread'], ['#a9744f', '#e0a860'], ({ ctx, w, h, c }) => { ctx.beginPath(); ctx.arc(0, 0, w * 0.38, Math.PI, 0); line(ctx, 10); ctx.beginPath(); ctx.arc(0, 0, w * 0.38, Math.PI, 0); line(ctx, 5, c[0]); for (const [x, a] of [[-0.18, -0.25], [0.18, 0.25], [0, 0]]) { ctx.save(); ctx.translate(w * x, -h * 0.02); ctx.rotate(a); disc(ctx, 0, 0, w * 0.17, h * 0.13); fill(ctx, c[1], true); ctx.restore(); } poly(ctx, [-w * 0.46, h * 0.02, w * 0.46, h * 0.02, w * 0.36, h * 0.48, -w * 0.36, h * 0.48]); fill(ctx, c[0], true); for (const y of [0.17, 0.32]) { ctx.beginPath(); ctx.moveTo(-w * 0.41, h * y); ctx.lineTo(w * 0.41, h * y); line(ctx, 2.5, shade(c[0], -0.25)); } }, { grip: [0.5, 0.2], turn: 'swing' }),

  rain: def('weather', 'Rain', FULL, ['rain'], ['#cfe8ff'], (d) => { falling(d, 170, 1.5, -0.12, (x, y, k) => { d.ctx.beginPath(); d.ctx.moveTo(x, y); d.ctx.lineTo(x - 5 * k, y + 32 * k); d.ctx.globalAlpha = 0.55; line(d.ctx, 2.2, d.c[0]); }); d.ctx.globalAlpha = 1; }),
  snow: def('weather', 'Snow', FULL, ['snow'], ['#ffffff'], (d) => falling(d, 130, 0.11, 0.015, (x, y, k) => { disc(d.ctx, x, y, 4.5 * k * k); fill(d.ctx, d.c[0]); })),
  leaves: def('weather', 'Falling leaves', FULL, ['leaves', 'more leaves'], ['#e07a2f', '#c8452d'], (d) => falling(d, 34, 0.12, 0.05, (x, y, k, i) => { d.ctx.save(); d.ctx.translate(x, y); d.ctx.rotate(d.t * 1.6 * k + i); disc(d.ctx, 0, 0, 13 * k, 6 * k * Math.abs(Math.cos(d.t * 2 + i))); fill(d.ctx, d.c[i % 2]); d.ctx.restore(); })),
  confetti: def('weather', 'Confetti', FULL, ['one', 'two', 'three', 'four'], ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'], (d) => falling(d, 120, 0.22, 0.01, (x, y, k, i) => { d.ctx.save(); d.ctx.translate(x, y); d.ctx.rotate(d.t * 4 * k + i); d.ctx.fillStyle = d.c[i % d.c.length]; d.ctx.fillRect(-7, -4 * Math.cos(d.t * 6 + i), 14, 8 * Math.cos(d.t * 6 + i)); d.ctx.restore(); })),
  fireflies: def('weather', 'Fireflies', FULL, ['glow'], ['#f9f871'], (d) => { for (let i = 0; i < 26; i++) { const x = (d.rnd() - 0.5) * d.w + Math.sin(d.t * 0.7 + i * 2) * 46, y = (d.rnd() - 0.2) * d.h * 0.6 + Math.cos(d.t * 0.9 + i) * 28, g = clamp(Math.sin(d.t * 2 + i * 1.7), 0, 1); d.ctx.globalAlpha = g * 0.25; disc(d.ctx, x, y, 17); fill(d.ctx, d.c[0]); d.ctx.globalAlpha = g; disc(d.ctx, x, y, 4); d.ctx.fill(); } d.ctx.globalAlpha = 1; }),
  sparkles: def('weather', 'Sparkles', [300, 300], ['sparkle'], ['#fff3b0'], (d) => { for (let i = 0; i < 14; i++) { const x = (d.rnd() - 0.5) * d.w * 0.9, y = (d.rnd() - 0.5) * d.h * 0.9, s = Math.max(0, Math.sin(d.t * 3.2 + i * 1.9)) * (8 + d.rnd() * 14); poly(d.ctx, [x, y - s, x + s * 0.22, y - s * 0.22, x + s, y, x + s * 0.22, y + s * 0.22, x, y + s, x - s * 0.22, y + s * 0.22, x - s, y, x - s * 0.22, y - s * 0.22]); fill(d.ctx, d.c[0]); } }),
  clouds: def('weather', 'Drifting clouds', FULL, ['clouds'], ['#ffffff'], (d) => { for (let i = 0; i < 6; i++) { const s = 0.8 + d.rnd() * 1.2, x = ((d.rnd() + d.t * 0.008 * s) % 1.2) - 0.1; d.ctx.globalAlpha = 0.88; puff(d.ctx, (x - 0.5) * d.w, -d.h * (0.2 + d.rnd() * 0.25), s, d.c[0]); } d.ctx.globalAlpha = 1; }),
  fog: def('weather', 'Fog', FULL, ['fog'], ['#e8eef2'], (d) => { d.ctx.fillStyle = d.c[0]; for (let i = 0; i < 9; i++) { d.ctx.globalAlpha = 0.13; disc(d.ctx, (d.rnd() - 0.5) * d.w + Math.sin(d.t * 0.2 + i) * 90, d.h * (0.05 + d.rnd() * 0.4), d.w * 0.28, d.h * 0.1); d.ctx.fill(); } d.ctx.globalAlpha = 1; }),
  vignette: def('weather', 'Vignette', FULL, ['edge'], ['#000000'], ({ ctx, w, h, c }) => { const g = ctx.createRadialGradient(0, 0, h * 0.35, 0, 0, w * 0.58); stop(g, 0, 'rgba(0,0,0,0)'); stop(g, 1, c[0]); ctx.globalAlpha = 0.55; ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = 1; }),

  // Moving backgrounds and accents for motion graphics. Their own colours follow the film's theme.
  flow: def('motion', 'Flowing colours', FULL, ['paper', 'one', 'two', 'three'], ['@bg', '@accent', '@accent2', '@surface'], (d) => { d.ctx.fillStyle = d.c[0]; d.ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); for (let i = 0; i < 6; i++) { const c = d.c[1 + (i % 3)], a = d.t * (0.13 + d.rnd() * 0.12) + i * 2.1, x = Math.cos(a) * d.w * 0.36 + (d.rnd() - 0.5) * d.w * 0.3, y = Math.sin(a * 1.3) * d.h * 0.36 + (d.rnd() - 0.5) * d.h * 0.3, r = d.h * (0.5 + d.rnd() * 0.32), g = d.ctx.createRadialGradient(x, y, 0, x, y, r); stop(g, 0, alpha(c, 0.42)); stop(g, 0.5, alpha(c, 0.16)); stop(g, 1, alpha(c, 0)); d.ctx.fillStyle = g; d.ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); } }),
  grid: def('motion', 'Moving grid', FULL, ['paper', 'lines'], ['@bg', '@text'], ({ ctx, w, h, c, t }) => { ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); const s = 64, o = (t * 9) % s; ctx.strokeStyle = alpha(c[1], 0.09); ctx.lineWidth = 1.5; ctx.beginPath(); for (let x = -w / 2 - s + o; x <= w / 2 + s; x += s) { ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); } for (let y = -h / 2 - s + o; y <= h / 2 + s; y += s) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); } ctx.stroke(); const g = ctx.createRadialGradient(0, 0, h * 0.2, 0, 0, w * 0.62); stop(g, 0, alpha(c[0], 0)); stop(g, 1, alpha(c[0], 0.92)); ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h); }),
  floor: def('motion', 'Grid to the horizon', FULL, ['sky', 'lines', 'glow'], ['@bg', '@accent', '@accent2'], ({ ctx, w, h, c, t }) => { ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); const y0 = h * 0.08, g = ctx.createRadialGradient(0, y0, 0, 0, y0, w * 0.5); stop(g, 0, alpha(c[2], 0.35)); stop(g, 1, alpha(c[2], 0)); ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.fillStyle = mix(c[0], '#000000', 0.12); ctx.fillRect(-w / 2, y0, w, h / 2 - y0); ctx.lineWidth = 2; ctx.beginPath(); for (let i = -22; i <= 22; i++) { ctx.moveTo(i * 26, y0); ctx.lineTo(i * 300, h / 2 + 60); } for (let i = 0; i < 14; i++) { const z = (i + ((t * 0.8) % 1)) / 14, y = y0 + (h / 2 - y0) * z ** 2.4; ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); } ctx.strokeStyle = alpha(c[1], 0.4); ctx.stroke(); }),
  dots: def('motion', 'Breathing dots', FULL, ['paper', 'dots'], ['@bg', '@text'], ({ ctx, w, h, c, t }) => { ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.fillStyle = alpha(c[1], 0.17); ctx.beginPath(); for (let x = -w / 2 + 25; x < w / 2; x += 50) for (let y = -h / 2 + 25; y < h / 2; y += 50) { const r = 2.6 + 2.6 * Math.sin(x * 0.006 + y * 0.009 - t * 1.4); if (r > 0.4) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); } } ctx.fill(); }),
  ribbons: def('motion', 'Ribbons', FULL, ['paper', 'one', 'two'], ['@bg', '@accent', '@accent2'], (d) => { const { ctx, w, h, c, t } = d; ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); for (let i = 0; i < 9; i++) { ctx.beginPath(); for (let k = 0; k <= 40; k++) { const x = -w / 2 + (w * k) / 40, y = h * 0.16 + Math.sin(k * 0.13 + t * 0.55 + i * 0.22) * h * 0.13 + Math.sin(k * 0.07 - t * 0.33 + i * 0.35) * h * 0.12 + (i - 4) * 15; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } line(ctx, 3, alpha(mix(c[1], c[2], i / 8), 0.5)); } }),
  network: def('motion', 'Linked points', FULL, ['paper', 'points'], ['@bg', '@accent'], (d) => { const { ctx, w, h, c, t } = d; ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); const p = Array.from({ length: 46 }, () => { const a = d.rnd() * 9, s = 0.12 + d.rnd() * 0.2; return [(d.rnd() - 0.5) * w * 1.05 + Math.sin(t * s + a) * 60, (d.rnd() - 0.5) * h * 1.05 + Math.cos(t * s * 1.2 + a) * 60]; }); ctx.lineWidth = 1.6; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const l = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]); if (l > 215) continue; ctx.beginPath(); ctx.moveTo(p[i][0], p[i][1]); ctx.lineTo(p[j][0], p[j][1]); ctx.strokeStyle = alpha(c[1], 0.3 * (1 - l / 215)); ctx.stroke(); } for (const [x, y] of p) { disc(ctx, x, y, 3.6); fill(ctx, alpha(c[1], 0.6)); } }),
  beams: def('motion', 'Turning beams', FULL, ['paper', 'beams'], ['@bg', '@accent'], ({ ctx, w, h, c, t }) => { ctx.fillStyle = c[0]; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.fillStyle = alpha(c[1], 0.12); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + t * 0.09; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, w * 0.75, a, a + TAU / 28); ctx.closePath(); ctx.fill(); } }),
  bokeh: def('motion', 'Soft lights', FULL, ['one', 'two'], ['@accent', '@accent2'], (d) => { for (let i = 0; i < 26; i++) { const s = 0.02 + d.rnd() * 0.04, x = (d.rnd() - 0.5) * d.w, y = (((d.rnd() - d.t * s) % 1) + 1) % 1, r = 14 + d.rnd() * 62; disc(d.ctx, x + Math.sin(d.t * 0.4 + i) * 20, (y - 0.5) * d.h * 1.25, r); fill(d.ctx, alpha(d.c[i % 2], 0.05 + 0.1 * Math.abs(Math.sin(d.t * 0.5 + i)))); } }),
  burst: def('motion', 'Burst of confetti', FULL, ['one', 'two', 'three', 'four'], ['@accent', '@accent2', '@c3', '@c4'], (d) => { for (let i = 0; i < 90; i++) { const a = d.rnd() * TAU, v = 240 + d.rnd() * 620, life = 1.5 + d.rnd(), turn = d.rnd() * 9, size = 8 + d.rnd() * 10; if (d.t <= 0 || d.t > life) continue; const drag = 1 - Math.exp(-d.t * 2.6); d.ctx.save(); d.ctx.translate(Math.cos(a) * v * drag, Math.sin(a) * v * drag * 0.8 + 130 * d.t * d.t); d.ctx.rotate(turn + d.t * 6); d.ctx.globalAlpha *= clamp((life - d.t) * 2, 0, 1); box(d.ctx, -size / 2, -size * 0.32, size, size * 0.64, 2); fill(d.ctx, d.c[i % 4]); d.ctx.restore(); } }),
  rings: def('motion', 'Spreading rings', [600, 600], ['rings'], ['@accent'], ({ ctx, w, c, t }) => { for (let i = 0; i < 4; i++) { const k = (((t * 0.32 + i / 4) % 1) + 1) % 1; disc(ctx, 0, 0, (w / 2) * k); line(ctx, 4, alpha(c[0], 0.55 * (1 - k))); } }),

  ...ACTION,
};
for (const [kind, edge] of Object.entries({ sea: 0.6, ground: 0.76, hills: 0.52, beach: 0.5, desert: 0.6 })) PROPS[kind].edge = edge;
// Models read "lamp" as a lamp for a room. Older films keep the short name.
PROPS.street_lamp = { ...PROPS.lamp };
for (const kind of ['lantern', 'lamp', 'street_lamp', 'floor_lamp', 'campfire', 'lighthouse']) PROPS[kind].light = true;
PROPS.lighthouse.note = 'It has its own turning beam and its own glow: draw no second one, and let light say when it shines.';
PROPS.lantern.note = PROPS.campfire.note = 'It glows by itself: draw no glow around it.';
PROPS.lamp.note = PROPS.street_lamp.note = 'A street lamp, for outside: in a room take floor_lamp. It glows by itself: draw no glow around it.';
PROPS.floor_lamp.note = 'For a room; it stands on the floor. It glows by itself: draw no glow around it.';
PROPS.open_boat.note = 'A boat big enough for people, seen from the side, bow to the right. Whoever is in it stands at its x, with y = the boat’s y + 40, and behind it (behind: the boat’s layer), so that its side hides the legs.';
PROPS.calendar.note = 'It hangs on a wall, at the height of a face.';
PROPS.boat.note = 'A small sailing boat for far away. People stand in open_boat.';
PROPS.beams.note = 'A paper background for motion graphics that covers everything behind it. It is no light.';
/** How far a light is on. Before its first change it was the other way round, and a change takes a third of a second. */
export function lightAt(light: { frame: number; on: boolean }[] | undefined, frame: number, fps: number): number {
  if (!light?.length) return 1; let i = -1; while (i + 1 < light.length && light[i + 1].frame <= frame) i++;
  const now = i < 0 ? !light[0].on : light[i].on, was = i < 1 ? !light[0].on : light[i - 1].on, k = i < 0 || now === was || light[i].frame <= 0 ? 1 : clamp((frame - light[i].frame + 1) / (fps / 3), 0, 1);
  return now ? k : 1 - k;
}
const OUT = '#3d4552';
/** Where a piece of open scenery has to lie so that its upper edge is at `top`, and it still reaches the lower edge of the picture. */
export function edgeAt(kind: string, top: number, picture: { width: number; height: number }): { y: number; width: number; height: number } | null {
  const def = PROPS[kind], edge = def?.edge; if (!edge) return null; const k = Math.max(picture.width / def.size[0], picture.height / def.size[1]) * 1.25;
  const height = Math.max(def.size[1] * k, (picture.height * 1.1 - top) / (1 - edge)); return { y: top - (edge - 0.5) * height, width: def.size[0] * k, height };
}

export function drawProp(ctx: Ctx, kind: string, w: number, h: number, colors: string[], seed: number, t: number, tint: (color: string) => string = (x) => named(undefined, x), on = 1) {
  const prop = PROPS[kind];
  if (!prop) return;
  const c = prop.colors.map((color, i) => tint(colors[i] || color));
  ctx.save();
  ctx.scale(w / prop.size[0], h / prop.size[1]);
  prop.draw({ ctx, w: prop.size[0], h: prop.size[1], t, c, rnd: random(seed * 7919 + 17), seed, on });
  ctx.restore();
}
