import { createCanvas } from '@napi-rs/canvas';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { drawLimb, HEADS, headFor } from '../src/engine/drawn.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { checkFilm } from '../src/engine/check.ts';
import { hasHead } from '../src/pose/drawing.ts';
import { allTools } from '../src/tools/registry.ts';

const GREEN = '#00ff00', INK = '#2a2433';
/** Stand-ins for what a picture model draws. Each head has a mouth of its own colour. */
export function sheets(top = '#c03048') {
  const make = (paint: (g: any) => void) => { const c = createCanvas(1920, 1080), g = c.getContext('2d'); g.fillStyle = GREEN; g.fillRect(0, 0, 1920, 1080); g.strokeStyle = INK; g.lineWidth = 6; paint(g); return new Uint8Array(c.toBuffer('image/png')); };
  const shape = (g: any, fill: string, path: () => void) => { g.beginPath(); path(); g.closePath(); g.fillStyle = fill; g.fill(); g.stroke(); };
  const heads = make((g) => HEADS.forEach((n, i) => { const x = 240 + (i % 4) * 480, y = 330 + (i >> 2) * 520; for (const s of [-60, 60]) shape(g, '#e8c9a8', () => g.ellipse(x + s, y - 170, 30, 100, 0, 0, 7)); shape(g, '#f4dcc0', () => g.ellipse(x, y, 140, 134, 0, 0, 7)); g.fillStyle = INK; for (const s of [-10, 80]) { g.beginPath(); g.ellipse(x + s, y - 20, 13, n === 'shut' ? 3 : 20, 0, 0, 7); g.fill(); } g.fillStyle = `hsl(${i * 45} 90% 45%)`; g.beginPath(); g.ellipse(x + 40, y + 60, 30, n.endsWith('talk') || n === 'surprised' ? 24 : 6, 0, 0, 7); g.fill(); }));
  const parts = make((g) => {
    shape(g, top, () => g.roundRect(200, 90, 460, 900, 90)); g.fillStyle = '#ffd166'; g.fillRect(400, 200, 40, 700);
    shape(g, top, () => g.roundRect(960, 90, 150, 760, 75)); shape(g, '#f4dcc0', () => g.ellipse(1035, 905, 70, 85, 0, 0, 7));
    shape(g, '#30466e', () => { g.moveTo(1450, 160); g.quadraticCurveTo(1535, 40, 1620, 160); g.lineTo(1620, 880); g.lineTo(1760, 930); g.lineTo(1760, 990); g.lineTo(1450, 990); });
  });
  return { heads, parts };
}
export async function cast(top?: string) {
  const h = await Headless.open(join(mkdtempSync(join(tmpdir(), 'drawn-')), 'f.2dfilm')), use = async (name: string, a: unknown) => JSON.parse((await allTools.find((t) => t.name === name)!.run(a as never, h as never)).text);
  const s = sheets(top), add = async (bytes: Uint8Array, name: string) => h.add(bytes, { name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } } as never);
  await use('add_character', { name: 'Juna', species: 'rabbit', build: 'child', stance: 'upright' }); await add(s.heads, 'heads'); await add(s.parts, 'parts'); return { h, use };
}

