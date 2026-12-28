import { describe, expect, it } from 'vitest';
import { allTools } from '../src/tools/registry.ts';
import { checkFilm } from '../src/engine/check.ts';
import { mixdown } from '../src/engine/mix.ts';
import { lightAt } from '../src/engine/props.ts';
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
  it('put a light out and light it again', async () => {
    const { ok, run, store } = host(); for (const kind of ['lantern', 'street_lamp', 'floor_lamp', 'campfire', 'lighthouse']) {
      const { layer } = await ok('add_prop', { scene: 1, kind, light: [{ at: 0, on: false }, { at: 2, on: true }] }), p = store.project, c = context(p.width, p.height);
      const bright = (f: number) => { c.fillStyle = '#101020'; c.fillRect(0, 0, p.width, p.height); renderScene(c, { ...p, scenes: [{ ...p.scenes[0], background: '#101020' }] }, 0, f, nothing, {}); const d = c.getImageData(0, 0, p.width, p.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1]; return n; };
      const out = bright(10), lit = bright(80), again = (await ok('get_scene', { scene: 1 })).layers.at(-1); expect(lit, kind).toBeGreaterThan(out * 1.01); expect(JSON.stringify(again)).toContain('"on":false'); await ok('update_layer', { scene: 1, layer, light: [{ at: 0, on: true }] }); await ok('delete_layer', { scene: 1, layer });
    }
    expect((await run('add_prop', { scene: 1, kind: 'table', light: [{ at: 0, on: false }] })).text).toMatch(/gives no light/);
    expect([0, 23, 24, 32, 40].map((f) => Math.round(lightAt([{ frame: 24, on: true }], f, 24) * 10) / 10)).toEqual([0, 0, 0.1, 1, 1]); expect(lightAt(undefined, 5, 24)).toBe(1); expect(lightAt([{ frame: 0, on: true }], 0, 24)).toBe(1);
  });
  it('say when people stand in front of each other', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 6 }); await ok('add_character', { name: 'Nell' }); await ok('add_character', { name: 'Tom' }); await ok('place_character', { scene: 1, character: 'Nell', x: 700 }); await ok('place_character', { scene: 1, character: 'Tom', x: 0 });
    const said = () => checkFilm(store.project).filter((i) => /in front of each other/.test(i.text)).map((i) => i.text); expect(said()).toEqual([]);
    await ok('direct_character', { scene: 1, character: 'Tom', cues: [{ at: 0, action: 'walk', move_to_x: 620 }, { at: 3, action: 'talk' }] }); expect(said()[0]).toMatch(/"Nell" and "Tom".* from 2\.\d+s|"Nell" and "Tom".* from 3/);
    await ok('direct_character', { scene: 1, character: 'Tom', cues: [{ at: 0, action: 'walk', move_to_x: 520 }, { at: 3, action: 'talk' }] }); expect(said()).toEqual([]);
  });
  it('level the whole sound in one step, and keep its balance', async () => {
    const { h, ok, run, store } = host(); h.mix = async () => (store.project.audio.length ? mixdown(store.project, () => null) : null); expect((await run('level_sound')).text).toMatch(/Nothing can be heard/);
    await ok('update_scene', { scene: 1, seconds: 6 }); await ok('add_sound', { scene: 1, effect: 'waves', seconds: 6, loop: true, volume: 0.02 }); await ok('add_sound', { music: 'calm', volume: 0.05 });
    const r = await ok('level_sound'), [a, b] = store.project.audio.map((c) => c.volume); expect(r.was.loudness).toBeLessThan(-25); expect(r.now.peak).toBeLessThan(-0.9); expect(Math.abs(r.now.loudness + 14) < 0.6 || !!r.note).toBe(true); expect(a / b).toBeCloseTo(0.4, 1);
    expect((await ok('level_sound')).changed_by_db).toBe(0); expect((await ok('level_sound', { loudness: -23 })).now.loudness).toBeCloseTo(-23, 0);
  });
  it('take a set over into another scene, as it was at the start, with its lamps as they were left, and without the people', async () => {
    const { ok, run, store } = host(); await ok('update_scene', { scene: 1, name: 'Quay', seconds: 4, background: '#223344', note: 'Nell waits' }); await ok('add_scene', { name: 'Quay later', seconds: 3 }); await ok('add_character', { name: 'Nell' });
    await ok('add_prop', { scene: 1, kind: 'sea', top: 400 }); await ok('add_prop', { scene: 1, kind: 'lantern', name: 'lamp', light: [{ at: 2, on: true }] }); await ok('add_prop', { scene: 1, kind: 'boat', x: 100 }); await ok('animate', { scene: 1, layer: 'Sailing boat', keys: [{ at: 0, x: 100 }, { at: 3, x: 900 }] }); await ok('place_character', { scene: 1, character: 'Nell' }); await ok('add_text', { scene: 1, text: 'One' });
    await ok('place_character', { scene: 2, character: 'Nell' }); const r = await ok('copy_set', { from: 'Quay', to: 'Quay later' }); expect(r.copied).toEqual(['Sea', 'lamp', 'Sailing boat']); expect(r.left_out).toEqual(['Nell', 'One']);
    const [one, two] = store.project.scenes; expect(two.layers.map((l) => l.name)).toEqual(['Sea', 'lamp', 'Sailing boat', 'Nell']); expect(two.background).toBe('#223344'); expect(two.layers[2].transform.x).toEqual({ value: 100, keys: [] }); expect((two.layers[1].content as any).light).toEqual([{ frame: 0, on: true }]); expect(new Set([...one.layers, ...two.layers].map((l) => l.id)).size).toBe(9);
    expect((await run('copy_set', { from: 1, to: 1 })).text).toMatch(/two different/);
  });
  it('keep the camera on the set, the weather on the picture, and say what belongs to a thing', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_prop', { scene: 1, kind: 'sky', depth: 0.9 }); await ok('add_prop', { scene: 1, kind: 'ground', name: 'quay', top: 560 }); await ok('add_prop', { scene: 1, kind: 'rain' }); await ok('add_prop', { scene: 1, kind: 'vignette', depth: 0.5 });
    const edge = () => checkFilm(store.project).find((i) => /past the/.test(i.text))?.text; expect(edge()).toBeUndefined();
    expect(store.project.scenes[0].layers.map((l) => l.pinned)).toEqual([false, false, true, true]);
    await ok('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, x: 640 }, { at: 1, x: 640 }, { at: 3, x: 1300 }] }); expect(edge()).toMatch(/past the right edge of "quay" between [12]\.\ds and [34]\.\ds/);
    await ok('update_layer', { scene: 1, layer: 'Rain', speed: 3 }); expect(store.project.scenes[0].layers[2].content).toMatchObject({ speed: 3 });
    const { props } = await ok('list_library', {}); expect(props.object.lighthouse.note).toMatch(/own turning beam/); expect(props.object.open_boat.note).toMatch(/behind/);
  });
  it('say when a lamp lights unseen, somebody sits on nothing or stands on a toy boat, and keep a light out in the next scene', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_character', { name: 'Ben' }); await ok('add_scene', { name: 'Next', seconds: 4 }); await ok('update_scene', { scene: 2, note: 'y' }); await ok('add_scene', { name: 'Third', seconds: 4 });
    await ok('add_prop', { scene: 1, kind: 'lighthouse', x: 900, y: 60, light: [{ at: 0, on: false }, { at: 2, on: true }] }); await ok('place_character', { scene: 1, character: 'Ben', x: 300, y: 634, action: 'sit' });
    const said = () => checkFilm(store.project).map((i) => i.text).join(' '); expect(said()).toMatch(/lights up at 2\.0s while its lamp is outside/); expect(said()).toMatch(/"Ben" sits on nothing/);
    await ok('update_layer', { scene: 1, layer: 'Lighthouse', y: 400, light: [{ at: 0, on: true }, { at: 2, on: false }] }); await ok('direct_character', { scene: 1, character: 'Ben', cues: [{ at: 0, action: 'kneel' }] }); expect(said()).not.toMatch(/outside the picture|on nothing/);
    await ok('add_prop', { scene: 1, kind: 'boat', x: 300, y: 560 }); expect(said()).toMatch(/too small for people/); await ok('delete_layer', { scene: 1, layer: 'Sailing boat' }); await ok('add_prop', { scene: 1, kind: 'chair', x: 300, y: 540 });
    await ok('direct_character', { scene: 1, character: 'Ben', cues: [{ at: 0, action: 'sit' }] }); expect(said()).not.toMatch(/on nothing/);
    await ok('add_prop', { scene: 1, kind: 'rain' }); const r = await ok('copy_set', { from: 1, to: 2 }); expect(r.copied).toContain('Rain'); expect(store.project.scenes[1].layers[0].content).toMatchObject({ light: [{ frame: 0, on: false }] });
  });
  it('put people onto a chair and into a boat, keep paper off the scenery, and name what no eye should miss', async () => {
    const { ok, run, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_character', { name: 'Ben' }); await ok('add_character', { name: 'Miso', species: 'cat', stance: 'fours', build: 'child' });
    const said = () => checkFilm(store.project).map((i) => i.text).join(' '), layer = (n: string) => store.project.scenes[0].layers.find((l) => l.name === n)!;
    await ok('add_prop', { scene: 1, kind: 'sea', top: 400 }); await ok('add_prop', { scene: 1, kind: 'open_boat', x: 400, y: 560 }); await ok('add_prop', { scene: 1, kind: 'chair', x: 900, y: 540 });
    expect((await run('add_prop', { scene: 1, kind: 'beams' })).text).toMatch(/paper background/);
    expect((await ok('place_character', { scene: 1, character: 'Ben', name: 'Sailor', x: 420, y: 500 })).placed).toMatch(/in "Open boat"/); expect(store.project.scenes[0].layers.map((l) => l.name)).toEqual(['Sea', 'Sailor', 'Open boat', 'Chair']); expect(layer('Sailor').transform.y.value).toBe(600);
    await ok('place_character', { scene: 1, character: 'Ben', name: 'Sitter', x: 860, y: 500, action: 'sit' }); expect(layer('Sitter').transform).toMatchObject({ x: { value: 900 }, y: { value: 635 } }); expect(said()).not.toMatch(/sit|stands/);
    await ok('update_layer', { scene: 1, layer: 'Sitter', y: 560 }); await ok('update_layer', { scene: 1, layer: 'Sailor', move: 'front' }); expect(said()).toMatch(/does not sit on "Chair": set y to 635/); expect(said()).toMatch(/in front of "Open boat" and not in it/);
    await ok('animate', { scene: 1, layer: 'Sailor', keys: [{ at: 1, rotation: 0 }, { at: 1.5, rotation: -160 }, { at: 3, rotation: -160 }] }); expect(said()).toMatch(/turned over/);
    await ok('add_prop', { scene: 1, kind: 'lighthouse', x: 1100, y: 400, light: [{ at: 0, on: true }, { at: 2, on: false }] }); expect(said()).toMatch(/open water/); await ok('animate', { scene: 1, layer: 'Lighthouse', keys: [{ at: 2, opacity: 1 }, { at: 3, opacity: 0 }] }); expect(said()).toMatch(/fades away with its light/);
    await ok('add_shape', { scene: 1, shape: 'rect', name: 'lighthouse_beam', x: 900, y: 200, width: 600, height: 40 }); expect(said()).toMatch(/second light beside "Lighthouse"/); await ok('delete_layer', { scene: 1, layer: 'lighthouse_beam' }); expect(said()).not.toMatch(/second light/);
    await ok('add_prop', { scene: 1, kind: 'ground', top: 560 }); expect(said()).not.toMatch(/open water/);
    await ok('place_character', { scene: 1, character: 'Miso', x: 200, y: 634 }); await ok('add_prop', { scene: 1, kind: 'lantern', x: 240, y: 560 }); await ok('hold_object', { scene: 1, layer: 'Lantern', cues: [{ at: 0, by: 'Miso', way: 'mouth', takes: 0 }] }); expect(said()).toMatch(/too big for "Miso"/);
  });
  it('keep feet on the ground, in the boat and in the picture', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_character', { name: 'Ben' }); const said = () => checkFilm(store.project).map((i) => i.text).join(' ');
    await ok('add_prop', { scene: 1, kind: 'ground', name: 'Quay', top: 500, depth: 0.6 }); await ok('place_character', { scene: 1, character: 'Ben', x: 300, y: 634 }); expect(said()).not.toMatch(/feet/);
    await ok('animate', { scene: 1, layer: 'camera', keys: [{ at: 0, zoom: 1 }, { at: 3, zoom: 1.3 }] }); expect(said()).toMatch(/Give "Quay" depth 0/); await ok('update_layer', { scene: 1, layer: 'Quay', depth: 0 }); expect(said()).not.toMatch(/lifts the feet/);
    await ok('add_prop', { scene: 1, kind: 'chair', x: 900, y: 640 }); await ok('place_character', { scene: 1, character: 'Ben', name: 'Sitter', x: 900, action: 'sit' }); expect(said()).toMatch(/feet of "Sitter" are \d+ px below the picture/);
    await ok('add_prop', { scene: 1, kind: 'open_boat', x: 500, y: 560 }); await ok('place_character', { scene: 1, character: 'Ben', name: 'Sailor', x: 500 }); expect(said()).not.toMatch(/above the side/); await ok('animate', { scene: 1, layer: 'Sailor', keys: [{ at: 0, y: 600 }, { at: 2, y: 545 }] }); expect(said()).toMatch(/feet of "Sailor" show above the side/);
  });
  it('sit small figures as high as the seat, and bring them down when they get up', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_character', { name: 'Pim', species: 'robot', build: 'child' }); await ok('add_prop', { scene: 1, kind: 'chair', x: 600, y: 540 }); const said = () => checkFilm(store.project).map((i) => i.text).join(' ');
    const { placed } = await ok('place_character', { scene: 1, character: 'Pim', x: 610, action: 'sit' }); expect(placed).toMatch(/Pim sits on "Chair"/); expect(store.project.scenes[0].layers[1].transform.y.value).toBeLessThan(610); expect(said()).not.toMatch(/sit|seat/);
    await ok('direct_character', { scene: 1, character: 'Pim', cues: [{ at: 0, action: 'sit' }, { at: 2, action: 'cheer' }] }); expect(said()).toMatch(/gets up at 2\.0s but stays as high as the seat.*move_to_y 635/);
    await ok('direct_character', { scene: 1, character: 'Pim', cues: [{ at: 0, action: 'sit' }, { at: 2, action: 'cheer', move_to_y: 635, move_seconds: 0.3 }] }); expect(said()).not.toMatch(/gets up/);
  });
  it('say when a thing hangs in the air, changes its colours, or somebody speaks unseen', async () => {
    const { ok, store } = host(); await ok('update_scene', { scene: 1, seconds: 4, note: 'x' }); await ok('add_scene', { name: 'Later', seconds: 4 }); await ok('update_scene', { scene: 2, note: 'y' }); await ok('add_character', { name: 'Pim', species: 'robot', build: 'child' }); const said = () => checkFilm(store.project).map((i) => i.text).join(' ');
    for (const scene of [1, 2]) await ok('place_character', { scene, character: 'Pim', x: 300, y: 634 }); await ok('add_prop', { scene: 1, kind: 'calendar', x: 500, y: 250 }); await ok('add_prop', { scene: 1, kind: 'gift', name: 'Box', x: 700, y: 320, colors: ['#c41e3a', '#ffd700'] }); expect(said()).toMatch(/"Box" hangs in the air/); expect(said()).not.toMatch(/calendar" hangs/);
    await ok('add_prop', { scene: 1, kind: 'table', x: 700, y: 440 }); expect(said()).not.toMatch(/"Box" hangs/); await ok('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Pim', hand: 'both', way: 'high', takes: 0 }] }); await ok('delete_layer', { scene: 1, layer: 'Table' }); expect(said()).not.toMatch(/hangs in the air/);
    await ok('add_prop', { scene: 2, kind: 'gift', x: 700, y: 590 }); expect(said()).toMatch(/other colours than "Box" in scene 1.*#c41e3a/); await ok('update_layer', { scene: 2, layer: 'Gift', colors: ['#c41e3a', '#ffd700'] }); expect(said()).not.toMatch(/other colours/);
    await ok('add_dialogue', { scene: 2, character: 'Pim', text: 'So today I begin!', at: 1 }); expect(said()).not.toMatch(/outside the picture/); await ok('update_layer', { scene: 2, layer: 'Pim', x: -200 }); expect(said()).toMatch(/speaks at 1\.0s from outside/);
  });
  it('make a film loud without crackling, whatever peaks in it', async () => {
    const rate = 48000, peaky = { sampleRate: rate, channels: [Float32Array.from({ length: rate * 4 }, (_, i) => (i % 12000 < 200 ? 0.9 : 0.05) * Math.sin(i * 0.06))] }, { h, ok, store } = host(); h.mix = async (film = store.project) => mixdown(film, () => peaky);
    await ok('update_scene', { scene: 1, seconds: 4 }); await ok('add_sound', { scene: 1, effect: 'rain', at: 0, seconds: 4, volume: 0.5 }); store.update('x', (d) => { d.audio[0].source = { type: 'asset', assetId: 'a' }; });
    const quiet = mixdown(store.project, () => ({ sampleRate: rate, channels: [peaky.channels[0].map((v) => v * 0.5)] })); expect(Math.max(...quiet.channels[0].slice(0, 5000))).toBeCloseTo(0.9 * 0.5 * 0.5, 1);
    const r = await ok('level_sound'); expect(r.now.loudness).toBeGreaterThan(r.was.loudness + 3); const top = mixdown(store.project, () => peaky).channels[0].reduce((a, v) => Math.max(a, Math.abs(v)), 0); expect(top).toBeLessThan(0.901); expect(top).toBeGreaterThan(0.6);
  });
  it('make room for a voice that the rain drowns', async () => {
    const { h, ok, store } = host(), hum = { sampleRate: 48000, channels: [Float32Array.from({ length: 96000 }, (_, i) => 0.1 * Math.sin(i * 0.05))] };
    h.mix = async (film = store.project) => mixdown(film, (id) => (id === 'voice' ? hum : null)); await ok('update_scene', { scene: 1, seconds: 4 });
    const line = await ok('add_dialogue', { scene: 1, text: 'Where is the light?', at: 1, seconds: 2 }); store.update('Record', (d) => { d.audio[0].source = { type: 'asset', assetId: 'voice' }; });
    const rain = await ok('add_sound', { scene: 1, effect: 'rain', at: 0, seconds: 4, loop: true, volume: 1 }), volume = (id: string) => store.project.audio.find((c) => c.id === id)!.volume;
    const r = await ok('level_sound'); expect(r.quieter_around).toEqual(['Where is the light?']); expect(volume(rain.sound) / volume(line.sound)).toBeLessThan(0.8); expect((await ok('level_sound')).quieter_around).toBeUndefined();
  });
  it('take a scene by number, and nulls as not given', async () => { const { ok, store } = host(); await ok('add_prop', { scene: 1, kind: 'sunset', x: null }); await ok('add_prop', { scene: '1', kind: 'sunset' }); expect(store.project.scenes[0].layers).toHaveLength(2); });
});

