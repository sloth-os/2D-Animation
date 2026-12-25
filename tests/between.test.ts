import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { bendAt, drawBend, matchPair, verdict, type Bend, type Box } from '../src/engine/between/bend.ts';
import type { Pixels } from '../src/engine/cutout.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import type { Content, Pose } from '../src/engine/types.ts';
import { swapAsset } from '../src/state/swap.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const W = 240, H = 300, BOX: Box = [-W / 2, -H / 2, W, H];
/** A drawn fellow with a patterned shirt, whose arm hangs or reaches out. */
function fellow(x: SKRSContext2D, arm: number, lean = 0) {
  x.save(); x.translate(lean, 0); const line = (a: number[], b: number[], wide: number, colour: string) => { x.lineCap = 'round'; for (const [w, c] of [[wide + 5, '#20202a'], [wide, colour]] as const) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } };
  line([105, 200], [100, 270], 24, '#35507a'); line([135, 200], [142, 270], 24, '#35507a'); line([120, 130], [120, 185], 58, '#c8483c'); for (const y of [120, 145, 170]) { x.fillStyle = '#f2d27a'; x.fillRect(98, y, 44, 7); }
  line([142, 120], [142 + 72 * Math.sin(arm), 120 + 72 * Math.cos(arm)], 17, '#e0b030'); x.fillStyle = '#f0c8a0'; x.strokeStyle = '#20202a'; x.lineWidth = 4; x.beginPath(); x.arc(120, 62, 34, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#20202a'; for (const e of [108, 132]) { x.beginPath(); x.arc(e, 60, 4, 0, 7); x.fill(); } x.restore();
}
const paint = (fn: (x: SKRSContext2D) => void, w = W, h = H) => { const c = createCanvas(w, h), x = c.getContext('2d'); fn(x); const I = x.getImageData(0, 0, w, h); return { canvas: c, png: new Uint8Array(c.toBuffer('image/png')), pixels: { data: I.data, width: w, height: h } as unknown as Pixels }; };
const down = paint((x) => fellow(x, 0.25)), out = paint((x) => fellow(x, 0.95, 8)), other = paint((x) => { x.fillStyle = '#207050'; x.fillRect(20, 120, 200, 60); }), tip = (arm: number, lean = 0): [number, number] => [142 + lean + 72 * Math.sin(arm) - W / 2, 120 + 72 * Math.cos(arm) - H / 2], PINS = [{ from: tip(0.25), to: tip(0.95, 8) }], found = matchPair({ a: down.pixels, b: out.pixels, boxes: [BOX, BOX], pins: PINS });
const pose = (frame: number, assetId: string, more: Partial<Pose> = {}): Pose => ({ frame, assetId, width: W, height: H, x: 0, y: 0, ...more }), BEND: Bend = { over: 10, ease: 'linear', hold: 1, pins: PINS, from: 'a', boxes: [BOX, BOX], ...found };
const film = (bend = BEND, more: Partial<Pose> = {}): Extract<Content, { type: 'image' }> => ({ type: 'image', assetId: 'a', width: W, height: H, poses: [pose(0, 'a'), pose(20, 'b', { bend, ...more })] });
const sheet = (w: number, h: number) => { const c = createCanvas(w, h); return { canvas: c as never, ctx: c.getContext('2d') as never }; };
const show = (c: ReturnType<typeof film>, frame: number) => { const o = createCanvas(W, H), x = o.getContext('2d'); x.translate(W / 2, H / 2); const now = bendAt(c, frame)!; expect(drawBend(x as never, now, (id) => (id === 'a' ? down : out).canvas as never, (_, w, h) => { expect([w, h]).toEqual([W, H]); return _ === (down.canvas as unknown) ? down.pixels : out.pixels; }, sheet)).toBe(true); return x.getImageData(0, 0, W, H).data; };
const unlike = (a: ArrayLike<number>, b: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] * a[i + 3] - b[i] * b[i + 3]) + Math.abs(a[i + 1] * a[i + 3] - b[i + 1] * b[i + 3]) > 60 * 255) n++; return n / (a.length / 4); };
/** How far down the yellow arm reaches, and how far out. */
const hand = (d: ArrayLike<number>) => { let x = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - 224) < 14 && Math.abs(d[i + 1] - 176) < 14 && Math.abs(d[i + 2] - 48) < 20) x = Math.max(x, (i / 4) % W); return x; };

