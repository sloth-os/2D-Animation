import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { Headless } from '../server/headless.ts';
import type { Pixels } from '../src/engine/cutout.ts';
import { newAsset } from '../src/engine/defaults.ts';
import type { Dab, Rig } from '../src/engine/rig/bones.ts';
import { eyeball } from '../src/engine/rig/eyes.ts';
import { findFace, settle } from '../src/engine/rig/face.ts';
import { joined, lookAt, MOODS, PLAIN, setLook, turnPlace, type FaceKey, type Look } from '../src/engine/rig/look.ts';
import { BONES } from '../src/engine/rig/parts.ts';
import { bonesFor, drawPuppet, faceFor, fit, partsOf, placed, under, type Puppet } from '../src/engine/rig/puppet.ts';
import { sanitize } from '../src/engine/sanitize.ts';
import { swapAsset } from '../src/state/swap.ts';
import { allTools, runTool } from '../src/tools/registry.ts';

const W = 400, H = 640, sheet = (w: number, h: number) => { const c = createCanvas(w, h); return { canvas: c as never, ctx: c.getContext('2d') as never }; };
/** A drawn bear: brown head with ears, white eyes with dark irises, black nose, a mouth, and a body with arms and legs. */
function bear(x: SKRSContext2D, side = 0) {
  const ball = (cx: number, cy: number, rx: number, ry: number, fill: string, line = 4) => { x.fillStyle = fill; x.strokeStyle = '#2a1810'; x.lineWidth = line; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); if (line) x.stroke(); }, limb = (a: number[], b: number[], wide: number) => { x.lineCap = 'round'; for (const [w, c] of [[wide + 7, '#2a1810'], [wide, '#a8683a']] as const) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } };
  limb([200, 260], [200, 310], 50);   limb([172, 460], [160, 600], 44); limb([228, 460], [240, 600], 44); ball(200, 390, 74, 100, '#3c6ea8'); limb([140, 330], [84, 450], 30); limb([260, 330], [316, 450], 30);
  ball(118, 88, 28, 28, '#a8683a'); ball(282, 88, 28, 28, '#a8683a'); ball(200, 170, 110, 102, '#a8683a');
  for (const e of [160 + side, 240 + side]) { ball(e, 150, 22, 24, '#fbf8f2', 3); ball(e + 4, 152, 11, 11, '#2b1a12', 0); } ball(200 + side * 1.4, 200, 15, 11, '#15100e', 0); x.strokeStyle = '#2a1810'; x.lineWidth = 4; x.beginPath(); x.arc(200 + side * 1.4, 204, 30, 0.5, 2.64); x.stroke();
}
const paint = (fn: (x: SKRSContext2D) => void, w = W, h = H) => { const c = createCanvas(w, h), x = c.getContext('2d'); fn(x); return { png: new Uint8Array(c.toBuffer('image/png')), pixels: x.getImageData(0, 0, w, h) as never as Pixels }; };
const drawn = paint((x) => bear(x)), seen = findFace(drawn.pixels)!, JOINTS = { head: [200, 68], neck: [200, 285], hips: [200, 465], leftShoulder: [260, 330], leftElbow: [288, 390], leftHand: [316, 450], rightShoulder: [140, 330], rightElbow: [112, 390], rightHand: [84, 450], leftHip: [228, 470], leftKnee: [234, 535], leftFoot: [240, 600], rightHip: [172, 470], rightKnee: [166, 535], rightFoot: [160, 600] } as unknown as Rig['joints'];
const RIG: Rig = { size: [W, H], kind: 'figure', facing: 'front', behind: ['leftLeg', 'rightLeg'], still: [], tails: [], joints: JOINTS, eyes: seen?.eyes ?? [], mouth: seen?.mouth ?? null, face: seen?.face };
const puppet = (over: Partial<Puppet> = {}): Puppet => ({ type: 'puppet', assetId: 'a', width: W, height: H, rig: RIG, acts: [{ frame: 0, act: 'still', strength: 1, speed: 1 }], poses: [], life: 0, hold: 1, ...over });
const key = {}, show = (l: Partial<Look> = {}, c = puppet(), open = 0) => { const out = createCanvas(W, H), x = out.getContext('2d'); x.translate(W / 2, H / 2); drawPuppet(x as never, c, partsOf(key, c.rig, () => drawn.pixels), bonesFor(c, 0, 24, []), { look: joined(PLAIN, l), open, round: 0 }, sheet); return x.getImageData(0, 0, W, H).data; };
const dark = (d: ArrayLike<number>, x0: number, y0: number, x1: number, y1: number, most = 60) => { let x = 0, y = 0, n = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * W + u) * 4; if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] < most * 3) { x += u; y += v; n++; } } return { x: x / n, y: y / n, n }; };
const unlike = (a: ArrayLike<number>, b: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 3] - b[i + 3]) > 60) n++; return n / (a.length / 4); };

