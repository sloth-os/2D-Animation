import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lit, relief, type Colour, type Lamp, type Mood, type Relief } from '../light.ts';
import { finish, flicker, glow, night, shadow, snow, type Snow } from '../stage.ts';
import { readCels, type Cel } from './cels.ts';

/** Plays a shot: its drawings in time, the light on them, the place behind and before them, and the camera. */
export const W = 1920, H = 1080, FPS = 24, CELL = 1072, FULL = W / CELL;
export const AMBER: Colour = [1, 0.64, 0.3], CANDLE: Colour = [1, 0.8, 0.5], COLD: Colour = [0.45, 0.64, 1];
export type X = ReturnType<Canvas['getContext']>;
export const clamp = (v: number) => Math.max(0, Math.min(1, v)), ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const buffer = (w = W, h = H) => createCanvas(w, h), chance = (a: number, b: number) => { const s = Math.sin(a * 91.7 + b * 47.3) * 24634.6345; return s - Math.floor(s); };
const here = dirname(fileURLToPath(import.meta.url)), seen = new Map<string, Promise<Image>>();
/** The paintings are not on the main branch. With `empty` the cut list can be read without them: every painting is a clear sheet. */
export const paintings = { empty: false };
export const picture = (name: string) => { let p = seen.get(name); if (!p) { p = paintings.empty ? Promise.resolve(createCanvas(W, H) as unknown as Image) : loadImage(join(here, 'material', `${name}.webp`)); seen.set(name, p); } return p; };
/** Where a flame is in the picture, and how large it was drawn. */
export type Flame = [number, number, number];
/** How a view goes from one place to another: middle and size, at the start and at the end. */
export type View = [number, number, number, number?, number?, number?];
export interface Now { t: number; k: number; pose: number; since: number; flames: Flame[]; f: number }
export interface Part {
  seconds: number; place: string; /** The part of the place that is seen, before the camera moves. */ view?: View; blur?: number; dim?: [Colour, number];
  /** The shot whose drawings play, and for every main pose how long it is held and how long the way to the next one takes. */ act?: string; from?: number; beats?: [number, number][]; /** A loop plays its poses round and round, this many seconds for one round. */ round?: number;
  at?: [number, number] | ((t: number) => [number, number]); scale?: number; foot?: number; breath?: number;
  mood?: Mood | ((n: Now) => Mood); /** What a lit lantern in the drawing does: its power on the figures and how wide it glows. */ lantern?: { power: number; reach: number; glow: number; z?: number; on?: (t: number) => number };
  flames?: (cel: Cel, t: number) => Flame[]; /** Where the light comes from when the drawing shows no flame. */ keep?: Flame;
  shadows?: [number, number, number, number][]; /** Things of the place that stand before the figures. */ front?: [number, number][][];
  behind?: (x: X, n: Now) => void; before?: (x: X, n: Now) => void; over?: (x: X, n: Now) => void;
  camera?: View; shake?: (t: number) => number; flakes?: Omit<Snow, 'near' | 'lamp'>; near?: number; grain?: number; corners?: number; fade?: [number, number];
}
const between = (v: View, k: number): [number, number, number] => [mix(v[0], v[3] ?? v[0], k), mix(v[1], v[4] ?? v[1], k), mix(v[2], v[5] ?? v[2], k)];
/** Which drawing shows when: every pose rests, and the drawings between hurry from one to the next, slower at both ends. */
export function clock(all: Cel[], p: Part, t: number): { i: number; since: number } {
  const at = (pose: number, way: number) => { let best = 0, far = 9; all.forEach((c, i) => { if (c.pose !== pose) return; const d = Math.abs(c.way - way); if (d < far) { far = d; best = i; } }); return best; };
  if (p.round) { const n = all.length, u = ((t / p.round) % 1) * n; return { i: Math.floor(u) % n, since: 1 }; }
  let now = 0; const first = p.from ?? 0; for (const [i, [hold, move]] of (p.beats ?? [[9, 0]]).entries()) {
    const pose = first + i; if (t < now + hold || i === p.beats!.length - 1) return { i: at(pose, 0), since: t - now }; now += hold;
    if (t < now + move) { const mids = all.filter((c) => c.pose === pose && c.way > 0), u = (t - now) / move, w = u * u * (3 - 2 * u), n = mids.length; if (!n) return { i: at(pose, 0), since: 1 }; const slot = Math.min(n - 1, Math.floor(w * n)); return { i: all.indexOf(mids[slot]), since: 1 }; } now += move;
  }
  return { i: 0, since: t };
}
/** Draws a place so that the point (cx, cy) of it is in the middle, `z` times as large. */
export function show(x: X, im: Image | Canvas, [cx, cy, z]: [number, number, number]) { x.drawImage(im, W / 2 - cx * z, H / 2 - cy * z, W * z, H * z); }
const inside = ([cx, cy, z]: [number, number, number]): [number, number, number] => { const s = Math.max(1, z), a = W / 2 / s, b = H / 2 / s; return [Math.max(a, Math.min(W - a, cx)), Math.max(b, Math.min(H - b, cy)), s]; };