it('lets a sound come from a mouth', async () => {
  const { ok, store } = host(); await ok('add_scene', { name: 'Farm', seconds: 4 }); await ok('add_character', { name: 'Rory', species: 'rooster' });
  await ok('add_sound', { scene: 'Farm', effect: 'rooster', character: 'Rory', at: 1 });
  const who = store.project.characters[0].id, at = (t: number) => mouthAt(store.project, 0, who, Math.round(t * store.project.fps));
  expect(at(0.5)).toBeNull(); expect(Math.max(...[1.6, 1.9, 2.2, 2.6].map((t) => at(t)!.open))).toBeGreaterThan(0.4);
});
it('names what a painted night, a short walk and a long stillness get wrong', async () => {
  const { ok, store } = host(); await ok('add_character', { name: 'Pim', species: 'robot', build: 'child' }); await ok('update_scene', { scene: 1, seconds: 14 });
  await ok('add_prop', { scene: 1, kind: 'floor_lamp', name: 'Lamp', x: 900, y: 505, light: [{ at: 0, on: true }, { at: 5, on: false }] }); await ok('add_prop', { scene: 1, kind: 'chair', name: 'Chair', x: 300, y: 540 });
  await ok('place_character', { scene: 1, character: 'Pim', x: 300, y: 600 }); const says = () => checkFilm(store.project).map((i) => i.text).join('\n');
  expect(says()).toMatch(/"Pim" stands inside "Chair"/); expect(says()).toMatch(/Nothing happens from 5\.0s to the end/); await ok('update_scene', { scene: 1, seconds: 10 }); expect(says()).not.toMatch(/Nothing happens/);
  await ok('add_shape', { scene: 1, shape: 'rect', name: 'Night', x: 640, y: 360, width: 1400, height: 800, fill: '#3a4a86' }); await ok('animate', { scene: 1, layer: 'Night', keys: [{ at: 0, opacity: 0 }, { at: 5, opacity: 0.9 }] }); expect(says()).toMatch(/"Night" makes the picture dark long before "Lamp" goes out at 5\.0s/);
  await ok('animate', { scene: 1, layer: 'Night', keys: [{ at: 0, opacity: 0 }, { at: 4.95, opacity: 0 }, { at: 5.05, opacity: 0.9 }] }); expect(says()).not.toMatch(/makes the picture dark/);
  await ok('direct_character', { scene: 1, character: 'Pim', cues: [{ at: 0, action: 'walk', move_to_x: 500, move_seconds: 1 }, { at: 5, action: 'idle' }] }); expect(says()).toMatch(/"Pim" walks on the spot from 1\.\ds/);
  await ok('direct_character', { scene: 1, character: 'Pim', cues: [{ at: 0, action: 'walk', move_to_x: 700, move_seconds: 5 }, { at: 5, action: 'idle' }] }); expect(says()).not.toMatch(/on the spot/);
  await ok('add_prop', { scene: 1, kind: 'lantern', name: 'Lantern', x: 600, y: 500, scale: 1.2 }); await ok('hold_object', { scene: 1, layer: 'Lantern', cues: [{ at: 0, by: 'Pim', way: 'low', takes: 0 }] }); expect(says()).toMatch(/"Lantern" reaches \d+ px below the feet of "Pim"/); await ok('update_layer', { scene: 1, layer: 'Lantern', scale: 0.35 }); expect(says()).not.toMatch(/below the feet/);
});
