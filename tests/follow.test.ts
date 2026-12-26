import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { sample } from '../src/engine/anim.ts';
import { followed, within } from '../src/engine/follow.ts';
import { layerCorners } from '../src/engine/render.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

let h: Headless; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const W = 1280, H = 720, scene = () => h.store.project.scenes[0], layer = (name: string) => scene().layers.find((l) => l.name === name)!, view = (f: number) => { const c = scene().camera; return { x: sample(c.x, f), y: sample(c.y, f), zoom: sample(c.zoom, f) }; }, every = Array.from({ length: 193 }, (_, i) => i);
const spot = (name: string, f: number) => { const c = layerCorners(h.store.project, scene(), layer(name), f, true)!, xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) }; };
/** How far a figure reaches out of the picture, sideways. */
const out = (name: string, f: number) => { const v = view(f), b = spot(name, f), half = W / 2 / v.zoom; return Math.max(0, v.x - half - b.l, b.r - v.x - half); };
beforeEach(async () => {
  h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'follow-')), 'a.2dfilm')); await t('update_film', { width: W, height: H, fps: 24 }); await t('update_scene', { scene: 1, seconds: 8 }); await t('add_shape', { scene: 1, shape: 'rect', name: 'Wall', x: W / 2, y: H / 2, width: W, height: H, fill: '#406080' });
  for (const [name, x] of [['Ann', 260], ['Bob', 1000]] as const) { await t('add_character', { name, species: 'person' }); await t('place_character', { scene: 1, character: name, name, x, y: 640, scale: 0.8 }); }
});
const walk = () => t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 260 }, { at: 3, x: 260, ease: 'linear' }, { at: 5, x: 800 }] });

it('opens with the whole place, stays still while they stay, and goes along when they walk', async () => {
  await walk(); const r = await t('follow_with_camera', { scene: 1, who: ['Ann'] }); expect(r.stays[0]).toMatchObject({ from: 0, on: 'the whole place' }); expect(r.stays.at(-1).until).toBe(8); expect(r.stays.length).toBeLessThanOrEqual(3);
  expect(view(0).zoom).toBeLessThan(1.05); expect(view(190).zoom).toBeGreaterThan(1.4); expect(view(170)).toEqual(view(190)); expect(Math.abs(view(190).x - 800)).toBeLessThan(120); for (const f of every) expect(out('Ann', f)).toBeLessThan(25);
  // It moves without a jump, and never shows what lies beyond the wall.
  for (const f of every.slice(1)) { const a = view(f - 1), b = view(f); expect(Math.abs(a.x - b.x)).toBeLessThan(W * 0.03); expect(Math.abs(a.zoom - b.zoom)).toBeLessThan(0.05); expect(b.x - W / 2 / b.zoom).toBeGreaterThan(-1); expect(b.x + W / 2 / b.zoom).toBeLessThan(W + 1); expect(b.y - H / 2 / b.zoom).toBeGreaterThan(-1); expect(b.y + H / 2 / b.zoom).toBeLessThan(H + 1); }
});
it('looks at whoever does something, and is as near as it is told to be', async () => {
  await walk(); const zooms: number[] = []; for (const close of ['wide', 'medium', 'close']) { const r = await t('follow_with_camera', { scene: 1, close, open_wide: false, until: 2.5, who: ['Ann'] }); zooms.push(r.stays.at(-1).zoom); } expect(zooms[0]).toBeLessThan(zooms[1]); expect(zooms[1]).toBeLessThan(zooms[2]);
  await t('animate', { scene: 1, layer: 'Bob', keys: [{ at: 0, x: 1000 }] }); const r = await t('follow_with_camera', { scene: 1 }); expect(r.stays.some((q: any) => q.on.includes('Ann'))).toBe(true); expect(r.stays[1].on).not.toContain('Bob');
});
it('goes with a runner who never stops, also there and back', async () => {
  await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 260, ease: 'linear' }, { at: 4, x: 1000, ease: 'linear' }, { at: 8, x: 260 }] }); const r = await t('follow_with_camera', { scene: 1, who: ['Ann'], open_wide: false }); expect(r.stays.length).toBeGreaterThan(2); for (const f of every) expect(out('Ann', f)).toBeLessThan(5);
});
it('sees off whoever walks away at the end', async () => {
  await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 260 }, { at: 5, x: 260, ease: 'linear' }, { at: 8, x: 1000 }] }); const r = await t('follow_with_camera', { scene: 1, who: ['Ann'] }); expect(view(192).x - view(100).x).toBeGreaterThan(200); expect(r.stays.at(-1).on).toEqual(['Ann']); for (const f of every) expect(out('Ann', f)).toBeLessThan(25);
});
it('changes only its stretch, leaves tilt and shake, and is taken back in one step', async () => {
  await t('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 600, rotation: 3 }, { at: 7.5, x: 700, rotation: 5 }] }); const before = JSON.stringify(scene().camera); await t('follow_with_camera', { scene: 1, from: 2, until: 6 }); const c = scene().camera; expect(c.rotation).toEqual(JSON.parse(before).rotation); expect(c.x.keys[0]).toMatchObject({ frame: 0, value: 600 }); expect(c.x.keys.at(-1)).toMatchObject({ frame: 180, value: 700 }); expect(c.x.keys.filter((k) => k.frame >= 48 && k.frame <= 144).length).toBeGreaterThan(1);
  await t('follow_with_camera', { scene: 1, from: 2, until: 6 }); const keys = scene().camera.x.keys; expect(new Set(keys.map((k) => k.frame)).size).toBe(keys.length); h.store.undo(); h.store.undo(); expect(JSON.stringify(scene().camera)).toBe(before);
});
it('does not cut whoever stands beside them in two', async () => {
  await t('animate', { scene: 1, layer: 'Bob', keys: [{ at: 0, x: 470 }] }); h.store.update('Taller', (d) => { const b = d.scenes[0].layers.find((l) => l.name === 'Bob')!; b.transform.scaleX.value *= 1.5; b.transform.scaleY.value *= 1.5; b.transform.y.value -= 60; });
  await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 90, ease: 'linear' }, { at: 2, x: 330 }] }); const r = await t('follow_with_camera', { scene: 1, open_wide: false, close: 'medium' }), v = view(185), b = spot('Bob', 185); expect(r.stays.at(-1).on).toEqual(['Ann']); expect(b.t).toBeGreaterThan(v.y - H / 2 / v.zoom - 2);
});
it('keeps to the scenery, and says when there is nobody to follow', async () => {
  expect(within({ x: 100, y: 100, zoom: 0.8 }, [{ near: 1, across: true, from: 0, to: 1000, size: 1000 }])).toMatchObject({ x: 500, y: 100, zoom: 1 }); expect(within({ x: 0, y: 0, zoom: 2 }, [{ near: 0.5, across: true, from: 0, to: 1000, size: 1000 }]).x).toBeCloseTo(500 - (500 - 500 / 2 ** 0.5) / 0.5, 6);
  expect((await run('follow_with_camera', { scene: 1, who: ['Wall'] })).text).toMatch(/no figure/); expect(followed(h.store.project, scene(), {})).not.toBeNull(); for (const n of ['Ann', 'Bob']) await t('delete_layer', { scene: 1, layer: n }); const r = await run('follow_with_camera', { scene: 1 }); expect(r.isError).toBe(true); expect(r.text).toMatch(/nobody/);
});
