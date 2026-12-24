/**
 * Measures the vector converter on a folder of pictures: node scripts/vector-study.ts FOLDER OUT.csv [part/of] [every]
 * Each picture is turned into vectors twice: as it is, and after it was shrunk to a quarter of its pixels, as if four drawings had been bought in one picture.
 */
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { vectorize } from '../src/engine/vectorize.ts';

const [folder, out, part = '0/1', every = '1'] = process.argv.slice(2), [me, of] = part.split('/').map(Number);
const names = readdirSync(folder).filter((f) => /\.(webp|png|jpe?g)$/.test(f)).filter((_, i) => i % Number(every) === 0).filter((_, i) => i % of === me);
type Img = Awaited<ReturnType<typeof loadImage>>;
const at = (im: Img | ReturnType<typeof createCanvas>, w: number, h: number) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im as Img, 0, 0, w, h); return { c, px: x.getImageData(0, 0, w, h) }; };
const grey = (d: Uint8ClampedArray) => { const g = new Float32Array(d.length / 4); for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; return g; };
/** Likeness of structure, 1 for the same picture (SSIM over blocks of 8), and how steep edges are beside the original's. */
function compare(a: Float32Array, b: Float32Array, w: number, h: number) {
  let sum = 0, n = 0, steepA = 0, steepB = 0, e = 0;
  for (let i = 0; i < a.length; i++) e += (a[i] - b[i]) ** 2;
  for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) {
    let ma = 0, mb = 0, aa = 0, bb = 0, ab = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const q = (y + j) * w + x + i, u = a[q], v = b[q]; ma += u; mb += v; aa += u * u; bb += v * v; ab += u * v; }
    ma /= 64; mb /= 64; const va = aa / 64 - ma * ma, vb = bb / 64 - mb * mb, c = ab / 64 - ma * mb; sum += ((2 * ma * mb + 6.5) * (2 * c + 58.5)) / ((ma * ma + mb * mb + 6.5) * (va + vb + 58.5)); n++;
  }
  for (let y = 0; y < h; y += 2) for (let x = 1; x < w - 2; x++) { const q = y * w + x, u = Math.abs(a[q + 1] - a[q]); if (u > 60) { steepA += u; steepB += Math.max(Math.abs(b[q] - b[q - 1]), Math.abs(b[q + 1] - b[q]), Math.abs(b[q + 2] - b[q + 1])); } }
  return { psnr: 10 * Math.log10(65025 / (e / a.length)), ssim: sum / n, steep: steepA ? steepB / steepA : 1 };
}
const row = (v: (string | number)[]) => v.map((x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)).join(',');
if (me === 0) appendFileSync(out, 'name,fileKB,ms,shapes,curves,svgKB,gzKB,psnr,ssim,steep,quarterMs,quarterShapes,quarterGzKB,quarterVectorSsim,quarterVectorSteep,quarterPixelsSsim,quarterPixelsSteep\n');
for (const name of names) {
  const bytes = readFileSync(join(folder, name)), im = await loadImage(bytes), w = im.width, h = im.height, full = at(im, w, h), a = grey(full.px.data as never);
  const run = async (px: unknown) => { const t = performance.now(), v = vectorize(px as never), ms = performance.now() - t; return { v, ms, ...compare(a, grey(at(await loadImage(Buffer.from(v.svg)), w, h).px.data as never), w, h) }; };
  const one = await run(full.px), small = at(im, Math.round(w * 0.56), Math.round(h * 0.56)), two = await run(small.px), blown = compare(a, grey(at(small.c as never, w, h).px.data as never), w, h);
  appendFileSync(out, `${row([name, bytes.length / 1024, one.ms, one.v.shapes, one.v.curves, one.v.svg.length / 1024, gzipSync(one.v.svg).length / 1024, one.psnr, one.ssim, one.steep, two.ms, two.v.shapes, gzipSync(two.v.svg).length / 1024, two.ssim, two.steep, blown.ssim, blown.steep])}\n`);
}
