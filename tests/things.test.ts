import { createCanvas } from '@napi-rs/canvas';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { checkFilm } from '../src/engine/check.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { drawnThing, undrawn } from '../src/engine/things.ts';
import { colorWord, planSheets, thingsPrompt } from '../src/pose/things.ts';
import { isUsed } from '../src/state/swap.ts';
import { allTools } from '../src/tools/registry.ts';

/** Stand-ins for what a picture model draws, each in a colour that nothing else has. */
export function sheetOf(paint: (g: any, x: number, y: number) => void, places: [number, number][]) { const c = createCanvas(1920, 1080), g = c.getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, 1920, 1080); for (const [x, y] of places) paint(g, x, y); return new Uint8Array(c.toBuffer('image/png')); }
const blocks = (all: [string, number, number, number, number][]) => sheetOf((g) => { for (const [fill, x, y, w, h] of all) { g.fillStyle = fill; g.fillRect(x, y, w, h); } }, [[0, 0]]);
async function film() {
  const h = await Headless.open(join(mkdtempSync(join(tmpdir(), 'things-')), 'f.2dfilm')), use = async (name: string, a: unknown) => JSON.parse((await allTools.find((t) => t.name === name)!.run(a as never, h as never)).text);
  const add = async (bytes: Uint8Array, name: string) => h.add(bytes, { name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } } as never), dot = async (frame: number, x: number, y: number) => { const im = await h.renderFrame(0, frame, 1280), { loadImage } = await import('@napi-rs/canvas'), pic = await loadImage(Buffer.from(im.data, 'base64')), c = createCanvas(1280, 720), g = c.getContext('2d'); g.drawImage(pic, 0, 0, 1280, 720); return [...g.getImageData(x, y, 1, 1).data].slice(0, 3); };
  await use('update_scene', { scene: 1, background: '#ffffff', seconds: 4 }); return { h, use, add, dot };
}
const near = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i])) < 40;

