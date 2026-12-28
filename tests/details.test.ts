import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { sample } from '../src/engine/anim.ts';
import { partOf, pictureOf, spoken, thingsIn } from '../src/engine/details.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { swapAsset } from '../src/state/swap.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

let h: Headless; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const W = 1280, H = 720, scene = () => h.store.project.scenes[0], layer = (name: string) => scene().layers.find((l) => l.name === name)!, view = (f: number) => { const c = scene().camera; return { x: sample(c.x, f), y: sample(c.y, f), zoom: sample(c.zoom, f) }; };
type View = { from: number; until: number; on: string[] | string; zoom: number }; const cuts = async (more: Record<string, unknown> = {}) => (await t('follow_with_camera', { scene: 1, cuts: true, ...more })).stays as View[], on = (all: View[]) => all.map((q) => String(q.on));
const says = (character: string | undefined, at: number, seconds: number, text: string) => t('add_dialogue', { scene: 1, ...(character && { character }), at, seconds, text });
const dot = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
beforeEach(async () => {
  h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'details-')), 'a.2dfilm')); await t('update_film', { width: W, height: H, fps: 24 }); await t('update_scene', { scene: 1, seconds: 12 });
  const wall = await h.add(dot, { name: 'wall.png', mime: 'image/png', kind: 'image', width: W, height: H, provenance: { origin: 'imported' } }); await t('add_media', { scene: 1, asset: wall.id, name: 'Wall', x: W / 2, y: H / 2, width: W, height: H });
  for (const [name, x] of [['Ann', 300], ['Bob', 620]] as const) { await t('add_character', { name, species: 'person' }); await t('place_character', { scene: 1, character: name, name, x, y: 660, scale: 0.8 }); }
});
const cake = () => t('add_shape', { scene: 1, shape: 'rect', name: 'Cake', x: 1060, y: 560, width: 90, height: 70, fill: '#a05030' });

