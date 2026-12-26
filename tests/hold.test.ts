import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import { checkFilm } from '../src/engine/check.ts';
import { figureAt, heldAt, holderOf, isBusy } from '../src/engine/hold.ts';
import { moved } from '../src/engine/rig/move.ts';
import { apply, layerMatrix, localMatrix, pick } from '../src/engine/render.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { changeFps } from '../src/tools/film-tools.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

/** A jointed doll: a red body, and blue arms that hang down on both sides. */
const doll = () => { const c = createCanvas(400, 640), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, 400, 640); x.lineCap = 'round'; x.lineWidth = 34; const limb = (color: string, ...p: number[]) => { x.strokeStyle = color; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[2], p[3]); x.stroke(); }; limb('#70b0a0', 170, 420, 160, 600); limb('#70b0a0', 230, 420, 240, 600); x.fillStyle = '#d03020'; x.fillRect(140, 200, 120, 240); x.fillStyle = '#e0c090'; x.beginPath(); x.arc(200, 125, 90, 0, 7); x.fill(); limb('#2060d0', 150, 225, 110, 230); limb('#2060d0', 110, 230, 60, 420); limb('#2060d0', 250, 225, 290, 230); limb('#2060d0', 290, 230, 340, 420); return new Uint8Array(c.toBuffer('image/png')); };
const JOINTS = { head: [200, 40], neck: [200, 195], hips: [200, 425], left_shoulder: [290, 230], left_elbow: [315, 325], left_hand: [340, 420], right_shoulder: [110, 230], right_elbow: [85, 325], right_hand: [60, 420], left_hip: [230, 430], left_knee: [235, 515], left_foot: [240, 600], right_hip: [170, 430], right_knee: [165, 515], right_foot: [160, 600] };
let h: Headless; const run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(`${name}: ${r.text}`); return JSON.parse(r.text); };
const scene = () => h.store.project.scenes[0], layer = (name: string) => scene().layers.find((l) => l.name === name)!, middle = (name: string, f: number) => apply(layerMatrix(h.store.project, scene(), layer(name), f), 0, 0), far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
beforeAll(async () => {
  h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'hold-')), 'a.2dfilm')); await t('update_film', { width: 1200, height: 800, fps: 24 }); await t('update_scene', { scene: 1, seconds: 6 }); await h.add(doll(), { name: 'Doll', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } });
  for (const [name, x] of [['Ann', 400], ['Bob', 760]] as const) { await t('add_media', { scene: 1, asset: 'Doll', name, x, y: 460, height: 640 }); await t('rig_picture', { scene: 1, layer: name }); const [w, h2] = (layer(name).content as { rig: { size: number[] } }).rig.size, off = [43 - (w - 314) / 2, 35 - (h2 - 582) / 2]; await t('adjust_rig', { scene: 1, layer: name, not_moved: [], joints: Object.fromEntries(Object.entries(JOINTS).map(([j, [x, y]]) => [j, [Math.max(0, x - off[0]), Math.max(0, y - off[1])]])) }); await t('direct_puppet', { scene: 1, layer: name, cues: [{ at: 0, act: 'still' }], life: 0, hold: 1 }); }
  await t('add_shape', { scene: 1, shape: 'rect', name: 'Box', x: 560, y: 480, width: 50, height: 50, fill: '#20b040' });
}, 60_000);
beforeEach(() => { h.store.update('Out of all hands', (d) => { for (const l of d.scenes[0].layers) { delete l.held; if (l.name === 'Box') { l.transform.x = { value: 560, keys: [] }; l.transform.y = { value: 480, keys: [] }; } } }); });

