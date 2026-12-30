import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { newLayer, newProject } from '../src/engine/defaults.ts';
import { renderScene } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { drawing, momentOf, stageFight, warped, type Beat } from '../src/engine/space/act.ts';
import { CASTS, cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { covered, heard, judged } from '../src/engine/space/direct.ts';
import { boneSpots, cameraAt, clockOf, momentsAt, newShot, pulledTo, readied, spaceAt, spaceStrokes, type Shot, type Space } from '../src/engine/space/index.ts';
import { at100, glance } from '../src/engine/space/glance.ts';
import { solidDistance } from '../src/engine/space/measure.ts';
import { ATTACKS, type AttackName } from '../src/engine/space/moves.ts';
import { around, bend, hull, len, shown, sub, turned, type V2, type V3 } from '../src/engine/space/vec.ts';
import type { Cel, Content } from '../src/engine/types.ts';
import { SFX } from '../src/engine/synth.ts';
import { allTools, runTool } from '../src/tools/registry.ts';
import { host } from './help.ts';

const freeze = <T,>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const two = (weapon: boolean, beats: Partial<Beat>[], o: Partial<Space> = {}): Space => freeze(newSpace(1280, 720, { fighters: [newFighter({ id: 'a', name: 'A', cast: weapon ? 'swordsman' : 'brawler', at: [-1.7, 0], facing: 90 }), newFighter({ id: 'b', name: 'B', cast: weapon ? 'knight' : 'rival', at: [1.7, 0], facing: -90 })], beats: beats.map((b, i): Beat => ({ id: `b${i}`, frame: 40, who: 'a', to: b.who === 'b' ? 'a' : 'b', do: 'cross', ...b })), ...o }));
const names = Object.keys(ATTACKS) as AttackName[], armed = (n: AttackName) => ATTACKS[n].limb === 'weapon';

describe('Slow motion', () => {
  it('has two clocks that agree with each other and never run backwards', () => { const c = clockOf([{ id: 'z', frame: 30, long: 40, speed: 0.2 }, { id: 'y', frame: 100, long: 10, speed: 3 }]); let was = -1; for (let f = 0; f < 200; f += 0.5) { const o = c.own(f); expect(o).toBeGreaterThan(was); was = o; expect(c.film(o)).toBeCloseTo(f, 3); } expect(c.own(30)).toBeCloseTo(30, 5); expect(c.own(70)).toBeLessThan(50); });
  it('lands the blow at the frame it was given, only the way there is longer', () => {
    const beats: Partial<Beat>[] = [{ frame: 60, do: 'cross', power: 1.4 }, { frame: 110, who: 'b', do: 'hook' }], fast = two(false, beats), slow = two(false, beats, { slows: [{ id: 'z', frame: 48, long: 30, speed: 0.25 }] }), fist = (s: Space, f: number) => momentsAt(s, f).get('a')!.body.arms[1].wrist, way = (s: Space) => len(sub(fist(s, 60), fist(s, 56)));
    expect(way(slow)).toBeLessThan(way(fast) * 0.75); const hit = heard(slow).filter((q) => q.name === 'Blow').map((q) => Math.round(q.frame)); expect(hit).toEqual([60, 110]); expect(solidDistance(slow, readied(slow).beats[0])!).toBeLessThan(0.12); expect(judged(slow, 200)).toEqual(judged(fast, 200));
    const again = cleanSpace(JSON.parse(JSON.stringify(slow)), 1280, 720); expect(again.slows).toEqual(slow.slows); expect('slows' in cleanSpace(JSON.parse(JSON.stringify(fast)), 1280, 720)).toBe(false);
  });
});

describe('Bodies in depth', () => {
  it('bends a limb without changing the length of its bones, and never reaches further than it is long', () => {
    for (const to of [[0.3, 0.1, 0.2], [2, 0, 0], [0.01, 0, 0], [0, -0.4, 0.3]] as V3[]) { const r = bend([0, 0, 0], to, 0.3, 0.25, [0, 0, 1]); expect(len(r.joint)).toBeCloseTo(0.3, 5); expect(len(sub(r.end, r.joint))).toBeCloseTo(0.25, 5); }
    const t = turned(33, 21, -48); for (const a of t) expect(len(a)).toBeCloseTo(1, 6);
  });
  it('keeps every bone as long as it is through a whole fight', () => {
    const s = two(false, [{ do: 'roundhouse' }, { frame: 80, who: 'b', do: 'flying_kick' }, { frame: 130, do: 'uppercut', power: 1.4 }]), H = s.fighters[0].build.height; for (let f = 0; f < 190; f += 3) { const b = momentsAt(s, f).get('a')!.body; for (const a of b.arms) { expect(len(sub(a.elbow, a.shoulder))).toBeCloseTo(0.168 * H, 4); expect(len(sub(a.wrist, a.elbow))).toBeCloseTo(0.15 * H, 4); } for (const l of b.legs) expect(len(sub(l.knee, l.hip))).toBeCloseTo(0.262 * H * s.fighters[0].build.legs, 4); }
  });
  it('finds the one line round shapes that lie over each other or side by side', () => {
    const box = (x: number, y: number, w: number): V2[] => hull([[x, y], [x + w, y], [x + w, y + w], [x, y + w]]), long = (l: V2[][]) => l.reduce((n, q) => n + q.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - q[i][0], p[1] - q[i][1]), 0), 0);
    expect(around([box(0, 0, 10)])).toHaveLength(1); expect(long(around([box(0, 0, 10), box(10, 0, 10)]))).toBeCloseTo(60, 1); const l = around([box(0, 0, 10), box(5, 5, 10)]); expect(l).toHaveLength(1); expect(long(l)).toBeCloseTo(60, 1); expect(long(around([box(0, 0, 20), box(5, 5, 5)]))).toBeCloseTo(80, 1);
  });
});

