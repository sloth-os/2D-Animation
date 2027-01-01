import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/engine/cel/items.ts';
import { FORMS, KINDS } from '../src/engine/cel/powers.ts';
import { newProject } from '../src/engine/defaults.ts';
import { renderScene } from '../src/engine/render.ts';
import { cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { momentsAt, putSpace, spaceAt, type Space } from '../src/engine/space/index.ts';
import { paintings } from '../src/engine/space/painting.ts';
import { context, host } from './help.ts';

const W = 320, H = 180, make = (w: number, h: number) => { const canvas = createCanvas(w, h); return { canvas: canvas as never, ctx: canvas.getContext('2d') as never }; }, res = { createCanvas: make, image: () => null, video: () => null };
const two = (more: Record<string, unknown>): Space => Object.freeze(cleanSpace({ ...newSpace(W, H, { fighters: [newFighter({ id: 'a', name: 'A', at: [-1.5, 0], facing: 90 }), newFighter({ id: 'b', name: 'B', at: [1.5, 0], facing: -90 })] }), rush: false, place: { ground: 'plain', groundColor: '#808080', sky: 'plain', top: '#808080', bottom: '#808080', far: '#808080' }, shots: [{ id: 's', frame: 0, view: 'free', at: [0, 1.3, 6], look: [0, 1, 0], lens: 30 }], ...more }, W, H));
const picture = (s: Space, f: number) => { const c = createCanvas(W, H), x = c.getContext('2d'); x.translate(W / 2, H / 2); putSpace(x as never, spaceAt(s, f), make as never); return x.getImageData(0, 0, W, H).data; };
const other = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };

