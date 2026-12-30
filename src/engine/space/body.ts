import { add, along, bend, both, mul, on, out, sub, turned, unit, type Turn, type V3 } from './vec.ts';

/** How a figure is built. Everything else follows from its height in metres. */
export interface Build { height: number; /** How many heads tall: 5 for a child or a cute figure, 7.5 for a hero. */ heads: number; /** How broad, 1 is ordinary. */ bulk: number; /** How long its legs are, 1 is ordinary. */ legs: number }
export const GRIPS = ['fist', 'open', 'blade', 'grab'] as const;
export type Grip = (typeof GRIPS)[number];
export const FACES = ['calm', 'angry', 'shout', 'hurt', 'smirk', 'shut', 'wide'] as const;
export type FaceKind = (typeof FACES)[number];

/** A pose in numbers that can be mixed. Lengths are parts of the figure's height, angles are degrees. Left comes before right. */
export interface Pose {
  /** Where the hips are over the ground between the feet: to the left, up, to the front. */
  hips: V3;
  /** Yaw, pitch and roll of the hips, then of the chest on the hips, then of the head on the chest. */
  turn: V3; chest: V3; head: V3;
  /** Where each hand is, seen from its shoulder and measured in arm lengths: outwards, up, to the front. */
  hands: [V3, V3];
  /** How far each elbow swings up and out, 0 hangs and 90 stands out. */
  elbows: [number, number];
  /** Where the soles are, from the ground between the feet: to the left, up, to the front. */
  feet: [V3, V3];
  /** How far the toes hang (or, when it stands, how far the heel is up) and where they point, in degrees outwards. */
  toes: [[number, number], [number, number]];
  /** How far each knee goes outwards. */
  knees: [number, number];
  /** Which way the weapon points: left, up, front, seen as the hands are. */
  blade: V3;
  /** Hands and weapon are seen from someone who looks to the front, however far the chest is turned. In a spin that front turns along, by this many degrees. */
  aim: number;
}
export const REST: Pose = { hips: [0, 0.545, 0], turn: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hands: [[0.12, -0.96, 0.08], [0.12, -0.96, 0.08]], elbows: [12, 12], feet: [[0.055, 0, 0], [0.055, 0, 0]], toes: [[0, 8], [0, 8]], knees: [0.1, 0.1], blade: [0, -0.5, 0.86], aim: 0 };

/** A pose with its places out in the world, as a camera needs it. */
export interface Placed {
  hips: V3; turn: V3; chest: V3; head: V3; hands: [V3, V3]; elbows: [number, number];
  feet: [{ at: V3; pitch: number; yaw: number; free: number }, { at: V3; pitch: number; yaw: number; free: number }];
  knees: [number, number]; blade: V3; aim: number;
  /** A hand or a foot that goes to a place in the world, and how much. */
  reach?: { limb: Limb; at: V3; by: number }[];
}
export type Limb = 'left_hand' | 'right_hand' | 'left_foot' | 'right_foot';
export const LIMBS: Limb[] = ['left_hand', 'right_hand', 'left_foot', 'right_foot'];

export interface Arm { shoulder: V3; elbow: V3; wrist: V3; hand: Turn }
export interface Leg { hip: V3; knee: V3; ankle: V3; foot: Turn }
export interface Body { size: number; hips: V3; hipsTurn: Turn; ribs: V3; neck: V3; chestTurn: Turn; head: V3; headTurn: Turn; headTall: number; arms: [Arm, Arm]; legs: [Leg, Leg]; blade: V3; /** The way the hands are seen. */ handsTurn: Turn }

