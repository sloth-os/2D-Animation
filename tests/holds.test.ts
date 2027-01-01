import { describe, expect, it } from 'vitest';
import type { Beat } from '../src/engine/space/act.ts';
import { solve, type Body } from '../src/engine/space/body.ts';
import { cleanSpace, newFighter, newSpace } from '../src/engine/space/clean.ts';
import { heard, judged } from '../src/engine/space/direct.ts';
import { momentsAt, readied, spaceAt, type Space } from '../src/engine/space/index.ts';
import { ACTS, ATTACKS } from '../src/engine/space/moves.ts';
import { PAIRS } from '../src/engine/space/together.ts';
import { len, sub, type V3 } from '../src/engine/space/vec.ts';
import { weaponOf } from '../src/engine/space/wear.ts';

const fight = (beats: Partial<Beat>[], o: Partial<Space> = {}, armed = false): Space => Object.freeze(cleanSpace(newSpace(1280, 720, { hold: 1, shake: 0, fighters: [newFighter({ id: 'a', name: 'A', at: [-1, 0], facing: 90, ...(armed && { cast: 'swordsman' }) } as never), newFighter({ id: 'b', name: 'B', cast: armed ? 'swordsman' : 'rival', at: [1, 0], facing: -90 } as never)], beats: beats.map((b, i) => ({ id: `b${i}`, who: 'a', to: 'b', frame: 40, do: 'jab', ...b })) as Beat[], ...o }), 1280, 720));
const body = (s: Space, id: string, f: number): Body => momentsAt(s, f).get(id)!.body, joints = (b: Body): V3[] => [b.hips, b.neck, b.head, ...b.arms.flatMap((a) => [a.elbow, a.wrist]), ...b.legs.flatMap((l) => [l.knee, l.ankle])];
/** The furthest any joint goes in one frame, in metres, and how deep it ever is in the ground. */
function calm(s: Space, last: number) { let fast = 0, deep = 0, when = ''; for (const id of ['a', 'b']) { let was: V3[] | null = null; for (let f = 0; f <= last; f++) { const now = joints(body(s, id, f)); if (now.some((p) => p.some((v) => !Number.isFinite(v)))) throw new Error(`${id} at ${f} is nowhere`); now.forEach((p, i) => { deep = Math.min(deep, p[1]); if (was && i < 3) { const d = len(sub(p, was[i])); if (d > fast) { fast = d; when = `${id} joint ${i} at ${f}`; } } }); was = now; } } return { fast, deep, when }; }

