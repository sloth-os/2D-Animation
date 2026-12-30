import { momentOf, type Beat } from './act.ts';
import { spotOf } from './body.ts';
import { ATTACKS, isAttack } from './moves.ts';
import { holdGap, isPair } from './together.ts';
import { readied, type Space } from './index.ts';
import { dot, len, on, sub, unit } from './vec.ts';
import { weaponOf } from './wear.ts';

/** `b` is a beat on the fight's own clock, as `readied` gives them. How many metres are left between the skin of the one and the fist, foot or blade of the other when a blow lands. Null when it is not meant to land. */
export function solidDistance(s: Space, b: Beat): number | null {
  if (!isAttack(b.do) || (b.result && ['missed', 'dodged', 'blocked', 'caught', 'clashed', 'disarmed'].includes(b.result))) return null; const r = readied(s), a = r.fight.tracks.get(b.who), t = b.to ? r.fight.tracks.get(b.to) : [...r.fight.tracks.values()].find((x) => x !== a); if (!a || !t) return null; if (isPair(b.do)) return Math.max(0, holdGap(b.do, !!b.mirror, (who, at) => momentOf(who === 'one' ? a : t, r.fixes, b.frame + at).body) - 0.03 * a.fighter.build.height);
  const hit = r.fight.events.find((e) => e.kind === 'hit' && e.who === b.who && Math.abs(e.f - b.frame) < 0.5); if (!hit) return null;
  const A = momentOf(a, r.fixes, b.frame).body, B = momentOf(t, r.fixes, b.frame).body, m = ATTACKS[b.do], H = B.size, aim = spotOf(B, hit.spot ?? m.spot), skin = 0.07 * H; let near = 99;
  if (m.limb === 'weapon') { const w = weaponOf(A, a.fighter.wear)[0]; if (!w) return null; const d = unit(sub(w.tip, w.grip)), k = Math.max(0, Math.min(len(sub(w.tip, w.grip)), dot(sub(aim, w.grip), d))); near = len(sub(on(w.grip, d, k), aim)); }
  else { const all = b.do === 'elbow' ? A.arms.map((x) => x.elbow) : m.limb.endsWith('hand') ? A.arms.map((x) => on(x.wrist, x.hand[1], 0.05 * A.size)) : A.legs.map((x) => on(x.ankle, x.foot[2], 0.05 * A.size)); for (const p of [...all, ...(m.limb.endsWith('foot') ? A.legs.map((x) => x.ankle) : [])]) near = Math.min(near, len(sub(p, aim))); }
  return Math.max(0, near - skin - 0.05 * A.size);
}
