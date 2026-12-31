import { sample, TAU } from './anim.ts';
import { mix as blend, rgb } from './motion/theme.ts';
import type { Make, Mixer } from './strokes.ts';
import type { Ctx, Effect, EffectKind } from './types.ts';

/** What can be done to the finished picture of a layer. Everything is worked out with plain drawing and plain numbers, so it looks the same in every browser and on a server. */
export const EFFECT_NAMES: Record<EffectKind, string> = { blur: 'Blur', glow: 'Glow', shade: 'Shadow side', rim: 'Lit edge', outline: 'Outline', tint: 'Tint', color: 'Colours', wave: 'Ripple' };
export interface Sheet { canvas: CanvasImageSource; ctx: Ctx }
interface At { w: number; h: number; /** Output pixels for a pixel of the film. */ k: number; frame: number; fps: number; make: Make; mix: Mixer }

/** Softens a picture. It is made small first when the blur is wide, for then nobody can see the dots, and a wide blur costs no more than a small one. */
export function soften(from: CanvasImageSource, radius: number, w: number, h: number, make: Make): Sheet {
  const out = make(w, h); if (radius < 0.3) { out.ctx.drawImage(from, 0, 0); return out; }
  let sw = w, sh = h, r = radius, at = from, aw = w, ah = h;
  while (r > 2.4 && sw > 8 && sh > 8) { sw = Math.max(4, Math.ceil(sw / 2)); sh = Math.max(4, Math.ceil(sh / 2)); r /= 2; const half = make(sw, sh); half.ctx.imageSmoothingEnabled = true; half.ctx.drawImage(at, 0, 0, aw, ah, 0, 0, sw, sh); at = half.canvas; aw = sw; ah = sh; }
  const small = make(sw, sh); small.ctx.drawImage(at, 0, 0); const image = small.ctx.getImageData(0, 0, sw, sh); boxes(image.data, sw, sh, r); small.ctx.putImageData(image, 0, 0);
  // Back up in steps of two, or the dots of the small one would show.
  let up: Sheet = small, uw = sw, uh = sh; while (uw * 2 < w || uh * 2 < h) { const nw = Math.min(w, uw * 2), nh = Math.min(h, uh * 2), next = make(nw, nh); next.ctx.imageSmoothingEnabled = true; next.ctx.drawImage(up.canvas, 0, 0, uw, uh, 0, 0, nw, nh); up = next; uw = nw; uh = nh; }
  out.ctx.imageSmoothingEnabled = true; out.ctx.drawImage(up.canvas, 0, 0, uw, uh, 0, 0, w, h); return out;
}
/** Three averages in a row, along and across, which is as good as a bell curve. Colours are weighed by how solid they are, so that no dark edge comes in. Only the part with something in it is worked on, and down the picture it goes line by line, because that is how the dots lie in memory. */
export function boxes(d: Uint8ClampedArray, W: number, H: number, sigma: number) {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)), size = 2 * r + 1; let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) { const line = y * W * 4 + 3; let a = 0; while (a < W && !d[line + a * 4]) a++; if (a === W) continue; let b = W - 1; while (!d[line + b * 4]) b--; if (y < y0) y0 = y; y1 = y; if (a < x0) x0 = a; if (b > x1) x1 = b; } if (y1 < 0) return;
  x0 = Math.max(0, x0 - 3 * r); y0 = Math.max(0, y0 - 3 * r); x1 = Math.min(W - 1, x1 + 3 * r); y1 = Math.min(H - 1, y1 + 3 * r); const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h, row = w * 4, a = new Float32Array(n * 4), b = new Float32Array(n * 4), sums = new Float64Array(row);
  for (let y = 0; y < h; y++) for (let x = 0, i = ((y + y0) * W + x0) * 4, o = y * row; x < w; x++, i += 4, o += 4) { const s = d[i + 3], k = s / 255; if (!s) continue; a[o] = d[i] * k; a[o + 1] = d[i + 1] * k; a[o + 2] = d[i + 2] * k; a[o + 3] = s; }
  const along = (from: Float32Array, to: Float32Array) => { for (let y = 0; y < h; y++) { const base = y * row, end = base + row; let s0 = 0, s1 = 0, s2 = 0, s3 = 0; for (let o = base; o < Math.min(end, base + (r + 1) * 4); o += 4) { s0 += from[o]; s1 += from[o + 1]; s2 += from[o + 2]; s3 += from[o + 3]; } for (let o = base, out = base - r * 4, next = base + (r + 1) * 4; o < end; o += 4, out += 4, next += 4) { to[o] = s0 / size; to[o + 1] = s1 / size; to[o + 2] = s2 / size; to[o + 3] = s3 / size; if (out >= base) { s0 -= from[out]; s1 -= from[out + 1]; s2 -= from[out + 2]; s3 -= from[out + 3]; } if (next < end) { s0 += from[next]; s1 += from[next + 1]; s2 += from[next + 2]; s3 += from[next + 3]; } } } };
  const down = (from: Float32Array, to: Float32Array) => { sums.fill(0); for (let y = 0; y < Math.min(h, r + 1); y++) for (let i = 0, o = y * row; i < row; i++, o++) sums[i] += from[o]; for (let y = 0; y < h; y++) { const o = y * row, out = y - r, next = y + r + 1; for (let i = 0; i < row; i++) to[o + i] = sums[i] / size; if (out >= 0) { const q = out * row; for (let i = 0; i < row; i++) sums[i] -= from[q + i]; } if (next < h) { const q = next * row; for (let i = 0; i < row; i++) sums[i] += from[q + i]; } } };
  for (let i = 0; i < 3; i++) { along(a, b); down(b, a); }
  for (let y = 0; y < h; y++) for (let x = 0, i = ((y + y0) * W + x0) * 4, o = y * row; x < w; x++, i += 4, o += 4) { const s = a[o + 3], k = s / 255; if (k > 0.001) { d[i] = a[o] / k; d[i + 1] = a[o + 1] / k; d[i + 2] = a[o + 2] / k; } d[i + 3] = s; }
}
const flat = (from: CanvasImageSource, color: string, at: At): Sheet => { const s = at.make(at.w, at.h); s.ctx.drawImage(from, 0, 0); s.ctx.globalCompositeOperation = 'source-in'; s.ctx.fillStyle = color; s.ctx.fillRect(0, 0, at.w, at.h); s.ctx.globalCompositeOperation = 'source-over'; return s; };