it('finds the eyes, the nose, the mouth and the head of a drawn animal, and none on its back', () => {
  expect(seen).not.toBeNull(); const [a, b] = seen.eyes; expect(Math.hypot(a.at[0] - 160, a.at[1] - 150)).toBeLessThan(5); expect(Math.hypot(b.at[0] - 240, b.at[1] - 150)).toBeLessThan(5); expect(a.size).toBeGreaterThan(17); expect(a.size).toBeLessThan(30);
  expect(Math.hypot(seen.face.nose[0] - 200, seen.face.nose[1] - 200)).toBeLessThan(9); expect(Math.abs(seen.mouth.at[1] - 230)).toBeLessThan(12); expect(Math.hypot(seen.face.at[0] - 200, seen.face.at[1] - 170)).toBeLessThan(25); expect(Math.abs(seen.face.size[0] - 110)).toBeLessThan(12);
  const back = paint((x) => { bear(x); x.fillStyle = '#a8683a'; x.beginPath(); x.ellipse(200, 170, 106, 98, 0, 0, 7); x.fill(); }); expect(findFace(back.pixels)).toBeNull();
  const ball = eyeball(drawn.pixels, a.at, a.size)!; expect(Math.hypot(ball.iris.at[0] - 164, ball.iris.at[1] - 152)).toBeLessThan(3); expect(Math.abs(ball.iris.r - 11)).toBeLessThan(2.5);
});

it('turns the head: the nose goes far, the rim stays, and nothing folds over', () => {
  const f = seen.face, [cx, cy] = f.at, [rx, ry] = f.size; for (const turn of [-40, -20, 20, 40]) { const nose = turnPlace(f, ...f.nose, turn, 0)[0]; expect(Math.sign(nose)).toBe(Math.sign(turn)); expect(Math.abs(nose)).toBeGreaterThan(Math.abs(turn) * 0.9); expect(Math.abs(turnPlace(f, cx + rx, cy, turn, 0)[0])).toBeLessThan(2);
    for (const v of [-0.6, -0.2, 0, 0.3, 0.6]) { let was = -1e9; for (let u = -1; u <= 1.001; u += 0.05) { const x = cx + u * rx, now = x + turnPlace(f, x, cy + v * ry, turn, 0)[0]; expect(now).toBeGreaterThan(was); was = now; } } }
  expect(turnPlace(f, ...f.nose, 0, 25)[1]).toBeGreaterThan(8); expect(turnPlace(f, cx, cy + ry * 1.6, 40, 25)).toEqual([0, 0].map((v) => expect.closeTo(v, 1)));
  const still = show(), right = show({ turn: 35 }), left = show({ turn: -35 }), n = (d: ArrayLike<number>) => dark(d, 120, 186, 290, 214, 40).x; expect(n(right) - n(still)).toBeGreaterThan(25); expect(n(still) - n(left)).toBeGreaterThan(25);
  // The body stays where it is.
  const low = (d: ArrayLike<number>) => Array.from(d).slice(W * 330 * 4); expect(unlike(low(right), low(still))).toBeLessThan(0.004);
});