describe('Choreography', () => {
  it.each(names)('lands the %s where it should, from near, from far and left-handed', (n) => {
    for (const [far, mirror] of [[1.7, false], [0.5, false], [3.2, false], [1.7, true]] as const) { const s = two(armed(n), [{ do: n, frame: 60, ...(mirror && { mirror }) }]), t = freeze({ ...s, fighters: s.fighters.map((f, i) => ({ ...f, at: [i ? far : -far, 0] as [number, number] })) }), gap = solidDistance(t, t.beats[0]); expect(gap, `${n} from ${far * 2} m`).not.toBeNull(); expect(gap!, `${n} from ${far * 2} m${mirror ? ', left-handed' : ''}`).toBeLessThan(0.06); }
  });
  it('lands blows between people of very different size', () => {
    for (const [a, b] of [['kid', 'knight'], ['knight', 'kid']]) for (const n of ['cross', 'front_kick', 'roundhouse'] as const) { const s = newSpace(1280, 720, { fighters: [newFighter({ id: 'a', cast: a, at: [-1.5, 0] }), newFighter({ id: 'b', cast: b, at: [1.5, 0], facing: -90 })], beats: [{ id: '1', frame: 50, who: 'a', to: 'b', do: n }] }), gap = solidDistance(s, s.beats[0])!; expect(gap, `${a} ${n} ${b}`).toBeLessThan(0.12); }
  });
  it('leaves feet where they stand: what bears weight does not slide', () => {
    const s = two(false, [{ do: 'jab' }, { frame: 58, do: 'cross' }, { frame: 80, who: 'b', do: 'hook', result: 'blocked' }]), r = readied(s); let worst = 0; for (const t of r.fight.tracks.values()) for (let f = 30; f < 110; f++) { const p = momentOf(t, [], f).placed, q = momentOf(t, [], f + 1).placed; p.feet.forEach((a, i) => { const b = q.feet[i]; if (a.at[1] < 0.004 && b.at[1] < 0.004 && a.free < 0.02 && b.free < 0.02) worst = Math.max(worst, Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2])); }); } expect(worst).toBeLessThan(0.03);
  });
  it('throws people through the air, lets them fall as things fall, and nobody sinks into the ground', () => {
    const s = two(false, [{ do: 'spin_kick', power: 1.4 }]), high: number[] = []; for (let f = 40; f < 110; f++) { const b = momentsAt(s, f).get('b')!.body; high.push(b.hips[1]); for (const p of [b.head, b.hips, ...b.legs.map((l) => l.ankle), ...b.arms.map((a) => a.wrist)]) expect(p[1]).toBeGreaterThan(-0.12); } expect(Math.max(...high)).toBeGreaterThan(high[0] + 0.1); expect(Math.min(...high)).toBeLessThan(0.3); expect(high[high.length - 1]).toBeGreaterThan(0.7);
    const start = momentsAt(s, 36).get('b')!.body.hips[0], end = momentsAt(s, 109).get('b')!.body.hips[0]; expect(end - start).toBeGreaterThan(2);
  });
  it('stops time on a blow and catches up again, so that later blows stay on their frames', () => {
    const stops = [{ f: 40, n: 4 }]; expect([39, 40, 41, 43, 44].map((f) => warped(stops, f))).toEqual([39, 40, 40, 40, 40]); expect(warped(stops, 52)).toBe(52); let was = 0; for (let f = 0; f < 80; f++) { const v = warped(stops, f); expect(v).toBeGreaterThanOrEqual(was); was = v; }
    const s = two(false, [{ do: 'uppercut' }]); expect(JSON.stringify(momentsAt(s, 40).get('a')!.body)).toBe(JSON.stringify(momentsAt(s, 42).get('a')!.body));
  });
  it('draws on twos, with a drawing of its own for every blow', () => {
    const f = (n: number) => drawing([41], 2, n); expect([30, 31, 32, 33].map(f)).toEqual([30, 30, 32, 32]); expect([38, 39, 40, 41, 42, 43, 44, 45, 46].map(f)).toEqual([38, 39, 40, 41, 42, 43, 43, 45, 45]); expect(drawing([41], 1, 33)).toBe(33);
  });
  it('blocks, dodges and misses do not hurt', () => {
    for (const result of ['blocked', 'dodged', 'missed'] as const) for (const n of names) { const s = two(armed(n), [{ do: n, frame: 60, result }]), e = readied(s).fight.events; expect(e.filter((x) => x.kind === 'hit'), `${n} ${result}`).toHaveLength(0); for (let f = 60; f < 90; f += 6) expect(momentsAt(s, f).get('b')!.face, `${n} ${result}`).not.toBe('hurt'); }
  });
  it('breaks the wall somebody is thrown into, and stops at one that does not break', () => {
    const wall = { id: 'w', name: 'Wall', kind: 'wall' as const, at: [3.6, 0, 0] as V3, size: [0.5, 2.5, 4] as V3, turn: 0, color: '#aa9988' }, s = two(false, [{ do: 'spin_kick', power: 1.4 }], { things: [wall] }); expect(readied(s).broken.has('w')).toBe(true); expect(readied(s).fight.events.some((e) => e.kind === 'crash')).toBe(true);
    const firm = two(false, [{ do: 'spin_kick', power: 1.4 }], { things: [{ ...wall, firm: true }] }); expect(readied(firm).broken.size).toBe(0); for (let f = 40; f < 110; f += 2) expect(momentsAt(firm, f).get('b')!.body.hips[0]).toBeLessThan(3.45);
  });
  it('is the same every time', () => { const make = () => two(true, [{ do: 'spin_slash' }, { frame: 90, who: 'b', do: 'thrust', result: 'dodged' }]); for (const f of [12, 40, 47, 90]) expect(JSON.stringify(spaceAt(make(), f))).toBe(JSON.stringify(spaceAt(make(), f))); const F = stageFight(make().fighters, make().beats, 100); expect(F.tracks.size).toBe(2); });
});

