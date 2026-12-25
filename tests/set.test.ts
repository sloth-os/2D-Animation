import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import { beforeAll, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { newAsset } from '../src/engine/defaults.ts';
import { checkFilm } from '../src/engine/check.ts';
import { layerCorners } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { laid, turnFrom, viewFor, wearAt, wearFrom, yawAt, type CastSet, type TurnKey, type WearKey } from '../src/engine/rig/set.ts';
import { isUsed, swapAsset } from '../src/state/swap.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

it('turns by the shortest way, and a half turn goes past the front', () => {
  const c: { turns?: TurnKey[] } = { turns: [{ frame: 0, over: 0, yaw: 170 }] }; turnFrom(c, 10, -170, 10); expect(yawAt(c.turns!, 5)).toBe(170); expect(Math.abs(yawAt(c.turns!, 15))).toBe(180); expect(yawAt(c.turns!, 40)).toBe(-170);
  const half: TurnKey[] = [{ frame: 0, over: 0, yaw: 90 }, { frame: 0, over: 10, yaw: -90 }]; expect(Math.abs(yawAt(half, 5))).toBeLessThan(1);
  // A second turn at the same moment takes the place of the first, and nothing before the first is known.
  turnFrom(c, 10, 30, 0); expect(c.turns).toHaveLength(2); expect(yawAt(c.turns!, 10)).toBe(30); expect(yawAt([], 3)).toBe(0);
});
it('keeps what it wears until something else is said', () => {
  const c: { wears?: WearKey[] } = {}; wearFrom(c, 5, { head: 'joyful' }); wearFrom(c, 20, { left: 'fist', turn: 40 }, 10); wearFrom(c, 12, { pose: 'sit' });
  expect(wearAt(c.wears!, 0).head).toBeNull(); expect(wearAt(c.wears!, 25)).toMatchObject({ head: 'joyful', left: 'fist', turn: 20 }); expect(wearAt(c.wears!, 14)).toMatchObject({ head: 'joyful', pose: 'sit', left: null });
});
it('takes the nearest view, in the mirror when that is nearer', () => {
  const view = (id: string, yaw: number, pose?: string) => ({ assetId: id, yaw, pose }), set = { views: [view('front', 0), view('side', -90), view('back', 180), view('sit', -45, 'sit')] } as unknown as CastSet, at = (yaw: number, pose?: string) => { const { one, flip } = viewFor(set, yaw, pose); return `${one.assetId}${flip ? ' mirrored' : ''}`; };
  expect([0, 30, -80, 80, 170, -170].map((y) => at(y))).toEqual(['front', 'front', 'side', 'side mirrored', 'back', 'back']); expect(at(50, 'sit')).toBe('sit mirrored'); expect(at(-90, 'dance')).toBe('side');
});
it('lays a piece on a joint with its up side the way it should be', () => {
  const put = (m: readonly number[], x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map((v) => Math.round(v * 1e6) / 1e6 + 0); expect(put(laid([10, 20], [100, 50], 2, false), 10, 20)).toEqual([100, 50]); expect(put(laid([10, 20], [100, 50], 2, false), 10, 10)).toEqual([100, 30]);
  expect(put(laid([10, 20], [100, 50], 2, true), 15, 20)).toEqual([90, 50]); expect(put(laid([10, 20], [100, 50], 2, false, [1, 0]), 10, 10)).toEqual([120, 50]);
});

/** A drawn bear, seen from the front, from its right side or from behind, with a shirt that tells which. */
const LINE = '#2a1810', FUR = '#a8683a';
function pens(x: SKRSContext2D) {
  const ball = (cx: number, cy: number, rx: number, ry: number, fill: string, line = 4) => { x.fillStyle = fill; x.strokeStyle = LINE; x.lineWidth = line; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); if (line) x.stroke(); };
  return { ball, limb: (a: number[], b: number[], wide: number, fill = FUR) => { x.lineCap = 'round'; for (const [w, c] of [[wide + 7, LINE], [wide, fill]] as const) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } } };
}
function head(x: SKRSContext2D, cx: number, cy: number, open = false) {
  const { ball } = pens(x); ball(cx - 82, cy - 82, 28, 28, FUR); ball(cx + 82, cy - 82, 28, 28, FUR); ball(cx, cy, 110, 102, FUR); for (const e of [-40, 40]) { ball(cx + e, cy - 20, 22, 24, '#fbf8f2', 3); ball(cx + e + 4, cy - 18, 11, 11, '#2b1a12', 0); } ball(cx, cy + 30, 15, 11, '#15100e', 0);
  if (open) ball(cx, cy + 66, 34, 20, '#e01060'); else { x.strokeStyle = LINE; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy + 34, 30, 0.5, 2.64); x.stroke(); }
}
function bear(x: SKRSContext2D, dx: number, shirt: string, seen: 'front' | 'back') { x.save(); x.translate(dx, 0); const { ball, limb } = pens(x); limb([200, 260], [200, 310], 50); limb([172, 460], [160, 600], 44); limb([228, 460], [240, 600], 44); ball(200, 390, 74, 100, shirt); limb([140, 330], [84, 450], 30); limb([260, 330], [316, 450], 30); if (seen === 'front') head(x, 200, 170); else { ball(118, 88, 28, 28, FUR); ball(282, 88, 28, 28, FUR); ball(200, 170, 110, 102, FUR); } x.restore(); }
const paper = (w: number, h: number, fn: (x: SKRSContext2D) => void) => { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, w, h); fn(x); return new Uint8Array(c.toBuffer('image/png')); };
const joints = (dx: number) => Object.fromEntries(Object.entries({ head: [200, 68], neck: [200, 285], hips: [200, 465], left_shoulder: [260, 330], left_elbow: [288, 390], left_hand: [316, 450], right_shoulder: [140, 330], right_elbow: [112, 390], right_hand: [84, 450], left_hip: [228, 470], left_knee: [234, 535], left_foot: [240, 600], right_hip: [172, 470], right_knee: [166, 535], right_foot: [160, 600] }).map(([j, [x, y]]) => [j, [x - 62 + dx, y - 52]]));

