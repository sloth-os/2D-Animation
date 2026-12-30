import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bringFigure, readFigure } from '../src/engine/space/bring.ts';
import { cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { judged } from '../src/engine/space/direct.ts';
import { figures, openFigure, packFigure, type Dots, type Figure } from '../src/engine/space/figure.ts';
import { cameraAt, momentsAt, newShot, putSpace, readied, spaceAt, spaceStrokes, type Space } from '../src/engine/space/index.ts';
import { blocks } from '../src/engine/space/scenery.ts';
import { shown, type V3 } from '../src/engine/space/vec.ts';
import { Headless } from '../server/headless.ts';
import { allTools, runTool } from '../src/tools/registry.ts';
import { yard } from '../scripts/models.ts';

const look = async (b: Uint8Array): Promise<Dots> => { const i = await loadImage(Buffer.from(b)), c = createCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height) as unknown as Dots; };
const W = 640, H = 360, scene = (o: Partial<Space> = {}): Space => Object.freeze(cleanSpace(newSpace(W, H, { fighters: [newFighter({ id: 'a', at: [-0.8, 0], facing: 90 }), newFighter({ id: 'b', cast: 'rival', at: [0.8, 0], facing: -90 })], beats: [], shots: [newShot({ id: 's' })], set: { model: 'yard', at: [0, 0, 0], turn: 0, scale: 1 }, shake: 0, impact: false, rush: false, trails: 0, ...o }), W, H));
/** The picture as dots, with 0, 0 in its middle. */
const picture = (s: Space, f: number) => { const c = createCanvas(W, H), x = c.getContext('2d'); x.translate(W / 2, H / 2); putSpace(x as never, spaceAt(s, f)); const d = x.getImageData(0, 0, W, H).data; return (at: ArrayLike<number>): string => { const o = (Math.round(at[1] + H / 2) * W + Math.round(at[0] + W / 2)) * 4, [r, g, b] = [d[o], d[o + 1], d[o + 2]]; return r > g + 25 && r > b + 25 ? 'red' : g > r + 25 && g > b + 25 ? 'green' : b > r + 15 && b > g + 25 ? 'blue' : 'other'; }; };

