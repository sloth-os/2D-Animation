import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { solve } from '../src/engine/space/body.ts';
import type { Beat } from '../src/engine/space/act.ts';
import { momentsAt, newShot, putSpace, readied, spaceAt, type Space } from '../src/engine/space/index.ts';
import { heard } from '../src/engine/space/direct.ts';
import { degreesOf, framed, jointsFrom, jointsOf, partsOf, readBvh, takeOf, WIDE, writeBvh } from '../src/engine/space/mocap.ts';
import { dot, len, sub, turned, type V3 } from '../src/engine/space/vec.ts';
import { depthInNode, poseInNode } from '../src/pose/node.ts';
import { motionInDepth } from '../src/pose/rigging.ts';
import { allTools, runTool } from '../src/tools/registry.ts';
import { host } from './help.ts';

const fight = (beats: Partial<Beat>[], o: Partial<Space> = {}): Space => Object.freeze(cleanSpace(newSpace(1280, 720, { hold: 1, fighters: [newFighter({ id: 'a', name: 'A', at: [-1.6, 0], facing: 90 }), newFighter({ id: 'b', name: 'B', cast: 'rival', at: [1.6, 0], facing: -90 })], beats: beats.map((b, i) => ({ id: `b${i}`, frame: 0, who: 'a', do: 'cross', ...b })), ...o }), 1280, 720));
const bodies = (s: Space, id: string, from: number, n: number) => Array.from({ length: n }, (_, i) => momentsAt(s, from + i).get(id)!.body);
/** A walk on the spot with other names, inches, z up front and the channels in another order, as some programs write it. */
const FOREIGN = (() => {
  const J = (name: string, off: string, kids: string, end = false): string => `${name ? `JOINT ${name}` : 'End Site'}\n{\nOFFSET ${off}\n${name ? 'CHANNELS 3 Zrotation Xrotation Yrotation\n' : ''}${kids}${end ? 'End Site\n{\nOFFSET 0 -1 3\n}\n' : ''}}\n`;
  const leg = (s: string, x: number) => J(`${s}Hip`, `${x} -2 0`, J(`${s}Knee`, '0 -17 0', J(`${s}Ankle`, '0 -16 0', J(`${s}Toe`, '0 -2 5', '', true)))), arm = (s: string, d: number) => J(`${s}Collar`, `${d} 7 0`, J(`${s}Shoulder`, `${d * 5} 0 0`, J(`${s}Elbow`, `${d * 11} 0 0`, J(`${s}Wrist`, `${d * 10} 0 0`, '', true))));
  const text = `HIERARCHY\nROOT Hips\n{\nOFFSET 0 0 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${J('Chest', '0 5 0', J('Chest2', '0 6 0', J('Neck', '0 9 0', J('Head', '0 4 0', '', true)) + arm('Left', 1) + arm('Right', -1)))}${leg('Left', 4)}${leg('Right', -4)}}\nMOTION\nFrames: 61\nFrame Time: 0.0166667\n`;
  const names = [...text.matchAll(/(?:ROOT|JOINT) (\w+)/g)].map((m) => m[1]), rows: string[] = []; for (let f = 0; f < 61; f++) { const w = Math.sin((f / 60) * Math.PI * 2), v: number[] = [10, 37 - Math.max(0, w) * 0.6, 3]; for (const n of names) { const r: V3 = [0, 0, 0]; if (n === 'LeftHip') r[1] = -40 * Math.max(0, w); if (n === 'LeftKnee') r[1] = 70 * Math.max(0, w); if (n === 'RightHip') r[1] = -40 * Math.max(0, -w); if (n === 'RightKnee') r[1] = 70 * Math.max(0, -w); if (n === 'LeftShoulder') r[0] = -75; if (n === 'RightShoulder') r[0] = 75; if (n === 'Head') r[2] = 30 * w; v.push(...r); } rows.push(v.join('\t')); } return text + rows.join('\n');
})();