let h: Headless; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
beforeAll(async () => {
  h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'set-')), 'a.2dfilm')); await t('update_film', { width: 800, height: 720, fps: 24 }); const add = (name: string, bytes: Uint8Array) => h.add(bytes, { name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } });
  await add('Views', paper(860, 660, (x) => { bear(x, 0, '#2060d0', 'front'); bear(x, 430, '#d03020', 'back'); })); await add('Heads', paper(640, 300, (x) => { head(x, 160, 150); head(x, 480, 150, true); }));
  await add('Hands', paper(400, 220, (x) => { const { ball } = pens(x); x.lineWidth = 4; for (const [at, fill] of [[100, '#20b040'], [300, '#e0c020']] as const) { ball(at, 90, 40, 50, fill); x.fillStyle = fill; x.strokeStyle = LINE; x.fillRect(at - 18, 120, 36, 60); x.strokeRect(at - 18, 120, 36, 60); ball(at, 90, 37, 47, fill, 0); } }));
  const made = await t('make_set', { name: 'Bear', views: [{ asset: 'Views', figure: 1, seen: 'front', joints: joints(0) }, { asset: 'Views', figure: 2, seen: 'back', joints: joints(0) }], heads: [{ asset: 'Heads', seen: 'front', names: ['plain', 'joyful'] }], hands: [{ asset: 'Hands', names: ['open', 'fist'] }] });
  expect(made).toMatchObject({ views: ['front', 'back'], heads: ['plain', 'joyful'], hands: ['open', 'fist'] });
}, 60_000);

/** How many dots of a frame have about this colour. */
const count = async (frame: number, [r, g, b]: number[]) => { const { data } = await h.renderFrame(0, frame, 400), im = await loadImage(Buffer.from(data, 'base64')), c = createCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 90) n++; return n; };
const BLUE = [32, 96, 208], RED = [208, 48, 32], GREEN = [32, 176, 64], YELLOW = [224, 192, 32], PINK = [224, 16, 96];