it('hears a thing named, one or several, and nothing that only sounds like it', () => {
  expect(spoken('More cake, captain! Two cakes?', ['Cake'])).toEqual([5, 24]); expect(spoken('A pancake.', ['Cake'])).toEqual([]); expect(spoken('Three boxes', ['Box'])).toEqual([6]); expect(spoken('Es ist ein Türchen, eine Tür', ['Tür'])).toEqual([25]); expect(spoken('What is (this)?', ['(this)'])).toEqual([8]);
});
it('shows the cake that somebody speaks of, and then the speaker again', async () => {
  await cake(); await says('Ann', 2, 7, 'I have been looking at this for an hour now. There is only one cake left, and all of us are hungry, and nobody says a word.'); const r = await cuts(), look = r.find((q) => String(q.on) === 'Cake')!, i = r.indexOf(look); expect(look.until - look.from).toBeGreaterThan(1.2); expect(look.zoom).toBeGreaterThan(1.8); expect(on(r).slice(i - 1, i + 2)).toEqual(['Ann', 'Cake', 'Ann']);
  // The whole cake is in the picture, and the word is spoken while it is.
  const v = view(Math.round((look.from + 0.5) * 24)); expect(Math.abs(v.x - 1060) + 45).toBeLessThan(W / 2 / v.zoom); expect(Math.abs(v.y - 560) + 35).toBeLessThan(H / 2 / v.zoom); expect(look.from).toBeGreaterThan(4); expect(look.from).toBeLessThan(6.5);
  expect(on(await cuts({ details: false }))).not.toContain('Cake');
});
it('shows a thing once in a scene, and first the one who speaks', async () => { await cake(); await says('Ann', 2, 4, 'Cake! My cake is over there on the table.'); await says('Bob', 6.6, 4, 'Your cake? This is a cake for all of us.'); const r = await cuts(); expect(on(r).filter((n) => n === 'Cake')).toHaveLength(1); expect(on(r)[1]).toBe('Ann'); expect(r.find((q) => String(q.on) === 'Cake')!.from).toBeGreaterThan(3.2); });
it('does not look for what is hidden, too large or not there', async () => {
  await says('Ann', 2, 7, 'I like the moon, and the hill, and the secret, and also many other things around here.'); await t('add_shape', { scene: 1, shape: 'ellipse', name: 'Hill', x: 700, y: 600, width: 1200, height: 500, fill: '#206030' }); await t('add_shape', { scene: 1, shape: 'ellipse', name: 'Moon', x: 1800, y: 100, width: 60, height: 60, fill: '#fff' }); await t('add_shape', { scene: 1, shape: 'rect', name: 'Secret', x: 620, y: 520, width: 40, height: 60, fill: '#fff' }); await t('update_layer', { scene: 1, layer: 'Secret', order: 'back' }).catch(() => {});
  h.store.update('Behind', (d) => { const all = d.scenes[0].layers, i = all.findIndex((l) => l.name === 'Secret'), [q] = all.splice(i, 1); all.splice(1, 0, q); }); expect(on(await cuts()).some((n) => ['Moon', 'Hill', 'Secret'].includes(n))).toBe(false);
});
it('names what is painted in a picture, wherever the picture lies', async () => {
  const r = await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Window, Light', x: 1088, y: 216, width: 128, height: 144 }] }); expect(r.details).toEqual([{ name: 'Window, Light', x: 0.8, y: 0.2, width: 0.1, height: 0.2 }]);
  // Moved, larger and seen through a camera: a second detail is still found where it is painted.
  await t('animate', { scene: 1, layer: 'Wall', keys: [{ at: 0, x: 900, scale: 2 }] }); await t('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 700, y: 300, zoom: 1.5 }] }); const box = partOf(h.store.project, scene(), layer('Wall'), 0, { x: 0.3, y: 0.5, width: 0.1, height: 0.1 })!, z = (x: number, y: number) => [(x - 700) * 1.5 + W / 2, (y - 300) * 1.5 + H / 2], [l, u] = z(box.l, box.t), [m, d] = z(box.r, box.b);
  const two = (await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Door', x: (l + m) / 2, y: (u + d) / 2, width: m - l, height: d - u }] })).details; expect(two).toHaveLength(2); expect(two[1]).toMatchObject({ name: 'Door', x: 0.3, y: 0.5, width: 0.1, height: 0.1 });
  expect(thingsIn(h.store.project, scene()).map((q) => q.name)).toEqual(['Wall', 'Window', 'Door']); expect((await t('name_details', { scene: 1, layer: 'Wall', forget: ['window'] })).details).toHaveLength(1); expect((await run('name_details', { scene: 1, layer: 'Ann', details: [] })).isError).toBe(true); h.store.undo(); expect(pictureOf(h.store.project, layer('Wall'))!.details).toHaveLength(2);
});
it('shows a painted window when the storyteller speaks of it, in words of any order', async () => {
  await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Window, Light', x: 1088, y: 216, width: 128, height: 144 }] }); await says(undefined, 2, 8, 'It was late in the evening, and all was quiet in the old house. Behind the window something moved, and nobody had seen it.'); const r = await cuts(), look = r.find((q) => String(q.on) === 'Window')!; expect(look).toBeTruthy(); expect(look.from).toBeGreaterThan(4.5); expect(Math.abs(view(Math.round((look.from + 0.6) * 24)).x - 1088)).toBeLessThan(W * 0.3);
});
it('keeps the names in the file, and when the picture is replaced', async () => {
  await t('name_details', { scene: 1, layer: 'Wall', details: [{ name: 'Door', x: 640, y: 360, width: 128, height: 144 }] }); const p = h.store.project, old = pictureOf(p, layer('Wall'))!; expect(sanitize(JSON.parse(JSON.stringify(p))).assets[0].details).toEqual(old.details); const broken = sanitize({ ...JSON.parse(JSON.stringify(p)), assets: [{ ...old, details: [{ name: 5, x: 0.9, width: 7 }, 'x'] }] }).assets[0].details!; expect(broken[0].x + broken[0].width).toBeLessThanOrEqual(1);
  h.store.update('Swap', (d) => swapAsset(d, old, { ...old, id: 'ast_fresh', details: undefined })); expect(pictureOf(h.store.project, layer('Wall'))!.details).toEqual(old.details);
});
