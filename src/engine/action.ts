import { clamp, lerp, random, shade, TAU } from './anim.ts';
import { alpha } from './motion/theme.ts';
import type { PropDef } from './props.ts';
import type { Ctx } from './types.ts';

/**
 * Effects for fights and other fast action, drawn the way hand-made animation does it: flat shapes in two or three
 * tones, a new drawing on every second frame, and a hard start with a long tail. `t` counts from the layer's start,
 * so an effect begins when its layer does.
 */
type Draw = Parameters<PropDef['draw']>[0];
/** Which drawing is up: twelve a second, whatever the film's rate. */
const cel = (t: number, rate = 12) => Math.floor(t * rate + 1e-6);
/** Random numbers that change with every drawing, for lines that boil. */
const fresh = (d: Draw, salt = 0, rate = 12) => random(d.seed * 9176 + salt * 131 + cel(d.t, rate) * 7919 + 5);
const path = (ctx: Ctx, points: number[][]) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
const paint = (ctx: Ctx, color: string) => { ctx.fillStyle = color; ctx.fill(); };
const quick = (k: number) => 1 - (1 - clamp(k, 0, 1)) ** 3;

const FULL: [number, number] = [1600, 900];
const def = (label: string, size: [number, number], parts: string[], colors: string[], draw: PropDef['draw']): PropDef => ({ group: 'action', label, size, parts, colors, draw, own: true });

/** A fire in one flat tone: tongues that climb out of a round body, each at its own pace, and tear off at the top. */
function flame(d: Draw, scale: number, color: string, salt: number) {
  const { ctx, w, h } = d, step = cel(d.t) / 12, r = random(d.seed * 53 + salt), foot = h / 2, wide = w * 0.4 * scale;
  ctx.beginPath(); ctx.ellipse(0, foot - h * 0.2 * scale, wide * 0.86, h * 0.24 * scale, 0, 0, TAU);
  for (let i = 0; i < 15; i++) {
    const at = (i + 0.5) / 15 * 2 - 1, pace = 1.5 + r() * 1.3, k = (r() + step * pace) % 1, arch = Math.sqrt(1 - at * at * 0.92), tall = h * (0.32 + 0.52 * arch * (0.55 + 0.45 * k)) * scale, root = wide * (0.16 + 0.1 * r()), x = at * wide * 0.92, lean = Math.sin(step * 9 + i * 1.7) * w * 0.05 + at * w * 0.05, base = foot - h * 0.12 * scale;
    ctx.moveTo(x - root, base); ctx.bezierCurveTo(x - root * 1.5, base - tall * 0.45, x + lean * 0.2 - root * 0.2, base - tall * 0.6, x + lean, base - tall); ctx.bezierCurveTo(x + lean * 0.7 + root * 0.5, base - tall * 0.62, x + root * 1.7, base - tall * 0.4, x + root, base); ctx.closePath();
    if (k > 0.45) { const q = (k - 0.45) / 0.55, s = root * 0.5 * (1 - q), y = base - tall * (1.02 + q * 0.22); ctx.moveTo(x + lean, y - s * 3); ctx.quadraticCurveTo(x + lean + s * 1.3, y, x + lean, y + s); ctx.quadraticCurveTo(x + lean - s * 1.3, y, x + lean, y - s * 3); }
  }
  paint(ctx, color);
}
function bolt(ctx: Ctx, rnd: () => number, x0: number, y0: number, x1: number, y1: number, width: number, color: string, core: string, branch = 2) {
  const long = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.round(long / 46)), nx = -(y1 - y0) / long, ny = (x1 - x0) / long, points = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, off = i === 0 || i === n ? 0 : (rnd() - 0.5) * long * 0.17; return [lerp(x0, x1, k) + nx * off, lerp(y0, y1, k) + ny * off]; });
  for (const [size, tone] of [[width * 2.6, color], [width, core]] as const) {
    ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.strokeStyle = tone; ctx.lineWidth = size; ctx.lineJoin = 'miter'; ctx.lineCap = 'round'; ctx.stroke();
  }
  for (let b = 0; b < branch; b++) { const from = points[1 + Math.floor(rnd() * (n - 1))], a = Math.atan2(y1 - y0, x1 - x0) + (rnd() - 0.5) * 1.9, l = long * (0.18 + rnd() * 0.22); bolt(ctx, rnd, from[0], from[1], from[0] + Math.cos(a) * l, from[1] + Math.sin(a) * l, width * 0.55, color, core, 0); }
}
/** A stone with a lit and a dark side. */
function stone(ctx: Ctx, rnd: () => number, r: number, color: string) {
  const n = 5 + Math.floor(rnd() * 3), p = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU + rnd() * 0.5, q = r * (0.7 + rnd() * 0.45); return [Math.cos(a) * q, Math.sin(a) * q]; });
  path(ctx, p); paint(ctx, color); ctx.strokeStyle = shade(color, -0.7); ctx.lineWidth = Math.max(1.5, r * 0.09); ctx.lineJoin = 'round'; ctx.stroke();
  path(ctx, [p[0], p[1], p[2], [0, 0]]); paint(ctx, shade(color, 0.28));
}

