import { clamp } from '../anim.ts';
import { solve, type Body, type FaceKind, type Limb, type Pose } from './body.ts';
import { GUARD, LYING, type Step } from './moves.ts';
import { add, len, mul, on, sub, type V3 } from './vec.ts';
import type { Key, Track } from './act.ts';

/** Moves that two people do together: one holds the other, and carries them along. Frames count from the moment it hurts. */
const P = (from: Pose, o: Partial<Pose>): Pose => ({ ...from, ...o }), G = GUARD, RAD = Math.PI / 180;
/** A place on a body that a hand can hold. */
const PARTS = {
  neck: (b: Body): V3 => on(on(b.neck, b.chestTurn[1], 0.01 * b.size), b.chestTurn[2], 0.035 * b.size), nape: (b: Body): V3 => on(b.head, b.headTurn[2], -0.05 * b.size), left_lapel: (b: Body): V3 => add(on(b.ribs, b.chestTurn[1], 0.11 * b.size), add(mul(b.chestTurn[2], 0.075 * b.size), mul(b.chestTurn[0], 0.05 * b.size))), right_lapel: (b: Body): V3 => add(on(b.ribs, b.chestTurn[1], 0.11 * b.size), add(mul(b.chestTurn[2], 0.075 * b.size), mul(b.chestTurn[0], -0.05 * b.size))),
  left_wrist: (b: Body): V3 => b.arms[0].wrist, right_wrist: (b: Body): V3 => b.arms[1].wrist, left_ankle: (b: Body): V3 => b.legs[0].ankle, right_ankle: (b: Body): V3 => b.legs[1].ankle, back: (b: Body): V3 => on(b.ribs, b.chestTurn[2], -0.07 * b.size), belt: (b: Body): V3 => on(b.hips, b.hipsTurn[2], 0.08 * b.size),
};
export type Part = keyof typeof PARTS;
/** Who holds whom where: `by` is the one who began it, or the other one. What is carried goes where the hand goes. */
export interface Grasp { by: 'one' | 'other'; limb: Limb; part: Part; from: number; to: number; carry?: boolean }
/** How the other one goes along: the height of the hips is measured in the body of the one who throws. */
export interface Along { at: number; go: number; /** Degrees round the one who throws. */ way?: number; high: number; pose: Pose; ease?: Step['ease']; air?: boolean; face?: FaceKind; flat?: boolean; }
export interface Pair { steps: Step[]; other: Along[]; grasps: Grasp[] }

/** Somebody off their feet, turned over by so many degrees to the front, with the legs trailing where they would. */
export function tumble(deg: number, o: { legs?: [number, number]; bend?: [number, number]; hands?: Pose['hands']; chest?: V3; head?: V3; knees?: [number, number] } = {}): Pose {
  const leg = (i: 0 | 1): V3 => { const a = (deg + (o.legs?.[i] ?? 0)) * RAD, L = 0.5 * (o.bend?.[i] ?? 0.94); return [0.05, -Math.cos(a) * L, -Math.sin(a) * L]; };
  return P(G, { hips: [0, 0, 0], turn: [0, deg, 0], chest: o.chest ?? [0, 10, 0], head: o.head ?? [0, 0, 0], hands: o.hands ?? [[0.5, 0.2, 0.6], [0.5, 0.2, 0.6]], feet: [leg(0), leg(1)], toes: [[30, 0], [30, 0]], knees: o.knees ?? [0.2, 0.2] });
}
const down = P(LYING, { hips: [0, 0, 0], feet: LYING.feet.map((f) => [f[0], f[1] - 0.07, f[2]]) as [V3, V3] });

