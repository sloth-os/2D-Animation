import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { sample } from '../src/engine/anim.ts';
import { layerCorners } from '../src/engine/render.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

let h: Headless; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const W = 1280, H = 720, LONG = 288, scene = () => h.store.project.scenes[0], layer = (name: string) => scene().layers.find((l) => l.name === name)!, view = (f: number) => { const c = scene().camera; return { x: sample(c.x, f), y: sample(c.y, f), zoom: sample(c.zoom, f) }; };
/** How much of the width of a layer is in the picture. */
const share = (name: string, f: number) => { const c = layerCorners(h.store.project, scene(), layer(name), f, true)!, xs = c.map((p) => p[0]), l = Math.min(...xs), r = Math.max(...xs), v = view(f), half = W / 2 / v.zoom; return Math.max(0, Math.min(r, v.x + half) - Math.max(l, v.x - half)) / (r - l); };
type View = { from: number; until: number; on: string[] | string; zoom: number }; const cuts = async (more: Record<string, unknown> = {}) => (await t('follow_with_camera', { scene: 1, cuts: true, ...more })).stays as View[], at = (all: View[], s: number) => all.find((q) => s >= q.from && s <= q.until)!;
beforeEach(async () => {
  h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'cut-')), 'a.2dfilm')); await t('update_film', { width: W, height: H, fps: 24 }); await t('update_scene', { scene: 1, seconds: LONG / 24 }); await t('add_shape', { scene: 1, shape: 'rect', name: 'Wall', x: W / 2, y: H / 2, width: W, height: H, fill: '#406080' });
  for (const [name, x] of [['Ann', 340], ['Bob', 940]] as const) { await t('add_character', { name, species: 'person' }); await t('place_character', { scene: 1, character: name, name, x, y: 660, scale: 0.9 }); }
});
const talk = async () => { for (const [character, at, seconds] of [['Ann', 2.2, 2], ['Bob', 4.6, 2.2], ['Ann', 7.2, 2]] as const) await t('add_dialogue', { scene: 1, character, at, seconds, text: 'Something that has to be said.' }); };

it('shows whoever speaks from near, and both again when all is said', async () => {
  await talk(); const r = await cuts(); expect(r[0]).toMatchObject({ from: 0, on: 'the whole place' }); expect([3, 5.5, 8].map((s) => at(r, s).on)).toEqual([['Ann'], ['Bob'], ['Ann']]); expect(at(r, 3).zoom).toBeGreaterThan(1.8); expect(r.at(-1)!.on).toHaveLength(2); expect(share('Ann', 72)).toBeGreaterThan(0.95); expect(share('Bob', 72)).toBeLessThan(0.16); expect(share('Bob', 132)).toBeGreaterThan(0.95);
  // Each view stays a while, and differs a good deal from the one before.
  for (const [i, q] of r.entries()) { expect(q.until - q.from).toBeGreaterThan(1.1); if (i) { const a = view(Math.round(q.from * 24) - 2), b = view(Math.round(q.from * 24) + 1); expect(Math.max(a.zoom, b.zoom) / Math.min(a.zoom, b.zoom) > 1.2 || (Math.hypot(a.x - b.x, a.y - b.y) * Math.min(a.zoom, b.zoom)) / W > 0.15).toBe(true); } }
  // It jumps from one frame to the next, creeps at most in between, and never shows what lies beyond the wall.
  const starts = r.map((q) => Math.round(q.from * 24)); for (let f = 1; f < LONG; f++) { const a = view(f - 1), b = view(f); if (!starts.includes(f)) expect(Math.hypot(a.x - b.x, a.y - b.y) + Math.abs(a.zoom - b.zoom) * 100).toBeLessThan(1); expect(b.x - W / 2 / b.zoom).toBeGreaterThan(-1); expect(b.x + W / 2 / b.zoom).toBeLessThan(W + 1); expect(b.y - H / 2 / b.zoom).toBeGreaterThan(-1); expect(b.y + H / 2 / b.zoom).toBeLessThan(H + 1); }
  for (const s of starts.slice(1)) expect(view(s - 0.4)).toEqual(view(s - 1));
});
it('looks at the listener during a long line', async () => { await t('add_dialogue', { scene: 1, character: 'Ann', at: 2.2, seconds: 8, text: 'A long story.' }); const names = (await cuts()).map((q) => String(q.on)); expect(names.slice(1, 4)).toEqual(['Ann', 'Bob', 'Ann']); });
it('sees somebody who has no lines talk', async () => { await t('direct_character', { scene: 1, character: 'Bob', cues: [{ at: 0, action: 'idle' }, { at: 4, action: 'talk' }, { at: 7, action: 'idle' }] }); expect(at(await cuts(), 5).on).toEqual(['Bob']); });
it('shows the whole way of whoever walks', async () => {
  await talk(); await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 340 }, { at: 9.4, x: 340, ease: 'linear' }, { at: 11, x: 740 }] }); await cuts({ close: 'close' }); for (let f = 228; f < 262; f++) expect(share('Ann', f)).toBeGreaterThan(0.99); expect(view(240).zoom).toBeLessThan(1.4);
});
it('shows what changes hands, and then the face of whoever has it', async () => {
  await t('add_shape', { scene: 1, shape: 'rect', name: 'Box', x: 420, y: 560, width: 40, height: 40, fill: '#20b040' }); await t('animate', { scene: 1, layer: 'Bob', keys: [{ at: 0, x: 560 }] }); await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann' }, { at: 5, by: 'Bob' }] }); const r = await cuts(); expect(at(r, 5).on).toHaveLength(2); for (const n of ['Ann', 'Bob', 'Box']) expect(share(n, 120)).toBeGreaterThan(0.9); expect(at(r, 8).on).toContain('Bob');
});
it('changes only its stretch, and is taken back in one step', async () => {
  await talk(); await t('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 600, zoom: 1.2, rotation: 2 }, { at: 12, x: 680, zoom: 1.4, rotation: 4 }] }); const before = JSON.stringify(scene().camera), old = [10, 40, 200, 280].map(view); const r = await cuts({ from: 2, until: 7 }); expect(r[0].from).toBe(2); expect(at(r, 3).on).toEqual(['Ann']);
  for (const [i, f] of [10, 40, 200, 280].entries()) { const a = view(f), b = old[i]; expect(Math.abs(a.x - b.x) + Math.abs(a.zoom - b.zoom) * 50).toBeLessThan(0.6); } expect(scene().camera.rotation).toEqual(JSON.parse(before).rotation); h.store.undo(); expect(JSON.stringify(scene().camera)).toBe(before);
});
it('does not smear a cut', async () => {
  await talk(); const r = await cuts(), f = Math.round(r[1].from * 24), plain = (await h.renderFrame(0, f, 640)).data; h.store.update('Blur', (d) => { for (const l of d.scenes[0].layers) if (l.name === 'Wall') l.shutter = 0.5; }); expect((await h.renderFrame(0, f, 640)).data === plain).toBe(true);
});
it('leaves a title whole', async () => { await talk(); await t('add_text', { scene: 1, text: 'A title', x: 640, y: 120, start: 4.2, end: 7, pinned: false }); const r = await cuts(); expect(at(r, 5.5).on).toBe('the whole place'); expect(at(r, 8).on).toEqual(['Ann']); });