describe('Recorded movements', () => {
  it('finds the degrees of any turn again, without a jump between frames', () => {
    let was: V3 | undefined; for (let i = 0; i < 90; i++) { const t = turned(i * 4, Math.sin(i / 9) * 130, i * 7 - 200), d = degreesOf(t, was), u = turned(...d); for (const k of [0, 1, 2]) expect(dot(t[k], u[k])).toBeGreaterThan(0.99999); if (was) for (const k of [0, 1, 2]) expect(Math.abs(d[k] - was[k])).toBeLessThan(95); was = d; }
  });
  it('gives a fight as motion capture and takes it back within two centimetres', () => {
    const s = fight([{ frame: 24 }, { frame: 60, do: 'roundhouse' }, { frame: 100, do: 'backflip' }, { frame: 145, do: 'spin_kick' }]), was = bodies(s, 'a', 0, 180), b = readBvh(writeBvh(was, 24)); expect(b.frames).toBe(180); expect(b.fps).toBeCloseTo(24, 2);
    const hand = b.names.indexOf('LeftHand'); for (const f of [0, 60, 101, 145]) expect(len(sub(b.at(f).p[hand].map((x) => x / 100) as V3, was[f].arms[0].wrist))).toBeLessThan(0.04);
    const take = takeOf({ id: 't', name: 'x', from: 'bvh', joints: jointsOf(b), fps: b.fps, ground: 'keep' }), build = s.fighters[0].build; expect(take.frames.every((q) => q.length === WIDE && q.every(Number.isFinite))).toBe(true);
    was.forEach((w, f) => { const n = solve(build, framed(take, f, build, [was[0].hips[0], was[0].hips[2]], take.frames[0][3], [0, 0])); for (const [x, y] of [[w.head, n.head], [w.arms[0].wrist, n.arms[0].wrist], [w.arms[1].elbow, n.arms[1].elbow], [w.legs[0].knee, n.legs[0].knee], [w.legs[1].ankle, n.legs[1].ankle]] as const) expect(len(sub(x, y)), `frame ${f}`).toBeLessThan(0.02); });
  });
  it('understands other names, measures and orders', () => {
    const b = readBvh(FOREIGN), m = partsOf(b), n = (i: number) => b.names[i]; expect([n(m.hips), n(m.upper[0]), n(m.fore[1]), n(m.hands[0]), n(m.thigh[0]), n(m.shin[1]), n(m.feet[0]), n(m.toe[0])]).toEqual(['Hips', 'LeftShoulder', 'RightElbow', 'LeftWrist', 'LeftHip', 'RightKnee', 'LeftAnkle', 'LeftToe']);
    const take = takeOf({ id: 't', name: 'walk', from: 'bvh', joints: jointsOf(b), fps: b.fps }), build = newFighter({ id: 'a' }).build; expect(take.frames.length).toBe(25); const at = (f: number) => solve(build, framed(take, f, build, [0, 0], 0, [0, 0])), up = at(6), other = at(18);
    // A quarter of the way the left knee is up in front, and the right foot stands on the ground.
    expect(up.legs[0].knee[1]).toBeGreaterThan(up.legs[1].knee[1] + 0.04 * build.height); expect(up.legs[0].knee[2]).toBeGreaterThan(0.15 * build.height); expect(Math.abs(up.legs[1].ankle[1] - 0.045 * build.height)).toBeLessThan(0.02); expect(other.legs[1].knee[1]).toBeGreaterThan(other.legs[0].knee[1] + 0.04 * build.height); expect(up.arms[0].wrist[1]).toBeLessThan(up.arms[0].shoulder[1] - 0.2 * build.height); expect(up.headTurn[2][0]).toBeGreaterThan(0.3);
    expect(() => readBvh('hello')).toThrow(/not a BVH/); expect(() => partsOf({ names: ['a', 'b'], parents: [-1, 0], rest: b.rest })).toThrow(/No joint was found for hips/);
  });
  it('lets anybody do it where they stand, turned to the other one, mirrored, faster, and struck by it', () => {
    const src = fight([{ frame: 24, do: 'roundhouse' }]), take = takeOf({ id: 'k', name: 'Kick', from: 'hand', joints: bodies(src, 'a', 8, 34).map(jointsFrom), fps: 24, ground: 'keep' });
    const s = fight([{ frame: 20, who: 'b', do: 'perform', take: 'k', to: 'a' }, { frame: 37, who: 'a', do: 'struck', to: 'b', power: 2.2, result: 'felled' }], { takes: [take] }), t = readied(s).fight.tracks.get('b')!; expect(t.keys.length).toBeGreaterThan(30); const m = momentsAt(s, 36).get('b')!.body, raised = Math.max(m.legs[0].ankle[1], m.legs[1].ankle[1]); expect(raised).toBeGreaterThan(0.6); expect(m.hips[0]).toBeLessThan(1); expect(m.hips[0]).toBeGreaterThan(-0.4); expect(m.hipsTurn[2][0]).not.toBeCloseTo(1, 1);
    expect(momentsAt(s, 100).get('a')!.body.head[1]).toBeLessThan(0.4); const blows = heard(s).filter((q) => q.name === 'Blow'); expect(blows.map((q) => Math.round(q.frame))).toEqual([37]); expect(heard(s).filter((q) => q.name === 'Swing')).toEqual([]);
    const side = (o: Partial<Beat>) => { const q = fight([{ frame: 0, who: 'a', do: 'perform', take: 'k', goal: [0, 0], ...o }], { takes: [take] }); return (f: number) => momentsAt(q, f).get('a')!.body; }, plain = side({}), other = side({ mirror: true }), fast = side({ pace: 2 }); expect(len(sub(plain(16).legs[1].ankle, plain(16).hips))).toBeCloseTo(len(sub(other(16).legs[0].ankle, other(16).hips)), 2); expect(len(sub(fast(8).legs[1].ankle, plain(16).legs[1].ankle))).toBeLessThan(0.08);
  });
  it('works through the tools', async () => {
    const h = host(), go = async (n: string, a: object) => { const r = await runTool(allTools, n, { scene: 1, ...a }, h as never); if (r.isError) throw new Error(r.text); return r.text; }; await go('stage_fight', { fighters: [{ name: 'Kai' }, { name: 'Ren' }], beats: [{ at: 1, who: 'Kai', does: 'uppercut' }] });
    expect(JSON.parse(await go('exchange_motion', { bvh: FOREIGN, name: 'Walk', who: 'Ren', at: 2 }))).toMatchObject({ movement: 'Walk', seconds: 1.04, done_by: 'Ren' }); expect(JSON.parse(await go('exchange_motion', { keep: 'Kai', from: 0.6, to: 1.4, name: 'Upper' })).movement).toBe('Upper'); await go('change_fight', { add_beats: [{ at: 3, who: 'Ren', does: 'perform', movement: 'upper', speed: 0.5 }] });
    const got = JSON.parse(await go('get_fight', {})); expect(got.movements.map((m: { name: string }) => m.name)).toEqual(['Walk', 'Upper']); expect(got.beats.filter((b: { does: string }) => b.does === 'perform').map((b: { movement: string }) => b.movement)).toEqual(['Walk', 'Upper']); expect(await go('exchange_motion', { give: 'Ren', from: 0, to: 1 })).toMatch(/^HIERARCHY\nROOT Hips[\s\S]*Frames: 24\n/);
    await expect(go('exchange_motion', { bvh: 'nothing' })).rejects.toThrow(/not a BVH/); await expect(go('change_fight', { add_beats: [{ at: 3, who: 'Ren', does: 'perform', movement: 'swim' }] })).rejects.toThrow(/Say which movement: Walk, Upper/);
  });
});