export const PAIRS: Record<'shoulder_throw' | 'choke_slam' | 'knee' | 'leg_throw', Pair> = {
  // The back turns in under the other one, who goes over the shoulder and comes down in front.
  shoulder_throw: {
    steps: [
      { at: -24, pose: P(G, { hips: [0, 0.47, 0.02], turn: [-20, 10, 0], chest: [0, 12, 0], head: [20, -14, 0], hands: [[0.0, 0.1, 0.85], [0.0, 0.0, 0.85]] }), ease: 'out', face: 'angry' },
      { at: -15, pose: P(G, { hips: [0, 0.37, 0.12], turn: [165, 22, 0], aim: 165, chest: [6, 14, 0], head: [10, -20, 0], hands: [[0.0, 0.3, 0.6], [-0.1, 0.5, 0.35]], elbows: [40, 50], feet: [[-0.07, 0, 0.1], [-0.07, 0, 0.12]], toes: [[0, 176], [10, -184]], knees: [0.3, 0.3] }), ease: 'inOut', face: 'angry' },
      { at: -8, pose: P(G, { hips: [0, 0.5, 0.16], turn: [178, 62, 0], aim: 178, chest: [4, 26, 0], head: [0, -26, 0], hands: [[0.0, 0.0, 0.8], [0.0, 0.1, 0.8]], elbows: [30, 40], feet: [[-0.07, 0, 0.1], [-0.07, 0, 0.12]], toes: [[0, 176], [0, -184]], knees: [0.1, 0.1] }), ease: 'inOut', face: 'shout' },
      { at: 0, pose: P(G, { hips: [0, 0.42, 0.12], turn: [182, 66, 0], aim: 182, chest: [0, 38, 0], head: [0, -30, 0], hands: [[0.0, -0.75, 0.6], [0.05, -0.7, 0.6]], elbows: [20, 20], feet: [[-0.07, 0, 0.1], [-0.07, 0, 0.12]], toes: [[0, 176], [0, -184]], knees: [0.3, 0.3] }), ease: 'in', face: 'shout' },
      { at: 9, pose: P(G, { hips: [0, 0.4, 0.12], turn: [180, 60, 0], aim: 180, chest: [0, 34, 0], head: [0, -20, 0], hands: [[0.0, -0.8, 0.5], [0.05, -0.75, 0.5]], elbows: [20, 20], feet: [[-0.07, 0, 0.1], [-0.07, 0, 0.12]], toes: [[0, 176], [0, -184]], knees: [0.3, 0.3] }), ease: 'out', face: 'angry' }],
    other: [
      { at: -24, go: 0.42, high: 0.5, pose: P(G, { hips: [0, 0, 0] }), face: 'wide' },
      { at: -15, go: 0.3, high: 0.53, pose: tumble(16, { legs: [-10, 4], hands: [[0.4, 0.2, 0.7], [0.1, 0.35, 0.8]], chest: [0, 8, 0] }), ease: 'inOut', face: 'wide' },
      { at: -8, go: 0.12, high: 0.76, pose: tumble(100, { legs: [-20, 16], bend: [0.9, 0.7], hands: [[0.7, 0.3, 0.4], [0.0, 0.5, 0.8]], chest: [0, 20, 0], head: [0, 20, 0] }), ease: 'in', air: true, face: 'hurt' },
      { at: -4, go: -0.16, high: 0.82, pose: tumble(178, { legs: [-26, 10], bend: [0.92, 0.75], hands: [[0.8, 0.2, 0.3], [0.0, 0.5, 0.8]], chest: [0, 24, 0], head: [0, 26, 0] }), ease: 'linear', air: true, face: 'hurt' },
      { at: 0, go: -0.46, high: 0.075, pose: P(down, { turn: [0, 272, 0], hands: [[0.9, -0.1, -0.1], [0.1, 0.7, 0.6]], feet: [[0.08, 0.02, 0.48], [0.1, 0.16, 0.36]] }), ease: 'in', air: true, face: 'hurt', flat: true }],
    grasps: [{ by: 'one', limb: 'left_hand', part: 'right_wrist', from: -24, to: 2 }, { by: 'one', limb: 'right_hand', part: 'right_lapel', from: -23, to: -2 }],
  },
  // One hand at the throat, up off the ground, and down.
  choke_slam: {
    steps: [
      { at: -30, pose: P(G, { hips: [0, 0.48, 0.02], turn: [-10, 6, 0], chest: [6, 10, 0], head: [6, -14, 0], hands: [[0.2, -0.3, 0.5], [-0.12, 0.25, 0.9]], elbows: [24, 40] }), ease: 'hit', face: 'angry', grips: ['fist', 'grab'] },
      { at: -24, pose: P(G, { hips: [0, 0.45, 0.02], turn: [6, 6, 0], chest: [10, 8, 0], head: [-12, -10, 0], hands: [[0.25, -0.45, 0.4], [-0.16, 0.25, 0.86]], elbows: [24, 40], feet: [[0.07, 0, 0.17], [0.08, 0, -0.16]] }), ease: 'out', face: 'angry', grips: ['fist', 'grab'] },
      { at: -15, pose: P(G, { hips: [0, 0.52, -0.01], turn: [12, -8, 0], chest: [14, -8, 0], head: [-18, -12, 0], hands: [[0.35, -0.6, 0.2], [-0.16, 0.66, 0.7]], elbows: [24, 40], feet: [[0.07, 0, 0.17], [0.08, 0, -0.16]] }), ease: 'inOut', face: 'angry', grips: ['fist', 'grab'] },
      { at: -7, pose: P(G, { hips: [0, 0.53, -0.02], turn: [12, -12, 0], chest: [14, -10, 0], head: [-18, -10, 0], hands: [[0.35, -0.6, 0.1], [-0.16, 0.76, 0.6]], elbows: [24, 40], feet: [[0.07, 0, 0.17], [0.08, 0, -0.16]] }), ease: 'inOut', face: 'shout', grips: ['fist', 'grab'] },
      { at: 0, pose: P(G, { hips: [0, 0.27, 0.08], turn: [20, 46, 0], chest: [16, 44, 0], head: [-26, -34, 0], hands: [[0.5, -0.2, -0.4], [-0.12, -0.62, 0.78]], elbows: [60, 30], feet: [[0.08, 0, 0.18], [0.09, 0, -0.2]], toes: [[0, 0], [50, 10]], knees: [0.5, 0.2] }), ease: 'in', face: 'shout', grips: ['fist', 'grab'] },
      { at: 9, pose: P(G, { hips: [0, 0.26, 0.08], turn: [20, 44, 0], chest: [16, 42, 0], head: [-26, -28, 0], hands: [[0.5, -0.2, -0.4], [-0.12, -0.66, 0.74]], elbows: [60, 30], feet: [[0.08, 0, 0.18], [0.09, 0, -0.2]], toes: [[0, 0], [50, 10]], knees: [0.5, 0.2] }), ease: 'out', face: 'angry', grips: ['fist', 'grab'] }],
    other: [
      { at: -30, go: 0.44, high: 0.5, pose: P(G, { hips: [0, 0, 0] }), face: 'wide' },
      { at: -24, go: 0.42, high: 0.52, pose: tumble(4, { legs: [4, -4], bend: [1, 1], hands: [[0.0, 0.2, 0.6], [0.0, 0.2, 0.6]], chest: [0, -4, 0], head: [0, -16, 0] }), face: 'hurt' },
      { at: -15, go: 0.4, high: 0.72, pose: tumble(12, { legs: [4, 26], bend: [0.8, 0.95], hands: [[0.0, 0.2, 0.6], [0.0, 0.2, 0.6]], chest: [0, -6, 0], head: [0, -20, 0] }), ease: 'inOut', air: true, face: 'hurt' },
      { at: -11, go: 0.4, high: 0.76, pose: tumble(14, { legs: [28, 0], bend: [0.95, 0.78], hands: [[0.0, 0.2, 0.6], [0.0, 0.2, 0.6]], chest: [0, -6, 0], head: [0, -20, 0] }), ease: 'inOut', air: true, face: 'hurt' },
      { at: -7, go: 0.4, high: 0.8, pose: tumble(10, { legs: [0, 30], bend: [0.8, 0.95], hands: [[0.0, 0.2, 0.6], [0.0, 0.2, 0.6]], chest: [0, -6, 0], head: [0, -20, 0] }), ease: 'inOut', air: true, face: 'hurt' },
      { at: 0, go: 0.72, high: 0.075, pose: P(down, { feet: [[0.1, 0.36, 0.36], [0.12, 0.2, 0.44]] }), ease: 'in', air: true, face: 'hurt', flat: true }],
    grasps: [{ by: 'one', limb: 'right_hand', part: 'neck', from: -30, to: 2, carry: true }, { by: 'other', limb: 'right_hand', part: 'right_wrist', from: -26, to: -1 }, { by: 'other', limb: 'left_hand', part: 'right_wrist', from: -26, to: -1 }],
  },
  // Both hands behind the head, which comes down as the knee goes up.
  knee: {
    steps: [
      { at: -14, pose: P(G, { hips: [0, 0.49, 0.03], turn: [-10, 8, 0], chest: [0, 8, 0], head: [10, -12, 0], hands: [[-0.1, 0.3, 0.8], [-0.1, 0.3, 0.8]], elbows: [40, 40] }), ease: 'out', face: 'angry', grips: ['grab', 'grab'] },
      { at: -6, pose: P(G, { hips: [0, 0.45, -0.05], turn: [-24, 16, 0], chest: [0, 14, 0], head: [24, -18, 0], hands: [[-0.1, 0.05, 0.7], [-0.1, 0.05, 0.7]], elbows: [30, 30], feet: [[0.05, 0, 0.12], [0.06, 0, -0.24]], toes: [[0, 0], [40, 10]], knees: [0.2, 0] }), ease: 'out', face: 'angry', grips: ['grab', 'grab'] },
      { at: 0, pose: P(G, { hips: [0.01, 0.53, 0.12], turn: [14, -20, 0], chest: [0, 26, 0], head: [-12, -4, 0], hands: [[-0.1, -0.35, 0.55], [-0.1, -0.35, 0.55]], elbows: [30, 30], feet: [[0.03, 0, 0.08], [0.0, 0.32, 0.08]], toes: [[24, 6], [70, 0]], knees: [0.1, 0] }), ease: 'hit', face: 'shout', grips: ['grab', 'grab'] },
      { at: 4, pose: P(G, { hips: [0.01, 0.53, 0.12], turn: [16, -18, 0], chest: [0, 20, 0], head: [-14, -4, 0], hands: [[0.1, -0.2, 0.6], [0.1, -0.2, 0.6]], elbows: [30, 30], feet: [[0.03, 0, 0.08], [0.0, 0.3, 0.06]], toes: [[20, 6], [70, 0]], knees: [0.1, 0] }), face: 'angry', grips: ['open', 'open'] }],
    other: [
      { at: -14, go: 0.42, high: 0.49, pose: P(G, { hips: [0, 0, 0] }), face: 'wide' },
      { at: -6, go: 0.48, high: 0.46, pose: P(G, { hips: [0, 0, -0.06], turn: [-20, 34, 0], chest: [0, 30, 0], head: [14, 20, 0], hands: [[0.1, -0.2, 0.7], [0.1, -0.2, 0.7]] }), ease: 'out', face: 'hurt' },
      { at: 0, go: 0.62, high: 0.44, pose: P(G, { hips: [0, 0, -0.1], turn: [-16, 58, 0], chest: [0, 46, 0], head: [10, 24, 0], hands: [[0.3, -0.7, 0.5], [0.3, -0.7, 0.4]], feet: [[0.06, 0, 0.08], [0.07, 0, -0.16]] }), ease: 'in', face: 'hurt' }],
    grasps: [{ by: 'one', limb: 'left_hand', part: 'nape', from: -14, to: 1 }, { by: 'one', limb: 'right_hand', part: 'nape', from: -14, to: 1 }],
  },
  // Caught by the leg that kicks, swung round once and let go.
  leg_throw: {
    steps: [
{ at: -34, pose: P(G, { hips: [0, 0.4, 0.02], turn: [-10, 24, 0], chest: [0, 20, 0], head: [10, -34, 0], hands: [[-0.1, -0.5, 0.8], [-0.1, -0.5, 0.8]], elbows: [30, 30], knees: [0.4, 0.5] }), ease: 'out', face: 'angry', grips: ['open', 'open'] },
      { at: -29, pose: P(G, { hips: [0, 0.3, 0], turn: [-10, 34, 0], chest: [0, 30, 0], head: [10, -46, 0], hands: [[-0.05, -0.7, 0.7], [-0.05, -0.7, 0.7]], elbows: [30, 30], knees: [0.5, 0.6] }), ease: 'inOut', face: 'angry', grips: ['grab', 'grab'] },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i): Step => { const a = 45 * (i + 1); return { at: -22 + i * 2.9, pose: P(G, { hips: [0, 0.42, 0], turn: [a, -14, 0], aim: a, chest: [0, -8, 0], head: [0, 0, 0], hands: [[-0.14, 0.05, 0.95], [-0.14, 0.05, 0.95]], elbows: [30, 30], feet: [[0.06 * Math.cos(a * RAD) + 0.04 * Math.sin(a * RAD), i % 2 ? 0.02 : 0, -0.06 * Math.sin(a * RAD) + 0.04 * Math.cos(a * RAD)], [0.06 * Math.cos(a * RAD) + 0.04 * Math.sin(a * RAD), i % 2 ? 0 : 0.02, 0.06 * Math.sin(a * RAD) - 0.04 * Math.cos(a * RAD)]], toes: [[0, a], [0, -a]] }), ease: 'linear', face: 'shout', grips: ['grab', 'grab'] }; }),
      { at: 8, pose: P(G, { hips: [0, 0.42, 0.06], turn: [390, 10, 0], aim: 390, chest: [10, 6, 0], head: [-30, -10, 0], hands: [[-0.1, 0.1, 0.95], [-0.1, 0.1, 0.95]], elbows: [40, 40], feet: [[0.07, 0, 0.17], [0.08, 0, -0.16]], toes: [[0, 360], [30, -340]] }), ease: 'out', face: 'angry', grips: ['open', 'open'] }],
    other: [
      { at: -34, go: 0.5, high: 0.49, pose: P(G, { hips: [0, 0, 0] }), face: 'wide' }, { at: -29, go: 0.56, high: 0.46, pose: P(G, { hips: [0, 0, -0.04], turn: [-20, -20, 0], chest: [0, -14, 0], hands: [[0.5, 0.2, 0.5], [0.5, 0.2, 0.5]] }), ease: 'inOut', face: 'wide' }, { at: -25, go: 0.86, high: 0.26, pose: tumble(-78, { legs: [10, 0], bend: [0.95, 0.95], hands: [[0.6, 0.4, 0.4], [0.6, 0.4, 0.4]] }), ease: 'in', air: true, face: 'hurt' },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i): Along => ({ at: -22 + i * 2.9, way: 45 * (i + 1), go: i ? 0.98 : 0.9, high: i ? 0.6 : 0.46, pose: tumble(-84, { legs: [4, -4], bend: [1, 1], hands: [[0.5, 0.75, -0.2], [0.5, 0.75, -0.2]], chest: [0, -8, 0], head: [0, -12, 0] }), ease: 'linear', air: true, face: 'hurt' }))],
    grasps: [{ by: 'one', limb: 'left_hand', part: 'right_ankle', from: -27, to: -1, carry: true }, { by: 'one', limb: 'right_hand', part: 'left_ankle', from: -27, to: -1 }],
  },
};
/** How far a hand is from what it holds, halfway through the hold. */
export function holdGap(name: keyof typeof PAIRS, left: boolean, body: (who: 'one' | 'other', at: number) => Body): number { const g0 = PAIRS[name].grasps.find((q) => q.by === 'one')!, g = left ? mirrored(g0) : g0, at = (g.from + Math.min(0, g.to)) / 2, A = body('one', at), arm = A.arms[g.limb === 'left_hand' ? 0 : 1]; return len(sub(on(arm.wrist, arm.hand[1], 0.045 * A.size), PARTS[g.part](body('other', at)))); }
export const isPair = (m: string): m is keyof typeof PAIRS => Object.hasOwn(PAIRS, m);

