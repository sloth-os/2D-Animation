import type { Pixels } from '../cutout.ts';
import { add, angle, along, dist, isArm, JOINTS, LIMB_JOINTS, LIMBS, mid, near, smooth, sub, tall, type Joint, type Limb, type Point, type Rig, type Tail } from './bones.ts';
import { depth, inward, pieces, shrink, without, type Small } from './mask.ts';

/** The 17 places a pose model gives, in this order, with x and y in pixels of the drawing and how sure it is. */
export const SPOTS = ['nose', 'leftEye', 'rightEye', 'leftEar', 'rightEar', 'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist', 'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle'] as const;
export type Spot = [x: number, y: number, sure: number];

/** Walks from a point as far as the shape goes. */
function reach(from: Point, a: number, s: Small, most: number): number { let l = 0; for (; l < most; l++) { const [x, y] = along(from, a, l + 1), i = Math.round(y) * s.w + Math.round(x); if (x < 0 || y < 0 || x >= s.w || y >= s.h || !s.inside[i]) break; } return l; }

/** Where a figure stands: its two feet, and how high the gap between them goes. */
function stands(s: Small, y0: number, y1: number): { at: [Point, Point]; top: number } | null {
  const H = y1 - y0, runs = (y: number) => { const out: [number, number][] = []; for (let x = 0; x < s.w; x++) if (s.inside[y * s.w + x]) { const l = out.at(-1); if (l && x - l[1] <= 1) l[1] = x; else out.push([x, x]); } return out.filter((r) => r[1] - r[0] > H * 0.025).sort((a, b) => b[1] - b[0] - (a[1] - a[0])); };
  for (const up of [0.03, 0.06, 0.09]) { const y = Math.round(y1 - H * up), r = runs(y); if (r.length < 2) continue; const [a, b] = r.slice(0, 2).sort((u, v) => u[0] - v[0]), gap = Math.round((a[1] + b[0]) / 2); let top = y; while (top > y0 && !s.inside[top * s.w + gap]) top--; if (y1 - top > H * 0.6) return null; return { at: [[(a[0] + a[1]) / 2, y1 - H * 0.05], [(b[0] + b[1]) / 2, y1 - H * 0.05]], top }; } return null;
}