it('looks about, blinks, and changes its look, each time the same', () => {
  const eye = (l: Partial<Look>) => dark(show(l), 136, 124, 184, 178, 50), plain = eye({}); expect(eye({ x: 1 }).x - plain.x).toBeGreaterThan(3); expect(plain.x - eye({ x: -1 }).x).toBeGreaterThan(5); expect(eye({ y: 1 }).y - plain.y).toBeGreaterThan(3);
  const white = (d: ArrayLike<number>) => { let n = 0; for (let y = 126; y < 176; y++) for (let x = 138; x < 184; x++) { const i = (y * W + x) * 4; if (d[i] > 225 && d[i + 2] > 215) n++; } return n; }; expect(white(show())).toBeGreaterThan(500); expect(white(show({ lids: 0 }))).toBeLessThan(25); expect(white(show({ lids: 0.5 }))).toBeLessThan(white(show()) * 0.75);
  const red = (d: ArrayLike<number>) => { let n = 0; for (let y = 225; y < 285; y++) for (let x = 165; x < 235; x++) { const i = (y * W + x) * 4; if (d[i] > 90 && d[i + 1] < 95 && d[i] > d[i + 1] * 1.9) n++; } return n; }; expect(red(show({ open: 1 }))).toBeGreaterThan(red(show()) + 150); expect(red(show({}, puppet(), 1))).toBeGreaterThan(red(show()) + 150);
  for (const [name, m] of Object.entries(MOODS)) if (name !== 'plain') expect(unlike(show(m), show()), name).toBeGreaterThan(0.0005); expect(Buffer.compare(Buffer.from(show(MOODS.sly)), Buffer.from(show(MOODS.sly)))).toBe(0);
});

it('goes over from look to look, and sets one so that it is there at the playhead', () => {
  const keys: FaceKey[] = []; setLook(keys, 0, 24, { smile: 1 }); setLook(keys, 48, 24, { turn: 30 }); expect(keys).toHaveLength(2); expect(lookAt(keys, 0, false).smile).toBe(1); expect(lookAt(keys, 30, false).turn).toBe(0); expect(lookAt(keys, 48, false)).toMatchObject({ turn: 30, smile: 1 }); const half = lookAt(keys, 45, false).turn; expect(half).toBeGreaterThan(2); expect(half).toBeLessThan(28);
  setLook(keys, 48, 24, { nod: 99 }); expect(keys).toHaveLength(2); expect(lookAt(keys, 60, false).nod).toBe(30); setLook(keys, 20, 24, { x: 1 }); expect(keys.map((k) => k.frame + k.over)).toEqual([0, 20, 48]); expect(lookAt(keys, 45, true).lids).toBeLessThan(0.7);
  const c = puppet({ life: 1, acts: [{ frame: 0, act: 'no', strength: 1, speed: 1 }], looks: [{ frame: 0, over: 0, ease: 'inOut', look: { ...PLAIN, smile: 0.5 } }] }), turns = Array.from({ length: 48 }, (_, f) => faceFor(c, f, 24).turn); expect(Math.max(...turns)).toBeGreaterThan(12); expect(Math.min(...turns)).toBeLessThan(-12); expect(faceFor(c, 5, 24).smile).toBeCloseTo(0.5); expect(faceFor(puppet({ life: 1, rig: { ...RIG, face: null } }), 5, 24)).toMatchObject({ turn: 0, smile: 0 });
});

