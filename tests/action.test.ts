import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { Director } from '../films/director.ts';
import { ACTION } from '../src/engine/action.ts';
import { newProject } from '../src/engine/defaults.ts';
import { cameraMatrix, renderScene, videosAt } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { makeSfx } from '../src/engine/synth.ts';
import { context, host } from './help.ts';

const res = { createCanvas: (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, image: () => null, video: () => null };
const tones = (ctx: CanvasRenderingContext2D) => { const px = ctx.getImageData(0, 0, 320, 180).data, seen = new Set<string>(); for (let i = 0; i < px.length; i += 4) seen.add(`${px[i] >> 5}${px[i + 1] >> 5}${px[i + 2] >> 5}`); return seen; };

describe('action', () => {
  it('begins an effect with its layer, not with the scene, and draws it the same way every time', async () => {
    const { ok, store } = host(newProject()); await ok('update_scene', { scene: 1, seconds: 4, background: '#000000' }); await ok('add_prop', { scene: 1, kind: 'impact', start: 2 });
    const at = (f: number) => { const c = context(); renderScene(c, store.project, 0, f, res, { scale: 320 / store.project.width }); return Buffer.from(c.getImageData(0, 0, 320, 180).data.buffer).toString('base64'); }, empty = at(0), fps = store.project.fps;
    expect(at(2 * fps + 2)).not.toBe(empty); expect(at(2 * fps + 2)).toBe(at(2 * fps + 2)); expect(at(3 * fps)).toBe(empty);
    for (const k of Object.keys(ACTION)) await ok('add_prop', { scene: 1, kind: k }); expect(() => at(5)).not.toThrow();
  });
  it('turns the picture into ink for a blow', async () => {
    const { ok, store } = host(newProject()); await ok('update_scene', { scene: 1, seconds: 2 }); await ok('add_prop', { scene: 1, kind: 'sunset' }); await ok('add_prop', { scene: 1, kind: 'impact_frame', start: 1, end: 1.1 });
    const c = context(), fps = store.project.fps; renderScene(c, store.project, 0, 0, res, { scale: 320 / store.project.width }); expect(tones(c).size).toBeGreaterThan(12);
    const px = () => { const d = c.getImageData(0, 0, 320, 180).data; let mid = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 60 && d[i] < 195) mid++; return mid / (d.length / 4); };
    renderScene(c, store.project, 0, fps, res, { scale: 320 / store.project.width }); expect(px()).toBeLessThan(0.12);
  });
  it('shakes the camera, lets it come to rest, and leaves pinned layers alone', async () => {
    const { ok, store } = host(newProject()); await ok('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, shake: 30, ease: 'out' }, { at: 1, shake: 0 }] });
    const p = store.project, cam = p.scenes[0].camera, off = (f: number) => Math.abs(cameraMatrix(p, cam, f)[4]); expect(off(2)).toBeGreaterThan(3); expect(off(p.fps + 1)).toBeCloseTo(0);
    const old = structuredClone(p) as any; delete old.scenes[0].camera.shake; expect(sanitize(old).scenes[0].camera.shake.value).toBe(0);
  });
  it('keeps looking at the middle when the picture changes size', async () => {
    const { ok, store } = host(newProject()); await ok('update_film', { width: 1080, height: 1920 }); expect(store.project.scenes[0].camera.x.value).toBe(540); expect(store.project.scenes[0].camera.y.value).toBe(960);
  });
  it('freezes a video shot and holds its pictures', async () => {
    const { ok, run, store } = host(newProject()); store.update('Add', (d) => { d.assets.push({ id: 'v', name: 'Shot', kind: 'video', mime: 'video/mp4', size: 1, width: 64, height: 36, seconds: 3, createdAt: '', provenance: { origin: 'imported' } }); });
    await ok('update_scene', { scene: 1, seconds: 3 }); await ok('add_media', { scene: 1, asset: 'v', name: 'Shot', fill_picture: true });
    await ok('time_video', { scene: 1, layer: 'Shot', keys: [{ at: 0, shows: 1 }, { at: 0.5, shows: 2 }, { at: 1, shows: 2 }, { at: 2, shows: 2.5 }] });
    const fps = store.project.fps, at = (s: number) => videosAt(store.project, Math.round(s * fps))[0].seconds; expect(at(0)).toBe(1); expect(at(0.5)).toBe(2); expect(at(0.8)).toBe(2); expect(at(1.5)).toBeCloseTo(2.25); expect(at(2.9)).toBe(2.5);
    await ok('time_video', { scene: 1, layer: 'Shot', keys: [], hold: 3 }); expect([0, 1, 2, 3, 4].map((f) => Math.round(videosAt(store.project, f)[0].seconds * fps))).toEqual([0, 0, 0, 3, 3]);
    expect((await run('time_video', { scene: 1, layer: 'Shot', keys: [{ at: 0, shows: 9 }] })).text).toMatch(/3\.00 seconds long/);
    expect(sanitize(structuredClone(store.project) as any).scenes[0].layers[0].content).toMatchObject({ hold: 3 });
  });
  it('has the sounds of a fight', () => { for (const s of ['punch', 'swish', 'clash', 'boom', 'rumble', 'charge', 'crackle', 'taiko']) { const c = makeSfx(s, 1).channels[0]; let peak = 0; for (const v of c) peak = Math.max(peak, Math.abs(v)); expect(peak, s).toBeGreaterThan(0.2); expect(Number.isFinite(peak)).toBe(true); } });
});

it.skipIf(!!spawnSync('ffmpeg', ['-version']).error)('makes a shot once, follows its pictures, and stops before the money runs out', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'director-')), shot = join(dir, 'shot.mp4'); spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=320x180:d=1:r=24', '-pix_fmt', 'yuv420p', shot]);
  const png = createCanvas(64, 36).toBuffer('image/png'), asked: any[] = [];
  const server = createServer(async (q, r) => {
    let text = ''; for await (const c of q) text += c; const video = q.url!.includes('video'), json = (b: unknown) => r.writeHead(q.method === 'POST' ? 202 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(b));
    if (q.method === 'POST') { asked.push({ url: q.url, ...JSON.parse(text) }); return json({ id: 't', model: 'm', status: 'pending', outputs: [] }); }
    json({ id: 't', model: 'm', status: 'succeeded', outputs: [{ uri: `data:${video ? 'video/mp4' : 'image/png'};base64,${(video ? readFileSync(shot) : png).toString('base64')}`, mime_type: video ? 'video/mp4' : 'image/png' }] });
  }).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
  const gateway = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, key: 'k' }, open = (generate: boolean) => Director.open(join(dir, 'film.2dfilm'), join(dir, 'material'), { gateway, generate, budget: 1.3 });
  const d = await open(true); await d.set('hero', 'a hero'); expect(await d.clip('one', 'they fight', 6, { from: 'hero' })).toBeTruthy(); expect(d.spent).toBeCloseTo(0.61, 1);
  await d.clip('two', 'they fight on', 6, { like: ['hero'] }); expect(await d.clip('three', 'too much', 6, { from: 'hero' })).toBeNull(); expect(d.missing).toEqual(['three']);
  const [, one, two] = asked; expect(asked).toHaveLength(3); expect(one.input[1]).toMatchObject({ type: 'image', role: 'first_frame' }); expect(one.parameters.dimensions).toEqual({ width: 1280, height: 720 }); expect(two.input[1].role).toBe('reference_image');
  const again = await open(false); await again.set('hero', 'a hero'); expect(await again.clip('one', 'they fight', 6, { from: 'hero' })).toBeTruthy(); expect(asked).toHaveLength(3); expect(again.spent).toBe(0); server.close();
}, 30_000);