it('plays a set: it turns its back, and its head and hands change with what it does', async () => {
  await t('place_set', { scene: 1, set: 'Bear', name: 'Bear', facing: 'front', x: 400, y: 690, height: 600 });
  await t('direct_puppet', { scene: 1, layer: 'Bear', cues: [{ at: 0, act: 'breathe' }, { at: 1, turn_to: 'away', turn_seconds: 0.2 }, { at: 2, turn_to: 'front', turn_seconds: 0.2, act: 'wave' }, { at: 3, act: 'breathe', head: 'joyful', left_hand: 'fist' }] });
  const at = async (s: number) => ({ front: await count(s * 24, BLUE), back: await count(s * 24, RED), open: await count(s * 24, GREEN), fist: await count(s * 24, YELLOW), laugh: await count(s * 24, PINK) });
  const a = await at(0.5), b = await at(1.6), c = await at(2.7), d = await at(3.6); expect(a.front).toBeGreaterThan(1500); expect(a.back + a.open + a.fist + a.laugh).toBeLessThan(60);
  expect(b.back).toBeGreaterThan(1500); expect(b.front).toBeLessThan(60); expect(c.front).toBeGreaterThan(1500); expect(c.open).toBeGreaterThan(80); expect(d.open).toBeLessThan(30); expect(d.fist).toBeGreaterThan(80); expect(d.laugh).toBeGreaterThan(80);
  // The frame round it holds the whole figure, from the ears to the feet.
  const corners = layerCorners(h.store.project, h.store.project.scenes[0], h.store.project.scenes[0].layers.find((l) => l.name === 'Bear')!, 12)!; expect(corners[0][1]).toBeLessThan(110); expect(Math.abs(corners[2][1] - 690)).toBeLessThan(12);
  const layer = (await t('get_scene', { scene: 1 })).layers.find((l: { name: string }) => l.name === 'Bear'); expect(JSON.stringify(layer)).toContain('"set":"Bear"'); expect(JSON.stringify(layer)).toContain('"left_hand":"fist"');
}, 60_000);
it('sizes backs that are drawn smaller, on a sheet without a face, by the other bodies', async () => {
  const add = (name: string, bytes: Uint8Array) => h.add(bytes, { name, kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } }), body = (x: SKRSContext2D, dx: number, k: number, back: boolean) => { x.save(); x.translate(dx, 0); x.scale(k, k); const { ball, limb } = pens(x); limb([200, 260], [200, 310], 50); ball(200, 390, 74, 100, back ? '#d03020' : '#2060d0'); if (back) { ball(118, 88, 28, 28, FUR); ball(282, 88, 28, 28, FUR); ball(200, 170, 110, 102, FUR); } else head(x, 200, 170); x.restore(); };
  await add('Fronts', paper(420, 560, (x) => body(x, 0, 1, false))); await add('Backs', paper(260, 340, (x) => body(x, 10, 0.6, true)));
  await add('Limbs', paper(460, 300, (x) => { const { limb } = pens(x); limb([70, 60], [70, 190], 30); limb([70, 200], [70, 220], 30, '#403020'); limb([320, 60], [320, 230], 44); }));
  await t('make_set', { name: 'Cub', views: [{ asset: 'Views', figure: 1, seen: 'front', joints: joints(0) }, { asset: 'Fronts', figure: 1, seen: 'front', without: 'limbs' }, { asset: 'Backs', figure: 1, seen: 'back', without: 'limbs' }], limbs: [{ asset: 'Limbs', limb: 'arm', seen: ['front'] }, { asset: 'Limbs', limb: 'leg', first: 2, seen: ['front'] }], heads: [{ asset: 'Heads', seen: 'front', names: ['plain', 'joyful'] }], hands: [{ asset: 'Hands', names: ['open', 'fist'], size: 2 }] });
  const cub = h.store.project.sets!.find((s) => s.name === 'Cub')!, bear = h.store.project.sets!.find((s) => s.name === 'Bear')!, [front, back] = cub.views.map((v) => v.rig.size[1] * v.scale); expect(cub.views.map((v) => v.yaw)).toEqual([0, 180]); expect(back / front).toBeCloseTo(1, 1); expect(cub.views[1].scale / cub.views[0].scale).toBeGreaterThan(1.5);
  expect(Object.keys(cub.views[1].limbs!)).toHaveLength(4); expect(cub.pieces.find((q) => q.for === 'hand')!.scale).toBeGreaterThan(bear.pieces.find((q) => q.for === 'hand')!.scale); h.store.undo();
}, 60_000);
it('says what is wrong, instead of drawing something else', async () => {
  const say = async (name: string, args: Record<string, unknown>) => { const r = await run(name, args); expect(r.isError, r.text).toBe(true); return r.text; }, cue = (q: object) => say('direct_puppet', { scene: 1, layer: 'Bear', cues: [{ at: 0, ...q }] });
  expect(await cue({ head: 'sad' })).toContain('plain, joyful'); expect(await cue({ left_hand: 'claw' })).toContain('open, fist'); expect(await cue({ pose: 'sit' })).toContain('sit'); expect(await cue({ turn_to: 'up' })).toContain('half_left');
  expect(await say('place_set', { scene: 1, set: 'Fox' })).toContain('"Bear"'); expect(await say('make_set', { name: 'bear', views: [{ asset: 'Views', figure: 1, seen: 'front' }] })).toContain('already');
});
it('is kept with the film, and its drawings count as used', () => {
  const p = h.store.project, again = sanitize(JSON.parse(JSON.stringify(p))); expect(again.sets).toEqual(p.sets); const c = again.scenes[0].layers.find((l) => l.name === 'Bear')!.content; expect(c).toMatchObject({ type: 'puppet', set: p.sets![0].id }); if (c.type === 'puppet') expect(c.turns).toHaveLength(3);
  const piece = p.sets![0].pieces[0].assetId, copy = structuredClone(p) as typeof p; expect(isUsed(p, piece)).toBe(true); swapAsset(copy as never, p.assets.find((a) => a.id === piece)!, newAsset({ name: 'New', kind: 'image', mime: 'image/png', size: 9, provenance: { origin: 'imported' } })); expect(isUsed(copy, piece)).toBe(false);
  // Rubbish in a file does not come in, and a set that is gone is told.
  const bad = structuredClone(p) as any; bad.sets[0].pieces[0].scale = 'x'; bad.sets.push({ id: 'q' }, 7); expect(() => sanitize(bad)).not.toThrow(); expect(sanitize(bad).sets!.length).toBe(1); const gone = structuredClone(p) as any; gone.sets = []; expect(checkFilm(gone).some((f) => /set/i.test(f.text))).toBe(true);
});