it('paints weights: more, less and even, on the part that is named', () => {
  const chest = BONES.indexOf('chest'), arm = BONES.indexOf('leftArm'), cut = partsOf(key, RIG, () => drawn.pixels), pull = (dabs: Dab[], part: string, bone: number, x: number, y: number) => { const p = fit(cut, { ...RIG, dabs }).parts.find((q) => q.name === part)!; let best = 1e9, out = 0; for (let i = 0; i < p.at.length / 2; i++) { const d = Math.hypot(p.at[i * 2] - x, p.at[i * 2 + 1] - y); if (d < best) { best = d; out = 0; let sum = 0; for (let q = i * 4; q < i * 4 + 4; q++) { sum += p.pull[q]; if (p.bone[q] === bone) out += p.pull[q]; } expect(sum).toBeCloseTo(1, 4); } } return out; };
  const at: [number, number] = [230, 380], dab = (way: Dab['way'], bone: string, more: Partial<Dab> = {}): Dab => ({ way, bone, points: [at], size: 40, strength: 1, ...more }); expect(pull([], 'body', arm, ...at)).toBe(0); expect(pull([dab('more', 'leftArm')], 'body', arm, ...at)).toBeGreaterThan(0.9); expect(pull([dab('more', 'leftArm', { part: 'leftArm' })], 'body', arm, ...at)).toBe(0); expect(pull([dab('more', 'leftArm')], 'body', arm, 160, 440)).toBe(0);
  const was = pull([], 'body', chest, ...at); expect(was).toBeGreaterThan(0.1); expect(pull([dab('less', 'chest')], 'body', chest, ...at)).toBeLessThan(was * 0.2); const some = pull([dab('more', 'leftArm')], 'body', arm, 262, 380), soft = pull([dab('more', 'leftArm'), dab('even', 'hips', { size: 90 })], 'body', arm, ...at); expect(some).toBeLessThan(0.9); expect(soft).toBeLessThan(0.95); expect(pull([dab('more', 'nose')], 'body', arm, ...at)).toBe(0);
  // Painted cloth goes with the arm, and a place on the bent figure leads back to the drawing.
  const up = puppet({ rig: { ...RIG, dabs: [dab('more', 'leftArm')] }, poses: [{ frame: 0, ease: 'inOut', turns: { leftArm: 0.6 } }] }), order = placed(up, cut, bonesFor(up, 0, 24, []), PLAIN, [1, 0, 0, 1, 0, 0]), body = order.find((q) => q.part.name === 'body')!; let i = 0, best = 1e9; for (let k = 0; k < body.at.length / 2; k++) { const d = Math.hypot(body.part.at[k * 2] - at[0], body.part.at[k * 2 + 1] - at[1]); if (d < best) { best = d; i = k; } }
  const moved: [number, number] = [body.at[i * 2], body.at[i * 2 + 1]]; expect(Math.hypot(moved[0] - at[0], moved[1] - at[1])).toBeGreaterThan(15); const back = under(order, ...moved, 'body')!; expect(back.part).toBe('body'); expect(Math.hypot(back.at[0] - body.part.at[i * 2], back.at[1] - body.part.at[i * 2 + 1])).toBeLessThan(0.5); expect(under(order, 5, 5)).toBeNull();
});

it('leaves arms alone that were seen in a face', () => { const r = structuredClone(RIG); r.joints.leftShoulder = [220, 150]; r.joints.leftElbow = [240, 180]; settle(r); expect(r.still).toEqual(['leftArm']); });

