import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import type { Pixels } from '../src/engine/cutout.ts';
import { newAsset, newProject } from '../src/engine/defaults.ts';
import { angle, dist, JOINTS, type Rig } from '../src/engine/rig/bones.ts';
import { findRig } from '../src/engine/rig/find.ts';
import { PLAIN } from '../src/engine/rig/look.ts';
import { ACTS, solve, stanceOf, type Act } from '../src/engine/rig/move.ts';
import { BONES } from '../src/engine/rig/parts.ts';
import { jointOn, reachFor } from '../src/engine/rig/pose.ts';
import { bonesFor, drawPuppet, partsOf, type Puppet } from '../src/engine/rig/puppet.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { sample } from '../src/engine/anim.ts';
import { poseInNode } from '../src/pose/node.ts';
import { figures, hasBackdrop, isPlain, wholeOne } from '../src/pose/rigging.ts';
import { swapAsset } from '../src/state/swap.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const W = 300, H = 480, sheet = (w: number, h: number) => { const c = createCanvas(w, h); return { canvas: c as never, ctx: c.getContext('2d') as never }; };
/** A plain drawn person: round head, trunk, arms a little away from the body, legs apart. */
function person(x: SKRSContext2D, arms: [number, number] = [0.32, -0.32]) {
  const limb = (a: number[], b: number[], wide: number, colour: string) => { x.lineCap = 'round'; x.strokeStyle = '#20202a'; x.lineWidth = wide + 6; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); x.strokeStyle = colour; x.lineWidth = wide; x.stroke(); };
  limb([150, 120], [150, 160], 20, '#f0c8a0'); limb([132, 270], [118, 440], 30, '#35507a'); limb([168, 270], [182, 440], 30, '#35507a'); limb([150, 175], [150, 255], 66, '#c8483c');
  limb([112, 165], [112 - 130 * Math.sin(arms[0]), 165 + 130 * Math.cos(arms[0])], 22, '#e0b030'); limb([188, 165], [188 - 130 * Math.sin(arms[1]), 165 + 130 * Math.cos(arms[1])], 22, '#e0b030');
  x.fillStyle = '#f0c8a0'; x.strokeStyle = '#20202a'; x.lineWidth = 4; x.beginPath(); x.arc(150, 85, 44, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#20202a'; for (const e of [134, 166]) { x.beginPath(); x.arc(e, 82, 5, 0, 7); x.fill(); } x.beginPath(); x.arc(150, 92, 16, 0.4, 2.7); x.stroke();
}
const paint = (fn: (x: SKRSContext2D) => void, w = W, h = H) => { const c = createCanvas(w, h), x = c.getContext('2d'); fn(x); return { png: new Uint8Array(c.toBuffer('image/png')), pixels: x.getImageData(0, 0, w, h) as never as Pixels }; };
const RIG: Rig = {
  size: [W, H], kind: 'figure', facing: 'front', behind: ['leftLeg', 'rightLeg'], still: [], tails: [], eyes: [], mouth: null,
  joints: { head: [150, 41], neck: [150, 135], hips: [150, 262], leftShoulder: [188, 165], leftElbow: [208, 227], leftHand: [229, 288], rightShoulder: [112, 165], rightElbow: [92, 227], rightHand: [71, 288], leftHip: [168, 270], leftKnee: [175, 355], leftFoot: [182, 440], rightHip: [132, 270], rightKnee: [125, 355], rightFoot: [118, 440] },
};
const puppet = (over: Partial<Puppet> = {}): Puppet => ({ type: 'puppet', assetId: 'a', width: W, height: H, rig: RIG, acts: [{ frame: 0, act: 'still', strength: 1, speed: 1 }], poses: [], life: 0, hold: 1, ...over });
const drawn = paint(person), key = {}, show = (c: Puppet, frame = 0) => { const out = createCanvas(W, H), x = out.getContext('2d'); x.translate(W / 2, H / 2); drawPuppet(x as never, c, partsOf(key, c.rig, () => drawn.pixels), bonesFor(c, frame, 24, []), { look: PLAIN, open: 0, round: 0 }, sheet); return x.getImageData(0, 0, W, H).data; };
const unlike = (a: ArrayLike<number>, b: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] * a[i + 3] - b[i] * b[i + 3]) + Math.abs(a[i + 1] * a[i + 3] - b[i + 1] * b[i + 3]) > 60 * 255) n++; return n / (a.length / 4); };

it('looks like its drawing as long as it stands still, and the same each time', () => {
  const still = show(puppet()); expect(unlike(still, drawn.pixels.data)).toBeLessThan(0.004);
  const wave = puppet({ acts: [{ frame: 0, act: 'wave', strength: 1, speed: 1 }] }), one = show(wave, 20); expect(unlike(one, still)).toBeGreaterThan(0.02); expect(Buffer.compare(Buffer.from(one), Buffer.from(show(wave, 20)))).toBe(0);
});