export const ACTION: Record<string, PropDef> = {
  focus_lines: def('Focus lines', FULL, ['lines'], ['#ffffff'], (d) => {
    const { ctx, w, h } = d, r = fresh(d), n = 150, out = Math.hypot(w, h) * 0.62; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = ((i + r()) / n) * TAU, thick = (0.002 + r() ** 3 * 0.014) * TAU, inner = 0.3 + r() * 0.26, ex = Math.cos(a) * w * 0.5 * inner * 1.25, ey = Math.sin(a) * h * 0.5 * inner * 1.35;
      ctx.moveTo(ex, ey); ctx.lineTo(Math.cos(a - thick) * out, Math.sin(a - thick) * out); ctx.lineTo(Math.cos(a + thick) * out, Math.sin(a + thick) * out); ctx.closePath();
    }
    paint(ctx, d.c[0]);
  }),
  speed_lines: def('Speed lines', FULL, ['lines'], ['#ffffff'], (d) => {
    const { ctx, w, h } = d, r = fresh(d); ctx.beginPath();
    // Fewer in the middle, where the fighter is.
    for (let i = 0; i < 90; i++) { const side = r() < 0.5 ? -1 : 1, y = side * h * (0.5 - r() ** 1.6 * 0.42), l = w * (0.2 + r() * 0.65), x = (r() - 0.5) * (w + l), t = 1 + r() ** 3 * 9; ctx.moveTo(x - l / 2, y); ctx.lineTo(x + l * 0.2, y - t / 2); ctx.lineTo(x + l / 2, y); ctx.lineTo(x + l * 0.2, y + t / 2); ctx.closePath(); }
    paint(ctx, d.c[0]);
  }),
  rush: def('Rushing background', FULL, ['base', 'streaks', 'light', 'dark'], ['#24384f', '#3f6f8f', '#dff6ff', '#0d1726'], (d) => {
    const { ctx, w, h } = d; ctx.fillStyle = d.c[0]; ctx.fillRect(-w / 2, -h / 2, w, h);
    const r = random(d.seed * 311 + 9), at = cel(d.t, 24) / 24;
    for (let i = 0; i < 130; i++) { const y = (r() - 0.5) * h, l = w * (0.25 + r() * 1.1), v = 2.4 + r() * 3.4, x = ((((r() - at * v) % 1.9) + 1.9) % 1.9) * w - w * 0.95, t = 2 + r() ** 2 * 30, tone = r(); path(ctx, [[x - l / 2, y], [x + l * 0.25, y - t / 2], [x + l / 2, y], [x + l * 0.25, y + t / 2]]); paint(ctx, tone < 0.5 ? d.c[1] : tone < 0.8 ? d.c[3] : d.c[2]); }
  }),
  aura: def('Burning aura', [700, 900], ['outside', 'middle', 'core'], ['#1fae7a', '#7df2b4', '#f2fff4'], (d) => {
    const on = quick(d.t / 0.25), { ctx } = d; ctx.save(); ctx.translate(0, d.h / 2); ctx.scale(lerp(0.5, 1, on), on); ctx.translate(0, -d.h / 2);
    ctx.globalAlpha = 0.5; flame(d, 1, d.c[0], 1); ctx.globalAlpha = 0.6; flame(d, 0.78, d.c[1], 2); ctx.globalAlpha = 0.55; flame(d, 0.52, d.c[2], 3); ctx.globalAlpha = 1;
    const r = random(d.seed + 77); for (let i = 0; i < 26; i++) { const k = (r() + cel(d.t) / 12 * (0.7 + r())) % 1, x = (r() - 0.5) * d.w * 0.95, s = 3 + r() * 9; path(ctx, [[x, d.h / 2 - k * d.h - s * 3], [x + s * 0.5, d.h / 2 - k * d.h], [x, d.h / 2 - k * d.h + s], [x - s * 0.5, d.h / 2 - k * d.h]]); paint(ctx, i % 3 ? d.c[1] : d.c[2]); }
    ctx.restore();
  }),
  shockwave: def('Shock wave', [1000, 1000], ['ring', 'glow'], ['#ffffff', '#9fe8ff'], (d) => {
    const { ctx, w } = d, k = quick(cel(d.t, 24) / 24 / 0.75), left = clamp(1 - d.t / 0.75, 0, 1), r = fresh(d, 3); if (left <= 0) return;
    for (const [at, thick, color] of [[1, 0.13, d.c[1]], [0.96, 0.06, d.c[0]], [0.62, 0.025, d.c[0]]] as const) {
      const outer = (w / 2) * k * at, n = 72, edge = Array.from({ length: n }, () => 1 + (r() - 0.5) * 0.05), ring = (q: number, back = false) => { for (let i = 0; i <= n; i++) { const j = back ? n - i : i, a = (j / n) * TAU, e = outer * q * edge[j % n]; i ? ctx.lineTo(Math.cos(a) * e, Math.sin(a) * e) : ctx.moveTo(Math.cos(a) * e, Math.sin(a) * e); } };
      ctx.beginPath(); ring(1); ring(1 - thick * left * 2.2, true); ctx.globalAlpha = color === d.c[1] ? 0.55 * left : Math.min(1, left * 1.6); paint(ctx, color);
    }
    ctx.globalAlpha = 1;
  }),
  impact: def('Impact star', [900, 900], ['star', 'edge', 'spikes'], ['#ffffff', '#ffd34d', '#15121c'], (d) => {
    const { ctx, w } = d, life = 0.34; if (d.t >= life) return; const k = cel(d.t, 24) / 24 / life, r = fresh(d, 1, 24), size = (w / 2) * (0.55 + quick(k * 3) * 0.45) * (1 - k * 0.35);
    const star = (s: number, n: number, sharp: number) => { const p: number[][] = []; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + r() * 0.12, q = i % 2 ? s * sharp * (0.8 + r() * 0.4) : s * (0.55 + r() * 0.45); p.push([Math.cos(a) * q, Math.sin(a) * q]); } path(ctx, p); };
    star(size, 15, 0.17); paint(ctx, d.c[2]); star(size * 0.86, 13, 0.3); paint(ctx, d.c[1]); star(size * 0.62, 11, 0.42); paint(ctx, d.c[0]);
  }),
  sparks: def('Flying sparks', [900, 900], ['sparks', 'hot'], ['#ff9d2e', '#fff6cf'], (d) => {
    const { ctx } = d, r = random(d.seed * 17 + 1), t = cel(d.t, 24) / 24;
    for (let i = 0; i < 46; i++) { const a = r() * TAU, v = 350 + r() * 1100, life = 0.3 + r() * 0.6, size = 2 + r() * 6, k = t / life; if (k >= 1) continue; const far = v * (1 - Math.exp(-t * 4)) / 4, x = Math.cos(a) * far, y = Math.sin(a) * far + 420 * t * t, tail = 16 + (v / 14) * (1 - k); path(ctx, [[x, y], [x - Math.cos(a) * tail - Math.sin(a) * size / 2, y - Math.sin(a) * tail + Math.cos(a) * size / 2], [x - Math.cos(a) * tail * 1.5, y - Math.sin(a) * tail * 1.5], [x - Math.cos(a) * tail + Math.sin(a) * size / 2, y - Math.sin(a) * tail - Math.cos(a) * size / 2]]); paint(ctx, k < 0.4 ? d.c[1] : d.c[0]); }
  }),
  debris: def('Flying stones', FULL, ['stone', 'more stone'], ['#6f6a78', '#4c4857'], (d) => {
    const { ctx, w, h } = d, r = random(d.seed * 29 + 3), t = cel(d.t, 24) / 24;
    for (let i = 0; i < 44; i++) { const a = -Math.PI * (0.12 + r() * 0.76), v = 500 + r() * 1100, size = 6 + r() ** 2.4 * 62, x = Math.cos(a) * v * t + (r() - 0.5) * w * 0.2, y = h * 0.34 + Math.sin(a) * v * t + 1150 * t * t, turn = (r() - 0.5) * 16 * t + r() * 6, form = random(i * 37 + d.seed); if (y > h * 0.75) continue; ctx.save(); ctx.translate(x, y); ctx.rotate(turn); stone(ctx, form, size, d.c[i % 2]); ctx.restore(); }
  }),
  dust: def('Burst of dust', [1200, 600], ['light', 'shade'], ['#d8cdbb', '#9a8c7c'], (d) => {
    const { ctx, w, h } = d, r = random(d.seed * 41 + 7), t = cel(d.t) / 12, puffs = Array.from({ length: 58 }, () => ({ side: r() < 0.5 ? -1 : 1, v: r() ** 0.8, s: 0.35 + r() ** 1.5 * 0.9, up: r() ** 1.6, life: 0.55 + r() * 0.85 }));
    // Two flat tones, as painted smoke has. A puff that is dying is eaten away from below, so it turns into a crescent.
    for (const [tone, lift, k] of [[d.c[1], 0, 1], [d.c[0], 0.2, 0.84]] as const) for (const p of puffs) {
      const q = t / p.life; if (q >= 1) continue;
      const go = quick(q * 1.15), size = h * 0.115 * p.s * (0.5 + go), x = p.side * p.v * w * 0.45 * go, y = h * 0.44 - size * 0.7 - p.up * (1.15 - p.v) * h * 0.62 * go, eaten = q > 0.4 ? (q - 0.4) / 0.6 : 0;
      ctx.beginPath(); ctx.ellipse(x - size * lift * 0.35, y - size * lift - size * eaten * 0.55, size * k * (1 - eaten * 0.55), size * k * (1 - eaten), 0, 0, TAU); paint(ctx, tone);
    }
  }),
  slash: def('Slash', [1100, 1100], ['blade', 'edge'], ['#ffffff', '#7fe9d0'], (d) => {
    const { ctx, w } = d, t = cel(d.t, 24) / 24, head = quick(t / 0.16), tail = quick((t - 0.07) / 0.24); if (tail >= 1) return;
    const from = -2.5, span = 3.1, arc = (r0: number, thick: number, color: string) => { const n = 40, a: number[][] = [], b: number[][] = []; for (let i = 0; i <= n; i++) { const k = lerp(tail, head, i / n), q = from + span * k, body = Math.sin((i / n) * Math.PI) ** 0.7 * thick; a.push([Math.cos(q) * r0, Math.sin(q) * r0 * 0.72]); b.push([Math.cos(q) * (r0 - body), Math.sin(q) * (r0 - body) * 0.72]); } path(ctx, [...a, ...b.reverse()]); paint(ctx, color); };
    arc(w * 0.47, w * 0.17, d.c[1]); arc(w * 0.46, w * 0.1, d.c[0]);
  }),
  lightning: def('Crackling lightning', [900, 900], ['glow', 'core'], ['#8b5cf6', '#f5efff'], (d) => {
    const r = fresh(d), { ctx, w, h } = d; for (let i = 0; i < 4; i++) { if (r() < 0.25) continue; const a = r() * TAU, b = a + Math.PI * (0.5 + r()), q = 0.3 + r() * 0.18; bolt(ctx, r, Math.cos(a) * w * q, Math.sin(a) * h * q, Math.cos(b) * w * q, Math.sin(b) * h * q, 3 + r() * 5, d.c[0], d.c[1]); }
  }),
  gale: def('Leaves in the wind', FULL, ['leaves', 'more leaves'], ['#5fae6b', '#c9d977'], (d) => {
    const { ctx, w, h } = d, r = random(d.seed * 61 + 11), t = cel(d.t, 24) / 24;
    for (let i = 0; i < 46; i++) { const v = 0.5 + r() * 1.1, x = ((((r() + t * v) % 1.2) + 1.2) % 1.2 - 0.6) * w * 1.05, y = (r() - 0.5) * h + Math.sin(t * 5 * v + i) * 34, s = (10 + r() ** 2 * 34) * v; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 7 * v + i) * 1.1 + 0.2); ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 9 * v + i * 2))); ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.36, s, 0); ctx.quadraticCurveTo(0, s * 0.36, -s, 0); paint(ctx, d.c[i % 2]); ctx.restore(); }
  }),
  embers: def('Rising embers', FULL, ['embers', 'hot'], ['#ff7a2e', '#ffe29a'], (d) => {
    const { ctx, w, h } = d, r = random(d.seed * 67 + 13), t = cel(d.t, 24) / 24;
    for (let i = 0; i < 80; i++) { const v = 0.05 + r() * 0.16, k = (r() + t * v) % 1, x = (r() - 0.5) * w * 1.1 + Math.sin(t * 2 + i) * 26, s = (1.5 + r() * 4) * (1 - k * 0.6), glow = 0.45 + 0.55 * Math.abs(Math.sin(t * 6 + i)); ctx.globalAlpha = glow * clamp((1 - k) * 3, 0, 1); ctx.beginPath(); ctx.arc(x, h * 0.55 - k * h * 1.1, s, 0, TAU); paint(ctx, d.c[i % 3 ? 0 : 1]); }
    ctx.globalAlpha = 1;
  }),
  ink: def('Ink splash', [1400, 800], ['ink'], ['#0d0b12'], (d) => {
    const { ctx, w, h } = d, r = random(d.seed * 71 + 17), k = quick(cel(d.t, 24) / 24 / 0.35), n = 64, p: number[][] = []; if (k <= 0) return;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, spike = r() > 0.72 ? 1 + r() * 0.4 : 0.62 + r() * 0.22; p.push([Math.cos(a) * w * 0.36 * spike * k, Math.sin(a) * h * 0.34 * spike * k]); }
    ctx.beginPath(); for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; i ? ctx.quadraticCurveTo(a[0], a[1], m[0], m[1]) : ctx.moveTo(m[0], m[1]); } ctx.closePath(); paint(ctx, d.c[0]);
    for (let i = 0; i < 40; i++) { const a = r() * TAU, q = 0.36 + r() * 0.16, s = (3 + r() ** 3 * 26) * k; ctx.beginPath(); ctx.ellipse(Math.cos(a) * w * q * k, Math.sin(a) * h * q * k, s * 1.5, s, a, 0, TAU); ctx.fill(); }
  }),
  // These two change the picture under them (see `treat`). In the library they show what they do to it.
  impact_frame: def('Impact frame', FULL, ['ink', 'paper', 'colour between'], ['#0b0a10', '#ffffff', ''], (d) => { d.ctx.fillStyle = d.c[1]; d.ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); ACTION.focus_lines.draw({ ...d, c: [d.c[0]] }); }),
  negative: def('Negative', FULL, ['tint'], [''], (d) => { d.ctx.fillStyle = '#ffffff'; d.ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); ACTION.focus_lines.draw({ ...d, c: ['#0b0a10'] }); }),
};

