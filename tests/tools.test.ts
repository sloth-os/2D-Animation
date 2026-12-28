import { describe, expect, it } from 'vitest';
import { allTools } from '../src/tools/registry.ts';
import { SFX } from '../src/engine/synth.ts';
import { filmLength } from '../src/engine/film.ts';
import { mouthAt, renderScene } from '../src/engine/render.ts';
import { context, host, nothing } from './help.ts';

describe('the tools', () => {
  it('have names, words and closed schemas an agent can use', () => { expect(new Set(allTools.map((t) => t.name)).size).toBe(allTools.length); for (const t of allTools) { expect(t.name).toMatch(/^[a-z_]{3,64}$/); expect(t.description.length, t.name).toBeGreaterThan(15); expect(t.parameters.type).toBe('object'); } });
  it('make a small film, and undo it step by step', async () => {
    const { ok, store } = host();
    await ok('update_film', { name: 'Tide' });
    const c = await ok('add_character', { name: 'Miso', species: 'cat' });
    await ok('add_scene', { name: 'Shore', seconds: 4 });
    await ok('add_prop', { scene: 'Shore', kind: 'sunset' }); await ok('place_character', { scene: 'shore', character: c.id, x: 200 });
    await ok('direct_character', { scene: 'Shore', character: 'Miso', cues: [{ at: 0, action: 'walk', move_to_x: 700, move_seconds: 2 }, { at: 2, action: 'wave' }] });
    await ok('add_dialogue', { scene: 'Shore', character: 'Miso', text: 'The tide is late.', at: 2 });
    await ok('add_sound', { scene: 'Shore', effect: Object.keys(SFX)[0], at: 1 });
    const scene = store.project.scenes.find((s) => s.name === 'Shore')!, layer = scene.layers.find((l) => l.content.type === 'character')!;
    expect(layer.transform.x.keys.map((k) => k.value)).toEqual([200, 700]); expect(store.project.audio.some((a) => a.track === 'dialogue' && a.mouth?.length)).toBe(true); expect(filmLength(store.project)).toBeGreaterThanOrEqual(96);
    while (store.past.length) store.undo();
    expect(store.project.characters).toEqual([]); expect(store.project.scenes).toHaveLength(1);
  });
  it('answer mistakes in words', async () => {
    const { run } = host();
    for (const [name, args, say] of [['add_prop', { scene: 'Moon', kind: 'sunset' }, /no scene "Moon"/], ['add_prop', { scene: 1, kind: 'dragon' }, /dragon|kind/], ['add_scene', { name: 'x', seconds: 'long' }, /seconds/], ['add_prop', { scene: 1, kind: 'sunset', colors: ['sunset orange'] }, /must be a colour such as #ffb703 or @accent/], ['nope', {}, /no tool/], ['generate_image', { prompt: 'x' }, /not connected/]] as const) { const r = await run(name, args); expect(r.isError, name).toBe(true); expect(r.text).toMatch(say); }
  });
  it('keep a strip of sea as wide as the picture', async () => {
    const { ok, store } = host(); await ok('add_prop', { scene: 1, kind: 'sea', height: 320, y: 560 }); await ok('add_prop', { scene: 1, kind: 'lantern', height: 95 }); const [sea, lamp] = store.project.scenes[0].layers.map((l) => l.content as { width: number; height: number });
    expect(sea.width).toBeGreaterThanOrEqual(store.project.width); expect(sea.height).toBe(320); expect(lamp.width).toBeCloseTo(55);
  });
  it('lay the edge of sea and ground where they are told', async () => {
    const { ok, run, store } = host(); await ok('add_prop', { scene: 1, kind: 'sea', top: 430 }); await ok('add_prop', { scene: 1, kind: 'ground' }); await ok('update_layer', { scene: 1, layer: 'Ground', top: 200 });
    const p = store.project, c = context(p.width, p.height), edge = () => { const d = c.getImageData(p.width / 2, 0, 1, p.height).data; for (let y = 0; y < p.height; y++) if (d[y * 4] !== d[0] || d[y * 4 + 1] !== d[1]) return y; return -1; };
    renderScene(c, p, 0, 0, nothing, {}); expect(Math.abs(edge() - 200)).toBeLessThan(4); const last = c.getImageData(p.width / 2, p.height - 1, 1, 1).data; expect([...last.slice(0, 3)]).toEqual([0x7a, 0xb0, 0x6f]);
    await ok('delete_layer', { scene: 1, layer: 'Ground' }); c.clearRect(0, 0, p.width, p.height); renderScene(c, store.project, 0, 0, nothing, {}); expect(Math.abs(edge() - 430)).toBeLessThan(16);
    expect((await run('add_prop', { scene: 1, kind: 'sky', top: 100 })).text).toMatch(/no top/);
  });
  it('take a scene by number, and nulls as not given', async () => { const { ok, store } = host(); await ok('add_prop', { scene: 1, kind: 'sunset', x: null }); await ok('add_prop', { scene: '1', kind: 'sunset' }); expect(store.project.scenes[0].layers).toHaveLength(2); });
});

it('lets a sound come from a mouth', async () => {
  const { ok, store } = host(); await ok('add_scene', { name: 'Farm', seconds: 4 }); await ok('add_character', { name: 'Rory', species: 'rooster' });
  await ok('add_sound', { scene: 'Farm', effect: 'rooster', character: 'Rory', at: 1 });
  const who = store.project.characters[0].id, at = (t: number) => mouthAt(store.project, 0, who, Math.round(t * store.project.fps));
  expect(at(0.5)).toBeNull(); expect(Math.max(...[1.6, 1.9, 2.2, 2.6].map((t) => at(t)!.open))).toBeGreaterThan(0.4);
});