/** A film of somebody who fights, as a camera that stands still sees it, and what their joints really do. */
function filmed(frames: number) {
  const W = 480, H = 400, s = cleanSpace(newSpace(W, H, { hold: 1, line: 1.5, impact: false, shake: 0, trails: 0, rush: false, fighters: [{ ...newFighter({ id: 'a', name: 'A', facing: 0, build: { height: 1.75 } }), at: [0, 0] }] as Space['fighters'], beats: [{ id: '1', frame: 16, who: 'a', do: 'cross' }, { id: '2', frame: 38, who: 'a', do: 'front_kick' }], shots: [newShot({ id: 's', view: 'free', at: [2.6, 1.3, 4.5], look: [0, 0.95, 0], lens: 48 })], place: { ground: 'plain', groundColor: '#b9b2a6', sky: 'plain', top: '#dcd8d0', bottom: '#dcd8d0', far: '#cccccc' } }), W, H); Object.freeze(s);
  const c = createCanvas(W, H), g = c.getContext('2d');
  return { truth: (f: number) => jointsFrom(momentsAt(s, f).get('a')!.body), async *pictures() { for (let f = 0; f < frames; f++) { g.setTransform(1, 0, 0, 1, W / 2, H / 2); putSpace(g as never, spaceAt(s, f)); yield { data: g.getImageData(0, 0, W, H).data as unknown as Uint8ClampedArray, width: W, height: H }; } } };
}
describe('a person in a video', () => {
  it('is copied in depth, and a fighter does the same', async () => {
    const film = filmed(56), { joints, fps } = await motionInDepth({ pixels: () => Promise.reject(new Error('no')), model: poseInNode, depth: depthInNode, pictures: film.pictures }, { id: 'v', seconds: 56 / 24 }); expect(fps).toBe(24); expect(joints).toHaveLength(56);
    const t = takeOf({ id: 't', name: 'T', from: 'video', joints, fps }); expect(t.frames).toHaveLength(56);
    // How high the kicking foot goes is seen from any side: high at the kick, low before it.
    const foot = (f: number) => Math.max(...joints[f].ankles.map((a) => a[1])) - Math.min(...joints[f].ankles.map((a) => a[1])), real = (f: number) => { const a = film.truth(f).ankles; return Math.abs(a[0][1] - a[1][1]); }; expect(foot(38)).toBeGreaterThan(0.45); expect(foot(4)).toBeLessThan(0.3); expect(Math.abs(foot(38) - real(38))).toBeLessThan(0.35);
  }, 60000);
  it('says so when nobody can be seen', async () => { const empty = async function* () { for (let i = 0; i < 4; i++) yield { data: new Uint8ClampedArray(200 * 200 * 4).fill(200), width: 200, height: 200 }; }; await expect(motionInDepth({ pixels: () => Promise.reject(new Error('no')), model: poseInNode, depth: depthInNode, pictures: empty }, { id: 'v', seconds: 1 })).rejects.toThrow(/No person could be followed/); }, 30000);
});