describe('fire, water, light and the rest', () => {
  it('every kind in every form is drawn, ends again, and is the same each time', () => {
    const plain = picture(two({}), 20);
    for (const kind of KINDS) for (const form of FORMS) { const s = two({ powers: [{ frame: 8, long: 24, kind, form, who: 'a', to: 'b', size: 1.4, much: 1.2 }] }), at = picture(s, 20); expect(other(at, plain), `${kind} ${form}`).toBeGreaterThan(8); expect(Buffer.from(picture(two({ powers: [{ frame: 8, long: 24, kind, form, who: 'a', to: 'b', size: 1.4, much: 1.2 }] }), 20)).equals(Buffer.from(at))).toBe(true); }
    const late = two({ powers: [{ frame: 8, long: 12, kind: 'fire', form: 'burst', who: 'a' }] }); expect(other(picture(late, 200), picture(two({}), 200))).toBe(0); expect(other(picture(late, 4), picture(two({}), 4))).toBe(0);
  }, 60000);
  it('a bolt flies to the other one, and its light falls on them', () => {
    const s = two({ powers: [{ frame: 10, long: 8, kind: 'fire', form: 'bolt', who: 'a', to: 'b', size: 1 }] }), red = (d: Uint8ClampedArray) => { let x = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 2] < 110) { x += (i / 4) % W; n++; } return n ? x / n : 0; }, early = red(picture(s, 12)), later = red(picture(s, 20)); expect(early).toBeGreaterThan(0); expect(later).toBeGreaterThan(early + 20);
  });
});
describe('things in hands', () => {
  it('every thing is seen in a hand, and arms come up to hold it', () => {
    const plain = picture(two({}), 4); for (const kind of ITEMS) expect(other(picture(two({ items: [{ kind, keys: [{ frame: 0, who: 'a', hand: 'both' }] }] }), 4), plain), kind).toBeGreaterThan(8);
  });
  it('what is thrown is in the air between two people, higher than both hands', () => {
    const s = two({ beats: [{ frame: 0, who: 'a', do: 'stand', long: 90 }, { frame: 0, who: 'b', do: 'stand', long: 90 }], items: [{ kind: 'ball', color: '#00ff00', keys: [{ frame: 0, who: 'a', hand: 'right' }, { frame: 40, who: 'b', hand: 'left', over: 24, arc: 1, spins: 0 }] }] }), green = (f: number) => { const d = picture(s, f); let x = 0, y = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 180 && d[i] < 90) { x += (i / 4) % W; y += Math.floor(i / 4 / W); n++; } return [x / n, y / n]; }, a = green(4), m = green(28), b = green(46); expect(m[0]).toBeGreaterThan(a[0]); expect(b[0]).toBeGreaterThan(m[0]); expect(m[1]).toBeLessThan(Math.min(a[1], b[1]) - 10);
  });
});
describe('roofs and painted pieces', () => {
  it('a run goes on over a gap to a higher roof, and feet are on the roof', () => {
    const s = two({ levels: [{ from: -9, to: 0, y: 1 }, { from: 3, to: 12, y: 1.8 }], beats: [{ frame: 0, who: 'a', do: 'run', goal: [-0.2, 0], long: 10 }, { frame: 10, who: 'a', do: 'bound', goal: [3.5, 0], long: 14 }, { frame: 24, who: 'a', do: 'run', goal: [8, 0], long: 20 }] }), at = (f: number) => momentsAt(s, f).get('a')!.body, low = (f: number) => Math.min(...at(f).legs.map((l) => l.ankle[1])); expect(low(2)).toBeGreaterThan(0.98); expect(low(17)).toBeGreaterThan(1.3); for (const f of [28, 34, 40]) expect(low(f)).toBeGreaterThan(1.78); const xs = Array.from({ length: 20 }, (_, i) => at(2 + i * 2).hips[0]); for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(0.12);
    const turns = two({ beats: [{ frame: 0, who: 'a', do: 'somersault', goal: [3, 0] }] }); expect(Math.min(...Array.from({ length: 30 }, (_, i) => { const b = momentsAt(turns, i).get('a')!.body; return b.head[1] - b.hips[1]; }))).toBeLessThan(-0.2);
  });
  it('a painted piece stands at its distance, goes on to the sides, and hides who is behind it', () => {
    const px = (w: number, h: number, c: (x: number, y: number) => [number, number, number, number]) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(c(x, y), (y * w + x) * 4); return { width: w, height: h, data }; };
    paintings.set('back', px(160, 90, (_, y) => (y < 45 ? [150, 190, 230, 255] : [120, 110, 100, 255]))); paintings.set('fence', px(64, 32, (x, y) => (y < 8 ? [0, 0, 0, 0] : x < 32 ? [220, 30, 30, 255] : [30, 30, 220, 255])));
    const painting = (pieces: unknown[]) => ({ assetId: 'back', horizon: 0.5, centre: 0.5, high: 1.3, lens: 30, stands: 6, back: 60, cut: [], sit: 0, pieces }), red = (d: Uint8ClampedArray, y: number) => { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] > 150 && d[i + 2] < 90) n++; } return n; };
    const behind = picture(two({ painting: painting([{ id: 'f', name: 'Fence', assetId: 'fence', behind: 3, tall: 1.2, goes: 'again' }]) }), 4), before = picture(two({ painting: painting([{ id: 'f', name: 'Fence', assetId: 'fence', behind: -1.5, tall: 1.2, goes: 'again' }]) }), 4), row = 118; expect(red(behind, 98)).toBeGreaterThan(W * 0.3); expect(red(before, row)).toBeGreaterThan(W * 0.3);
    // Behind everybody, legs are seen before it. Before everybody, it hides them: then every dot of that row is red or blue.
    const all = (d: Uint8ClampedArray, y: number) => { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if ((d[i] > 130 && d[i + 2] < 110) || (d[i + 2] > 130 && d[i] < 110)) n++; } return n; }; expect(all(before, row)).toBeGreaterThan(W * 0.97);
    const wood = picture(two({ painting: painting([{ id: 'w', name: 'Wood', assetId: 'fence', behind: 0, tall: 2, goes: 'once', turns: true, many: { count: 40, wide: 12, from: 2, to: 14, seed: 3, clear: 2 } }]) }), 4); expect(all(wood, 95)).toBeGreaterThan(W * 0.3); paintings.drop('back'); paintings.drop('fence');
  });
});
it('the crew can command powers and put things into hands', async () => {
  const { ok, store } = host(newProject()); await ok('update_scene', { scene: 1, seconds: 4 }); await ok('stage_fight', { scene: 1, fighters: [{ name: 'Ada', drawn: { like: 'courier' } }, { name: 'Bo', drawn: { like: 'runner' } }], beats: [{ at: 1, who: 'Ada', does: 'throw', to: 'Bo' }] });
  await ok('command_powers', { scene: 1, add: [{ at: 1, kind: 'paper', form: 'stream', who: 'Ada', to: 'Bo', seconds: 1 }, { at: 0, kind: 'petals', form: 'drift', seconds: 4 }] }); await ok('give_things', { scene: 1, things: [{ name: 'The parcel', kind: 'parcel', where: [{ at: 0, who: 'Bo', hand: 'both' }, { at: 2, who: 'Ada', hand: 'both', flies: 0.6, high: 1 }] }] });
  const c = () => store.project.scenes[0].layers.find((l) => l.content.type === 'space')!.content as Space; expect(c().powers!.map((q) => q.kind).sort()).toEqual(['paper', 'petals']); expect(c().items![0].keys[1]).toMatchObject({ frame: 48, over: 14.4, arc: 1, hand: 'both' });
  const id = c().powers!.find((q) => q.kind === 'paper')!.id; await ok('command_powers', { scene: 1, change: [{ id, size: 2 }], remove: [c().powers!.find((q) => q.kind === 'petals')!.id] }); expect(c().powers).toHaveLength(1); expect(c().powers![0].size).toBe(2); expect(c().powers![0].frame).toBe(24); await ok('give_things', { scene: 1, things: [{ name: 'the parcel', color: '#336699' }] }); expect(c().items).toHaveLength(1); expect(c().items![0].color).toBe('#336699');
  const x = context(); renderScene(x, store.project, 0, 30, res, { scale: 320 / store.project.width }); expect(store.project.audio.some((q) => q.name === 'Paper birds')).toBe(true);
}, 30000);