describe('Camera, picture and drawings', () => {
  it('keeps everybody in the picture and stays on its side of the fight', () => {
    const s = two(false, [{ do: 'cross' }, { frame: 70, who: 'b', do: 'roundhouse' }]); for (const view of ['side', 'wide', 'low', 'high'] as const) for (const lens of [20, 35, 85]) { const t = freeze({ ...s, shots: [newShot({ id: 'x', view, lens })] }); for (let f = 0; f < 90; f += 15) { const e = cameraAt(t, f), at = [...momentsAt(t, f).values()].map((m) => shown(e, m.body.hips)); for (const p of at) { expect(Math.abs(p[0]), `${view} ${lens} ${f}`).toBeLessThan(640); expect(Math.abs(p[1])).toBeLessThan(360); } expect(at[0][0]).toBeLessThan(at[1][0]); } }
  });
  it('steps aside when somebody stands in the way of a close shot', () => { const s = two(false, [{ do: 'uppercut', frame: 50 }], { shots: [newShot({ id: 'c', view: 'close', on: 'b', lens: 50 })] }), e = cameraAt(s, 48), m = momentsAt(s, 48), other = m.get('a')!.body, head = m.get('b')!.body.head, way = sub(head, e.at), L = len(way); for (const p of [other.head, other.hips, other.neck]) { const d = sub(p, e.at), z = (d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / L; if (z > 0 && z < L - 0.3) expect(Math.sqrt(Math.max(0, len(d) ** 2 - z * z))).toBeGreaterThan(0.1); } });
  it('turns a frame into lines and paint that look the same on paper', () => {
    const s = two(true, [{ do: 'slash_side' }], { impact: false }), pic = (draw: (x: CanvasRenderingContext2D) => void) => { const c = createCanvas(320, 180), x = c.getContext('2d') as unknown as CanvasRenderingContext2D; x.setTransform(0.25, 0, 0, 0.25, 160, 90); draw(x); return x.getImageData(0, 0, 320, 180).data; };
    const p = newProject(), scene = p.scenes[0]; p.width = 1280; p.height = 720; const layer = (content: Content) => { const q = structuredClone(p); q.scenes[0].layers = [{ ...structuredClone(base), content }]; return q; }, base = { id: 'l', name: 'L', visible: true, locked: false, start: 0, end: null, depth: 0, pinned: true, blend: 'normal' as const, transform: { x: { value: 640, keys: [] }, y: { value: 360, keys: [] }, scaleX: { value: 1, keys: [] }, scaleY: { value: 1, keys: [] }, rotation: { value: 0, keys: [] }, opacity: { value: 1, keys: [] } } }, res = { image: () => null, video: () => null, createCanvas: (w: number, h: number) => { const c = createCanvas(w, h); return { canvas: c, ctx: c.getContext('2d') }; } } as never; void scene; void pic;
    const shot = (content: Content) => { const c = createCanvas(640, 360), x = c.getContext('2d') as unknown as CanvasRenderingContext2D; renderScene(x, layer(content), 0, Math.round((41 / 24) * p.fps), res, { scale: 0.5 }); return x.getImageData(0, 0, 640, 360).data; }, f = (Math.round((41 / 24) * p.fps) / p.fps) * 24;
    const a = shot(s), b = shot({ type: 'drawing', cels: [{ id: 'c', frame: 0, strokes: spaceStrokes(spaceAt(s, f)) }] }); let off = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) off++; expect(off / (a.length / 4)).toBeLessThan(0.03);
  });
  it('gives impact frames only when asked, and never two pairs in half a second', () => {
    const s = two(false, [{ do: 'uppercut', power: 1.2 }, { frame: 50, do: 'uppercut', power: 1.2 }]), stamped = (q: Space, f: number) => { const m = spaceAt(q, f)[0]; return 'polys' in m && (m.color === '#0b0912' || m.color === '#ffffff'); }; expect(stamped(s, 40)).toBe(true); expect(stamped(s, 42)).toBe(true); expect(stamped(s, 44)).toBe(false); expect(stamped(s, 50)).toBe(false); expect(stamped(freeze({ ...s, impact: false }), 40)).toBe(false);
  });
  it('lets a hand be pulled to where the pointer is', () => { const s = two(false, []), e = cameraAt(s, 20), b = momentsAt(s, 20).get('a')!.body, now = shown(e, b.arms[0].wrist), to: V2 = [now[0] - 20, now[1] - 40], set = pulledTo(s, 20, 'a', 'left_hand', to), t = freeze(cleanSpace({ ...s, fixes: [{ id: 'x', frame: 20, who: 'a', over: 4, hold: 0, set }] }, 1280, 720)), after = shown(cameraAt(t, 20), momentsAt(t, 20).get('a')!.body.arms[0].wrist); expect(Math.hypot(after[0] - to[0], after[1] - to[1])).toBeLessThan(6); });
});