it('takes a thing where it lies, carries it, passes it on and puts it down, without a jump', async () => {
  const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 1, by: 'Ann', hand: 'left' }, { at: 2.5, by: 'Bob', hand: 'right' }, { at: 4, by: 'nobody', to_x: 620, to_y: 520 }] }); expect(r.holds.map((q: any) => q.by)).toEqual(['Ann', 'Bob', 'nobody']); expect(r.warnings).toBeUndefined();
  expect(middle('Box', 10)).toEqual([560, 480]); expect(middle('Box', 143)).toEqual([620, 520]); expect(holderOf(scene(), layer('Box'), 23)).toBeNull(); expect(holderOf(scene(), layer('Box'), 30)?.name).toBe('Ann'); expect(holderOf(scene(), layer('Box'), 70)?.name).toBe('Bob');
  let most = 0; for (let f = 12; f < 110; f++) most = Math.max(most, far(middle('Box', f), middle('Box', f - 1))); expect(most).toBeLessThan(50);
  // The hand is where the thing is.
  for (const [f, who, l] of [[24, 'Ann', 'leftArm'], [45, 'Ann', 'leftArm'], [80, 'Bob', 'rightArm']] as const) { const b = figureAt(h.store.project, scene(), layer(who), f); expect(b.holds).toMatchObject([{ limb: l }]); expect(heldAt(h.store.project, scene(), layer('Box'), f)!.miss).toBeLessThan(2); }
  // The arm is on its way before it has the thing, and after it has given it away.
  expect([5, 20, 30, 64, 80].map((f) => isBusy(scene(), layer('Ann'), f))).toEqual([false, true, true, true, false]);
});
it('goes along when its figure walks, and is drawn behind the hand and before the body', async () => {
  await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left', way: 'front' }] }); const at = middle('Box', 30); await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 600 }] }); expect(middle('Box', 30)[0] - at[0]).toBeCloseTo(200, 3); await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 400 }] });
  const { data } = await h.renderFrame(0, 30, 1200), im = await loadImage(Buffer.from(data, 'base64')), c = createCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); const [bx, by] = middle('Box', 30).map(Math.round), d = x.getImageData(bx - 30, by - 30, 60, 60).data; let green = 0, blue = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 1] > 140 && d[i] < 90 && d[i + 2] < 110) green++; if (d[i + 2] > 160 && d[i] < 90) blue++; }
  expect(green).toBeGreaterThan(300); expect(blue).toBeGreaterThan(200); expect(pick(h.store.project, scene(), 30, bx - 20, by + 20)?.name).toBe('Box');
});
it('holds with both hands, one on each side', async () => {
  await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'both' }] }); const b = figureAt(h.store.project, scene(), layer('Ann'), 30), [x] = middle('Box', 30); expect(b.holds[0].limb).toBeNull(); const hands = ([['leftHand', 6], ['rightHand', 4]] as const).map(([j, i]) => { const q = b.bones[i === 6 ? 4 : 6], p = b.rig.joints[j], s = [p[0] - q.from[0], p[1] - q.from[1]], c = Math.cos(q.turn), n = Math.sin(q.turn); return apply(b.out, q.to[0] + s[0] * c + s[1] * n, q.to[1] - s[0] * n + s[1] * c)[0]; });
  expect(Math.max(...hands)).toBeGreaterThan(x + 8); expect(Math.min(...hands)).toBeLessThan(x - 8);
});
it('bends down for what lies on the ground, evenly, and stands up again with it', async () => {
  const ground = 760, ann = (f: number) => figureAt(h.store.project, scene(), layer('Ann'), f), spot = (f: number, bone: number, joint: 'head' | 'rightHand' | 'leftFoot') => { const b = ann(f), p = moved(b.bones[bone], b.rig.joints[joint]); return apply(b.out, ...p); };
  await t('update_layer', { scene: 1, layer: 'Box', x: 500, y: 730 }); const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 2, by: 'Ann', hand: 'left', takes: 0.8 }, { at: 4, by: 'nobody', to_x: 500, to_y: 730, takes: 0.8 }] }); expect(r.warnings).toBeUndefined();
  expect([10, 48, 72, 96, 130].map((f) => (ann(f).stoop ?? 0) > 0.3)).toEqual([false, true, false, true, false]); expect(spot(48, 2, 'head')[1]).toBeGreaterThan(spot(10, 2, 'head')[1] + 60); expect(heldAt(h.store.project, scene(), layer('Box'), 48)!.miss).toBeLessThan(2); expect(middle('Box', 72)[1]).toBeLessThan(600);
  // The feet stay where they are, the other hand stays above the ground, and nothing jumps.
  for (const f of [30, 48, 60, 96]) { expect(far(spot(f, 8, 'leftFoot'), spot(10, 8, 'leftFoot'))).toBeLessThan(12); expect(spot(f, 6, 'rightHand')[1]).toBeLessThan(ground); }
  for (let f = 12; f < 130; f++) { expect(far(spot(f, 2, 'head'), spot(f - 1, 2, 'head'))).toBeLessThan(45); expect(Math.abs((ann(f).stoop ?? 0) - (ann(f - 1).stoop ?? 0))).toBeLessThan(0.16); }
  // Nothing of the drawing goes through the ground.
  const { data } = await h.renderFrame(0, 48, 1200), im = await loadImage(Buffer.from(data, 'base64')), c = createCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(200, 0, 400, 800).data, back = [...x.getImageData(2, 2, 1, 1).data]; let low = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - back[0]) + Math.abs(d[i + 1] - back[1]) + Math.abs(d[i + 2] - back[2]) > 90) low = Math.max(low, Math.floor(i / 4 / 400)); expect(low).toBeGreaterThan(700); expect(low).toBeLessThan(ground + 15);
});
it('stays level or turns with the hand, and swings while it is carried', async () => {
  const turn = (f: number) => { const m = localMatrix(layer('Box'), f), q = heldAt(h.store.project, scene(), layer('Box'), f)!.matrix; return Math.abs(Math.atan2(q[1], q[0]) - Math.atan2(m[1], m[0])); };
  await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left', way: 'low' }], turns: 'level' }); expect(turn(20)).toBeCloseTo(0, 6); await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left', way: 'low' }], turns: 'hand' }); expect(turn(20)).toBeGreaterThan(0.5); await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left', way: 'low' }], turns: 'swing', grip: 'top' }); expect([10, 20, 30].some((f) => turn(f) > 0.005)).toBe(true);
});
it('says what is out of reach, and refuses what cannot hold', async () => {
  const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 1, by: 'Ann', hand: 'left' }, { at: 3, by: 'nobody', to_x: 1150, to_y: 100 }] }); expect(r.warnings).toHaveLength(1); expect(r.warnings[0]).toMatch(/3s.*Ann.*short/); expect(checkFilm(h.store.project).some((i) => /short of "Box"/.test(i.text))).toBe(true);
  expect((await run('hold_object', { scene: 1, layer: 'Ann', cues: [{ at: 0, by: 'Box' }] })).text).toMatch(/no figure/); expect((await run('hold_object', { scene: 1, layer: 'Ann', cues: [{ at: 0, by: 'Ann' }] })).text).toMatch(/itself/); expect((await run('hold_object', { scene: 1, layer: 'Box', grip: 'ear', cues: [{ at: 0, by: 'Ann' }] })).text).toMatch(/no place/); expect((await run('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', fingers: 'claw' }] })).text).toMatch(/no hand/);
  // An arm that is part of the body holds nothing, and the other one is picked by itself.
  await t('adjust_rig', { scene: 1, layer: 'Bob', not_moved: ['right_arm'] }); expect((await run('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Bob', hand: 'right' }] })).text).toMatch(/does not move/); expect((await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Bob' }] })).holds[0].hand).toBe('left'); await t('adjust_rig', { scene: 1, layer: 'Bob', not_moved: [] });
  // Two figures cannot carry each other.
  await t('hold_object', { scene: 1, layer: 'Bob', cues: [{ at: 0, by: 'Ann' }] }); expect((await run('hold_object', { scene: 1, layer: 'Ann', cues: [{ at: 0, by: 'Bob' }] })).text).toMatch(/holds/); expect(Number.isFinite(middle('Bob', 20)[0])).toBe(true);
});
it('is saved, copied with its scene, and keeps its time at another frame rate', async () => {
  await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 1, by: 'Ann', hand: 'left' }, { at: 2, by: 'Ann', way: 'high' }, { at: 4, by: 'nobody' }] }); expect(sanitize(JSON.parse(JSON.stringify(h.store.project))).scenes[0].layers.find((l) => l.name === 'Box')!.held).toEqual(layer('Box').held); expect(layer('Box').held!.keys[1].hand).toBe('left');
  const copy = structuredClone(h.store.project); changeFps(copy, 12); expect(copy.scenes[0].layers.find((l) => l.name === 'Box')!.held!.keys.map((k) => k.frame)).toEqual([12, 24, 48]);
  await t('duplicate_scene', { scene: 1 }); const s = h.store.project.scenes[1], box = s.layers.find((l) => l.name === 'Box')!; expect(box.held!.keys[0].by).toBe(s.layers.find((l) => l.name === 'Ann')!.id); h.store.undo();
  const bad = sanitize({ ...JSON.parse(JSON.stringify(h.store.project)), scenes: [{ layers: [{ content: { type: 'shape' }, held: { grip: ['x'], turn: 'spin', keys: [{ frame: -4, by: 7, hand: 'foot', way: 'up' }] } }] }] }).scenes[0].layers[0].held!; expect(bad).toEqual({ grip: [0.5, 0.5], turn: 'level', keys: [{ frame: 0, over: 0, by: null, hand: 'right', way: 'front' }] });
  // Without its figure nobody holds it, and it lies where it lay.
  await t('delete_layer', { scene: 1, layer: 'Ann' }); expect(middle('Box', 50)).toEqual([560, 480]); expect(checkFilm(h.store.project).some((i) => /Nobody holds "Box"/.test(i.text))).toBe(true); h.store.undo();
});