it('sits a drawn chair where the built-in one is, with its seat at the same height, and gives the old look back', async () => {
  const { h, use, add, dot } = await film(); await use('add_prop', { scene: 1, kind: 'chair', name: 'Chair', x: 600, y: 400, scale: 2 }); const before = await dot(0, 600, 410);
  // A back that is higher than it should be: 500 above the seat, 300 below.
  await add(blocks([['#c03048', 700, 100, 60, 800], ['#3050c0', 700, 600, 480, 50], ['#c03048', 1120, 600, 60, 300]]), 'sheet'); expect(undrawn(h.store.project)).toHaveLength(1);
  const r = await use('dress_things', { sheet: 'sheet', drawings: [{ kind: 'chair' }] }); expect(r).toMatchObject({ drawn: ['Chair'] }); expect(r.look_at).toBeUndefined(); expect(undrawn(h.store.project)).toEqual([]);
  // The built-in chair is 190 high and its seat a little below the middle; here it is twice as large.
  expect(near(await dot(0, 600, 400 + 0.02 * 380 + 12), [48, 80, 192])).toBe(true); expect(near(await dot(0, 600, 400 - 6), [255, 255, 255])).toBe(true); expect(near(await dot(0, 600, 400 + 180), [255, 255, 255])).toBe(true);
  const p = h.store.project; expect(sanitize(JSON.parse(JSON.stringify(p))).things).toEqual(p.things); expect(isUsed(p, p.things![0].look.assetId)).toBe(true);
  // One that is added later is drawn too.
  await use('add_prop', { scene: 1, kind: 'chair', name: 'Second', x: 1000, y: 400, scale: 2 }); expect(near(await dot(0, 1000, 420), [48, 80, 192])).toBe(true);
  await use('dress_things', {}); expect(h.store.project.things).toBeUndefined(); expect(await dot(0, 600, 410)).toEqual(before);
}, 40_000);
it('puts a drawn lamp out and lights it, and lets a drawn flame burn on its wood', async () => {
  const { h, use, add, dot } = await film(); await use('add_prop', { scene: 1, kind: 'floor_lamp', name: 'Lamp', x: 400, y: 400, scale: 1.5, light: [{ at: 2, on: false }] }); await use('add_prop', { scene: 1, kind: 'campfire', name: 'Fire', x: 900, y: 400, scale: 2, light: [{ at: 2, on: false }] });
  const lamp = (x: number, shade: string): [string, number, number, number, number][] => [[shade, x, 100, 200, 160], ['#6b4a36', x + 90, 260, 20, 540], ['#6b4a36', x + 40, 790, 120, 20]];
  await add(blocks([...lamp(100, '#803030'), ...lamp(500, '#ffb040'), ['#5a3a20', 900, 600, 400, 160], ['#ff5000', 1500, 300, 250, 400]]), 'sheet');
  await expect(use('dress_things', { sheet: 'sheet', drawings: [{ kind: 'floor_lamp' }, { kind: 'campfire' }] })).rejects.toThrow(/holds 4 drawings that stand apart, and it needs 2/);
  await expect(use('dress_things', { sheet: 'sheet', drawings: [{ kind: 'floor_lamp' }, { kind: 'floor_lamp' }, { kind: 'campfire' }, { kind: 'campfire', lit: true }] })).rejects.toThrow(/needs a second drawing/);
  const r = await use('dress_things', { sheet: 'sheet', drawings: [{ kind: 'floor_lamp' }, { kind: 'floor_lamp', lit: true }, { kind: 'campfire' }, { kind: 'campfire', lit: true }] }); expect(r.drawn).toHaveLength(2);
  const shade: [number, number] = [400, 400 - 0.38 * 495], fire: [number, number] = [900, 420], wood: [number, number] = [900, 400 + 0.4 * 260];
  expect(near(await dot(10, ...shade), [255, 176, 64])).toBe(true); expect(near(await dot(80, ...shade), [128, 48, 48])).toBe(true);
  expect(near(await dot(10, ...fire), [255, 80, 0])).toBe(true); expect(near(await dot(80, ...fire), [255, 255, 255])).toBe(true); expect(near(await dot(10, ...wood), [90, 58, 32])).toBe(true); expect(near(await dot(80, ...wood), [90, 58, 32])).toBe(true);
  // It gives light round itself, and it moves.
  expect(near(await dot(10, 400, 160), [255, 255, 255])).toBe(false); expect(near(await dot(80, 400, 160), [255, 255, 255])).toBe(true); const at = async (f: number) => (await h.renderFrame(0, f, 1280)).data; expect(await at(10)).not.toBe(await at(13));
}, 40_000);
it('takes light on the backdrop away with the outline of the lamp that is out, and refuses what the edge cuts off', async () => {
  const { h, use, add, dot } = await film(); await use('add_prop', { scene: 1, kind: 'floor_lamp', name: 'Lamp', x: 400, y: 400, scale: 1.5 });
  const lamp = (x: number, shade: string): [string, number, number, number, number][] => [[shade, x, 100, 200, 160], ['#6b4a36', x + 90, 260, 20, 540], ['#6b4a36', x + 40, 790, 120, 20]];
  await add(blocks([...lamp(100, '#803030'), ['#b8e040', 560, 60, 280, 240], ...lamp(600, '#ffb040')]), 'glow'); expect((await use('dress_things', { sheet: 'glow', drawings: [{ kind: 'floor_lamp' }, { kind: 'floor_lamp', lit: true }] })).drawn).toEqual(['Floor lamp']);
  // Beside the shade there is only soft light, and no light that was cut out along with it.
  const { look, lit } = h.store.project.things![0]; expect(Math.abs(look.box[2] - lit!.box[2])).toBeLessThan(0.05); expect(near(await dot(10, 400, 212), [255, 176, 64])).toBe(true); const [r, , b] = await dot(10, 400 + 90, 212); expect(r - b).toBeLessThan(110);
  await add(blocks([['#c03048', 700, 500, 60, 580], ['#3050c0', 700, 800, 480, 50]]), 'cut'); await expect(use('dress_things', { sheet: 'cut', drawings: [{ kind: 'chair' }] })).rejects.toThrow(/edge of the sheet cuts off the chair/);
  await add(blocks([['#c03048', 700, 200, 60, 600], ['#3050c0', 700, 500, 480, 50], ['#a0b020', 660, 300, 40, 300]]), 'fades'); await expect(use('dress_things', { sheet: 'fades', drawings: [{ kind: 'chair' }] })).rejects.toThrow(/green of the backdrop runs into the chair/);
}, 40_000);
it('plans sheets, keeps what is lit beside what is out, and asks in words', () => {
  const t = (kind: string, ...colors: string[]) => ({ kind, colors }), sheets = planSheets([t('rock', '#8d8f9c'), t('gift', '#e8d8a0', '#c0392b'), t('chair', '#8a5a3b', '#d9a05b'), t('campfire', '#f77f00', '#ffd166', '#6d4c41'), t('lantern', '#3a2a1a', '#ffd27a', '#ffb347'), t('floor_lamp', '#d9573f', '#ffe08a', '#6b4a36'), t('pine', '#2f7d5b', '#6b4a33')]);
  expect(sheets.map((s) => s.length)).toEqual([5, 4, 1]); for (const s of sheets) s.forEach((q, i) => { if (q.lit) expect(s[i - 1]).toMatchObject({ kind: q.kind, lit: false }); });
  const words = thingsPrompt(sheets[0], 'Honey and red.'); expect(words).toContain('Exactly five loose things'); expect(words).toContain('three in the top row, two in the bottom row'); expect(words).toContain('#00FF00'); expect(words.replace('#00FF00', '')).not.toMatch(/#[0-9a-f]{6}/i); expect(thingsPrompt(sheets[2], '')).toContain('#FF00FF'); expect(thingsPrompt(sheets[2], '')).toContain('One loose thing');
  expect(['#e8d8a0', '#c0392b', '#8d8f9c', '#6d4c41', '#8a5a3b', '#3a86ff', '#ffbe0b', '#ffffff', '#3b3f51'].map(colorWord)).toEqual(['cream', 'red', 'grey', 'brown', 'brown', 'blue', 'golden yellow', 'white', 'dark blue']);
});
it('takes the drawing of its own colours, or else one of its kind', () => { const a = { kind: 'gift', colors: ['#ff0000', '#ffffff'], look: { assetId: 'a', box: [0, 0, 1, 1] } }, b = { ...a, colors: ['#0000ff', '#ffffff'], look: { assetId: 'b', box: [0, 0, 1, 1] } }, p = { things: [a, b] } as never; expect(['#0000FF', '#ff0000', '#123456'].map((c) => drawnThing(p, { kind: 'gift', colors: [c, '#ffffff'] })!.look.assetId)).toEqual(['b', 'a', 'a']); expect(drawnThing(p, { kind: 'chair', colors: [] })).toBeUndefined(); });
it('names a thing that a note speaks of and that is not there, and a night that is over too early', async () => {
  const { h, use, add } = await film(), says = () => checkFilm(h.store.project).map((i) => i.text).join('\n'), night = (scene: number) => use('add_shape', { scene, shape: 'rect', name: 'Night', x: 640, y: 360, width: 1400, height: 800, fill: '#3a4a86' }).then(() => use('update_layer', { scene, layer: 'Night', blend: 'multiply' }));
  const id = (await add(blocks([['#c08040', 0, 0, 1920, 1080]]), 'Room')).id; await use('add_media', { scene: 1, asset: id, name: 'Room', fill_picture: true }); await use('add_prop', { scene: 1, kind: 'letter', name: 'Letter' }); await night(1); await use('add_scene', { name: 'Later', seconds: 3, note: 'Closer on Mina, who reads the letter' }); await use('add_media', { scene: 2, asset: id, name: 'Room', fill_picture: true });
  expect(says()).toMatch(/The note speaks of a letter, and there is none in this scene. Add the one of scene 1/); expect(says()).toMatch(/It is night in this place in scene 1, and day again here/);
  await use('add_prop', { scene: 2, kind: 'letter', name: 'Letter' }); await night(2); expect(says()).not.toMatch(/note speaks|It is night/); await use('delete_layer', { scene: 2, layer: 'Night' }); await use('update_scene', { scene: 2, note: 'The next morning, with the letter' }); expect(says()).not.toMatch(/It is night/);
}, 40_000);