it('cuts the limbs along their lines, and has something behind them', () => {
  const { parts } = partsOf(key, RIG, () => drawn.pixels); expect(parts.map((p) => p.name).sort()).toEqual(['body', 'leftArm', 'leftLeg', 'rightArm', 'rightLeg']);
  // With both arms up the trunk is whole: no hole where an arm hung before it, and no sleeve left behind.
  const up = show(puppet({ poses: [{ frame: 0, ease: 'inOut', turns: { leftArm: 2, rightArm: -2 } }] })), at = (x: number, y: number) => [...up.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
  for (const [x, y] of [[125, 200], [175, 200], [150, 230]]) { const [r, g, , a] = at(x, y); expect(a).toBe(255); expect(r).toBeGreaterThan(150); expect(g).toBeLessThan(110); } expect(at(72, 285)[3]).toBe(0); expect(at(228, 285)[3]).toBe(0);
});

it('keeps the feet on the ground while the body moves, and every act stays whole', () => {
  for (const act of ACTS) for (const t of [0, 0.2, 0.45, 0.9, 1.7]) {
    const b = solve(RIG, stanceOf(act as Act, t, RIG)); expect(b.slice(0, BONES.length).every((x) => x && [x.turn, ...x.from, ...x.to, x.grow].every(Number.isFinite)), `${act} ${t}`).toBe(true);
    if (['talk', 'nod', 'wave', 'point', 'clap', 'think', 'laugh', 'bow', 'breathe'].includes(act)) for (const f of ['leftFoot', 'rightFoot'] as const) expect(dist(jointOn(RIG, b, f), RIG.joints[f]), `${act} ${f}`).toBeLessThan(6);
  }
});

it('reaches with a hand to where it is dragged, and moves between two poses', () => {
  const c = puppet(), to: [number, number] = [240, 120], pose = reachFor(c, 10, 24, [], 'leftHand', to), hand = (x: Puppet, f: number) => jointOn(RIG, bonesFor(x, f, 24, []), 'leftHand');
  expect(dist(hand({ ...c, poses: [pose] }, 10), to)).toBeLessThan(2); expect(Object.keys(pose.turns).sort()).toEqual(['leftArm', 'leftFore']);
  const two = { ...c, poses: [{ frame: 0, ease: 'inOut' as const, turns: {} }, pose] }; expect(dist(hand(two, 0), RIG.joints.leftHand)).toBeLessThan(0.5); const half = hand(two, 5); expect(dist(half, to)).toBeGreaterThan(20); expect(dist(half, RIG.joints.leftHand)).toBeGreaterThan(20);
  const hips = reachFor(c, 0, 24, [], 'hips', [160, 280]); expect(dist(jointOn(RIG, bonesFor({ ...c, poses: [hips] }, 0, 24, []), 'hips'), [160, 280])).toBeLessThan(1); expect(dist(jointOn(RIG, bonesFor({ ...c, poses: [hips] }, 0, 24, []), 'leftFoot'), RIG.joints.leftFoot)).toBeLessThan(3);
});

it('finds the joints of a drawn person by itself', async () => {
  const model = await poseInNode(), rig = findRig(drawn.pixels, await model.figure(drawn.pixels)); expect(rig.kind).toBe('figure'); expect(rig.still).toEqual([]); expect(rig.sure).toBeGreaterThan(0.15);
  // Left and right may be told apart either way on a figure without a face to speak of.
  const swap = rig.joints.leftHand[0] < rig.joints.rightHand[0], other = (j: string) => (swap ? j.replace(/^(left|right)/, (s) => (s === 'left' ? 'right' : 'left')) : j) as keyof Rig['joints'];
  for (const j of JOINTS.filter((x) => /Hand|Foot|Shoulder|neck/.test(x))) expect(dist(rig.joints[other(j)], RIG.joints[j]), j).toBeLessThan(45);
}, 60_000);

it('tells a plain backdrop from a painted one, and figures from each other', () => {
  const green = paint((x) => { x.fillStyle = '#10d020'; x.fillRect(0, 0, W * 2, H); person(x); x.translate(W, 0); person(x); }, W * 2), sky = paint((x) => { for (let i = 0; i < 12; i++) { x.fillStyle = `hsl(${i * 30} 60% 50%)`; x.fillRect(i * 25, 0, 25, H); } });
  expect(hasBackdrop(drawn.pixels)).toBe(false); expect(hasBackdrop(green.pixels)).toBe(true); expect(isPlain(green.pixels)).toBe(true); expect(isPlain(sky.pixels)).toBe(false); expect(figures(drawn.pixels)).toHaveLength(1);
  // Beside a large close-up of a face, the figure that stands whole is taken.
  const model = paint((x) => { person(x); x.fillStyle = '#f0c8a0'; x.beginPath(); x.arc(W + 170, 240, 160, 0, 7); x.fill(); }, W * 2 + 60), all = figures(model.pixels); expect(all).toHaveLength(2); expect(all[1].length).toBeGreaterThan(all[0].length); expect(wholeOne(all, model.pixels.width)).toBe(0);
});

it('brings a sheet to life through the tools, walks, copies a movement, and survives saving', async () => {
  const h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'puppet-')), 'a.2dfilm')), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await runTool(allTools, name, args, h); if (r.isError) throw new Error(r.text); return JSON.parse(r.text); };
  const two = paint((x) => { x.fillStyle = '#10d020'; x.fillRect(0, 0, W * 2, H); person(x); x.translate(W, 0); person(x, [0.32, -2.4]); }, W * 2), asset = await h.add(two.png, { name: 'Sheet', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } });
  const made = await t('rig_picture', { scene: 1, asset: asset.id, figure: 1, name: 'Ann', x: 200, y: 400, height: 400 }); expect(made).toMatchObject({ kind: 'figure', figures_in_the_drawing: 2, took: 1 }); const layer = () => h.store.project.scenes[0].layers.find((l) => l.name === 'Ann')!;
  const c = layer().content as Puppet; expect(c.rig.size[0]).toBeLessThan(W); expect(h.store.project.assets).toHaveLength(2);
  const went = await t('direct_puppet', { scene: 1, layer: 'Ann', cues: [{ at: 0.5, act: 'walk', move_to_x: 500 }] }); expect(went.arrives_at[0]).toBeGreaterThan(1); const p = h.store.project, end = Math.round(went.arrives_at[0] * p.fps); expect(sample(layer().transform.x, end)).toBeCloseTo(500, 0); expect((layer().content as Puppet).acts.map((a) => a.act)).toEqual(['breathe', 'walk', 'breathe']);
  await t('pose_puppet', { scene: 1, layer: 'Ann', poses: [{ at: 1, turns: { left_arm: 90, head: -10 } }] }); expect((layer().content as Puppet).poses[0].turns.leftArm).toBeCloseTo(Math.PI / 2, 3);
  await t('adjust_rig', { scene: 1, layer: 'Ann', joints: { left_hand: [40, 60] }, behind: ['left_arm'], mouth: { x: 100, y: 90, size: 20 } }); expect((layer().content as Puppet).rig).toMatchObject({ behind: ['leftArm'], mouth: { at: [100, 90], size: 20 }, sure: 1 });
  expect((await runTool(allTools, 'adjust_rig', { scene: 1, layer: 'Ann', joints: { left_hand: [9999, 0] } }, h)).text).toContain('outside the picture'); expect((await runTool(allTools, 'direct_puppet', { scene: 1, layer: 'Ann', cues: [{ at: 0, act: 'moonwalk' }] }, h)).text).toContain('There is no act "moonwalk"');
  const pose = await t('copy_motion', { asset: h.store.project.assets[1].id, name: 'Standing' }); await t('direct_puppet', { scene: 1, layer: 'Ann', cues: [{ at: 0, act: 'Standing' }] }); expect((layer().content as Puppet).acts[0].act).toBe(pose.movement);
  const again = sanitize(JSON.parse(JSON.stringify(h.store.project))); expect(again.motions).toEqual(h.store.project.motions); expect(again.scenes[0].layers.at(-1)!.content).toEqual(h.store.project.scenes[0].layers.at(-1)!.content);
  expect((await t('get_scene', { scene: 1 })).layers.at(-1)).toMatchObject({ does: [[0, 'Standing', 1, 1]] }); await h.renderFrame(0, 5, 320); await h.flush(); h.close();
}, 90_000);