it('does it all through the tools, and keeps it in the file', async () => {
  const h = await Headless.open(join(await mkdtemp(join(tmpdir(), 'face-')), 'a.2dfilm')), run = (name: string, args: Record<string, unknown> = {}) => runTool(allTools, name, args, h), t = async (name: string, args: Record<string, unknown> = {}) => { const r = await run(name, args); if (r.isError) throw new Error(r.text); return JSON.parse(r.text); };
  const asset = await h.add(drawn.png, { name: 'Bear', kind: 'image', mime: 'image/png', provenance: { origin: 'imported' } }), made = await t('rig_picture', { scene: 1, asset: asset.id, name: 'Bo', x: 300, y: 400, height: 500 }); expect(made.face.eyes).toHaveLength(2); const content = () => h.store.project.scenes[0].layers.find((l) => l.name === 'Bo')!.content as Puppet; expect(content().rig.face).toBeTruthy();
  await t('act_face', { scene: 1, layer: 'Bo', cues: [{ at: 0.5, mood: 'happy', turn: 20 }, { at: 1.5, look_x: -1, takes: 0.5 }, { at: 2, mood: 'sad' }] }); const l = content().looks!; expect(l).toHaveLength(3); expect(l[1].look).toMatchObject({ x: -1, turn: 20, smile: 0.8 }); expect(l[2].look).toMatchObject({ turn: 20, smile: -0.7, brows: 0.1 }); expect(l[1].over).toBe(Math.round(0.5 * h.store.project.fps));
  expect((await t('paint_weights', { scene: 1, layer: 'Bo', strokes: [{ way: 'more', bone: 'left_arm', points: [[230, 380], [240, 400]], size: 30 }, { way: 'even', points: [[200, 300]], size: 40, part: 'body' }] })).strokes).toBe(2); expect((await run('paint_weights', { scene: 1, layer: 'Bo', strokes: [{ way: 'more', bone: 'wing', points: [[1, 1]], size: 5 }] })).text).toContain('There is no bone "wing"');
  const again = sanitize(JSON.parse(JSON.stringify(h.store.project))); expect(again.scenes[0].layers.at(-1)!.content).toEqual(h.store.project.scenes[0].layers.at(-1)!.content); expect((await t('get_scene', { scene: 1 })).layers.at(-1)).toMatchObject({ face: true }); await h.renderFrame(0, 20, 320);
  await t('adjust_rig', { scene: 1, layer: 'Bo', face: { x: 200, y: 170, width: 0, height: 0, nose_x: 200, nose_y: 200 } }); expect(content().rig.face).toBeNull(); expect((await run('act_face', { scene: 1, layer: 'Bo', cues: [{ at: 0, turn: 5 }] })).text).toContain('No face is known'); await t('adjust_rig', { scene: 1, layer: 'Bo', face: { x: 200, y: 170, width: 220, height: 200, nose_x: 200, nose_y: 200 } }); expect(content().rig.face).toMatchObject({ size: [110, 100] });
  // A figure from before faces were known is looked at when its face is first asked for.
  h.store.update('Older film', (d) => { const c = d.scenes[0].layers.find((l) => l.name === 'Bo')!.content as Puppet; delete c.rig.face; c.rig.eyes = []; }); await t('act_face', { scene: 1, layer: 'Bo', cues: [{ at: 0, turn: 5 }] }); expect(content().rig.face).toBeTruthy(); expect(content().rig.eyes).toHaveLength(2); expect((await t('adjust_rig', { scene: 1, layer: 'Bo', find_face: true })).face.eyes).toHaveLength(2);
  await t('adjust_rig', { scene: 1, layer: 'Bo', face: { x: 200, y: 170, width: 220, height: 200, nose_x: 200, nose_y: 200 } });
  // A new drawing of twice the size keeps its face and its painting.
  const old = h.store.project.assets.find((a) => a.id === content().assetId)!, twice = newAsset({ name: 'B', kind: 'image', mime: 'image/png', size: 1, provenance: { origin: 'imported' }, width: content().rig.size[0] * 2, height: content().rig.size[1] * 2 }), copy = structuredClone(h.store.project); swapAsset(copy as never, old, twice); const big = copy.scenes[0].layers.at(-1)!.content as Puppet; expect(big.rig.face!.size).toEqual([220, 200]); expect(big.rig.dabs![0]).toMatchObject({ size: 60, points: [[460, 760], [480, 800]] });
  const bad = JSON.parse(JSON.stringify(h.store.project)); Object.assign(bad.scenes[0].layers.at(-1).content, { looks: [{ frame: 3, look: { turn: 900, smile: 'x' } }, 4] }); Object.assign(bad.scenes[0].layers.at(-1).content.rig, { face: { at: 'x', size: [-5, 1e9] }, dabs: [{ bone: 'wing', points: [[1, 2]] }, { bone: 'head', points: [[1, 2]], size: 'x', strength: 9 }] }); const c = sanitize(bad).scenes[0].layers.at(-1)!.content as Puppet; expect(c.looks!.find((k) => k.frame === 3)!.look).toMatchObject({ turn: 40, smile: 0, lids: 1 }); expect(c.rig.dabs).toEqual([{ bone: 'head', way: 'more', points: [[1, 2]], size: 20, strength: 1 }]); expect(c.rig.face!.size).toEqual([2, 8192]); await h.flush(); h.close();
}, 90_000);