describe('What goes with it', () => {
  it('cuts a fight into shots, knows its sounds and says what is wrong', () => {
    const s = two(false, [{ do: 'jab' }, { frame: 60, do: 'cross', result: 'blocked' }, { frame: 100, who: 'b', do: 'roundhouse' }, { frame: 160, do: 'spin_kick', power: 1.4 }]), shots = covered(s, 260); expect(shots.length).toBeGreaterThan(4); expect(shots[0]).toMatchObject({ frame: 0, view: 'wide' }); shots.slice(1).forEach((q, i) => expect(q.frame - shots[i].frame).toBeGreaterThanOrEqual(8)); for (const q of heard(s)) expect(SFX[q.sound], q.sound).toBeDefined(); expect(heard(s).filter((q) => q.sound === 'punch').length).toBe(3); expect(judged(s, 260)).toEqual([]);
    expect(judged(two(false, [{ frame: 3 }, { frame: 6 }, { do: 'thrust', frame: 60 }]), 200).join(' ')).toMatch(/no time to wind up.*|has no weapon/);
  });
  it('makes something that can be drawn out of any file', () => {
    const c = cleanSpace({ fighters: [{ id: 'a', wear: { top: 'javascript:1', weapon: 'gun' }, build: { height: 1e9 } }, { id: 'a' }, null], beats: [{ who: 'a', do: 'jab', frame: 'x' }, { who: 'zz', do: 'jab' }, { who: 'a', do: 'explode' }], shots: [{ lens: -4, view: 'moon', on: 'zz' }], things: [{ kind: 'x', size: [0, 0, 0] }], fixes: [{ who: 'a', set: { hands: [[1]], turn: [NaN, 1, 2] } }], hold: 99 }, 640, 360); expect(c.fighters).toHaveLength(3); expect(new Set(c.fighters.map((f) => f.id)).size).toBe(3); expect(c.beats).toHaveLength(1); expect(c.hold).toBe(6); expect(c.fighters[0].wear.top).toMatch(/^#/); expect(spaceAt(c, 10).length).toBeGreaterThan(20); expect(spaceAt(cleanSpace({}, 640, 360), 0).length).toBeGreaterThan(0);
    for (const k of Object.keys(CASTS)) expect(spaceAt(newSpace(640, 360, { fighters: [newFighter({ id: 'a', cast: k })] }), 5).length, k).toBeGreaterThan(30);
  });
  it('is staged, changed, posed and turned into drawings by the tools', async () => {
    const { h } = host(), go = async (n: string, a: unknown) => { const r = await runTool(allTools, n, a, h as never); expect(r.isError, `${n}: ${r.text}`).toBeFalsy(); return JSON.parse(r.text); }, bad = async (n: string, a: unknown) => { const r = await runTool(allTools, n, a, h as never); expect(r.isError).toBe(true); return r.text; };
    await go('update_scene', { scene: 1, seconds: 6 }); const made = await go('stage_fight', { scene: 1, fighters: [{ name: 'Kai' }, { name: 'Ren', cast: 'ninja' }], beats: [{ at: 1.5, who: 'Kai', does: 'cross' }, { at: 3, who: 'Ren', does: 'leap_slash', result: 'blocked' }] }); expect(made.shots.length).toBeGreaterThan(1); expect(made.sounds).toBeGreaterThan(3); const sounds = () => h.store.project.audio.length, had = sounds();
    const l = () => h.store.project.scenes[0].layers.find((x) => x.content.type === 'space')!, c = () => l().content as Space; await go('change_fight', { scene: 1, add_beats: [{ at: 4.5, who: 'Kai', does: 'spin_kick', power: 1.3 }], change_fighters: [{ name: 'Ren', top: '#ff0000', height: 1.9 }], add_things: [{ name: 'Wall', kind: 'wall', at: [6, 0] }], setting: { sky: 'city' }, style: { impact_frames: false } }); expect(c().beats).toHaveLength(3); expect(c().fighters[1].wear.top).toBe('#ff0000'); expect(c().impact).toBe(false); expect(sounds()).toBeGreaterThan(had); await go('pose_fighter', { scene: 1, who: 'Ren', at: 2, left_hand: [0.5, 0.8, 0.1], face: 'smirk' }); expect(momentsAt(c(), 48).get('f2')!.face).toBe('smirk'); const seen = await go('get_fight', { scene: 1, at: 2 }); expect(seen.beats).toHaveLength(3); expect(seen.at_that_moment).toHaveLength(2);
    const drawn = await go('fight_to_drawings', { scene: 1, from: 1.4, to: 1.8 }); expect(drawn.made).toHaveLength(3); const q = h.store.project.scenes[0].layers.find((x) => x.name === 'Kai drawn')!; expect(q.content.type).toBe('drawing'); const cels = (q.content as { cels: Cel[] }).cels; expect(cels.length).toBeGreaterThan(3); expect(cels[0].strokes.some((x) => x.tool === 'ink')).toBe(true); expect(cels[0].strokes.some((x) => x.tool === 'fill')).toBe(true);
    const again = sanitize(JSON.parse(JSON.stringify(h.store.project)))!; expect(again.scenes[0].layers.find((x) => x.content.type === 'space')!.content).toEqual(c()); await go('undo', {}); expect(await bad('change_fight', { scene: 1, remove: ['nobody'] })).toMatch(/nothing called/); expect(await bad('stage_fight', { scene: 1, fighters: [{ name: 'A' }, { name: 'a' }] })).toMatch(/name of its own/); await go('change_fight', { scene: 1, remove: ['Ren'] }); expect(c().beats).toHaveLength(2);
  });
});

describe('A fight of more than two', () => {
  const many = (beats: Partial<Beat>[], shots: Space['shots']) => freeze(newSpace(1280, 720, { fighters: ['a', 'b', 'c', 'd'].map((id, i) => newFighter({ id, name: id.toUpperCase(), cast: i ? 'ninja' : 'knight', at: [i ? 1.5 + i : -2, (i - 1.5) * 1.8], facing: i ? -90 : 90, ...(i === 0 && { build: { height: 2.6 }, wear: { cape: true, hairStyle: 'helmet' } }) })), beats: beats.map((b, i) => ({ id: `b${i}`, frame: 40, who: 'a', do: 'cross', ...b })), shots }));
  it('gives a face a nose, lips and an eye that can be seen from the side, and leaves it as it was from the front', () => {
    const seen = (deg: number, mask = false) => { const f0 = newFighter({ id: 'a', cast: 'monk', at: [0, 0], facing: 0 }), f = { ...f0, wear: { ...f0.wear, mask } }, r = (deg * Math.PI) / 180, y = f.build.height * 0.92, s = freeze(newSpace(600, 600, { fighters: [f], beats: [{ id: '1', frame: 0, who: 'a', do: 'stand' }], shots: [newShot({ id: 's', view: 'free', at: [Math.sin(r) * 2.4, y, Math.cos(r) * 2.4], look: [0, y, 0], lens: 150 })], show: 'fighters', shake: 0, impact: false })), b = momentsAt(s, 30).get('a')!.body, e = cameraAt(s, 30);
      const c = createCanvas(600, 600), g = c.getContext('2d'); g.translate(300, 300); for (const m of spaceAt(s, 30)) if ('polys' in m && m.color === f.wear.skin) { g.beginPath(); for (const q of m.polys) { q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); } g.fill('nonzero'); } const d = g.getImageData(0, 0, 600, 600).data, T = b.headTall, up = b.headTurn[1];
      const edge = (h: number): number => { const q = shown(e, [b.head[0] + up[0] * h * T, b.head[1] + up[1] * h * T, b.head[2] + up[2] * h * T]), row = Math.round(q[1] + 300); for (let x = 0; x < 600; x++) if (d[(row * 600 + x) * 4 + 3] > 128) return x; return 600; }, whites = spaceAt(s, 30).flatMap((m) => ('polys' in m && m.color === '#fdfdff' ? m.polys : [])).map((q) => Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0]))); return { nose: edge(-0.2), eyes: edge(-0.03), under: edge(-0.262), chin: edge(-0.45), whites, tall: Math.abs(shown(e, [b.head[0], b.head[1] + T, b.head[2]])[1] - shown(e, b.head)[1]) }; };
    const q = seen(90), m = seen(90, true), front = seen(0); expect(q.eyes - q.nose).toBeGreaterThan(q.tall * 0.02); expect(q.under - q.nose).toBeGreaterThan(q.tall * 0.05); expect(m.under - m.nose).toBeLessThan(q.under - q.nose - q.tall * 0.03); expect(q.whites.length).toBe(1); expect(q.whites[0]).toBeGreaterThan(q.tall * 0.1); expect(front.whites.length).toBe(2); expect(Math.abs(front.whites[0] - front.whites[1])).toBeLessThan(2);
  });
  it('leaves down who is felled, and forgets them in the next shot of everybody', () => { const s = many([{ frame: 40, do: 'uppercut', to: 'b', result: 'felled' }], [newShot({ id: 's', view: 'side' }), newShot({ id: 't', frame: 130, view: 'side' })]); for (const f of [90, 140, 200]) { const b = momentsAt(s, f).get('b')!; expect(b.body.head[1]).toBeLessThan(0.5); expect(b.face).toBe('shut'); } });
  it('cuts nobody off whom it follows, neither a pair nor all of them', () => {
    for (const view of ['side', 'wide', 'low', 'high'] as const) for (const pair of [{}, { on: 'a', with: 'c' }]) { const s = many([{ frame: 40, do: 'front_kick', to: 'c' }], [newShot({ id: 's', view, ...pair })]); for (const f of [6, 30, 44, 60]) { const e = cameraAt(s, f); for (const [id, m] of momentsAt(s, f)) { if ('on' in pair && !['a', 'c'].includes(id)) continue; for (const p of [m.body.head, m.body.legs[0].ankle, m.body.legs[1].ankle]) { const q = shown(e, p); expect(Math.abs(q[0]), `${view} ${id} at ${f}`).toBeLessThan(640); expect(Math.abs(q[1]), `${view} ${id} at ${f}`).toBeLessThan(372); } } } }
  });
});
describe('Drawn ahead', () => {
  it('shows a picture made ahead only while it plays, never in what is delivered', () => { const c = createCanvas(64, 36), g = c.getContext('2d'); g.fillStyle = '#ff00ff'; g.fillRect(0, 0, 64, 36); const h = host(); void h; const s = two(false, [{ do: 'jab' }]), all = new Map([[at100(10), c as unknown as CanvasImageSource]]); glance.all.set(s, all); const p = newProject(); p.scenes[0].layers.push({ ...JSON.parse(JSON.stringify(newLayer('Fight', s, 640, 360, { pinned: true }))), content: s }); const dot = () => { const out = createCanvas(1280, 720), x = out.getContext('2d'); renderScene(x as never, p, 0, Math.round((10 / 24) * p.fps), { images: new Map(), image: () => null, createCanvas: (w: number, q: number) => { const k = createCanvas(w, q); return { canvas: k, ctx: k.getContext('2d') }; } } as never); return [...x.getImageData(640, 300, 1, 1).data].slice(0, 3).join(); }; const real = dot(); glance.on = true; const quick = dot(); glance.on = false; expect(quick).toBe('255,0,255'); expect(real).not.toBe(quick); expect(dot()).toBe(real); });
  it('makes an empty scene as long as the fight in it', async () => { const h = host(); await runTool(allTools, 'stage_fight', { scene: 1, fighters: [{ name: 'Kai' }, { name: 'Ren' }], beats: [{ at: 9, who: 'Kai', does: 'cross' }] }, h as never); const p = h.store.project; expect(p.scenes[0].duration / p.fps).toBeGreaterThan(10); expect(p.scenes[0].layers.length).toBe(1); });
});