export const SPAN = { upper: 0.168, fore: 0.15, thigh: 0.262, shin: 0.25, ankle: 0.045 };
/** The skeleton in the world: every joint and which way it faces. */
export function solve(b: Build, p: Placed): Body {
  const H = b.height, L = H * b.legs, broad = 0.75 + b.bulk * 0.25, T0 = turned(...p.turn), T1 = both(T0, turned(...p.chest)), T2 = both(T1, turned(...p.head)), TH = both(T1, turned(p.aim - p.turn[0] - p.chest[0])), up = 1 - (b.legs - 1) * 0.5;
  const ribs = on(on(p.hips, T0[1], 0.07 * H * up), T1[1], 0.03 * H * up), neck = on(ribs, T1[1], 0.2 * H * up), tall = H / b.heads, head = on(on(neck, T1[1], 0.012 * H), T2[1], 0.014 * H + tall / 2);
  const armLong = (SPAN.upper + SPAN.fore) * H, sides = [1, -1] as const, pull = (limb: Limb, at: V3): V3 => { for (const r of p.reach ?? []) if (r.limb === limb) at = add(at, mul(sub(r.at, at), r.by)); return at; };
  const arms = sides.map((s, i): Arm => {
    const shoulder = add(neck, out(T1, [s * 0.1 * H * broad, -0.034 * H, 0])), h = p.hands[i], to = pull(LIMBS[i], add(shoulder, mul(out(TH, [h[0] * s, h[1], h[2]]), armLong))), a = (p.elbows[i] * Math.PI) / 180, side = out(T1, [s * Math.sin(a) + s * 0.25, -Math.cos(a), -0.35]);
    const r = bend(shoulder, to, SPAN.upper * H, SPAN.fore * H, side); return { shoulder, elbow: r.joint, wrist: r.end, hand: along(r.joint, r.end, out(T1, [-s * 0.9, 0.2, 0.3])) };
  }) as [Arm, Arm];
  const legs = sides.map((s, i): Leg => {
    const hip = add(p.hips, out(T0, [s * 0.05 * H * broad, 0, 0])), f = p.feet[i], flat = turned(f.yaw, f.pitch), at = f.at, lift = SPAN.ankle * H;
    // Standing, the ankle is over the sole. When the heel comes up it turns about the ball of the foot.
    const ball = 0.075 * H, stand = f.free < 1 ? add(add(at, mul(flat[1], lift)), add(mul([Math.sin(f.yaw * Math.PI / 180), 0, Math.cos(f.yaw * Math.PI / 180)] as V3, f.pitch > 0 ? ball : 0), mul(flat[2], f.pitch > 0 ? -ball : 0))) : at, ankle = pull(LIMBS[i + 2], add(mul(stand, 1 - f.free), mul(on(at, [0, 1, 0], lift), f.free)));
    const front = unit(add(add(T0[2], mul(T0[0], s * p.knees[i])), mul(flat[2], (1 - f.free) * 0.6))), r = bend(hip, ankle, SPAN.thigh * L, SPAN.shin * L, front), shin = along(r.joint, r.end, front), rel = both([shin[0], mul(shin[1], -1), shin[2]] as Turn, turned(0, f.pitch));
    const m = (k: 0 | 1 | 2) => unit(add(mul(flat[k], 1 - f.free), mul(rel[k], f.free))), y = m(1), z0 = m(2), z = unit(sub(z0, mul(y, z0[0] * y[0] + z0[1] * y[1] + z0[2] * y[2]))), x: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
    return { hip, knee: r.joint, ankle: r.end, foot: [x, y, z] };
  }) as [Leg, Leg];
  return { size: H, hips: p.hips, hipsTurn: T0, ribs, neck, chestTurn: T1, head, headTurn: T2, headTall: tall, arms, legs, blade: unit(out(TH, p.blade), [0, 1, 0]), handsTurn: TH };
}
/** Places on a body that a blow can land on, or a camera can look at. */
export const SPOTS = ['head', 'chest', 'belly', 'left_hand', 'right_hand', 'left_foot', 'right_foot', 'middle'] as const;
export type Spot = (typeof SPOTS)[number];
export function spotOf(b: Body, s: Spot): V3 {
  switch (s) { case 'head': return b.head; case 'chest': return on(b.ribs, b.chestTurn[1], 0.1 * b.size); case 'belly': return on(b.hips, b.hipsTurn[1], 0.06 * b.size); case 'left_hand': return b.arms[0].wrist; case 'right_hand': return b.arms[1].wrist; case 'left_foot': return b.legs[0].ankle; case 'right_foot': return b.legs[1].ankle; default: return on(b.hips, [0, 1, 0], 0.12 * b.size); }
}
