import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { mixdown } from '../src/engine/mix.ts';
import { momentAt, putPhysics, whereIs } from '../src/engine/physics/draw.ts';
import { limbsAt, wholeOf } from '../src/engine/physics/figures.ts';
import { runOf } from '../src/engine/physics/takes.ts';
import { LOOKS, type Physics } from '../src/engine/physics/scene.ts';
import { READIES, READY } from '../src/engine/physics/ready.ts';
import { Take } from '../src/engine/physics/world.ts';
import { sample } from '../src/engine/anim.ts';
import { checkFilm } from '../src/engine/check.ts';
import { area } from '../src/engine/physics/shape.ts';
import { layerCorners, renderFilm } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { afterEffects } from '../src/engine/physics/after.ts';
import { drawComp, runScript } from './fake-after-effects.ts';
import { host } from './help.ts';

const res = { image: () => null, video: () => null, createCanvas: (w: number, h: number) => { const c = createCanvas(Math.max(1, w), Math.max(1, h)); return { canvas: c, ctx: c.getContext('2d') }; } } as never;
const inked = (d: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) n++; return n; };
const two = { bodies: [{ id: 'ball', shape: 'ball', radius: 0.3, at: [0, -2], matter: 'rubber' }, { id: 'pane', shape: 'box', width: 2, height: 0.1, at: [0, 1], matter: 'glass', holds: 'fixed' }] };