describe('a place that a studio built', () => {
  let f: Figure; beforeAll(async () => { f = await readFigure(yard(), 'Yard', look); figures.set('yard', f); }); afterAll(() => figures.drop('yard'));
  it('stands on its floor, with the widest free place in the middle', () => {
    expect(f.room!.size[0]).toBeCloseTo(14, 2); const top = Math.max(...f.tri.filter((_, i) => i < 36).map((v) => f.at[v * 3 + 1] * f.height)); expect(top).toBeCloseTo(0, 2);
    const near = f.room!.walls.map((w) => Math.hypot(Math.max(0, Math.abs(w.at[0]) - w.size[0] / 2), Math.max(0, Math.abs(w.at[2]) - w.size[2] / 2))); expect(Math.min(...near)).toBeGreaterThan(3.5); expect(f.room!.walls.length).toBe(2); expect(f.terms.join()).toContain('Nobody 2026');
  });
  it('is told apart from a character, and comes back the same from its small form', async () => { const made = await bringFigure(yard(), 'Yard', look); expect(made.place).toBe(true); const g = openFigure(packFigure(f)); expect(g.room).toEqual(f.room); expect(Math.max(...Array.from(f.at, (v, i) => Math.abs(v - g.at[i])))).toBeLessThan(1e-4); });
  it('is made as large as a place when it was built as a toy', async () => { const g = await readFigure(yard(0.05), 'Toy', look); expect(Math.max(...g.room!.size)).toBeCloseTo(24, 1); });
  it('is drawn with its own colours, and nothing of it is left out', () => { const s = scene({ show: 'place', shots: [newShot({ id: 's', view: 'free', at: [0, 3, 9], look: [0, 1, 0] })] }), e = cameraAt(s, 0), at = picture(s, 0), wall = f.room!.walls.find((w) => w.size[0] > 5)!; expect(at(shown(e, [0, 0, 0]))).toBe('red'); expect(at(shown(e, [wall.at[0], 1.8, wall.at[2] + 0.3]))).toBe('blue'); });
  it('hides who stands behind a pillar, and not who stands before it', () => {
    const p = f.room!.walls.find((w) => w.size[0] < 2)!, x = p.at[0], z = p.at[2], view = (side: number) => scene({ fighters: [newFighter({ id: 'a', at: [x, z - side], facing: 0 })], shots: [newShot({ id: 's', view: 'free', at: [x, 1.2, z + 6], look: [x, 1.1, z] })] }), chest = (s: Space): V3 => { const q = momentsAt(s, 0).get('a')!.body; return shown(cameraAt(s, 0), q.ribs); };
    const behind = view(1.2), before = view(-1.2); expect(picture(behind, 0)(chest(behind))).toBe('green'); expect(picture(before, 0)(chest(before))).not.toBe('green'); const strokes = spaceStrokes(spaceAt(behind, 0)); expect(strokes.length).toBeGreaterThan(5); expect(strokes.every((q) => q.points.every(Number.isFinite))).toBe(true);
  });
  it('takes the shadow of whoever stands in the light', () => { const s = scene({ light: { ...newSpace(W, H).light, round: 0, up: 45, deep: 0.8 }, shots: [newShot({ id: 's', view: 'free', at: [0, 6, 5], look: [0, 0, -1] })] }); const with2 = spaceAt(s, 0).filter((m) => 'polys' in m && m.who === 'place' && m.alpha); expect(with2.length).toBe(1); });
  it('stops who is thrown against its wall', () => { const wall = f.room!.walls.find((w) => w.size[0] > 5)!, face = wall.at[2] + wall.size[2] / 2, z0 = face + 1.6, s = scene({ fighters: [newFighter({ id: 'a', at: [0, z0 + 1.2], facing: 180 }), newFighter({ id: 'b', at: [0, z0], facing: 0 })], beats: [{ id: '1', frame: 24, who: 'a', to: 'b', do: 'front_kick', result: 'launched', power: 2 }] }); const last = momentsAt(s, 70).get('b')!.body.hips[2]; expect(last).toBeGreaterThan(face); const open = momentsAt(scene({ set: undefined, fighters: [...s.fighters], beats: [...s.beats] }), 70).get('b')!.body.hips[2]; expect(open).toBeLessThan(face); expect(judged(s, 200).join()).not.toContain('inside a part of the set'); });
  it('puts the fight where the studio set its mark', async () => { const g = await readFigure(yard(1, [2, 0, -3]), 'Yard', look), q = f.room!.walls.find((w) => w.size[0] > 5)!, w = g.room!.walls.find((x) => x.size[0] > 5)!; expect(Math.abs(w.at[0] + 2)).toBeLessThan(0.2); expect(Math.abs(w.at[2] + 2.4)).toBeLessThan(0.2); expect(w.size[0]).toBeCloseTo(q.size[0], 5); });
  it('lets a body hit its wall flat, slide down along it, sit there and get up', () => {
    const wall = f.room!.walls.find((w) => w.size[0] > 5)!, face = wall.at[2] + wall.size[2] / 2, z0 = face + 1.6, s = scene({ fighters: [newFighter({ id: 'a', at: [0, z0 + 1.2], facing: 180 }), newFighter({ id: 'b', at: [0, z0], facing: 0 })], beats: [{ id: '1', frame: 24, who: 'a', to: 'b', do: 'front_kick', result: 'launched', power: 3 }] }), r = readied(s), hit = r.fight.events.find((e) => e.kind === 'splat')!, body = (k: number) => momentsAt(s, r.clock.film(hit.f) + k).get('b')!.body;
    expect(hit.who).toBe('b'); expect(Math.abs(hit.at[2] - face)).toBeLessThan(0.45); expect(Math.min(body(2).ribs[2], body(2).neck[2])).toBeGreaterThan(face); const [flat, sits, up] = [body(1), body(22), body(56)]; expect(sits.neck[1]).toBeLessThan(flat.neck[1] - 0.4); expect(Math.abs(body(17).neck[1] - body(24).neck[1])).toBeLessThan(0.03); expect(flat.neck[2] - face).toBeLessThan(0.5); expect(up.neck[1]).toBeGreaterThan(sits.neck[1] + 0.4); expect(Math.abs(sits.neck[2] - face)).toBeLessThan(0.6);
    // With room behind, the same kick sends them flying as before.
    expect(readied({ ...s, set: undefined }).fight.events.some((e) => e.kind === 'splat')).toBe(false);
  });
  it('steps round when a pillar hides one of the two', () => { const p = f.room!.walls.find((w) => w.size[0] < 2)!, x = p.at[0], z = p.at[2] - 1.6, s = scene({ fighters: [newFighter({ id: 'a', at: [x, z], facing: 90 }), newFighter({ id: 'b', at: [x + 1.7, z], facing: -90 })] }), e = cameraAt(s, 10), place = { figure: f, at: [0, 0, 0] as V3, turn: 0, scale: 1 }; for (const m of momentsAt(s, 10).values()) expect(blocks(place, e.at, m.body.neck, 0.35)).toBe(false); });
  it('says when somebody stands inside a wall', () => { const w = f.room!.walls[0]; expect(judged(scene({ fighters: [newFighter({ id: 'a', name: 'Kai', at: [w.at[0], w.at[2]] })] }), 48).join()).toContain('Kai stands inside a part of the set'); });
  it('lets the camera find a clear line', () => { const p = f.room!.walls.find((w) => w.size[0] < 2)!, x = p.at[0], z = p.at[2] - 2, s = scene({ fighters: [newFighter({ id: 'a', at: [x - 0.8, z], facing: 90 }), newFighter({ id: 'b', at: [x + 0.8, z], facing: -90 })] }), e = cameraAt(s, 10), place = { figure: f, at: [0, 0, 0] as V3, turn: 0, scale: 1 }; expect(blocks(place, [x, 1.2, z + 5], [x, 1.2, z])).toBe(true); expect(blocks(place, e.at, [x, 1.1, z], 0.4)).toBe(false); });
  it('goes with the space when it is turned, moved and made larger', () => { const w = f.room!.walls[0], s = scene({ set: { model: 'yard', at: [1, 0, 0], turn: 90, scale: 2 } }), q = readied(s).walls[0]; expect(q.size[0]).toBeCloseTo(w.size[0] * 2, 5); expect(Math.hypot(q.at[0] - 1, q.at[2])).toBeCloseTo(Math.hypot(w.at[0], w.at[2]) * 2, 4); });
  it('is chosen, moved and left again with the tools of the crew, and stays in the saved film', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'place-')), 'a.2dfilm'), h = await Headless.open(path), t = async (name: string, args: object) => { const r = await runTool(allTools, name, args, h); if (r.isError) throw new Error(r.text); return JSON.parse(r.text); }; const { asset } = await h.character(yard(), 'Yard'); expect(asset!.mime).toBe('model/x-set');
    await t('stage_fight', { scene: 1, fighters: [{ name: 'Kai' }, { name: 'Ren' }], beats: [{ at: 1, who: 'Kai', does: 'cross', to: 'Ren' }], setting: { set: 'yard', set_at: [0.5, 0, 0], set_turn: 30 } }); const set = () => { const c = h.store.project.scenes[0].layers.find((l) => l.content.type === 'space')!.content as Space; return c.set; }; expect(set()).toEqual({ model: asset!.id, at: [0.5, 0, 0], turn: 30, scale: 1 }); expect((await t('get_fight', { scene: 1 })).set.id).toBe(asset!.id);
    await expect(t('change_fight', { scene: 1, change_fighters: [{ name: 'Kai', character: 'Yard' }] })).rejects.toThrow('no character'); await h.flush(); h.close(); const g = await Headless.open(path); expect((await g.renderFrame(0, 10, 320)).data.length).toBeGreaterThan(1000); await runTool(allTools, 'change_fight', { scene: 1, setting: { set: 'none' } }, g); expect((g.store.project.scenes[0].layers.find((l) => l.content.type === 'space')!.content as Space).set).toBeUndefined(); g.close();
  });
});
