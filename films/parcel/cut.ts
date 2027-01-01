/** Cuts the painted pieces out of their plain backgrounds, once, so that the film does not have to: node films/parcel/cut.ts */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const here = dirname(fileURLToPath(import.meta.url)), made = JSON.parse(readFileSync(join(here, 'material', 'manifest.json'), 'utf8')) as Record<string, { file: string }>;
/** Which backdrop each has, and which part of it is kept: left, top, right, bottom from 0 to 1. Without a part, all that is left. */
export const CUTS: Record<string, { from: string; green: boolean; part?: [number, number, number, number]; wide?: number }> = {
  roof: { from: 'roof', green: true }, roofs_far: { from: 'roofs_far', green: true }, culms: { from: 'culms', green: false }, culm: { from: 'culm', green: false }, ferns: { from: 'ferns', green: false }, leaves: { from: 'leaves', green: false }, tree: { from: 'tree', green: false },
  cloths: { from: 'laundry', green: true, part: [0.05, 0, 0.26, 1] }, lamp: { from: 'laundry', green: true, part: [0.285, 0, 0.42, 1] }, pots: { from: 'laundry', green: true, part: [0.45, 0, 0.56, 1] }, rack: { from: 'laundry', green: true, part: [0.61, 0, 0.77, 1] }, tank: { from: 'laundry', green: true, part: [0.82, 0, 0.94, 1] },
};
for (const [name, q] of Object.entries(CUTS)) {
  const im = await loadImage(readFileSync(join(here, 'material', made[q.from].file))), [l, t, r, b] = q.part ?? [0, 0, 1, 1], x0 = Math.round(l * im.width), y0 = Math.round(t * im.height), w = Math.round((r - l) * im.width), h = Math.round((b - t) * im.height), c = createCanvas(w, h), g = c.getContext('2d'); g.drawImage(im, -x0, -y0); const d = g.getImageData(0, 0, w, h), p = d.data;
  // How much of the backdrop is in a dot is how far its own colour stands out from the other two; what is left gets its colour back without it.
  const back = [0, 1, 2].map((k) => { const v: number[] = []; for (let x = 4; x < w; x += 9) for (const y of q.from === 'leaves' ? [h - 5] : [4]) v.push(p[(y * w + x) * 4 + k]); return v.sort((a, e) => a - e)[v.length >> 1]; }), out = (R: number, G: number, B: number) => (q.green ? G - Math.max(R, B) : Math.min(R, B) - G), full = out(back[0], back[1], back[2]);
  let x1 = w, y1 = h, x2 = 0, y2 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, e = out(p[i], p[i + 1], p[i + 2]) / full, some = Math.max(0, Math.min(1, (e - (q.green ? 0.16 : 0.06)) / (q.green ? 0.62 : 0.72))), a = 1 - some;
    if (a < 0.03) { p[i + 3] = 0; continue; }
    if (some > 0) for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, (p[i + k] - back[k] * some) / a));
    if (q.green) p[i + 1] = Math.min(p[i + 1], Math.max(p[i], p[i + 2]) + 6); else if (e > 0.02) { const lid = p[i + 1] + 12; p[i] = Math.min(p[i], Math.max(lid, p[i] * 0.9)); p[i + 2] = Math.min(p[i + 2], lid); }
    p[i + 3] = Math.round(a * 255); if (a > 0.3) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
  }
  g.putImageData(d, 0, 0); const strip = ['roof', 'roofs_far', 'ferns', 'leaves'].includes(name); if (strip) { x1 = 0; x2 = w - 1; } const o = createCanvas(x2 - x1 + 1, y2 - y1 + 1); o.getContext('2d').drawImage(c, -x1, -y1); writeFileSync(join(here, 'pieces', `${name}.webp`), o.toBuffer('image/webp', 90)); console.log(name, o.width, o.height, `backdrop ${back.join(',')}`);
}
