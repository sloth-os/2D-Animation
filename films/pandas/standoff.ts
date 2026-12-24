/**
 * A trial: the standoff before the fight, a quiet shot, moved out of one drawing instead of three. Breath, cloth, a blink,
 * the bamboo and the puddles are bent for every drawing, eight drawings a second, and nothing is bought.
 *   node films/pandas/standoff.ts --layers DIR --out DIR [--way shapes|pixels] [--only 0,9,18]
 * The layers are PNG files of 1920×1080: back, scarf, bao, kuro, tail_l and tail_r.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { Pulled, Shapes, type Bend } from '../rig.ts';

const args = process.argv.slice(2), value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined), dir = value('layers') ?? '/tmp/rig', out = value('out') ?? '/tmp/standoff', way = value('way') ?? 'shapes', only = value('only')?.split(',').map(Number);
const SECONDS = 4.8, HOLD = 3, W = 1920, H = 1080, SCALE = 1.25, count = Math.ceil((SECONDS * 24) / HOLD);
const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, wave = (t: number, every: number, late = 0) => Math.sin((2 * Math.PI * (t - late)) / every);

/** Where every part is at second t. A gust comes at 3.1 seconds, and Bao sinks lower into his stance. */
export function pose(t: number): Record<string, Bend> {
  const gust = 1 + 1.1 * step(2.9, 3.5, t), low = step(3.15, 3.55, t), breath = wave(t, 2.2), deep = wave(t, 3.1, 0.4);
  const blink = Math.max(1 - Math.abs(t - 1.62) / 0.26, 0), shut = Math.min(1, blink * 1.15);
  const lid = (x: number, y: number, ex: number, ey: number, rx: number, ry: number) => { const q = ((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2; return q < 1 ? -(y - ey) * 0.92 * shut * Math.min(1, (1 - q) * 2.2) : 0; };
  const body: Bend = (x, y) => { const up = 1 - step(620, 850, y), head = 1 - step(560, 640, y), out = step(330, 420, x) * (1 - step(480, 560, x)) * step(600, 660, y) * (1 - step(720, 760, y)); return [low * 5 * up + head * 1.5 * wave(t, 2.2, 0.25) + out * breath * (x - 410) * 0.018, -2.6 * breath * up + low * 6 * up - head * 1.2 * wave(t, 2.2, 0.3)]; };
  // A wave runs out from the neck and grows on its way. The two ends of the scarf are never in step.
  const end = (late: number): Bend => (x, y) => { const s = Math.max(0, Math.min(1, (392 - x) / 230)), [bx, by] = body(x, y), a = 25 * s ** 1.25 * (0.75 + 0.35 * gust); return [bx * (1 - s) + 7 * s * wave(t, 0.95, s * 0.9 + late + 0.2) - 10 * s * (gust - 1), by * (1 - s) + a * wave(t, 0.95, s * 0.75 + late) - 9 * s * (gust - 1)]; };
  return {
    back: (x, y) => {
      // The stalk leans with the wind, the groves behind nod, and what the puddles mirror wavers.
      const near = 1 - step(45, 78, Math.abs(x - 962)), stalk = near * (1 - step(330, 800, y)) ** 1.6 * (9 * wave(t, 2.6, y / 1400) + 5 * (gust - 1) + 2), grove = (g: number, wide: number, foot: number) => (1 - step(wide * 0.6, wide, Math.abs(x - g))) * (1 - step(foot - 260, foot, y)) * 5 * gust * wave(t, 2.9, g / 700 + y / 900);
      const wet = step(905, 940, y), puddle = wet * (2.2 * Math.sin(y / 9 + t * 5.2) + 1.1 * Math.sin(y / 5 - t * 7)); return [stalk + grove(455, 85, 440) + grove(585, 60, 450) + puddle, 0];
    },
    scarf_up: end(0), scarf_low: end(0.45),
    bao: (x, y) => { const [bx, by] = body(x, y), knot = step(745, 795, y) * (1 - step(795, 806, y)) * step(362, 372, x) * (1 - step(474, 482, x)); return [bx + knot * 3 * wave(t, 1.3, x / 300), by + lid(x, y, 511, 545, 17, 15) + lid(x, y, 547, 549, 9, 13)]; },
    kuro: (x, y) => { const up = 1 - step(560, 880, y), head = 1 - step(300, 400, y), tuft = Math.max(0, 140 - y) / 52, chest = step(330, 430, y) * (1 - step(600, 700, y)); return [chest * deep * (x - 1420) * 0.012 + tuft * 8 * gust * wave(t, 1.2) + 6 * tuft * (gust - 1) + head * 1.2 * wave(t, 3.1, 0.8), -4 * deep * up - head * 1.4 * wave(t, 3.1, 0.7)]; },
    tail_r: (x, y) => { const s = step(655, 850, y), [bx, by] = kuro(x, y); return [bx + s * ((7 + 6 * (gust - 1)) * wave(t, 1.5, s * 0.5 + (x - 1520) / 700) + 16 * (gust - 1)), by + s * (4 * wave(t, 1.5, s * 0.4 + (x - 1520) / 420) - 7 * (gust - 1))]; },
    tail_l: (x, y) => { const s = step(625, 850, y), [bx, by] = kuro(x, y); return [bx + s * ((6 + 4 * (gust - 1)) * wave(t, 1.5, s * 0.5 + 0.3) + 9 * (gust - 1)), by + s * 2 * wave(t, 1.5, 0.6)]; },
  };
  function kuro(x: number, y: number): [number, number] { const up = 1 - step(560, 880, y), chest = step(330, 430, y) * (1 - step(600, 700, y)); return [chest * deep * (x - 1420) * 0.012, -4 * deep * up]; }
}

if (process.argv[1]?.endsWith('standoff.ts')) {
  mkdirSync(out, { recursive: true });
  const start = Date.now(), load = async (n: string) => { const im = await loadImage(join(dir, `${n}.png`)), c = createCanvas(W, H); c.getContext('2d').drawImage(im, 0, 0); return c; };
  /** The two ends of the scarf lie in one layer, one above the other. */
  const part = (c: Canvas, upper: boolean) => { const x = c.getContext('2d'), p = x.getImageData(0, 0, W, H); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) if (v < 520 + 42 * step(300, 370, u) !== upper) p.data[(v * W + u) * 4 + 3] = 0; x.putImageData(p, 0, 0); };
  const back = new Pulled(await load('back')), parts = await Promise.all(['scarf_low', 'scarf_up', 'bao', 'kuro', 'tail_l', 'tail_r'].map(async (n) => { const c = await load(n.split('_')[0] === 'scarf' ? 'scarf' : n); if (n.startsWith('scarf')) part(c, n === 'scarf_up'); return [n, way === 'shapes' ? new Shapes(c) : new Pulled(c)] as const; }));
  console.log(`Ready after ${((Date.now() - start) / 1000).toFixed(1)} s. ${parts.map(([n, p]) => (p instanceof Shapes ? `${n} ${p.count}` : n)).join(', ')}`);
  const drawn = Date.now(); let n = 0;
  for (let i = 0; i < count; i++) {
    if (only && !only.includes(i)) continue;
    const c = createCanvas(W * SCALE, H * SCALE), x = c.getContext('2d'), at = pose((i * HOLD) / 24); back.draw(x, at.back, SCALE); for (const [name, p] of parts) p.draw(x, at[name], SCALE);
    writeFileSync(join(out, `${String(i + 1).padStart(2, '0')}.webp`), c.toBuffer('image/webp', 94)); n++;
  }
  console.log(`${n} drawings, ${((Date.now() - drawn) / 1000 / n).toFixed(2)} s each.`);
}