describe('a camera among walls', () => {
  const walled = (shots: Shot[], things: Partial<Space['things'][number]>[]) => Object.freeze(cleanSpace(newSpace(1280, 720, { shake: 0, trails: 0, impact: false, rush: false, fighters: [newFighter({ id: 'a', name: 'A', at: [-1, 0], facing: 90 }), newFighter({ id: 'b', name: 'B', at: [1, 0], facing: -90, build: { height: 2.6 }, wear: { cape: true } } as never)], shots, things: things as Space['things'] }), 1280, 720));
  const area = (p: [number, number][]) => { const x = p.map((q) => Math.max(-640, Math.min(640, q[0]))), y = p.map((q) => Math.max(-360, Math.min(360, q[1]))); let a = 0; for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; a += x[i] * y[j] - x[j] * y[i]; } return Math.abs(a) / 2 / (1280 * 720); }, share = (s: Space, id: string) => spaceAt(s, 5).reduce((n, m) => (m.who === id && 'polys' in m ? n + m.polys.reduce((k, p) => k + area(p as [number, number][]), 0) : n), 0);
  it('sees a long wall beside it only at its side', () => { const s = walled([newShot({ id: 's', view: 'free', at: [3, 1, 5], look: [0, 1, 0], lens: 30 })], [{ id: 'w', name: 'Wall', kind: 'wall', at: [5, 0, 8], size: [12, 3, 0.5], turn: 90, color: '#888888' }]); expect(share(s, 'w')).toBeLessThan(0.35); });
  it('carries a wall out of the way that it would stand in', () => { const s = walled([newShot({ id: 's', view: 'free', at: [0, 1, 5], look: [0, 1, 0], lens: 30 })], [{ id: 'w', name: 'Wall', kind: 'wall', at: [0, 0, 5], size: [12, 3, 0.8], turn: 0, color: '#888888' }]); expect(share(s, 'w')).toBe(0); expect(share(s, 'a')).toBeGreaterThan(0); });
  it('looks over a shoulder so that both can be seen', () => { for (const on of ['a', 'b']) { const s = walled([newShot({ id: 's', view: 'over', on, lens: 30 })], []); const h = (id: string) => boneSpots(s, 5, id).find((q) => q.name === 'head')!.at, [p, q] = [h('a'), h('b')]; expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(40); for (const v of [p, q]) { expect(Math.abs(v[0])).toBeLessThan(640); expect(Math.abs(v[1])).toBeLessThan(360); } } });
});