const facingFront = (a: Point, b: Point, trunk: number) => dist(a, b) > trunk * 0.55;
/** Puts a skeleton into a drawing on clear ground from what a pose model saw in it, corrected by the outline of the drawing. */
export function findRig(p: Pixels, seen: Spot[] | null): Rig {
  const spots = seen?.map((q) => [...q] as Spot) ?? null;
  const s = shrink(p, 480), deep = depth(s.inside, s.w, s.h), at = (i: number): Point => [spots![i][0] * s.k, spots![i][1] * s.k], sure = (i: number) => spots?.[i][2] ?? 0, body = spots ? [5, 6, 11, 12, 13, 14, 15, 16].reduce((n, i) => n + sure(i), 0) / 8 : 0;
  let y0 = s.h, y1 = 0; for (let i = 0; i < s.inside.length; i++) if (s.inside[i]) { const y = (i / s.w) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; } const H = Math.max(8, y1 - y0), big = 1 / s.k, out = (q: Point): Point => [Math.round(q[0] * big * 10) / 10, Math.round(q[1] * big * 10) / 10];
  if (!spots || body < 0.09) return thing(p, s, y0, y1, out, body);
  const J = {} as Record<Joint, Point>, inside = (q: Point, least = 1.5) => inward(q, deep, s.w, s.h, least);
  const shoulders: [Point, Point] = [at(5), at(6)];
  let hips: [Point, Point] = [at(11), at(12)];
  const across = mid(...shoulders), low = mid(...hips), trunk = Math.max(H * 0.12, dist(across, low)), up = angle(low, across);
  // The neck is a little above the shoulders, towards the face. The top of the head is where the shape ends above it.
  const face = mid(at(1), at(2)), neck = add(across, sub(along(across, up, trunk * 0.12), across)), lean = Math.max(-0.7, Math.min(0.7, near(angle(neck, face) - Math.PI))) * 0.6 + Math.PI, crown = along(neck, lean, Math.min(trunk * 1.9, Math.max(trunk * 0.35, reach(neck, lean, s, H))));
  J.neck = inside(neck); J.head = crown; J.hips = inside(low);
  const still: Limb[] = [], wide = dist(...shoulders) / trunk;
  // Small bodies under large heads have their arms taken for legs. The ground shows where the feet are, also when
  // both were seen on one of them.
  const one = (dist(at(15), at(16)) < H * 0.09 || [11, 12].some((i) => y1 - at(i)[1] < H * 0.13)) && facingFront(at(5), at(6), trunk), feet = [at(15), at(16)].every((q) => y1 - q[1] > H * 0.13) || one ? stands(s, y0, y1) : null; if (feet) { const [l, r] = feet.at[0][0] > feet.at[1][0] === (at(5)[0] > at(6)[0]) ? feet.at : [feet.at[1], feet.at[0]]; J.hips = inside([(l[0] + r[0]) / 2, feet.top - H * 0.04]); hips = [mid(J.hips, [l[0], J.hips[1]], 0.7), mid(J.hips, [r[0], J.hips[1]], 0.7)]; for (const [i, q, a] of [[11, l, hips[0]], [12, r, hips[1]]] as const) { spots[i] = [a[0] / s.k, a[1] / s.k, 0.3]; spots[i + 2] = [(a[0] + q[0]) / 2 / s.k, (a[1] + q[1]) / 2 / s.k, 0.3]; spots[i + 4] = [q[0] / s.k, q[1] / s.k, 0.3]; } }
  // Shoulders sit below the face, however broad the cheeks are.
  const high = at(0)[1] + H * 0.055, upright = Math.abs(near(up - Math.PI)) < 0.6;
  for (const l of LIMBS) {
    const [a, b, c] = LIMB_JOINTS[l], n = isArm(l) ? 5 : 11, i = l.startsWith('left') ? n : n + 1; let top = inside(at(i)), knee = inside(at(i + 2)), end = inside(at(i + 4), 1);
    if (isArm(l)) {
      if (upright && sure(0) > 0.1 && top[1] < high && knee[1] > high + H * 0.02) top = inside(mid(top, knee, (high - top[1]) / (knee[1] - top[1])));
      // The model marks the wrist. The hand goes on to where the shape ends, unless it lies on the body.
      const a1 = angle(knee, end), arm = Math.max(dist(top, knee), dist(knee, end)), more = reach(end, a1, s, arm * 0.75); if (more < arm * 0.7) end = along(end, a1, more * 0.62);
    } else end = [end[0], Math.min(end[1], y1 - H * 0.02)];
    // A joint in the wrong place is worse than a straight limb.
    const l1 = dist(top, knee), l2 = dist(knee, end); if (l1 < (l1 + l2) * 0.18 || l2 < (l1 + l2) * 0.18) knee = inside(mid(top, end)); const score = (sure(i + 2) + sure(i + 4)) / 2; if (l1 + l2 < H * 0.07 || (score < 0.1 && l1 + l2 < H * 0.12) || (isArm(l) && (l1 + l2 > H * 0.72 || (upright && y1 - end[1] < H * 0.1 && y1 - top[1] > H * 0.4) || (l2 > H * 0.25 && l2 > l1 * 2.2)))) still.push(l);
    J[a] = top; J[b] = knee; J[c] = end;
  }
  const nose = at(0)[0] - J.neck[0], eyes = at(1)[0] - at(2)[0], turned = Math.abs(nose) / trunk; const facing: Rig['facing'] = turned > 0.16 || wide < 0.45 ? (nose > 0 ? 'right' : 'left') : 'front';
  // Seen from the side, the arm on the far side is behind the body.
  const behind: Limb[] = ['leftLeg', 'rightLeg']; if (facing !== 'front' && wide < 0.75) { const far = facing === 'right' ? 'leftArm' : 'rightArm'; if (dist(J[LIMB_JOINTS[far][0]], J.neck) < trunk * 0.5) behind.push(far); }
  // Seen from the side, both arms are often found on the one that shows.
  if (dist(J.leftHand, J.rightHand) < H * 0.07 && dist(J.leftElbow, J.rightElbow) < H * 0.09) { const l: Limb = behind.includes('leftArm') ? 'leftArm' : behind.includes('rightArm') ? 'rightArm' : sure(9) < sure(10) ? 'leftArm' : 'rightArm'; if (!still.includes(l)) still.push(l); }
  const size = Math.max(3, Math.abs(eyes) * 0.32), sees = Math.min(sure(1), sure(2)) > 0.25 && Math.abs(eyes) > trunk * 0.1;
  const joints = Object.fromEntries(JOINTS.map((j) => [j, out(J[j])])) as Rig['joints'], rig: Rig = { size: [p.width, p.height], kind: 'figure', facing, joints, behind, still, tails: [], eyes: sees ? [1, 2].map((i) => ({ at: out(at(i)), size: Math.round(size * big) })) : [], mouth: null, sure: Math.round(body * 100) / 100 };
  rig.tails = findTails(s, rig); return rig;
}

