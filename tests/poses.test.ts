import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { cutOut } from '../src/engine/cutout.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const picture = (back: string, draw: (x: any) => void, w = 160, h = 90) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = back; x.fillRect(0, 0, w, h); draw(x); return c; };
const figure = (at: number, color = '#c8102e') => (x: any) => { x.fillStyle = color; x.beginPath(); x.arc(at, 45, 24, 0, 7); x.fill(); };
async function studio() {
  const h = await Headless.open(join(mkdtempSync(join(tmpdir(), 'poses-')), 'film.2dfilm')), ok = async (name: string, args: unknown) => { const r = await runTool(allTools, name, args, h); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
  const add = (name: string, c: any) => h.add(new Uint8Array(c.toBuffer('image/png')), { name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } });
  await ok('update_film', { width: 160, height: 90, fps: 24 }); await ok('update_scene', { scene: 1, seconds: 2, background: '#ffffff' });
  const { loadImage } = await import('@napi-rs/canvas'), dot = async (f: number, x: number, y: number) => { const img = await loadImage(Buffer.from((await h.renderFrame(0, f, 160)).data, 'base64')), c = createCanvas(160, 90).getContext('2d'); c.drawImage(img, 0, 0); return [...c.getImageData(x, y, 1, 1).data.slice(0, 3)]; };
  return { h, ok, add, dot };
}
const near = (a: number[], b: number[], by = 26) => a.every((v, i) => Math.abs(v - b[i]) <= by);

it('cuts a figure off a green wall, trims it, and leaves no green edge', async () => {
  const { h, ok, add, dot } = await studio(); await add('Fighter', picture('#00ff00', (x) => { figure(80)(x); x.fillStyle = '#00ff00'; x.fillRect(76, 41, 8, 8); }));
  const cut = await ok('cut_out', { asset: 'Fighter', name: 'Cut' }); expect(cut.size[0]).toBeGreaterThan(46); expect(cut.size[0]).toBeLessThan(56);
  await ok('add_media', { scene: 1, asset: cut.asset, x: 80, y: 45 }); expect(near(await dot(0, 62, 45), [200, 16, 46])).toBe(true); expect(near(await dot(0, 5, 5), [255, 255, 255])).toBe(true); expect(near(await dot(0, 80, 45), [255, 255, 255])).toBe(true);
  const [r, g] = await dot(0, 80 - 24, 45); expect(g).toBeLessThan(r + 12); expect(h.store.project.assets).toHaveLength(2);
});
it('keeps white inside a drawing on white paper', () => {
  const c = picture('#ffffff', (x) => { x.strokeStyle = '#111111'; x.lineWidth = 6; x.beginPath(); x.arc(80, 45, 24, 0, 7); x.stroke(); }), p = c.getContext('2d').getImageData(0, 0, 160, 90); cutOut(p as never);
  expect(p.data[(45 * 160 + 80) * 4 + 3]).toBe(255); expect(p.data[3]).toBe(0);
});
it('animates with drawings, one after another', async () => {
  const { h, ok, add, dot } = await studio(); await add('A', picture('#ffffff', figure(40))); await add('B', picture('#ffffff', figure(120, '#1040c0')));
  await ok('add_media', { scene: 1, asset: 'A', name: 'Fight', fill_picture: true }); await ok('set_poses', { scene: 1, layer: 'Fight', poses: [{ at: 0, asset: 'A' }, { at: 0.5, asset: 'B' }, { at: 1, asset: 'A', x: 80 }] });
  expect(near(await dot(5, 40, 45), [200, 16, 46])).toBe(true); expect(near(await dot(12, 120, 45), [16, 64, 192])).toBe(true); expect(near(await dot(12, 40, 45), [255, 255, 255])).toBe(true); expect(near(await dot(30, 120, 45), [200, 16, 46])).toBe(true);
  const back = sanitize(structuredClone(h.store.project)).scenes[0].layers[0].content as any; expect(back.poses).toHaveLength(3); await ok('update_film', { fps: 12 }); expect((h.store.project.scenes[0].layers[0].content as any).poses[1].frame).toBe(6);
});
it('smears what moves, and only that', async () => {
  const { ok, add, dot } = await studio(); await add('Dot', picture('#00ff00', figure(80))); const cut = await ok('cut_out', { asset: 'Dot' });
  await ok('add_media', { scene: 1, asset: cut.asset, name: 'Dot', x: 40, y: 45, motion_blur: 1 }); await ok('animate', { scene: 1, layer: 'Dot', keys: [{ at: 0.5, x: 40, ease: 'linear' }, { at: 0.5 + 1 / 24, x: 120, ease: 'linear' }] });
  expect(near(await dot(5, 40, 45), [200, 16, 46])).toBe(true); const [, mid] = await dot(13, 80, 45); expect(mid).toBeGreaterThan(40); expect(mid).toBeLessThan(200); expect(near(await dot(20, 120, 45), [200, 16, 46])).toBe(true);
});