describe('moves that two people do together', () => {
  for (const name of Object.keys(PAIRS) as (keyof typeof PAIRS)[]) it(`${name}: hands stay where they hold, and nobody jumps from place to place`, () => {
    for (const mirror of [false, true]) {
      const s = fight([{ do: name, frame: 50, mirror }]), q = PAIRS[name]; const first = q.steps[0].at; let far = 0; for (const g of q.grasps) if (g.by === 'one' && g.part.includes('wrist') === false) for (let f = 50 + Math.max(first, g.from) + 4; f <= 50 + Math.min(-1, g.to) - 3; f++) { const A = body(s, 'a', f), B = body(s, 'b', f), hand = A.arms[(g.limb === 'left_hand') !== mirror ? 0 : 1].wrist, there = g.part === 'neck' ? B.neck : g.part === 'nape' ? B.head : g.part.endsWith('ankle') ? B.legs[(g.part === 'left_ankle') !== mirror ? 0 : 1].ankle : B.ribs; far = Math.max(far, len(sub(hand, there)) / B.size); }
      expect(far, name).toBeLessThan(g0(name)); const c = calm(s, 110); expect(c.fast, `${name}: ${c.when}`).toBeLessThan(0.9); expect(c.deep).toBeGreaterThan(-0.12);
      const end = body(s, 'b', 62); if (name !== 'knee' && name !== 'leg_throw') expect(end.hips[1]).toBeLessThan(0.35); expect(judged(s, 200).filter((x) => /misses|metres a second/.test(x))).toEqual([]);
    }
  });
  const g0 = (n: string) => (n === 'shoulder_throw' ? 0.32 : 0.14);
  it('every way a blow can end leaves two people who are somewhere sensible', () => {
    for (const armed of [false, true]) for (const [name, m] of Object.entries(ATTACKS)) { if ((m.limb === 'weapon') !== armed) continue; for (const result of ['hit', 'blocked', 'dodged', 'launched', 'slammed', 'felled', 'caught', 'clashed', 'disarmed'] as const) { const s = fight([{ do: name, frame: 44, result }], {}, armed), c = calm(s, 120); expect(c.fast, `${name} ${result}: ${c.when}`).toBeLessThan(1); expect(c.deep, `${name} ${result}`).toBeGreaterThan(-0.2); } }
  }, 60000);
  it('every other move does too', () => { for (const name of [...Object.keys(ACTS), 'dash', 'flurry', 'wall_flip', 'leap', 'pick_up']) { const s = fight([{ do: name, frame: 20, long: name === 'flurry' ? 30 : undefined }], { things: [{ id: 'w', name: 'Wall', kind: 'wall', at: [-4, 0, 0], size: [4, 3.2, 0.4], turn: 90, color: '#888888' }] as Space['things'] }), c = calm(s, 110); expect(c.fast, `${name}: ${c.when}`).toBeLessThan(name === "dash" ? 2 : 0.8); /* Who sits on an edge lets the legs hang below it. */ expect(c.deep, name).toBeGreaterThan(name === 'perch' ? -0.36 : -0.2); } }, 30000);
});
describe('a fight that goes on in the air', () => {
  const s = fight([{ do: 'uppercut', frame: 30, result: 'launched', power: 1.4 }, { do: 'cross', frame: 45 }, { do: 'axe_kick', frame: 60, result: 'slammed' }]);
  it('follows up there, and ends in the ground', () => { const stand = body(s, 'a', 0).hips[1]; for (const f of [45, 60]) { expect(body(s, 'b', f).hips[1]).toBeGreaterThan(stand + 0.4); expect(body(s, 'a', f).hips[1]).toBeGreaterThan(stand + 0.3); } expect(body(s, 'b', 72).hips[1]).toBeLessThan(0.4); const slams = readied(s).fight.events.filter((e) => e.kind === 'slam'); expect(slams).toHaveLength(1); expect(slams[0].f).toBeGreaterThan(61); expect(calm(s, 120).fast).toBeLessThan(0.95); });
});
describe('weapons', () => {
  it('meet halfway when both strike', () => { const s = fight([{ do: 'slash_side', frame: 40, result: 'clashed' }], {}, true), near = (f: number) => { const [p, q] = ['a', 'b'].map((id) => weaponOf(body(s, id, f), s.fighters.find((x) => x.id === id)!.wear)[0]); let m = 9; for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) m = Math.min(m, len(sub(p.grip.map((v, k) => v + ((p.tip[k] - v) * i) / 40) as V3, q.grip.map((v, k) => v + ((q.tip[k] - v) * j) / 40) as V3))); return m; }; for (const f of [44, 48, 52]) expect(near(f)).toBeLessThan(0.05); expect(len(sub(body(s, 'a', 70).hips, body(s, 'b', 70).hips))).toBeGreaterThan(len(sub(body(s, 'a', 44).hips, body(s, 'b', 44).hips)) + 1); });
  it('can be knocked away and picked up again', () => { const s = fight([{ do: 'slash_up', frame: 40, result: 'disarmed' }, { who: 'b', do: 'pick_up', frame: 70 }], {}, true), own = readied(s).fight.bare.get('b')!; expect(own).toHaveLength(1); expect(own[0].from).toBe(40); expect(own[0].to).toBeGreaterThan(74); expect(own[0].to).toBeLessThan(130); expect(heard(s).some((x) => x.name === 'Weapon sticks')).toBe(true); for (const f of [45, 66, own[0].to + 3]) expect(spaceAt(s, f, { only: 'b' }).length).toBeGreaterThan(10); });
});
describe('a wall', () => {
  it('is run up, and pushed off from', () => { const s = fight([{ do: 'wall_flip', frame: 20 }], { things: [{ id: 'w', name: 'Wall', kind: 'wall', at: [-4, 0, 0], size: [4, 3.2, 0.4], turn: 90, color: '#888888' }] as Space['things'] }); let high = 0, wall = 9; for (let f = 20; f < 80; f++) { const b = body(s, 'a', f); high = Math.max(high, b.hips[1]); wall = Math.min(wall, ...b.legs.map((l) => l.ankle[0] + 3.8)); } expect(high).toBeGreaterThan(1.7); expect(wall).toBeGreaterThan(-0.1); expect(wall).toBeLessThan(0.25); });
});
void solve;