it('lays two sheets on a character, keeps them through a save, and gives the built-in look back', async () => {
  const { h, use } = await cast(), r = await use('dress_character', { character: 'Juna', heads: 'heads', parts: 'parts' }); expect(r.drawn).toBe('Juna');
  const d = h.store.project.characters[0].drawn!; expect(Object.keys(d.heads)).toEqual([...HEADS]); expect(new Set(Object.values(d.heads).map((q) => q!.assetId)).size).toBe(8);
  // The arm is as long as the bones, and the body is broader than the limbs.
  expect(d.arm.size[1] * d.arm.scale[1]).toBeGreaterThan(125); expect(d.arm.size[1] * d.arm.scale[1]).toBeLessThan(160); expect(d.body.size[0] * d.body.scale[0]).toBeGreaterThan(2 * d.arm.size[0] * d.arm.scale[0]);
  expect(sanitize(JSON.parse(JSON.stringify(h.store.project))).characters[0].drawn).toEqual(d);
  await use('place_character', { scene: 1, character: 'Juna', x: 640, y: 634 }); const look = async () => (await h.renderFrame(0, 5, 640)).data; const drawn = await look();
  expect(checkFilm(h.store.project).filter((i) => i.level === 'problem')).toEqual([]);
  await use('dress_character', { character: 'Juna' }); expect(h.store.project.characters[0].drawn).toBeUndefined(); expect(await look()).not.toBe(drawn);
}, 40_000);
it('picks the face by what is felt and said', () => {
  const heads = Object.fromEntries(HEADS.map((n) => [n, { assetId: n }])) as never, face = (expression: string, open = 0, shut = false) => headFor({ heads } as never, { expression: expression as never, open, shut }).assetId;
  expect([face('neutral'), face('neutral', 0.6), face('happy', 0.6), face('worried'), face('sad', 0.5), face('surprised', 0.5), face('sleepy'), face('happy', 0, true)]).toEqual(['calm', 'calm_talk', 'happy_talk', 'sad', 'sad_talk', 'surprised', 'shut', 'shut']); expect(headFor({ heads: { calm: { assetId: 'only' } } } as never, { expression: 'sad', open: 1, shut: false }).assetId).toBe('only');
});
it('bends an arm softly, with the hand where it has to be', () => {
  const c = createCanvas(300, 300), g = c.getContext('2d'), arm = createCanvas(40, 280), q = arm.getContext('2d'); q.fillStyle = '#ff0000'; q.fillRect(0, 0, 40, 250); q.fillStyle = '#0000ff'; q.fillRect(0, 250, 40, 30);
  // Shoulder at 100, 60, elbow 60 below, hand 60 to the right of it. The hand is the blue end.
  drawLimb(g as never, { drawn: {} as never, image: () => arm as never }, { assetId: 'a', size: [40, 280], at: [20, 20], scale: [0.5, 0.5] }, [100, 60], [100, 120], [160, 120]); const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data];
  expect(at(163, 120)[2]).toBeGreaterThan(200); expect(at(100, 75)[0]).toBeGreaterThan(200); expect(at(140, 120)[0]).toBeGreaterThan(200); expect(at(60, 60)[3]).toBe(0); expect(at(100, 160)[3]).toBe(0);
});
it('says what is wrong with a sheet that cannot be used', async () => { const { use } = await cast(); await expect(use('dress_character', { character: 'Juna', heads: 'parts', parts: 'parts' })).rejects.toThrow(/holds 3 drawings that stand apart, and it needs 8/); }, 40_000);
it('names an empty beginning, a seat in the air, and a rock that is not sat on', async () => {
  const { h, use } = await cast(), says = () => checkFilm(h.store.project).map((i) => i.text).join('\n'); await use('update_scene', { scene: 1, seconds: 8 });
  await use('place_character', { scene: 1, character: 'Juna', x: -400, y: 634, action: 'walk' }); await use('direct_character', { scene: 1, character: 'Juna', cues: [{ at: 0, action: 'walk', move_to_x: 700, move_seconds: 8 }] }); expect(says()).toMatch(/Nobody is in the picture until [2-4]\.\ds/);
  await use('delete_layer', { scene: 1, layer: 'Juna' }); await use('place_character', { scene: 1, character: 'Juna', x: 600, y: 634, action: 'sit' }); expect(says()).not.toMatch(/Nobody is/); expect(says()).toMatch(/"Juna" sits on nothing/);
  await use('delete_layer', { scene: 1, layer: 'Juna' }); await use('add_prop', { scene: 1, kind: 'rock', name: 'Rock', x: 620, y: 620, scale: 1.4 }); await use('place_character', { scene: 1, character: 'Juna', x: 600, y: 500, action: 'sit' }); expect(says()).not.toMatch(/sits on nothing|does not sit on/);
  await use('update_layer', { scene: 1, layer: 'Juna', y: 580 }); expect(says()).toMatch(/"Juna" does not sit on "Rock"/);
}, 40_000);
it('counts the steps of somebody who comes in later by the scene', async () => {
  const { h, use } = await cast(), says = () => checkFilm(h.store.project).map((i) => i.text).join('\n'); await use('update_scene', { scene: 1, seconds: 9 }); await use('place_character', { scene: 1, character: 'Juna', x: 1400, y: 634, start: 2 });
  await use('direct_character', { scene: 1, character: 'Juna', cues: [{ at: 2, action: 'walk', move_to_x: 800, move_seconds: 3 }, { at: 5, action: 'wave' }] }); expect(says()).not.toMatch(/walks on the spot/);
  await use('direct_character', { scene: 1, character: 'Juna', cues: [{ at: 2, action: 'walk', move_to_x: 800, move_seconds: 3 }, { at: 8, action: 'wave' }] }); expect(says()).toMatch(/walks on the spot from 5/);
}, 40_000);
it('notices a body that was drawn with its head', () => {
  const paint = (rows: [number, string][]) => { const c = createCanvas(80, 100), g = c.getContext('2d'); let y = 0; for (const [n, fill] of rows) { g.fillStyle = fill; g.fillRect(0, y, 80, n); y += n; } return g.getImageData(0, 0, 80, 100) as never; }, head = paint([[100, '#8a5a3b']]);
  expect(hasHead(paint([[30, '#8a5a3b'], [70, '#3f6b45']]), head)).toBe(true); expect(hasHead(paint([[100, '#3f6b45']]), head)).toBe(false); expect(hasHead(paint([[100, '#8a5a3b']]), head)).toBe(false);
});