it('bends one drawing into the next, so that a hand travels instead of jumping', () => {
  expect(verdict(found)).not.toBe('jumps'); const at = [11, 13, 15, 17, 19].map((f) => hand(show(film(), f))); expect(at[0]).toBeGreaterThan(hand(down.pixels.data) - 1); expect(at.at(-1)).toBeLessThan(hand(out.pixels.data) + 2);
  for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]); expect(at.at(-1)! - at[0]).toBeGreaterThan(18);
  // Beside the change of drawings no step is larger than the others by much.
  const steps = at.slice(1).map((v, i) => v - at[i]); expect(Math.max(...steps)).toBeLessThan(20);
});
it('starts and ends as the two drawings are, and stands still outside the change', () => {
  const c = film(); expect(bendAt(c, 9)).toBeNull(); expect(bendAt(c, 20)).toBeNull(); expect(bendAt(c, 10)!.k).toBeCloseTo(1 / 11); expect(bendAt(c, 19)!.k).toBeCloseTo(10 / 11);
  const near = (k: number, d: Pixels) => { const o = createCanvas(W, H), x = o.getContext('2d'); x.translate(W / 2, H / 2); drawBend(x as never, { ...bendAt(c, 12)!, k }, (id) => (id === 'a' ? down : out).canvas as never, (i) => (i === (down.canvas as unknown) ? down.pixels : out.pixels), sheet); return unlike(x.getImageData(0, 0, W, H).data, d.data); };
  expect(near(0, down.pixels)).toBeLessThan(0.012); expect(near(1, out.pixels)).toBeLessThan(0.012);
});
it('keeps each step for its frames, and never takes longer than there is time', () => {
  const c = film({ ...BEND, hold: 2 }); expect(bendAt(c, 10)!.k).toBe(bendAt(c, 11)!.k); expect(bendAt(c, 12)!.k).toBeGreaterThan(bendAt(c, 11)!.k); expect(bendAt(film({ ...BEND, over: 500 }), 0)!.k).toBeGreaterThan(0);
  // The drawing before was changed for another one: the two just change.
  expect(bendAt(film({ ...BEND, from: 'c' }), 15)).toBeNull();
});
it('says where two drawings do not fit', () => {
  const m = matchPair({ a: down.pixels, b: other.pixels, boxes: [BOX, BOX], pins: [] }); expect(verdict(m)).toBe('jumps'); expect(m.jump).toBeGreaterThan(found.jump * 2); expect(m.worst).toBeGreaterThan(0.6);
});
it('goes where it is shown by hand', () => {
  const far = paint((x) => fellow(x, 1.6)), pair = { a: down.pixels, b: far.pixels, boxes: [BOX, BOX] as [Box, Box] }, hold = matchPair({ ...pair, pins: [{ from: tip(0.25), to: tip(1.6) }] }), free = matchPair({ ...pair, pins: [] });
  expect(hold.jump).toBeLessThan(free.jump * 0.8); expect(hold.worst).toBeLessThan(free.worst);
  // The arm lies on the shirt in the first drawing, and would pull it along. So that one is left early.
  expect(hold.swap).toBeLessThan(0.5);
});
it('is kept in the film as it is, and a broken net is left out', () => {
  const p = { format: '2d-animation', version: 1, name: 'x', scenes: [{ name: 's', duration: 48, layers: [{ name: 'l', content: film() }] }], assets: [] }, read = (v: unknown) => { const c = sanitize(JSON.parse(JSON.stringify(v))).scenes[0].layers[0].content; return c.type === 'image' ? c.poses![1].bend : null; };
  const b = read(p)!; expect(b.there.to).toEqual(BEND.there.to); expect(b.back.runs).toEqual(BEND.back.runs); expect(b.pins).toHaveLength(1); expect(unlike(show(film(b), 13), show(film(), 13))).toBeLessThan(0.002);
  expect(read({ ...p, scenes: [{ ...p.scenes[0], layers: [{ name: 'l', content: film({ ...BEND, there: { ...BEND.there, to: BEND.there.to.slice(4) } }) }] }] })).toBeUndefined();
  expect(JSON.stringify(BEND).length).toBeLessThan(16000);
});
it('stays right when a drawing is moved, sized or replaced by a sharper one', () => {
  const c = film(BEND, { x: 30 }), a = hand(show(film(), 19)), b = hand(show(c, 19)); expect(b - a).toBeGreaterThan(22); expect(b - a).toBeLessThan(32);
  const asset = (id: string) => ({ id, name: id, kind: 'image', width: W, height: H }) as never, d = { assets: [asset('a')], audio: [], fps: 24, scenes: [{ layers: [{ content: film() }] }] }; swapAsset(d as never, asset('a'), asset('a2')); const q = d.scenes[0].layers[0].content; expect([q.assetId, q.poses![0].assetId, q.poses![1].bend!.from]).toEqual(['a2', 'a2', 'a2']);
});
it('cuts a sheet, places the poses and bends them, by tools alone', async () => {
  const h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'between-')), 'a.2dfilm')), t = async (name: string, args: object) => { const r = await runTool(allTools, name, args, h); if (r.isError) throw new Error(r.text); return JSON.parse(r.text); };
  try {
    const four = paint((x) => { x.fillStyle = '#20d040'; x.fillRect(0, 0, W * 2, H * 2); [[0.25, 0], [0.5, 4], [0.95, 8], [0.5, 4]].forEach(([arm, lean], i) => { x.save(); x.translate((i % 2) * W, Math.floor(i / 2) * H); fellow(x, arm, lean); x.restore(); }); }, W * 2, H * 2);
    const m = await h.add(four.png, { name: 'Sheet', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } }), scene = h.store.project.scenes[0].id, fps = h.store.project.fps;
    const { drawings } = await t('cut_sheet', { asset: m.id, name: 'Fellow' }); expect(drawings).toHaveLength(4); expect(new Set(drawings.map((d: { size: number[] }) => d.size.join())).size).toBe(1);
    await t('add_media', { scene, asset: drawings[0].asset, name: 'Fellow', x: 400, y: 400, width: W }); const poses = drawings.map((d: { asset: string }, i: number) => ({ at: i * 0.5, asset: d.asset })); await t('set_poses', { scene, layer: 'Fellow', poses });
    const { bent } = await t('bend_poses', { scene, layer: 'Fellow' }); expect(bent.map((b: { at: number }) => b.at)).toEqual([0.5, 1, 1.5]); expect(bent.every((b: { result: string }) => b.result !== 'jumps')).toBe(true);
    const layer = () => { const c = h.store.project.scenes[0].layers.find((l) => l.name === 'Fellow')!.content; return c.type === 'image' ? c.poses! : []; }; expect(layer().map((q) => !!q.bend)).toEqual([false, true, true, true]);
    // New times keep the matching, and a pin or a stop changes one drawing only.
    await t('set_poses', { scene, layer: 'Fellow', poses: poses.map((q: { at: number }) => ({ ...q, at: q.at * 2 })) }); expect(layer().map((q) => [q.frame, !!q.bend])).toEqual([[0, false], [fps, true], [2 * fps, true], [3 * fps, true]]);
    await t('bend_poses', { scene, layer: 'Fellow', changes: [{ at: 1, seconds: 0.25, ease: 'back', pins: [{ from: [158, 188], to: [176, 180] }] }, { at: 3, off: true }] }); expect(layer()[1].bend).toMatchObject({ over: Math.round(fps / 4), ease: 'back' }); expect(layer()[1].bend!.pins).toHaveLength(1); expect(layer()[3].bend).toBeUndefined();
    await expect(t('bend_poses', { scene, layer: 'Fellow', changes: [{ at: 1.5 }] })).rejects.toThrow('They do at 1, 2, 3');
  } finally { h.close(); }
}, 60_000);
