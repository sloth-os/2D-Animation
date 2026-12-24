/**
 * The trial shots of The Long Red Scarf, put together: painted places, flat drawings with our light on them, and the air between.
 *   node films/christmas/scenes.ts --shot gift --frames 1.5,4 --out DIR     single frames
 *   node films/christmas/scenes.ts --shot gift --out FILE.mp4 [--part 1/2]  one shot without sound, or a part of it
 *   node films/christmas/scenes.ts --sound FILE.wav                         music and noises for all shots in a row
 */
import { createCanvas, loadImage, type Canvas, type Image } from '@napi-rs/canvas';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutOut } from '../../src/engine/cutout.ts';
import { lit, relief, type Colour, type Mood, type Relief } from '../light.ts';
import { finish, flicker, glow, mist, pool, shadow, snow } from '../stage.ts';

const here = dirname(fileURLToPath(import.meta.url)), material = join(here, 'material'), W = 1920, H = 1080, FPS = 24;
const AMBER: Colour = [1, 0.64, 0.3], CANDLE: Colour = [1, 0.8, 0.5];
const picture = (name: string) => loadImage(join(material, `${name}.webp`)), clamp = (v: number) => Math.max(0, Math.min(1, v)), ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The drawings of a shot, cut off their wall, each `scale` times as large as it was bought. */
async function drawings(names: string[], scale: number): Promise<Canvas[]> {
  const all: Canvas[] = [];
  for (const n of names) { const im = await picture(n), w = im.width / 2, h = im.height / 2; for (let k = 0; k < 4; k++) {
    const c = createCanvas(Math.round(w * scale), Math.round(h * scale)), small = createCanvas(w, h), s = small.getContext('2d'); s.drawImage(im, -(k % 2) * w, -Math.floor(k / 2) * h);
    const I = s.getImageData(0, 0, w, h); cutOut(I as never); drop(I.data as Uint8ClampedArray, w, h); s.putImageData(I, 0, 0); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, c.width, c.height); all.push(c);
  } } return all;
}
/** Rims of the next drawing, lines between them and shadows on the wall are not part of a figure. */
function drop(d: Uint8ClampedArray, w: number, h: number, least = 40) {
  // The outermost dots may belong to the neighbour, so they repeat what lies just inside.
  const seen = new Uint8Array(w * h), E = 4; for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, a = Math.max(E, Math.min(w - 1 - E, x)), b = Math.max(E, Math.min(h - 1 - E, y)); if (a === x && b === y) continue; const q = (b * w + a) * 4; for (let k = 0; k < 4; k++) d[i * 4 + k] = d[q + k]; }
  for (let i = 0; i < w * h; i++) { if (seen[i] || d[i * 4 + 3] < 30) continue; const all = [i]; seen[i] = 1; let l = w, r = 0; for (let k = 0; k < all.length; k++) { const p = all[k], x = p % w; if (x < l) l = x; if (x > r) r = x; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && d[q * 4 + 3] >= 30) { seen[q] = 1; all.push(q); } } if (all.length < least || ((l === 0 || r === w - 1) && r - l < w * 0.03)) for (const p of all) d[p * 4 + 3] = 0; }
}
/** Beyond `from`, only what is as solid as a body stays, and no lines that were left of something else. */
function thin(d: Uint8ClampedArray, w: number, h: number, from: number) { const R = 7, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 120 ? 1 : 0; for (let y = 0; y < h; y++) for (let x = Math.round(from); x < w; x++) { if (!a[y * w + x]) continue; let n = 0; for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) if (y + v >= 0 && y + v < h && x + u < w) n += a[(y + v) * w + x + u]; if (n < 34) d[(y * w + x) * 4 + 3] = 0; } }
/** Which drawing shows at a time, and since when. */
function now(times: [number, number][], t: number) { let i = 0; while (i < times.length - 1 && times[i + 1][0] <= t) i++; return { n: times[i][1], since: t - times[i][0], step: i }; }

type X = ReturnType<Canvas['getContext']>;
interface Shot { seconds: number; open: () => Promise<(x: X, t: number) => void> }
const buffer = () => createCanvas(W, H);

