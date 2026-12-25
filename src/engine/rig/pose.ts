import { add, angle, dist, LIMB_JOINTS, LIMBS, near, sub, tall, type Joint, type Point, type Rig } from './bones.ts';
import { moved, poseBetween, solve, type Motion, type PoseKey, type Turned } from './move.ts';
import { boneOf, BONES } from './parts.ts';
import { stanceFor, type Puppet } from './puppet.ts';

/** The joints that can be taken by hand to pose a puppet, and the bones that turn for it, the outermost first. */
export const GRIPS: Partial<Record<Joint, number[]>> = { head: [2], neck: [1], hips: [], ...Object.fromEntries(LIMBS.flatMap((l) => [[LIMB_JOINTS[l][1], [boneOf(l, 0)]], [LIMB_JOINTS[l][2], [boneOf(l, 1), boneOf(l, 0)]]])) };
/** Where a joint is on a bent figure, in the dots of its drawing. */
export function jointOn(rig: Rig, bones: Turned[], j: Joint): Point { const b = GRIPS[j]?.[0]; return b === undefined ? moved(bones[0], rig.joints.hips) : moved(bones[b], rig.joints[j]); }
/** The pose at a frame that brings a joint to a place: a limb reaches for it with both its bones, as near as it can. */
export function reachFor(c: Puppet, own: number, fps: number, motions: Motion[], j: Joint, to: Point): PoseKey {
  const pose = poseBetween(c.poses, own), stance = stanceFor(c, own, fps, motions), chain = GRIPS[j] ?? [], now = () => solve(c.rig, stance, pose);
  if (!chain.length) { const d = sub(to, jointOn(c.rig, now(), j)), H = tall(c.rig); pose.hips = add(pose.hips, [d[0] / H, d[1] / H]); }
  else for (let round = 0; round < 24; round++) { for (const b of chain) { const bones = now(), end = jointOn(c.rig, bones, j), at = bones[b].to; if (dist(at, to) > 1e-3 && dist(at, end) > 1e-3) pose.turns[b] = near(pose.turns[b] + near(angle(at, to) - angle(at, end))); } if (dist(jointOn(c.rig, now(), j), to) < 0.5) break; }
  const tidy = (v: number) => Math.round(v * 1e4) / 1e4; return { frame: own, ease: 'inOut', turns: Object.fromEntries(BONES.map((b, i) => [b, tidy(pose.turns[i])]).filter(([, v]) => v)), ...((pose.hips[0] || pose.hips[1]) && { hips: [tidy(pose.hips[0]), tidy(pose.hips[1])] as Point }) };
}
