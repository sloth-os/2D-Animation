import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { Colour } from './light.ts';

/** The air between the painted places and the lit actors: glow, pools of light, snow in depth, mist, wool, grain. All of it drawn, none of it bought. */
const rgba = (c: Colour, a: number) => `rgba(${c.map((v) => Math.round(Math.min(1, v) * 255)).join(',')},${Math.max(0, Math.min(1, a))})`;
const chance = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
/** A small flame is never still: 0.8 to 1.1, the same for the same time. */
export const flicker = (t: number, seed = 0) => 0.96 + 0.07 * Math.sin(t * 9.1 + seed) + 0.05 * Math.sin(t * 23.7 + seed * 2.3) + 0.04 * Math.sin(t * 41.3 + seed * 5.1);

/** Light in the air round a lamp. */
export function glow(x: SKRSContext2D, px: number, py: number, r: number, color: Colour, power = 1) {
  x.save(); x.globalCompositeOperation = 'screen'; const g = x.createRadialGradient(px, py, 0, px, py, r);
  for (const [at, a] of [[0, 0.9], [0.05, 0.55], [0.16, 0.26], [0.4, 0.09], [0.7, 0.025], [1, 0]]) g.addColorStop(at, rgba(color, a * power)); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); x.restore();
}
/** Light that falls on what is painted: it brings the colours out instead of lying over them. `flat` makes it a pool on the ground. */
export function pool(x: SKRSContext2D, px: number, py: number, r: number, color: Colour, power = 1, flat = 1) {
  x.save(); x.globalCompositeOperation = 'color-dodge'; x.translate(px, py); x.scale(1, flat); const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [at, a] of [[0, 0.62], [0.3, 0.42], [0.65, 0.14], [1, 0]]) g.addColorStop(at, rgba(color, a * power)); x.fillStyle = g; x.fillRect(-r, -r, r * 2, r * 2); x.restore();
}
/** Everything takes on the colour of the night. */
export function night(x: SKRSContext2D, w: number, h: number, color: Colour, power = 1) { x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = rgba(color.map((v) => 1 - (1 - v) * power) as Colour, 1); x.fillRect(0, 0, w, h); x.restore(); }

export interface Snow { wind: number; fall: number; amount: number; near?: boolean; lamp?: { x: number; y: number; r: number; color: Colour }; seed?: number }
/** Snow in layers: far flakes are small and slow, near ones large and out of focus. A lamp makes those round it shine. */
export function snow(x: SKRSContext2D, w: number, h: number, t: number, o: Snow) {
  for (const layer of o.near ? [3, 4] : [0, 1, 2]) {
    const depth = [0.35, 0.6, 1, 1.9, 3.4][layer], n = Math.round(o.amount * [260, 170, 90, 26, 8][layer]), size = [1.5, 2.3, 3.6, 8, 19][layer], W = w + 300, H = h + 120, fast = Math.hypot(o.wind, o.fall) * depth;
    for (let i = 0; i < n; i++) {
      const s = i * 7.3 + layer * 100 + (o.seed ?? 0), a = chance(s, 1), b = chance(s, 2), c = chance(s, 3), px = ((((a * W + t * o.wind * depth * (0.8 + c * 0.4) + Math.sin(t * (0.7 + c) + a * 9) * 14 * depth) % W) + W) % W) - 150, py = ((((b * H + t * o.fall * depth * (0.8 + a * 0.4)) % H) + H) % H) - 60;
      let color: Colour = [0.78, 0.86, 1], alpha = [0.4, 0.55, 0.75, 0.2, 0.1][layer]; if (o.lamp) { const k = Math.max(0, 1 - Math.hypot(px - o.lamp.x, py - o.lamp.y) / o.lamp.r) ** 1.5; color = color.map((v, q) => v * (1 - k) + o.lamp!.color[q] * k) as Colour; alpha = Math.min(1, alpha * (0.75 + 1.6 * k)); }
      // In a storm a flake is a stroke, as long as it flies while a frame is seen.
      const long = Math.min(60 * depth, fast / 48), k = long / Math.max(1, Math.hypot(o.wind, o.fall)); x.strokeStyle = rgba(color, alpha); x.lineWidth = (size * (0.7 + c * 0.6)) / (1 + long / (size * 9)); x.lineCap = 'round'; x.beginPath(); x.moveTo(px, py); x.lineTo(px - o.wind * k + 0.01, py - o.fall * k); x.stroke();
    }
  }
}
/** Banks of mist that drift by. */
export function mist(x: SKRSContext2D, w: number, y: number, tall: number, t: number, color: Colour, power: number, speed = 20) {
  for (let i = 0; i < 9; i++) { const r = w * (0.16 + 0.12 * chance(i, 5)), px = (((chance(i, 6) * (w + 2 * r) + t * speed * (0.6 + chance(i, 7))) % (w + 2 * r)) + w + 2 * r) % (w + 2 * r) - r, py = y + (chance(i, 8) - 0.5) * tall; x.save(); x.translate(px, py); x.scale(1, 0.3); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, rgba(color, 0.3 * power)); g.addColorStop(1, rgba(color, 0)); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); }
}
/** The soft dark under a figure. */
export function shadow(x: SKRSContext2D, px: number, py: number, wide: number, color: Colour, power: number, lean = 0) { x.save(); x.globalCompositeOperation = 'multiply'; x.translate(px + lean, py); x.scale(1, 0.16); const g = x.createRadialGradient(0, 0, 0, 0, 0, wide); g.addColorStop(0, rgba(color, power)); g.addColorStop(0.55, rgba(color, power * 0.6)); g.addColorStop(1, rgba(color, 0)); x.fillStyle = g; x.fillRect(-wide, -wide, wide * 2, wide * 2); x.restore(); }

let paper: Canvas | null = null;
/** The end of every frame: corners a little darker, and the grain of paper, which changes twelve times a second. */
export function finish(x: SKRSContext2D, w: number, h: number, t: number, grain = 0.035, corners = 0.4) {
  const v = x.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.66); v.addColorStop(0, 'rgba(6,8,24,0)'); v.addColorStop(1, `rgba(6,8,24,${corners})`); x.fillStyle = v; x.fillRect(0, 0, w, h);
  if (!paper) { paper = createCanvas(512, 512); const p = paper.getContext('2d'), I = p.createImageData(512, 512); let seed = 77; for (let i = 0; i < 512 * 512; i++) { seed = (seed + 0x6d2b79f5) | 0; let q = Math.imul(seed ^ (seed >>> 15), 1 | seed); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; const a = 128 + (((q ^ (q >>> 14)) >>> 0) / 4294967296 - 0.5) * 210; I.data[i * 4] = I.data[i * 4 + 1] = I.data[i * 4 + 2] = a; I.data[i * 4 + 3] = 255; } p.putImageData(I, 0, 0); }
  const n = Math.floor(t * 12); x.save(); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = grain * 4; const dx = Math.floor(chance(n, 1) * 512), dy = Math.floor(chance(n, 2) * 512); for (let a = -dx; a < w; a += 512) for (let b = -dy; b < h; b += 512) x.drawImage(paper, a, b); x.restore();
}