/** A drawing breathes: it swells a little from the ground up. When it has just come it settles, as a drawing in between would. */
function place(x: X, c: Canvas, at: [number, number], foot: number, t: number, since: number, o: { breath?: number; kick?: number } = {}) {
  const b = 1 + (o.breath ?? 0.004) * Math.sin(t * 2.1), k = (o.kick ?? 0.016) * Math.exp(-since * 11) * Math.cos(since * 26); x.save(); x.translate(at[0] + c.width / 2, at[1] + foot); x.scale(1 + k * 0.6, b - k); x.drawImage(c, -c.width / 2, -foot); x.restore();
}
const reliefs = (all: Canvas[], size: number) => { const kept = new Map<number, Relief>(); return (i: number) => { let r = kept.get(i); if (!r) { r = relief(all[i], size); kept.set(i, r); if (kept.size > 5) kept.delete(kept.keys().next().value!); } return r; }; };
/** A soft copy of a place, for what stands out of focus. */
function blurred(im: Image, r: number) { const c = buffer(), x = c.getContext('2d'); x.filter = `blur(${r}px)`; x.drawImage(im, -r, -r, W + 2 * r, H + 2 * r); x.filter = 'none'; return c; }

export const ORDER = ['valley', 'tree', 'gift', 'thread'];
export const FILM: Record<string, Shot> = {
  valley: { seconds: 6.5, async open() {
    const im = await picture('valley'), window_: [number, number] = [1492, 664], front = buffer(), f = front.getContext('2d');
    // The firs on the left and the hill of the cottage stand nearer than the valley, so they pass by a little faster.
    f.drawImage(im, 0, 0, W, H); f.globalCompositeOperation = 'destination-in'; f.filter = 'blur(26px)'; f.beginPath(); f.moveTo(-60, -60); f.lineTo(330, -60); f.lineTo(700, 760); f.lineTo(760, 1160); f.lineTo(-60, 1160); f.closePath(); f.fill();
    return (x, t) => {
      const k = ease(t / 6.5), z = mix(1.02, 1.13, k), cx = mix(960, 1120, k), cy = mix(540, 580, k), view = (depth: number) => { x.setTransform(1, 0, 0, 1, 0, 0); x.translate(W / 2, H / 2); x.scale(1 + (z - 1) * depth, 1 + (z - 1) * depth); x.translate(-(960 + (cx - 960) * depth * 0.62), -(540 + (cy - 540) * depth * 0.62)); };
      view(1); x.drawImage(im, 0, 0, W, H); mist(x, W, 760, 120, t, [0.42, 0.56, 0.78], 0.5, 9); mist(x, W, 560, 90, t + 40, [0.3, 0.45, 0.68], 0.35, -6);
      const f = flicker(t, 2); glow(x, ...window_, 420, AMBER, 0.5 * f); glow(x, 880, 880, 230, AMBER, 0.16 * f); pool(x, 1520, 740, 260, AMBER, 0.25 * f, 0.35);
      // Smoke, puff by puff.
      for (let i = 0; i < 9; i++) { const a = ((t * 0.16 + i / 9) % 1), r = 10 + a * 46; x.globalAlpha = 0.4 * Math.sin(a * Math.PI); cloud(x, 1449 + Math.sin(a * 5 + i) * 12 + a * 34, 440 - a * 190, r * 1.5, '185,198,220'); } x.globalAlpha = 1;
      view(1.22); x.drawImage(front, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
      snow(x, W, H, t, { wind: -46, fall: 84, amount: 1 }); snow(x, W, H, t, { wind: -60, fall: 90, amount: 0.8, near: true });
      // The title is underlined by the thread that the film is about.
      const on = ease((t - 1.3) / 1.2) * (1 - ease((t - 5.5) / 0.6)), pull = ease((t - 1.6) / 2.2);
      if (on > 0) { x.save(); x.globalAlpha = on; x.font = 'italic 92px "Bitstream Charter", Georgia, serif'; x.fillStyle = '#f6ecd8'; x.shadowColor = 'rgba(4,10,28,0.7)'; x.shadowBlur = 24; x.fillText('The Long Red Scarf', 210, 250); x.shadowBlur = 0; wool(x, Array.from({ length: 90 }, (_, i) => { const u = i / 89; return [150 + u * 960, 300 + Math.sin(u * 7 + 0.6) * 15 * (1 - u * 0.4) + (u > 0.86 ? Math.sin((u - 0.86) * 46) * 26 : 0)] as [number, number]; }).slice(0, Math.max(2, Math.round(90 * pull))), 7); x.restore(); }
      finish(x, W, H, t);
    };
  } },

  tree: { seconds: 9, async open() {
    const im = await picture('room'), S = 1.25, all = await drawings(['tree-s1', 'tree-s2', 'tree-s3'], S), at: [number, number] = [84, 232], foot = 537 * S, jamb = 1078;
    // The thick end of the tree is still outside: whatever is green beyond the door post is hidden by the wall.
    for (const c of all.slice(0, 8)) { const x = c.getContext('2d'), I = x.getImageData(0, 0, c.width, c.height), d = I.data; for (let i = 0; i < d.length; i += 4) { const px = (i / 4) % c.width + at[0]; if (px > jamb && i / 4 / c.width < c.height * 0.67 && (d[i + 1] > d[i] - 6 || px > jamb + 130)) d[i + 3] = 0; } thin(d as Uint8ClampedArray, c.width, c.height, jamb - at[0]); drop(d as Uint8ClampedArray, c.width, c.height, 4000); x.putImageData(I, 0, 0); }
    const of = reliefs(all, 560);
    const times: [number, number][] = [[0, 0], [0.9, 1], [1.5, 0], [1.75, 1], [2.2, 2], [2.95, 3], [4.05, 4], [4.95, 5], [5.45, 6], [5.62, 5], [5.79, 6], [5.96, 5], [6.13, 6], [6.4, 7], [6.55, 8], [6.75, 9], [6.95, 10], [7.7, 11]], fire: [number, number] = [358, 800];
    const shaft = buffer(), q = shaft.getContext('2d'), g = q.createLinearGradient(940, 300, 1000, 1000); g.addColorStop(0, 'rgba(90,140,255,0.2)'); g.addColorStop(1, 'rgba(90,140,255,0)'); q.fillStyle = g; q.filter = 'blur(24px)'; q.beginPath(); q.moveTo(830, 300); q.lineTo(1070, 300); q.lineTo(1330, 1060); q.lineTo(740, 1060); q.fill();
    return (x, t) => {
      const { n, since } = now(times, t), hit = Math.max(0, t - 6.95), shake = t >= 6.95 ? 16 * Math.exp(-hit * 6) : 0, free = n > 7, strain = n === 2 || n === 5 || n === 6 ? Math.sin(t * 37) * 2.2 : 0, k = ease(t / 9), z = mix(1.0, 1.09, k), f = flicker(t, 0);
      x.save(); x.translate(W / 2 + Math.sin(t * 71) * shake, H * 0.6 + Math.cos(t * 83) * shake); x.scale(z, z); x.translate(-Math.max(960 / z + 1, mix(960, 890, k)), -H * 0.6 - 10 * k);
      if (shake) x.drawImage(im, -40, -24, W + 80, H + 48); x.drawImage(im, 0, 0, W, H); pool(x, 470, 930, 620, AMBER, 0.42 * f, 0.4); glow(x, ...fire, 520, AMBER, 0.42 * f);
      const mood: Mood = { air: [0.32, 0.31, 0.44], lamps: [{ x: fire[0], y: fire[1] - 40, z: 420, color: AMBER, power: 1.75 * f, reach: 900 }], bounce: [0.2, 0.11, 0.05], rim: { from: [0.55, -0.8], color: [0.42, 0.62, 1], power: 0.85, width: 5 }, dents: 0.5, brush: 0.32 };
      const b = buffer(), y = b.getContext('2d'); place(y, lit(of(n), mood, at), [at[0] + strain, at[1]], foot, t, since, { kick: free ? 0.05 : 0.02 });
      // They stand on the rug and throw their shadow away from the fire.
      if (n === 8 || n === 9) shadow(x, 760, 915, 420, [0.05, 0.04, 0.12], 0.45); else if (n >= 10) shadow(x, 760, 912, 520, [0.05, 0.04, 0.12], 0.8, 30); else { shadow(x, 930, 905, 230, [0.05, 0.04, 0.12], 0.8, 26); shadow(x, 520, 908, 150, [0.05, 0.04, 0.12], 0.7, 14); }
      if (!free) needles(x, t, 700, 560, 7, 0.6); else needles(x, t - 6.55, 760, 640, 60, 2.2); x.drawImage(b, 0, 0); if (free) needles(x, t - 6.55, 740, 560, 24, 0.55);
      glow(x, ...fire, 900, AMBER, 0.2 * f); sparks(x, t, fire[0] + 10, fire[1] - 20);
      // The cold comes in with a shaft of snow light.
      x.globalCompositeOperation = 'screen'; x.drawImage(shaft, 0, 0); x.restore();

      finish(x, W, H, t);
    };
  } },

  gift: { seconds: 11.5, async open() {
    const im = await picture('porch'), S = W / 1072, all = await drawings(['gift-s1', 'gift-s2', 'gift-s3'], S), of = reliefs(all, 1100), back = blurred(im, 5), foot = H;
    const times: [number, number][] = [[0, 0], [1.3, 1], [2.3, 2], [3.2, 3], [4.6, 4], [5.7, 5], [6.4, 6], [7.4, 7], [8.6, 8], [9.4, 10], [9.95, 11]];
    return (x, t) => {
      const { n, since } = now(times, t), k = ease(t / 11.5), z = mix(1, 1.07, k), on = clamp((t - 4.6) / 0.35) * (0.65 + 0.35 * ease((t - 5) / 2)), f = on * flicker(t, 3), [lx, ly] = LANTERNS[n] ?? [900, 700];
      x.save(); x.translate(W / 2, H / 2); x.scale(z, z); x.translate(-mix(960, 900, k), -mix(540, 560, k));
      x.drawImage(back, 0, 0, W, H); mist(x, W, 760, 300, t, [0.2, 0.32, 0.58], 0.5, 26); pool(x, lx, ly, 900, AMBER, 0.35 * f); snow(x, W, H, t, { wind: -120, fall: 130, amount: 0.8, lamp: { x: lx, y: ly, r: 900 * on + 1, color: CANDLE } });
      const mood: Mood = { air: [0.2, 0.26, 0.46], lamps: [{ x: 250, y: 420, z: -40, color: AMBER, power: 0.75, reach: 520 }, { x: lx, y: ly, z: 190, color: [1, 0.67, 0.33], power: 1.75 * f, reach: 640 }], sky: { from: [0.5, -0.9, 0.35], color: [0.4, 0.55, 1], power: 0.3 }, bounce: [0.08, 0.1, 0.18], rim: { from: [0.65, -0.75], color: [0.46, 0.64, 1], power: 0.8, width: 8 }, dents: 0.45, brush: 0.32 };
      place(x, lit(of(n), mood), [0, 0], foot, t, since, { breath: 0.0035, kick: 0.007 });
      glow(x, lx, ly, 660, AMBER, 0.8 * f); glow(x, lx, ly, 70, [1, 0.93, 0.72], 0.8 * f); snow(x, W, H, t, { wind: -140, fall: 150, amount: 0.55, near: true, lamp: { x: lx, y: ly, r: 900 * on + 1, color: CANDLE } }); x.restore(); finish(x, W, H, t);
    };
  } },

  thread: { seconds: 7.5, async open() {
    const im = await picture('pass'), S = 1.12, all = await drawings(['thread-s1', 'thread-s2'], S), of = reliefs(all, 500), STEP = 4 / 24, P = 1.42, back = createCanvas(Math.round(W * P), Math.round(H * P)); back.getContext('2d').drawImage(im, 0, 0, back.width, back.height);
    const slope = 0.115;
    return (x, t) => {
      const n = Math.floor(t / STEP) % 8, since = t % STEP, f = flicker(t, 4), pan = mix(0, 640, t / 7.5), sx = mix(60, 520, t / 7.5), ground = (px: number) => 742 + (px + pan * 0.9) * slope * 0.62, foot = 537 * S, mid = sx + 330 * S, gy = ground(mid) + 26, tilt = 0.05, at: [number, number] = [sx, gy - foot], [ox, oy] = LAMPS[n], lx = sx + ox * S, ly = gy - foot + oy * S + (lx - mid) * tilt;
      x.drawImage(back, -pan, -300); mist(x, W, 700, 240, t, [0.3, 0.45, 0.72], 0.8, -240); snow(x, W, H, t, { wind: -760, fall: 260, amount: 1.1, lamp: { x: lx, y: ly, r: 620, color: CANDLE } }); pool(x, lx + 40, ground(lx) + 40, 620, AMBER, 0.6 * f, 0.36);
      // The wool lies on the snow behind them, all the way home.
      const [hx, hy] = [sx + WOOL[n][0] * S, gy - foot + WOOL[n][1] * S + (sx + WOOL[n][0] * S - mid) * tilt], line: [number, number][] = [[hx, hy]]; for (let i = 1; i <= 60; i++) { const px = hx - i * 24, u = Math.min(1, i / 9), lie = ground(px) + 22 + Math.sin((px + pan) * 0.013) * 9 + Math.sin((px + pan) * 0.031) * 4; line.push([px, mix(hy + i * 9, lie, ease(u))]); }
      const mood: Mood = { air: [0.17, 0.25, 0.5], lamps: [{ x: lx, y: ly, z: 120, color: AMBER, power: 1.8 * f, reach: 420 }], sky: { from: [-0.5, -0.8, 0.3], color: [0.38, 0.55, 1], power: 0.28 }, bounce: [0.1, 0.17, 0.34], rim: { from: [-0.6, -0.8], color: [0.45, 0.66, 1], power: 0.75, width: 5 }, dents: 0.5, brush: 0.32 };
      shadow(x, sx + 250 * S, gy + 4, 260, [0.02, 0.05, 0.18], 0.65, -50); x.save(); x.translate(mid, gy); x.rotate(tilt); x.translate(-mid, -gy); place(x, lit(of(n), mood, at), at, foot, t, since, { breath: 0, kick: 0.006 }); x.restore();
      // They sink into it: the snow in front of their feet is the place itself, painted once more over them.
      const b = buffer(), y = b.getContext('2d'); y.drawImage(back, -pan, -300); y.globalCompositeOperation = 'destination-in'; y.filter = 'blur(5px)'; y.beginPath(); y.moveTo(-40, H + 60); for (let px = -40; px <= W + 40; px += 16) y.lineTo(px, ground(px) - 10 + Math.sin((px + pan) * 0.021) * 7 + Math.sin((px + pan) * 0.053) * 3); y.lineTo(W + 40, H + 60); y.fill(); y.filter = 'none';
      y.globalCompositeOperation = 'source-atop'; pool(y as never, lx + 40, ground(lx) + 40, 620, AMBER, 0); x.drawImage(b, 0, 0); x.save(); x.translate(lx - 20, ground(lx) + 74); x.scale(1, 0.24); x.globalCompositeOperation = 'screen'; const g = x.createRadialGradient(0, 0, 0, 0, 0, 620); for (const [s, a] of [[0, 0.42], [0.25, 0.32], [0.55, 0.13], [1, 0]]) g.addColorStop(s, `rgba(255,158,74,${a * f})`); x.fillStyle = g; x.fillRect(-620, -620, 1240, 1240); x.restore();
      // Their tracks, which stay where they were made.
      for (let w = Math.ceil((sx + pan * 0.94 + 150) / 74) * 74; w > pan * 0.94 - 40; w -= 74) { const px = w - pan * 0.94, py = ground(px) + 30 + (Math.round(w / 74) % 2) * 15; x.fillStyle = 'rgba(12,34,84,0.42)'; x.beginPath(); x.ellipse(px, py, 27, 9, 0.07, 0, 7); x.fill(); x.fillStyle = 'rgba(170,205,250,0.28)'; x.beginPath(); x.ellipse(px + 5, py + 9, 25, 4, 0.07, 0, 7); x.fill(); }
      wool(x, line, 5); puffs(x, t, sx + 180 * S, sx + 420 * S, ground);
      glow(x, lx, ly, 620, AMBER, 0.95 * f); glow(x, lx, ly, 60, [1, 0.94, 0.75], f); mist(x, W, 960, 160, t + 9, [0.4, 0.56, 0.85], 0.7, -420); snow(x, W, H, t, { wind: -980, fall: 300, amount: 1.2, near: true, lamp: { x: lx, y: ly, r: 700, color: CANDLE } }); finish(x, W, H, t, 0.035, 0.55);
    };
  } },
};
/** Where the lantern is in each drawing: in the gift shot in pixels of the picture, on the walk in pixels of the drawing. */
const LANTERNS: [number, number][] = [], LAMPS: [number, number][] = [], WOOL: [number, number][] = [];
{ const m = JSON.parse(readFileSync(join(here, 'marks.json'), 'utf8')); LANTERNS.push(...m.gift); LAMPS.push(...m.thread); WOOL.push(...m.wool); }

/** A thread with a twist in it. */
function wool(x: X, p: [number, number][], wide: number) {
  const go = () => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }; x.save(); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(40,4,16,0.55)'; x.lineWidth = wide + 3; x.translate(0, 2); go(); x.translate(0, -2); x.strokeStyle = '#c8202c'; x.lineWidth = wide; go(); x.strokeStyle = 'rgba(255,130,110,0.75)'; x.lineWidth = wide * 0.35; x.setLineDash([wide * 0.9, wide * 1.1]); x.translate(0, -wide * 0.2); go(); x.restore();
}
const chance = (a: number, b: number) => { const s = Math.sin(a * 91.7 + b * 47.3) * 24634.6345; return s - Math.floor(s); };
function needles(x: X, t: number, px: number, py: number, n: number, life: number) {
  if (t < 0) return; x.save(); x.lineCap = 'round';
  for (let i = 0; i < n; i++) { const a = n > 20 ? t : (t + chance(i, 1) * life) % life; if (a > life * 1.6) continue; const vx = (chance(i, 2) - 0.6) * (n > 20 ? 900 : 260), vy = -chance(i, 3) * (n > 20 ? 620 : 120), d = Math.exp(-a * 1.2), X_ = px + (chance(i, 4) - 0.5) * 640 + (vx * (1 - d)) / 1.2, Y = Math.min(925 + 24 * chance(i, 6), py + (chance(i, 8) - 0.5) * 190 + vy * a + 330 * a * a), r = chance(i, 5) * 7 + (Y < 924 ? a * 6 : 0); x.strokeStyle = i % 3 ? '#23512f' : '#57612c'; x.globalAlpha = Y < 924 ? 0.95 : 0.7; x.lineWidth = 2 + chance(i, 9) * 1.6; x.beginPath(); const fly = Y < 924, long = 13 + (fly ? Math.min(26, (Math.abs(vx) * d + Math.abs(vy + 660 * a)) / 28) : 0), way = fly ? Math.atan2(vy + 660 * a, vx * d) + Math.sin(r) * 0.5 : r; x.moveTo(X_, Y); x.lineTo(X_ + Math.cos(way) * long, Y + Math.sin(way) * (fly ? long : 3)); x.stroke(); }
  x.restore();
}
function sparks(x: X, t: number, px: number, py: number) { x.save(); x.globalCompositeOperation = 'screen'; for (let i = 0; i < 14; i++) { const a = (t * (0.25 + chance(i, 1) * 0.3) + chance(i, 2)) % 1; x.fillStyle = `rgba(255,${150 + 80 * chance(i, 3)},60,${0.9 * (1 - a)})`; x.beginPath(); x.arc(px + (chance(i, 4) - 0.5) * 90 + Math.sin(a * 9 + i) * 12, py - a * 210, 2.4, 0, 7); x.fill(); } x.restore(); }
function cloud(x: X, a: number, b: number, r: number, color: string) { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(0.5, `rgba(${color},0.5)`); g.addColorStop(1, `rgba(${color},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); }
function puffs(x: X, t: number, a: number, b: number, ground: (x: number) => number) { for (let i = 0; i < 12; i++) { const k = (t * 1.5 + i / 12) % 1, px = mix(a, b, chance(i, 7)) - k * 90; x.globalAlpha = 0.5 * (1 - k) * Math.min(1, k * 6); cloud(x, px, ground(px) + 8 - k * 34, 14 + k * 46, '157,187,232'); } x.globalAlpha = 1; }

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (value('sound')) { const { sound } = await import('./sound.ts'), at: Record<string, number> = {}; let t = 0; for (const n of ORDER) { at[n] = t; t += FILM[n].seconds; } writeFileSync(value('sound')!, sound(at, t)); }
  const name = value('shot');
  if (name) {
    const shot = FILM[name], draw = await shot.open(), c = buffer(), x = c.getContext('2d'), out = value('out')!;
    const frame = (t: number) => { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; draw(x, t); const dark = Math.max(name === 'valley' ? 1 - ease(t / 0.9) : 0, name === 'thread' ? ease((t - shot.seconds + 0.9) / 0.8) : 0); if (dark) { x.fillStyle = `rgba(3,5,14,${dark})`; x.fillRect(0, 0, W, H); } };
    if (value('frames')) for (const s of value('frames')!.split(',')) { frame(Number(s)); writeFileSync(join(out, `${name}-${s}.jpg`), c.toBuffer('image/jpeg', 90)); }
    else {
      const [part, of] = (value('part') ?? '1/1').split('/').map(Number), total = Math.round(shot.seconds * FPS), from = Math.round((total * (part - 1)) / of), to = Math.round((total * part) / of);
      const p = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-c:v', 'libx264', '-crf', '15', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let i = from; i < to; i++) { frame(i / FPS); if (!p.stdin.write(Buffer.from(x.getImageData(0, 0, W, H).data.buffer))) await new Promise((ok) => p.stdin.once('drain', ok)); } p.stdin.end(); await new Promise((ok) => p.on('close', ok));
    }
  }
}