/** Between two moments every frame gets its own key, so that hands stay where they hold and who is carried goes along. */
export function joinHands(one: Track, other: Track, from: number, to: number, grasps: Grasp[], base: number, sample: (t: Track, f: number) => Key): void {
  const a: Key[] = [], b: Key[] = []; for (let f = Math.ceil(from); f <= to; f++) {
    const x = sample(one, f), y = sample(other, f), at = f - base; for (const g of grasps) { if (at < g.from || at > g.to) continue; const w = clamp(Math.min((at - g.from + 1) / 3, (g.to - at + 1) / 3), 0, 1), [who, whom] = g.by === 'one' ? [x, y] : [y, x], [tw, th] = g.by === 'one' ? [one, other] : [other, one];
      for (let i = 0; i < 3; i++) {
        const held = PARTS[g.part](solve(th.fighter.build, whom.p)), arm = solve(tw.fighter.build, { ...who.p, reach: [...(who.p.reach ?? []).filter((r) => r.limb !== g.limb), { limb: g.limb, at: held, by: 1 }] }).arms[g.limb === 'left_hand' ? 0 : 1], palm = on(arm.wrist, arm.hand[1], 0.045 * tw.fighter.build.height), miss = sub(held, palm);
        if (!g.carry) { if (len(miss) < 0.02 * th.fighter.build.height) break; const pull = mul(miss, -0.5 * w); if (g.by === 'one' && whom.air) moved(whom, pull); break; }
        // The hand stays where its own pose has it, and the other one comes to it.
        const free = solve(tw.fighter.build, { ...who.p, reach: [] }).arms[g.limb === 'left_hand' ? 0 : 1], hand = on(free.wrist, free.hand[1], 0.045 * tw.fighter.build.height); moved(whom, mul(sub(hand, held), w));
      }
      const held = PARTS[g.part](solve(th.fighter.build, whom.p)), arm = solve(tw.fighter.build, who.p).arms[g.limb === 'left_hand' ? 0 : 1], goal = on(held, arm.hand[1], -0.04 * tw.fighter.build.height); who.p = { ...who.p, reach: [...(who.p.reach ?? []).filter((r) => r.limb !== g.limb), { limb: g.limb, at: goal, by: w }] };
    } a.push(x); b.push(y);
  }
  for (const [t, k] of [[one, a], [other, b]] as const) if (k.length) t.keys = [...t.keys.filter((q) => q.f < k[0].f - 0.01), ...k, ...t.keys.filter((q) => q.f > k[k.length - 1].f + 0.01)];
}
/** Somebody is moved as they are, but not into the ground. */
function moved(k: Key, by: V3): void { const y = Math.max(by[1], 0.03 - k.p.hips[1]), d: V3 = [by[0], y, by[2]]; k.p = { ...k.p, hips: add(k.p.hips, d), feet: k.p.feet.map((f) => ({ ...f, at: add(f.at, d) })) as Key['p']['feet'] }; k.root = [k.root[0] + d[0], k.root[1] + d[2]]; }

/** The other hand, for the left-handed way. */
const swapped = <S extends string>(n: S): S => (n.startsWith('left') ? n.replace('left', 'right') : n.replace('right', 'left')) as S;
export const mirrored = (g: Grasp): Grasp => ({ ...g, limb: swapped(g.limb), part: swapped(g.part) });