describe('the crew and physics', () => {
  it('stages it, reads it, changes it, and puts its sounds in step', async () => {
    const { ok, run, store } = host(), scene = store.project.scenes[0].id, made = await ok('stage_physics', { scene, ...two }); expect(made.first_meetings.join()).toMatch(/ball and pane/); expect(made.sounds).toBeGreaterThan(0); const clip = store.project.audio[0]; expect(clip.source.type).toBe('hits'); const pcm = mixdown(store.project, () => null); expect(pcm.channels[0].some((v) => Math.abs(v) > 0.02)).toBe(true);
    const read = await ok('get_physics', { scene }); expect(read.bodies).toHaveLength(2); expect(read.happens.at_the_end[0].id).toBe('ball'); await ok('change_physics', { scene, change_bodies: [{ id: 'ball', at: [3, -2] }], joints: [{ id: 'rope', kind: 'rope', b: 'ball', at: [3, -3.4] }], look: { style: 'blueprint' }, slow_motion: [{ at: 0.5, seconds: 1, speed: 0.2 }], events: [{ act: 'cut', who: 'rope', at: 2 }] }); const c = store.project.scenes[0].layers[0].content as Physics; expect(c.bodies[0].at).toEqual([3, -2]); expect(c.joints[0].to).toEqual([3, -2]); expect(c.look.style).toBe('blueprint'); expect(c.events[0].t).toBeLessThan(1.6); expect(store.project.audio).toHaveLength(1);
    await ok('change_physics', { scene, remove: ['ball'] }); expect((store.project.scenes[0].layers[0].content as Physics).joints).toHaveLength(0); expect((await run('change_physics', { scene, change_bodies: [{ id: 'nobody' }] })).text).toMatch(/no thing "nobody"/); expect(sanitize(JSON.parse(JSON.stringify(store.project))).scenes[0].layers[0].content).toEqual(store.project.scenes[0].layers[0].content);
  });
  it('chooses how it ends, and says so when it cannot', async () => { const { ok, run, store } = host(), scene = store.project.scenes[0].id; await ok('stage_physics', { scene, bodies: [{ id: 'die', shape: 'box', width: 0.8, at: [-3, -2], mark: 'die', velocity: [4, 0], spin: 300 }] }); const r = await ok('physics_ending', { scene, wish: 'number', number: 6 }); expect(r.tries).toBe(1); const bad = await run('physics_ending', { scene, wish: 'lands', who: 'die', goal: [0, -3], tries: 5 }); expect(bad.isError).toBe(true); expect(bad.text).toMatch(/None of 5/); });
  it('lets the letters of a title fall, each riding on its own', async () => { const { ok, store } = host(), scene = store.project.scenes[0].id; await ok('add_text', { scene, text: 'Up', name: 'Title', size: 200, y: 200 }); const r = await ok('layers_to_physics', { scene, layers: ['Title'], at: 0.5 }); expect(r.things).toBe(2); const s = store.project.scenes[0], u = s.layers.find((l) => l.name === 'Title: U')!; expect(u.rides).toBeTruthy(); expect(s.layers.find((l) => l.name === 'Title')!.end).toBe(12); const y = (f: number) => Math.max(...layerCorners(store.project, s, u, f)!.map((q) => q[1])); expect(y(40)).toBeGreaterThan(y(12) + 100); });
  it('builds a run that plays a melody', async () => { const { ok, store } = host(), scene = store.project.scenes[0].id; const r = await ok('physics_music', { scene, notes: 'C4 E4 G4 C5:2', pace: 120 }); expect(r.sounds).toBe(4); const src = store.project.audio[0].source; expect(src.type === 'hits' && src.strikes.filter((_, i) => i % 6 === 5)).toEqual([60, 64, 67, 72]); });
});
describe('every ready scene', () => {
  it.each(READIES)('%s runs and is drawn', (k) => { const p = READY[k].make(640, 360); p.fine = 60; const run = new Take(p); run.to(1.2); const c = createCanvas(320, 180), x = c.getContext('2d'); x.setTransform(0.5, 0, 0, 0.5, 160, 90); putPhysics(x as never, run, 1.2, () => null, (() => null) as never); expect(inked(x.getImageData(0, 0, 320, 180).data as never)).toBeGreaterThan(120); });
  it('can be drawn in every look, with arrows and graphs', () => { const p = READY.tank.make(640, 360); p.fine = 60; p.show = { ...p.show, speed: true, force: true, energy: true, grid: true, clock: true, middle: true, path: true }; p.graphs = [{ id: 'g', who: 'cork', what: 'height', at: [2, -2], size: [3, 1.4], color: '', title: '' }]; const run = new Take(p); run.to(0.8); for (const style of LOOKS) { const q = { ...p, look: { ...p.look, style } }, c = createCanvas(320, 180), x = c.getContext('2d'); x.setTransform(0.5, 0, 0, 0.5, 160, 90); putPhysics(x as never, Object.assign(Object.create(run), { p: q }), 0.8, () => null, (() => null) as never); expect(inked(x.getImageData(0, 0, 320, 180).data as never), style).toBeGreaterThan(500); } });
  it('is part of a film like any other layer', async () => { const { ok, store } = host(), scene = store.project.scenes[0].id; await ok('stage_physics', { scene, ready: 'dominoes', sounds: false }); const c = createCanvas(320, 180), a = createCanvas(320, 180); renderFilm(c.getContext('2d') as never, store.project, 30, res, { scale: 320 / store.project.width }); renderFilm(a.getContext('2d') as never, store.project, 0, res, { scale: 320 / store.project.width }); expect(Buffer.compare(Buffer.from(c.data()), Buffer.from(a.data()))).not.toBe(0); });
});
describe('figures and physics', () => {
  const wall = (x: number, floor: number) => Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, shape: 'box', width: 0.5, height: 0.4, at: [x, floor - 0.2 - i * 0.405], matter: 'plastic' }));
  const ring = async (beats: Record<string, unknown>[], two = false) => { const h = host(), scene = h.store.project.scenes[0].id; await h.ok('stage_fight', { scene, name: 'Ring', sounds: false, fighters: [{ name: 'Kai', at: [-1.2, 0] }, ...(two ? [{ name: 'Bo', at: [1.2, 0] }] : [])], beats, camera: [{ at: 0, view: 'free', camera_at: [0, 1.2, 8], look_at: [0, 1.1, 0], lens: 40 }] }); await h.ok('stage_physics', { scene, sounds: false, bodies: two ? [{ id: 'crate', shape: 'box', width: 0.7, height: 0.7, at: [4.6, 2.8], matter: 'wood' }] : wall(-0.25, 3.168) }); return { ...h, scene }; };
  it('lets a fist push a pile over, with the floor under the feet', async () => {
    const { ok, scene, store } = await ring([{ at: 1.2, who: 'Kai', does: 'cross' }]), before = await ok('get_physics', { scene }); expect(before.happens.at_the_end.every((b: { at: number[] }) => Math.abs(b.at[0] + 0.25) < 0.15)).toBe(true);
    const r = await ok('figures_meet_physics', { scene, figures: ['Ring'] }); expect(r.floor_at_y).toBeLessThan(3); expect(r.at_the_end.filter((b: { at: number[] }) => Math.abs(b.at[0] + 0.25) > 0.3).length).toBeGreaterThan(3); expect(JSON.stringify(r.first_meetings)).not.toContain('Ring');
    const again = sanitize(JSON.parse(JSON.stringify(store.project))).scenes[0].layers.find((l) => l.content.type === 'physics')!.content as Physics; expect(again.meets).toHaveLength(1); expect(again.crew).toBeUndefined(); expect(again.floor).toBeCloseTo(r.floor_at_y, 1);
    const free = await ok('figures_meet_physics', { scene, figures: [] }); expect(free.at_the_end.every((b: { at: number[] }) => Math.abs(b.at[0] + 0.25) < 0.15)).toBe(true);
  });
  it('lets somebody go limp, and gives the fall to the fight', async () => {
    const { ok, run, scene, store } = await ring([{ at: 1.2, who: 'Kai', does: 'front_kick', to: 'Bo' }], true), r = await ok('figures_meet_physics', { scene, figures: ['Ring'], limp: [{ who: 'Bo', at: 1.25, push: [2, -1] }] }); expect(r.limp[0].who).toBe('Bo');
    const s = () => store.project.scenes[0], ringer = () => s().layers.find((l) => l.name === 'Ring')!, c = ringer().content; if (c.type !== 'space') throw new Error(); expect(c.takes!.some((t) => t.from === 'fall')).toBe(true);
    // The figure is drawn where the physics has its limbs, and lies low in the end.
    const phys = s().layers.find((l) => l.content.type === 'physics')!, whole = wholeOf(store.project, s(), phys), go = runOf(whole, 3), M = whole.metre; for (const f of [36, 48, 66]) { const m = momentAt(go, f / 24), limbs = limbsAt(store.project, s(), ringer(), f).filter((q) => q.who.endsWith(':f2')); for (const part of ['trunk', 'left thigh', 'right forearm']) { const l = limbs.find((q) => q.part === part)!, w = whereIs(m, go.things.findIndex((q) => q.id === `${l.who}/${part}`)), x = (l.a[0] + l.b[0]) / 2 - store.project.width / 2, y = (l.a[1] + l.b[1]) / 2 - store.project.height / 2; expect(Math.hypot(x / M - w.x, y / M - w.y)).toBeLessThan(0.35); } }
    const head = (f: number) => limbsAt(store.project, s(), ringer(), f).find((q) => q.who.endsWith(':f2') && q.part === 'head')!.b[1]; expect(head(80)).toBeGreaterThan(head(20) + 100);
    await ok('figures_meet_physics', { scene, limp: [] }); expect(head(80)).toBeLessThan(head(20) + 60); expect((await run('figures_meet_physics', { scene, limp: [{ who: 'Nobody' }] })).text).toMatch(/Nobody called/);
  });
});
describe('outlines and keys', () => {
  const shown = (store: ReturnType<typeof host>['store'], f: number) => { const c = createCanvas(320, 180); renderFilm(c.getContext('2d') as never, store.project, f, res, { scale: 320 / store.project.width }); return c.getContext('2d').getImageData(0, 0, 320, 180).data; };
  const away = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 90) n++; return n; };
  it('follows the true outline of letters, which stand where they stood', async () => {
    const { ok, store, h } = host(); (h as { media?: unknown }).media = res; const scene = store.project.scenes[0].id; await ok('add_text', { scene, text: 'LOW', name: 'Title', size: 300, y: 260 }); const before = shown(store, 0), r = await ok('layers_to_physics', { scene, layers: ['Title'], at: 0, sounds: false, walls: 'none' }); expect(r.things).toBe(3); expect(away(before, shown(store, 0))).toBeLessThan(60);
    const c = store.project.scenes[0].layers.find((l) => l.content.type === 'physics')!.content as Physics, [L, O] = c.bodies.map((b) => (b.form.form === 'shape' ? b.form.points : [])); expect(L.length).toBeGreaterThan(5); expect(Math.abs(area(L))).toBeLessThan(0.75 * (Math.max(...L.map((q) => q[0])) - Math.min(...L.map((q) => q[0]))) * (Math.max(...L.map((q) => q[1])) - Math.min(...L.map((q) => q[1])))); const far = O.map((q) => Math.hypot(...q)); expect(Math.max(...far) / Math.min(...far)).toBeLessThan(1.7); expect(O.length).toBeGreaterThan(8);
  });
  it('hands everything over to After Effects, where it stands as it stands here', async () => {
    const { ok, store, h } = host(); (h as { media?: unknown }).media = res; const scene = store.project.scenes[0].id; store.update('Paper', (d) => { d.scenes[0].background = '#101820'; }); await ok('add_text', { scene, text: 'Oh', name: 'Title', size: 300, y: 260, color: '#ffffff', pinned: false }); await ok('layers_to_physics', { scene, layers: ['Title'], at: 0.5, sounds: false }); await ok('change_physics', { scene, look: { style: 'flat', ground: '#445566', smear: 0, shadow: 0 }, bodies: [{ id: 'ball', shape: 'ball', radius: 0.4, at: [-4, -2], velocity: [0.6, 0], color: '#ff8800' }, { id: 'glass', shape: 'box', width: 0.2, height: 2, at: [3.5, 2], matter: 'brick' }, { id: 'stone', shape: 'ball', radius: 0.4, at: [6, 1.8], matter: 'stone', velocity: [-16, 0] }], joints: [{ id: 'r', kind: 'rope', a: '', b: 'ball', at: [-4, -3.4], to: [-4, -2] }] }); await ok('animate', { scene, layer: 'camera', keys: [{ at: 0, zoom: 1, rotation: 0 }, { at: 2, zoom: 1.3, rotation: 8 }] });
    const p = store.project, s = p.scenes[0], l = s.layers.find((x) => x.content.type === 'physics')!, r = afterEffects(p, s, l, res), made = runScript(r.script); expect(r.layers).toBeGreaterThan(8); expect(r.left).toEqual([]); expect(made.layers.some((x) => x.name.includes('piece'))).toBe(true); expect(made.layers.some((x) => x.name === 'Rope 1')).toBe(true);
    // Small letters are smoothed a little differently, and the dust of the breaking stays with us.
    for (const [f, most] of [[6, 400], [14, 400], [26, 1100], [40, 400]]) { const theirs = drawComp(made, f / p.fps, 320).getContext('2d').getImageData(0, 0, 320, 180).data; expect(away(shown(store, f), theirs), `picture ${f}`).toBeLessThan(most); }
  });
  it('leaves a title where the eye saw it when the camera is close', async () => {
    const { ok, store, h } = host(); (h as { media?: unknown }).media = res; const scene = store.project.scenes[0].id; await ok('add_text', { scene, text: 'LOW', name: 'Title', size: 300, y: 260 }); await ok('animate', { scene, layer: 'camera', keys: [{ at: 0, zoom: 2 }] }); await ok('layers_to_physics', { scene, layers: ['Title'], at: 0.5, sounds: false, walls: 'none' }); expect(away(shown(store, 11), shown(store, 12))).toBeLessThan(60);
  });
  it('finds nothing wrong with letters that fall out of the picture', async () => {
    const { ok, store } = host(), scene = store.project.scenes[0].id; await ok('add_text', { scene, text: 'Off', name: 'Title', size: 200, y: 200 }); await ok('layers_to_physics', { scene, layers: ['Title'], at: 0.2, sounds: false, walls: 'none' }); expect(checkFilm(store.project).filter((f) => f.text.includes('outside the picture'))).toEqual([]);
  });
  it('turns what fell into keys that move just the same', async () => {
    const { ok, store } = host(), scene = store.project.scenes[0].id; await ok('add_text', { scene, text: 'Up', name: 'Title', size: 200, y: 200 }); await ok('layers_to_physics', { scene, layers: ['Title'], at: 0, sounds: false }); const frames = [0, 9, 20, 40], was = frames.map((x) => shown(store, x));
    await ok('change_physics', { scene, bodies: [{ id: 'ball', shape: 'ball', radius: 0.4, at: [-4, -2], velocity: [0.6, 0] }] }); const s = store.project.scenes[0], phys = s.layers.find((l) => l.content.type === 'physics')!, whole = wholeOf(store.project, s, phys), run = runOf(whole, 2), i = run.things.findIndex((t) => t.id === 'ball'), at = [6, 25, 44].map((f) => whereIs(momentAt(run, f / 24), i));
    const r = await ok('physics_to_keys', { scene }); expect(r.layers).toBe(3); expect(r.keys).toBeGreaterThan(12); const now = store.project.scenes[0].layers; expect(now.some((l) => l.rides)).toBe(false); const ball = now.find((l) => l.content.type === 'shape')!; [6, 25, 44].forEach((f, k) => { expect(Math.abs(sample(ball.transform.x, f) - store.project.width / 2 - at[k].x * whole.metre)).toBeLessThan(1); expect(Math.abs(sample(ball.transform.y, f) - store.project.height / 2 - at[k].y * whole.metre)).toBeLessThan(1); });
    store.update('Hide', (d) => { const all = d.scenes[0].layers; for (const l of all) if (l.content.type === 'shape') l.visible = false; }); frames.forEach((x, k) => expect(away(was[k], shown(store, x))).toBeLessThan(120));
  });
});