export function applyEffects(from: Sheet, effects: Effect[], at: At): Sheet {
  let now = from; const { w, h, k, make, mix } = at;
  for (const e of effects) {
    if (e.off) continue; const amount = sample(e.amount, at.frame), size = sample(e.size, at.frame) * k, color = e.color ? mix(e.color) : '';
    switch (e.kind) {
      case 'blur': if (size > 0.2) now = soften(now.canvas, size * amount, w, h, make); break;
      case 'glow': {
        if (amount <= 0 || size < 0.2) break; const light = soften(color ? flat(now.canvas, color, at).canvas : now.canvas, size, w, h, make), out = make(w, h);
        // The light lies around the thing and, as in a lens, also over it.
        out.ctx.globalAlpha = Math.min(1, amount); out.ctx.drawImage(light.canvas, 0, 0); if (amount > 1) { out.ctx.globalAlpha = Math.min(1, amount - 1); out.ctx.drawImage(light.canvas, 0, 0); } out.ctx.globalAlpha = 1; out.ctx.drawImage(now.canvas, 0, 0); out.ctx.globalCompositeOperation = 'lighter'; out.ctx.globalAlpha = Math.min(1, amount * 0.2); out.ctx.drawImage(light.canvas, 0, 0); out.ctx.globalAlpha = 1; out.ctx.globalCompositeOperation = 'source-over'; now = out; break;
      }
      case 'shade': case 'rim': {
        // The same shape, moved towards the light: what it leaves uncovered is the side away from it.
        if (amount <= 0 || size < 0.2) break; const way = (e.angle * Math.PI) / 180, sign = e.kind === 'shade' ? -1 : -1, dx = Math.cos(way) * size * sign, dy = Math.sin(way) * size * sign, side = flat(now.canvas, color || (e.kind === 'shade' ? '#000' : '#fff'), at), cover = make(w, h);
        cover.ctx.drawImage(now.canvas, dx, dy); const soft = e.soft * k > 0.3 ? soften(cover.canvas, e.soft * k, w, h, make) : cover; side.ctx.globalCompositeOperation = 'destination-out'; side.ctx.drawImage(soft.canvas, 0, 0);
        const out = make(w, h); out.ctx.drawImage(now.canvas, 0, 0); out.ctx.globalCompositeOperation = 'source-atop'; out.ctx.globalAlpha = Math.min(1, amount); out.ctx.drawImage(side.canvas, 0, 0); out.ctx.globalAlpha = 1; out.ctx.globalCompositeOperation = 'source-over'; now = out; break;
      }
      case 'outline': {
        if (size < 0.2) break; const shape = flat(now.canvas, color || '#fff', at), out = make(w, h), n = Math.max(12, Math.min(48, Math.ceil(size * 2.2)));
        out.ctx.globalAlpha = Math.min(1, amount); for (const r of size > 4 ? [size, size * 0.5] : [size]) for (let i = 0; i < n; i++) out.ctx.drawImage(shape.canvas, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r); out.ctx.globalAlpha = 1; out.ctx.drawImage(now.canvas, 0, 0); now = out; break;
      }
      case 'tint': { if (amount <= 0) break; const out = make(w, h); out.ctx.drawImage(now.canvas, 0, 0); out.ctx.globalCompositeOperation = 'source-atop'; out.ctx.globalAlpha = Math.min(1, amount); out.ctx.fillStyle = color || '#000'; out.ctx.fillRect(0, 0, w, h); out.ctx.globalAlpha = 1; out.ctx.globalCompositeOperation = 'source-over'; now = out; break; }
      case 'color': { const light = sample(e.size, at.frame); if (amount === 1 && light === 1 && !(e.angle % 360)) break; const out = make(w, h); out.ctx.drawImage(now.canvas, 0, 0); const image = out.ctx.getImageData(0, 0, w, h); recolor(image.data, amount, light, e.angle); out.ctx.putImageData(image, 0, 0); now = out; break; }
      case 'wave': {
        const by = amount * k, long = Math.max(4, size), t = at.frame / at.fps; if (Math.abs(by) < 0.2) break; const out = make(w, h), step = Math.max(1, Math.round(k));
        for (let y = 0; y < h; y += step) out.ctx.drawImage(now.canvas, 0, y, w, Math.min(step, h - y), Math.sin((y / long) * TAU + t * e.soft * 5) * by, y, w, Math.min(step, h - y)); now = out; break;
      }
    }
  }
  return now;
}
/** Turns the hue, takes colour away or adds it, and makes it darker or lighter, with the weights the eye gives to red, green and blue. */
function recolor(d: Uint8ClampedArray, saturation: number, light: number, hue: number) {
  const a = (hue * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [lr, lg, lb] = [0.213, 0.715, 0.072], turn = [lr + c * (1 - lr) - s * lr, lg - c * lg - s * lg, lb - c * lb + s * (1 - lb), lr - c * lr + s * 0.143, lg + c * (1 - lg) + s * 0.14, lb - c * lb - s * 0.283, lr - c * lr - s * (1 - lr), lg - c * lg + s * lg, lb + c * (1 - lb) + s * lb];
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = d[i], g = d[i + 1], b = d[i + 2]; let x = turn[0] * r + turn[1] * g + turn[2] * b, y = turn[3] * r + turn[4] * g + turn[5] * b, z = turn[6] * r + turn[7] * g + turn[8] * b; const grey = lr * x + lg * y + lb * z; x = grey + (x - grey) * saturation; y = grey + (y - grey) * saturation; z = grey + (z - grey) * saturation; d[i] = x * light; d[i + 1] = y * light; d[i + 2] = z * light; }
}
/** A colour for the button of an effect, as it will come out. */
export const shown = (color: string, k: number) => (rgb(color) ? blend('#ffffff', color, k) : color);