export async function open(p: Part, cels: string): Promise<(x: X, t: number) => void> {
  const raw = await picture(p.place), view: View = p.view ?? [W / 2, H / 2, 1], all = p.act ? readCels(p.act, cels) : [], full = !p.scale && !p.at, S = p.scale ?? (full ? FULL * 1.02 : FULL), kept = new Map<number, { r: Relief; c: Canvas }>(), files = new Map<number, Image>();
  for (const [i, c] of all.entries()) files.set(i, await loadImage(c.file));
  let back: Image | Canvas = raw; if (p.blur || p.dim) { const c = buffer(), y = c.getContext('2d'); if (p.blur) y.filter = `blur(${p.blur}px)`; y.drawImage(raw, -(p.blur ?? 0), -(p.blur ?? 0), W + 2 * (p.blur ?? 0), H + 2 * (p.blur ?? 0)); y.filter = 'none'; if (p.dim) night(y as never, W, H, ...p.dim); back = c; }
  let front: Canvas | null = null; if (p.front) { front = buffer(); const y = front.getContext('2d'); y.filter = 'blur(1.6px)'; for (const poly of p.front) { y.beginPath(); poly.forEach(([a, b], i) => (i ? y.lineTo(a, b) : y.moveTo(a, b))); y.closePath(); y.fill(); } y.filter = 'none'; y.globalCompositeOperation = 'source-in'; y.drawImage(back, 0, 0, W, H); }
  const cel = (i: number) => { let k = kept.get(i); if (!k) { const im = files.get(i)!, c = buffer(Math.round(im.width * S), Math.round(im.height * S)), y = c.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(im, 0, 0, c.width, c.height); k = { c, r: relief(c, Math.min(1150, c.height * 0.95)) }; kept.set(i, k); if (kept.size > 6) kept.delete(kept.keys().next().value!); } return k; };
  return (x, t) => {
    const k = ease(t / p.seconds), place = p.at ? (typeof p.at === 'function' ? p.at(t) : p.at) // A drawing that fills the picture is a little larger than it, so that no edge of the sheet is ever seen.
      : ((full ? [-0.01 * W, -4] : [0, 0]) as [number, number]), n: Now = { t, k: t / p.seconds, pose: 0, since: t, flames: [], f: flicker(t, p.seconds) }; let i = 0;
    if (all.length) { const c = clock(all, p, t); i = c.i; n.pose = all[i].pose + all[i].way; n.since = c.since; n.flames = (p.flames ? p.flames(all[i], t) : all[i].lamps).map(([a, b, s]): Flame => [place[0] + a * S, place[1] + b * S, s * S]); }
    if (!n.flames.length && p.keep) n.flames = [[place[0] + p.keep[0] * S, place[1] + p.keep[1] * S, 0]]; const L = p.lantern, on = L ? (L.on?.(t) ?? 1) * n.f : 0, lamps: Lamp[] = L && on > 0 ? n.flames.slice(0, 3).map(([a, b]) => ({ x: a, y: b, z: L.z ?? 170, color: [1, 0.67, 0.33], power: L.power * on, reach: L.reach })) : [], main = n.flames[0], lamp = L && main && on > 0 ? { x: main[0], y: main[1], r: L.glow * 1.3, color: CANDLE } : undefined;
    const cam = between(p.camera ?? [W / 2, H / 2, 1], k), safe = inside(cam), sh = p.shake?.(t) ?? 0; x.save(); x.translate(W / 2 + Math.sin(t * 71) * sh, H / 2 + Math.cos(t * 83) * sh); x.scale(safe[2], safe[2]); x.translate(-safe[0], -safe[1]);
    const seenAt = inside(between(view, k)); if (sh > 0.5) show(x, back, [seenAt[0], seenAt[1], seenAt[2] * 1.04]); show(x, back, seenAt); p.behind?.(x, n); if (p.flakes) snow(x as never, W, H, t, { ...p.flakes, lamp });
    if (all.length) {
      const { r, c } = cel(i), mood = typeof p.mood === 'function' ? p.mood(n) : p.mood ?? { air: [0.4, 0.42, 0.55], lamps: [] }, foot = p.foot ?? c.height, b = 1 + (p.breath ?? 0.0035) * Math.sin(t * 2.1);
      for (const [a, y, wide, power] of p.shadows ?? []) shadow(x as never, place[0] + a, place[1] + y, wide, [0.04, 0.04, 0.13], power);
      const done = lit(r, { ...mood, lamps: [...mood.lamps, ...lamps] }, place); x.save(); x.translate(place[0] + c.width / 2, place[1] + foot); x.scale(1, b); x.drawImage(done, -c.width / 2, -foot); x.restore();
    }
    if (front) show(x, front, seenAt);
    if (L && on > 0) for (const [a, y, s] of n.flames) { if (!s) continue; glow(x as never, a, y, L.glow, AMBER, 0.85 * on); glow(x as never, a, y, Math.max(14, s * 1.5), [1, 0.94, 0.75], 0.9 * on); }
    p.before?.(x, n); if (p.flakes && p.near !== 0) snow(x as never, W, H, t, { ...p.flakes, wind: p.flakes.wind * 1.2, amount: p.flakes.amount * (p.near ?? 0.8), near: true, lamp }); x.restore();
    p.over?.(x, n); finish(x as never, W, H, t, p.grain ?? 0.035, p.corners ?? 0.42);
    const [into, out] = p.fade ?? [0, 0], dark = Math.max(into ? 1 - ease(t / into) : 0, out ? ease((t - p.seconds + out + 0.05) / out) : 0); if (dark) { x.fillStyle = `rgba(3,5,14,${dark})`; x.fillRect(0, 0, W, H); }
  };
}