const rgb = (color: string): [number, number, number] | null => { const m = /^#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(color); if (!m) return null; const x = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as [number, number, number]; };
export const TREATMENTS = ['impact_frame', 'negative'];
/** Redraw everything painted so far: a drawing in ink for the one or two frames of a blow, or its negative. */
export function treat(ctx: Ctx, kind: string, w: number, h: number, colors: string[], seed: number, t: number, sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }) {
  const picture = ctx.getImageData(0, 0, w, h), px = picture.data, n = w * h, own = (ctx as unknown as { canvas: CanvasImageSource }).canvas;
  if (kind === 'negative') {
    const tint = rgb(colors[0] ?? '') ?? [255, 255, 255];
    // Without colour, as the negative of an ink drawing is: turned colours would look like a mistake.
    for (let i = 0; i < n * 4; i += 4) { const v = clamp((255 - (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) - 128) * 1.5 + 128, 0, 255); for (let k = 0; k < 3; k++) px[i + k] = (v * tint[k]) / 255; }
    ctx.putImageData(picture, 0, 0); return;
  }
  // Compared with a soft copy of itself, the picture gives up its outlines as well as its shadows.
  const sw = Math.max(2, Math.round(w / 40)), sh = Math.max(2, Math.round(h / 40)), small = sheet(sw, sh), big = sheet(w, h);
  small.ctx.drawImage(own, 0, 0, sw, sh); big.ctx.drawImage(small.canvas, 0, 0, w, h);
  const soft = big.ctx.getImageData(0, 0, w, h).data, light = (a: Uint8ClampedArray, i: number) => a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11;
  // The grain of a painting would turn into dots, so the picture is read a little out of focus.
  const mw = Math.max(2, Math.round(w / 3)), mh = Math.max(2, Math.round(h / 3)), third = sheet(mw, mh), near = sheet(w, h); third.ctx.drawImage(own, 0, 0, mw, mh); near.ctx.drawImage(third.canvas, 0, 0, w, h);
  const read = near.ctx.getImageData(0, 0, w, h).data; let mean = 0; for (let i = 0; i < n * 4; i += 64) mean += light(read, i); mean /= Math.ceil(n / 16);
  const ink = rgb(colors[0] ?? '') ?? [11, 10, 16], paper = rgb(colors[1] ?? '') ?? [255, 255, 255], between = rgb(colors[2] ?? '');
  for (let i = 0; i < n * 4; i += 4) { const line = light(soft, i) * 0.45 + mean * 0.55, v = light(read, i) * 0.7 + light(px, i) * 0.3, c = v < line * 0.86 ? ink : between && v < line * 1.16 ? between : paper; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; }
  ctx.putImageData(picture, 0, 0);
  // Scratches towards the blow, in ink.
  ctx.save(); ctx.setTransform(w / FULL[0], 0, 0, h / FULL[1], w / 2, h / 2);
  ACTION.focus_lines.draw({ ctx, w: FULL[0], h: FULL[1], t, c: [alpha(colors[0] || '#0b0a10', 0.92)], rnd: random(seed), seed, on: 1 }); ctx.restore();
}