describe('walking up to things', () => {
  const xs = (name: string) => layer(name).transform.x.keys.map((k) => [k.frame, Math.round(k.value)]), acts = (name: string) => (layer(name).content as { acts: { frame: number; act: string }[] }).acts.map((a) => [a.frame, a.act]);
  const still = () => h.store.update('Stand still', (d) => { for (const [name, x] of [['Ann', 400], ['Bob', 760]] as const) { const l = d.scenes[0].layers.find((q) => q.name === name)!; l.transform.x = { value: x, keys: [] }; l.transform.scaleX = { value: Math.abs(l.transform.scaleX.value), keys: [] }; if (l.content.type === 'puppet') l.content.acts = [{ frame: 0, act: 'breathe', strength: 1, speed: 1 }]; } }); beforeEach(still); afterEach(still);
  it('goes to a thing that is too far away, is there in time, and takes it without a jump', async () => {
    await t('update_layer', { scene: 1, layer: 'Box', x: 1050, y: 730 }); const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 4, by: 'Ann', walks: 'taker', takes: 0.6 }] }); expect(r.warnings).toBeUndefined(); expect(r.holds[0].at).toBe(4);
    const [[from, was], [to, x]] = xs('Ann'); expect(was).toBe(400); expect(x).toBeGreaterThan(700); expect(x).toBeLessThan(1050); expect(to).toBeLessThanOrEqual(4 * 24 - 14); expect(from).toBeGreaterThanOrEqual(0); expect(acts('Ann')).toEqual([[0, 'breathe'], [from, expect.stringMatching(/walk|run/)], [to, 'breathe']].filter(([f], i) => i || f !== from));
    expect(heldAt(h.store.project, scene(), layer('Box'), 97)!.miss).toBeLessThan(3); let most = 0; for (let f = 80; f < 143; f++) most = Math.max(most, far(middle('Box', f), middle('Box', f - 1))); expect(most).toBeLessThan(60);
    // One undo takes back the walk and the hold together.
    h.store.undo(); expect(xs('Ann')).toEqual([]); expect(layer('Box').held).toBeUndefined();
  });
  it('stays where it stands when it can reach the thing', async () => { await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 2, by: 'Ann', walks: 'taker' }] }); expect(xs('Ann')).toEqual([]); });
  it('brings a thing to somebody, or is visited for it, and goes where it is put down', async () => {
    await t('update_layer', { scene: 1, layer: 'Bob', x: 1100 }); const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left' }, { at: 2.6, by: 'Bob', walks: 'giver' }, { at: 5.4, by: 'nobody', to_x: 720, to_y: 730, walks: 'giver', takes: 0.5 }] }); expect(r.warnings).toBeUndefined();
    expect(xs('Ann').at(-1)![1]).toBeGreaterThan(600); expect(xs('Bob')[0][1]).toBe(1100); expect(xs('Bob')[0][0]).toBeGreaterThanOrEqual(Math.round(2.6 * 24)); expect(xs('Bob').at(-1)![1]).toBeLessThan(1000); expect(middle('Box', 143)).toEqual([720, 730]); still();
    await t('update_layer', { scene: 1, layer: 'Bob', x: 1100 }); await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', hand: 'left' }, { at: 3, by: 'Bob', walks: 'taker' }] }); expect(xs('Ann')).toEqual([]); expect(xs('Bob').at(-1)![1]).toBeLessThan(900);
  });
  it('takes it later when there is no time, moves what follows, and says so', async () => {
    await t('update_layer', { scene: 1, layer: 'Box', x: 1050, y: 730 }); const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0.5, by: 'Ann', walks: 'taker', takes: 0.4 }, { at: 0.8, by: 'Ann', way: 'high' }] }); expect(r.warnings[0]).toMatch(/Ann.*before/); expect(r.holds[0].at).toBeGreaterThan(1); expect(r.holds[1].at).toBeGreaterThan(r.holds[0].at);
    await t('update_layer', { scene: 1, layer: 'Box', x: 90000 }); expect((await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 1, by: 'Ann', walks: 'taker' }] })).warnings.join(' ')).toMatch(/too late/); still(); expect((await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 0, by: 'Ann', walks: 'taker' }] })).warnings.join(' ')).toMatch(/from the start/);
  });
  it('sets out after its last way, and what comes later starts from the new place', async () => {
    await t('animate', { scene: 1, layer: 'Ann', keys: [{ at: 0, x: 300, ease: 'linear' }, { at: 1, x: 400 }, { at: 5, x: 400, ease: 'linear' }, { at: 5.8, x: 500 }] }); await t('update_layer', { scene: 1, layer: 'Box', x: 1050, y: 730 }); await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 4, by: 'Ann', walks: 'taker' }] });
    const all = xs('Ann'), there = all.find(([f]) => f > 24 && f < 96 && f !== all[2][0])!; expect(all[2][0]).toBeGreaterThanOrEqual(24); expect(all.find(([f]) => f === 120)![1]).toBe(there[1]); expect(all.at(-1)).toEqual([139, 500]);
  });
  it('turns to it: a drawing from the side is flipped, and a character of the library too', async () => {
    await t('add_character', { name: 'Wim', species: 'person' }); await t('place_character', { scene: 1, character: 'Wim', x: 900, y: 770, facing: 'right' }); await t('update_layer', { scene: 1, layer: 'Box', x: 420, y: 730 }); const r = await t('hold_object', { scene: 1, layer: 'Box', cues: [{ at: 4, by: 'Wim', walks: 'taker', takes: 0.6 }] }); expect(r.warnings).toBeUndefined();
    const l = layer('Wim'), sx = (f: number) => Math.sign(layerMatrix(h.store.project, scene(), l, f)[0]); expect([sx(0), sx(90)]).toEqual([1, -1]); expect(l.transform.x.keys.at(-1)!.value).toBeGreaterThan(420); expect((l.content as { actions: { action: string }[] }).actions.map((a) => a.action)).toEqual(['idle', 'walk', 'idle']); expect(heldAt(h.store.project, scene(), layer('Box'), 97)!.miss).toBeLessThan(3); await t('delete_layer', { scene: 1, layer: 'Wim' });
  });
});