/** A thread with a twist in it. */
export function wool(x: X, p: [number, number][], wide: number, dark = 0) {
  const go = () => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }; x.save(); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(40,4,16,0.55)'; x.lineWidth = wide + wide * 0.5; x.translate(0, wide * 0.35); go(); x.translate(0, -wide * 0.35); x.strokeStyle = dark ? '#7c1626' : '#c8202c'; x.lineWidth = wide; go(); x.strokeStyle = `rgba(255,130,110,${0.75 - dark * 0.4})`; x.lineWidth = wide * 0.35; x.setLineDash([wide * 0.9, wide * 1.1]); x.translate(0, -wide * 0.2); go(); x.restore();
}
export function cloud(x: X, a: number, b: number, r: number, color: string) { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(0.5, `rgba(${color},0.5)`); g.addColorStop(1, `rgba(${color},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); }
export function smoke(x: X, t: number, px: number, py: number, size = 1) { for (let i = 0; i < 9; i++) { const a = (t * 0.16 + i / 9) % 1, r = (10 + a * 46) * size; x.globalAlpha = 0.4 * Math.sin(a * Math.PI); cloud(x, px + (Math.sin(a * 5 + i) * 12 + a * 34) * size, py - a * 190 * size, r * 1.5, '185,198,220'); } x.globalAlpha = 1; }
export function sparks(x: X, t: number, px: number, py: number, wide = 90, high = 210) { x.save(); x.globalCompositeOperation = 'screen'; for (let i = 0; i < 14; i++) { const a = (t * (0.25 + chance(i, 1) * 0.3) + chance(i, 2)) % 1; x.fillStyle = `rgba(255,${150 + 80 * chance(i, 3)},60,${0.9 * (1 - a)})`; x.beginPath(); x.arc(px + (chance(i, 4) - 0.5) * wide + Math.sin(a * 9 + i) * 12, py - a * high, 2.4, 0, 7); x.fill(); } x.restore(); }
/** Many small lights of a painting that live: found once by their colour, then each flickers for itself. */
export async function lights(name: string, least = 1.25, step = 10) {
  const im = await picture(name), c = createCanvas(W / 2, H / 2), y = c.getContext('2d'); y.drawImage(im, 0, 0, W / 2, H / 2); const d = y.getImageData(0, 0, W / 2, H / 2).data, all: [number, number, number][] = [];
  for (let b = step; b < H / 2 - step; b += step) for (let a = step; a < W / 2 - step; a += step) { let best = 0, bx = 0, by = 0; for (let v = 0; v < step; v++) for (let u = 0; u < step; u++) { const q = ((b + v) * (W / 2) + a + u) * 4, w = d[q] / 255; if (w > 0.75 && d[q] > d[q + 2] * least && w * d[q] / (d[q + 2] + 30) > best) { best = w * d[q] / (d[q + 2] + 30); bx = a + u; by = b + v; } } if (best) all.push([bx * 2, by * 2, best]); }
  return all;
}