it('takes only a sound skeleton from a file, and scales it with a new drawing', () => {
  const p = newProject(), a = newAsset({ name: 'A', kind: 'image', mime: 'image/png', size: 1, provenance: { origin: 'imported' }, width: W, height: H }), b = newAsset({ name: 'B', kind: 'image', mime: 'image/png', size: 1, provenance: { origin: 'imported' }, width: W * 2, height: H * 2 });
  const raw = JSON.parse(JSON.stringify({ ...p, assets: [a] })); raw.scenes[0].layers.push({ id: 'lay_1', name: 'P', content: { ...puppet({ assetId: a.id }), rig: { ...RIG, joints: { ...RIG.joints, head: 'x' }, still: ['tail', 'leftArm'], behind: 7 }, acts: [{ frame: 0, act: 5, strength: 1e9 }], life: 'much' } }); raw.motions = [{ id: 'bad id', frames: [] }, 4];
  const clean = sanitize(raw), c = clean.scenes[0].layers.at(-1)!.content as Puppet; expect(c.rig.joints.head).toEqual([W / 2, H / 2]); expect(c.rig.still).toEqual(['leftArm']); expect(c.rig.behind).toEqual([]); expect(c.acts).toEqual([{ frame: 0, act: 'still', strength: 3, speed: 1 }]); expect(clean.motions ?? []).toEqual([]);
  swapAsset(clean as never, a, b); expect(c.assetId).toBe(b.id); expect(c.rig.size).toEqual([W * 2, H * 2]); expect(c.rig.joints.leftHand).toEqual([458, 576]); expect(angle(c.rig.joints.leftShoulder, c.rig.joints.leftHand)).toBeCloseTo(angle(RIG.joints.leftShoulder, RIG.joints.leftHand), 5);
});