describe('the characters of the library', () => {
  const S = 1, now = () => h.store.project.scenes[0], mug = (f: number) => heldAt(h.store.project, now(), layer('Cup'), f), rest = () => { h.store.update('Put all back', (d) => { const l = d.scenes[0].layers.find((x) => x.name === 'Cup')!; delete l.held; l.transform.x = { value: 330, keys: [] }; l.transform.y = { value: 745, keys: [] }; }); };
  beforeAll(async () => {
    for (const [name, look, place] of [['Mina', { species: 'person' }, { x: 240 }], ['Tom', { species: 'person', build: 'child' }, { x: 430, facing: 'left' }], ['Rex', { species: 'dog', stance: 'fours' }, { x: 900 }], ['Roo', { species: 'rooster' }, { x: 1050, facing: 'left' }]] as const) { await t('add_character', { name, ...look }); await t('place_character', { scene: S, character: name, y: 770, ...place }); }
    await t('add_prop', { scene: S, kind: 'mug', name: 'Cup', x: 330, y: 745, scale: 0.5 });
  });
  beforeEach(rest);
  it('takes a cup from the ground, hands it on and puts it down, without a jump', async () => {
    const r = await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 1, by: 'Mina', takes: 0.7 }, { at: 3, by: 'Tom', takes: 0.6 }, { at: 5, by: 'nobody', to_x: 370, takes: 0.7 }] }); expect(r.warnings).toBeUndefined();
    const at = (f: number) => middle('Cup', f); expect(at(0)).toEqual([330, 745]); expect(at(140)).toEqual([370, 745]); let most = 0; for (let f = 1; f < 144; f++) most = Math.max(most, far(at(f), at(f - 1))); expect(most).toBeLessThan(45); expect(at(60)[1]).toBeLessThan(620);
    // She bends down for it, and stands upright again when she has it. The hand is where the cup is.
    const mina = (f: number) => figureAt(h.store.project, now(), layer('Mina'), f); expect(mina(24).stoop).toBeGreaterThan(0.4); expect(mina(50).stoop).toBe(0); expect([24, 50].map((f) => mug(f)!.miss < 3)).toEqual([true, true]); expect(mug(90)!.by.name).toBe('Tom'); expect(mug(90)!.miss).toBeLessThan(3);
    expect([2, 20, 50, 100].map((f) => isBusy(now(), layer('Mina'), f))).toEqual([false, true, true, false]);
  });
  it('uses the hand it is told to, and shows it: the near one before the body, the far one behind it', async () => {
    for (const [hand, name, limb] of [['right', 'Mina', 'rightArm'], ['left', 'Mina', 'leftArm'], ['right', 'Tom', 'leftArm'], ['left', 'Tom', 'rightArm']] as const) { await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: name, hand, way: 'low' }] }); expect(figureAt(h.store.project, now(), layer(name), 30).holds).toMatchObject([{ limb }]); }
    const red = async () => { const { data } = await h.renderFrame(0, 30, 1200), im = await loadImage(Buffer.from(data, 'base64')), c = createCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); const [cx, cy] = middle('Cup', 30).map(Math.round), d = x.getImageData(cx - 30, cy - 30, 60, 60).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] < 100 && d[i + 2] < 90) n++; return n; };
    await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: 'Mina', hand: 'right', way: 'low' }] }); const near = await red(); await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: 'Mina', hand: 'left', way: 'low' }] }); expect(near).toBeGreaterThan(400); expect(await red()).toBeLessThan(near * 0.7);
  });
  it('an animal takes it in its mouth and lowers its head for it', async () => {
    for (const name of ['Rex', 'Roo']) {
      const x = name === 'Rex' ? 985 : 975; await t('update_layer', { scene: S, layer: 'Cup', x }); const r = await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 1, by: name, hand: 'both', takes: 0.7 }] }); expect(r.warnings).toBeUndefined(); expect(r.holds[0].hand).toBe('mouth'); expect(layer('Cup').held!.keys[0].hand).toBe('right');
      const b = (f: number) => figureAt(h.store.project, now(), layer(name), f); expect(b(24).nod![1]).toBeGreaterThan(20); expect(Math.abs(b(60).nod![1])).toBeLessThan(1); expect(mug(24)!.miss).toBeLessThan(3); expect(middle('Cup', 60)[1]).toBeLessThan(720); expect((await h.renderFrame(0, 24, 300)).data.length).toBeGreaterThan(1000); rest();
    }
  });
  it('passes things to figures with a skeleton and takes them back', async () => {
    await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: 'Ann', hand: 'left' }, { at: 2, by: 'Tom' }, { at: 4, by: 'Ann', hand: 'left' }] }); expect([30, 70, 120].map((f) => holderOf(now(), layer('Cup'), f)?.name)).toEqual(['Ann', 'Tom', 'Ann']); let most = 0; for (let f = 1; f < 144; f++) most = Math.max(most, far(middle('Cup', f), middle('Cup', f - 1))); expect(most).toBeLessThan(70);
  });
  it('refuses hands of a set, and is held when nobody is cast any more', async () => {
    expect((await run('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: 'Mina', fingers: 'fist' }] })).text).toMatch(/one hand for everything/);
    // A film whose cast was emptied by hand still draws.
    await t('hold_object', { scene: S, layer: 'Cup', cues: [{ at: 0, by: 'Mina' }] }); const p = structuredClone(h.store.project); p.characters = []; expect(Number.isFinite(layerMatrix(p, p.scenes[0], p.scenes[0].layers.find((l) => l.name === 'Cup')!, 30)[4])).toBe(true); expect(checkFilm(h.store.project).some((i) => /Nobody holds/.test(i.text))).toBe(false);
  });
});