/** Ears, tails, tufts and scarf ends: thin parts that stick out of the figure and are no arm or leg. */
export function findTails(s: Small, rig: Rig): Tail[] {
  const J = (j: Joint): Point => [rig.joints[j][0] * s.k, rig.joints[j][1] * s.k], H = tall(rig) * s.k, out: Tail[] = [];
  // Twice: once for ribbons and horns, once for what is as thick as a fox's tail.
  for (const r of [0.045, 0.085]) {
  const core = without(s.inside, s.w, s.h, H * r), thin = new Uint8Array(core.length); for (let i = 0; i < thin.length; i++) thin[i] = s.inside[i] && !core[i] ? 1 : 0;
  const floor = Math.max(J('leftFoot')[1], J('rightFoot')[1]) - H * 0.03, round = (q: Point): Point => [Math.round((q[0] / s.k) * 10) / 10, Math.round((q[1] / s.k) * 10) / 10];
  for (const piece of pieces(thin, s.w, s.h)) {
    if (piece.length < H * H * 0.0022) break; const root: number[] = []; for (const i of piece) if ([i - 1, i + 1, i - s.w, i + s.w].some((j) => core[j])) root.push(i); if (!root.length) continue;
    const base: Point = [0, 0]; for (const i of root) { base[0] += (i % s.w) / root.length; base[1] += ((i / s.w) | 0) / root.length; } let tip = base, far = 0; for (const i of piece) { const q: Point = [i % s.w, (i / s.w) | 0], d = dist(q, base); if (d > far) { far = d; tip = q; } }
    if (far < H * 0.075 || far > H || (rig.kind === 'figure' && (base[1] > floor || LIMBS.some((l) => dist(base, J(LIMB_JOINTS[l][2])) < H * 0.12)))) continue; const limb = LIMBS.some((l) => { const [a, b, c] = LIMB_JOINTS[l].map(J), end = dist(tip, c), on = Math.min(...[0.4, 0.7, 1].map((k) => dist(mid(b, c, k), mid(base, tip)))); return end < H * 0.13 || on < H * 0.06 || dist(tip, b) < H * 0.05 || dist(base, a) < H * 0.01; }); if (limb) continue;
    const thick = piece.length / far, end = mid(base, tip, 0.96); if (far / thick < 0.9 || out.some((t) => dist([t.tip[0] * s.k, t.tip[1] * s.k], end) < H * 0.09)) continue; out.push({ base: round(base), tip: round(end), loose: Math.round(smooth(0.05, 0.35, far / H) * 100) / 100 + 0.25 });
  }
  }
  return out.slice(0, 6);
}

/** Without a figure in it, a drawing gets an axis from its foot to its top. */
function thing(p: Pixels, s: Small, y0: number, y1: number, out: (q: Point) => Point, sure: number): Rig {
  const middle = (y: number): Point => { let n = 0, x = 0; for (let v = Math.max(0, Math.round(y) - 3); v <= Math.min(s.h - 1, Math.round(y) + 3); v++) for (let u = 0; u < s.w; u++) if (s.inside[v * s.w + u]) { x += u; n++; } return [n ? x / n : s.w / 2, y]; };
  const foot = middle(y1 - (y1 - y0) * 0.04), top = middle(y0 + (y1 - y0) * 0.04), neck = middle((y0 + y1) / 2), joints = Object.fromEntries(JOINTS.map((j) => [j, out(j === 'head' ? top : j === 'neck' ? neck : foot)])) as Rig['joints'];
  return { size: [p.width, p.height], kind: 'thing', facing: 'front', joints, behind: [], still: [...LIMBS], tails: [], eyes: [], mouth: null, sure: Math.round(sure * 100) / 100 };
}
