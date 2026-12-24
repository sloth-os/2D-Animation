import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { resized, Sharp } from '../src/engine/sharp.ts';
import { vectorize } from '../src/engine/vectorize.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const paint = (w: number, h: number, fn: (x: SKRSContext2D) => void) => { const c = createCanvas(w, h), x = c.getContext('2d'); fn(x); return { png: c.toBuffer('image/png'), pixels: x.getImageData(0, 0, w, h) as never as { data: Uint8ClampedArray; width: number; height: number } }; };
const drawn = async (svg: string, w: number, h: number) => { const im = await loadImage(Buffer.from(svg)); return paint(w, h, (x) => x.drawImage(im, 0, 0, w, h)).pixels.data; };
const unlike = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let e = 0; for (let i = 0; i < a.length; i++) e += (a[i] - b[i]) ** 2; return Math.sqrt(e / a.length); };
const face = (x: SKRSContext2D) => {
  x.fillStyle = '#8fc7ff'; x.fillRect(0, 0, 200, 150); x.fillStyle = '#f4f0e6'; x.strokeStyle = '#1b1b22'; x.lineWidth = 4; x.beginPath(); x.arc(100, 75, 50, 0, 7); x.fill(); x.stroke();
  x.fillStyle = '#1b1b22'; for (const e of [80, 120]) { x.beginPath(); x.ellipse(e, 65, 9, 13, 0, 0, 7); x.fill(); } x.beginPath(); x.moveTo(82, 98); x.quadraticCurveTo(100, 110, 118, 98); x.stroke();
};

it('draws a cartoon again with few shapes that look the same', async () => {
  const { pixels } = paint(200, 150, face), v = vectorize(pixels);
  expect(v.shapes).toBeGreaterThanOrEqual(5); expect(v.shapes).toBeLessThan(16); expect(v.svg.length).toBeLessThan(6000);
  expect(unlike(pixels.data, await drawn(v.svg, 200, 150))).toBeLessThan(10);
  // Four times as large its edges are crisp, where the enlarged pixels are soft.
  const soft = (d: Uint8ClampedArray) => { let n = 0; for (let i = 2; i < d.length; i += 4) if (Math.abs(d[i] - 255) > 12 && Math.abs(d[i] - 230) > 12 && Math.abs(d[i] - 34) > 12) n++; return n; };
  const im = await loadImage(paint(200, 150, face).png), blown = paint(800, 600, (x) => x.drawImage(im, 0, 0, 800, 600)).pixels.data;
  expect(soft(await drawn(v.svg, 800, 600))).toBeLessThan(soft(blown) / 2.5);
});

it('leaves no gaps, and paints a run of colour as one', async () => {
  const { pixels } = paint(240, 160, (x) => { const g = x.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, '#103060'); g.addColorStop(1, '#e0a070'); x.fillStyle = g; x.fillRect(0, 0, 240, 160); x.fillStyle = '#204020'; x.beginPath(); x.moveTo(0, 160); x.lineTo(90, 60); x.lineTo(150, 120); x.lineTo(240, 40); x.lineTo(240, 160); x.fill(); });
  const v = vectorize(pixels, { fine: false }), out = await drawn(v.svg, 960, 640); expect(v.svg).toContain('linearGradient'); expect(v.shapes).toBeLessThan(12);
  let clear = 0; for (let i = 3; i < out.length; i += 4) if (out[i] < 250) clear++; expect(clear).toBeLessThan(4 * (960 + 640));
  expect(unlike(pixels.data, await drawn(v.svg, 240, 160))).toBeLessThan(7);
});

it('keeps what is clear clear, holes too, and more detail keeps more', async () => {
  const { pixels } = paint(120, 120, (x) => { x.fillStyle = '#d03030'; x.beginPath(); x.arc(60, 60, 50, 0, 7); x.arc(60, 60, 25, 0, 7, true); x.fill(); }), out = await drawn(vectorize(pixels).svg, 120, 120), at = (x: number, y: number) => out[(y * 120 + x) * 4 + 3];
  expect(at(60, 60)).toBe(0); expect(at(2, 2)).toBe(0); expect(at(60, 22)).toBe(255);
  const busy = paint(120, 120, (x) => { for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${(i * 47) % 360} 40% ${40 + (i % 5) * 6}%)`; x.fillRect((i * 37) % 120, (i * 61) % 120, 9, 7); } }).pixels;
  expect(vectorize(busy, { detail: 3 }).shapes).toBeGreaterThan(vectorize(busy, { detail: 0.4 }).shapes * 1.5);
  expect(vectorize(paint(1, 1, (x) => x.fillRect(0, 0, 1, 1)).pixels).shapes).toBe(1);
  expect(vectorize(paint(9, 9, () => {}).pixels).shapes).toBe(0);
});

it('draws a vector picture as large as it is shown, and keeps only so many', () => {
  const s = new Sharp<{ width: number; height: number }>(5e6), base = { width: 1000, height: 500 }; let made = 0; const at = (across: number, id = 'a') => s.at(id, base, across, (width, height) => { made++; return { width, height }; });
  expect(at(900)).toBe(base); expect(at(1900).width).toBe(2000); expect(at(1950).width).toBe(2000); expect(made).toBe(1); expect(at(90000).width).toBeLessThanOrEqual(8192);
  at(1900, 'b'); at(1900, 'c'); at(1900, 'a'); expect(made).toBeGreaterThan(3);
  expect(resized('<?xml version="1.0"?><svg width="20" height="10"><g/></svg>', 200, 100)).toBe('<?xml version="1.0"?><svg width="200" height="100" viewBox="0 0 20 10"><g/></svg>');
});

it('turns a picture in the film into vectors, sharp in a close-up', async () => {
  const film = join(await mkdtemp(join(tmpdir(), 'vector-')), 'a.2dfilm'), h = await Headless.open(film), ok = async (name: string, args: object) => { const r = await runTool(allTools, name, args as never, h); expect(r.isError, r.text).toBeFalsy(); return JSON.parse(r.text); };
  const pic = await h.add(new Uint8Array(paint(200, 150, face).png), { name: 'Face', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } }), scene = h.store.project.scenes[0].id;
  await ok('add_media', { scene, asset: pic.id }); const made = await ok('vectorize', { asset: 'Face', replace: true }); expect(made).toMatchObject({ name: 'Face vector', size: [200, 150], places: 1 });
  const layer = h.store.project.scenes[0].layers.at(-1)!; expect(layer.content).toMatchObject({ assetId: made.asset });
  expect((h.resources.image(made.asset, 700) as unknown as { width: number }).width).toBe(800); expect((h.resources.image(pic.id, 700) as unknown as { width: number }).width).toBe(200);
  // Models are sent pixels.
  expect(await h.assetUri(made.asset)).toMatch(/^data:image\/png/); expect((await h.renderFrame(0, 0, 640)).data.length).toBeGreaterThan(500);
  expect((await runTool(allTools, 'vectorize', { asset: made.asset } as never, h)).text).toMatch(/already/);
  await h.flush(); const again = await Headless.open(film); expect(again.resources.image(made.asset)).toBeTruthy(); again.close(); h.close();
});
