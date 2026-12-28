import { clamp, lerp, shade, TAU } from './anim.ts';
import type { Action, Build, Ctx, Look, Species } from './types.ts';
import type { Face } from './character.ts';

/**
 * Puppets that are not built like a person: four-legged animals and the rooster. Like the upright puppet they are
 * drawn by code, stand on their anchor and face right. Feet are placed first and the legs bend to reach them, so an
 * animal can rear up, sit or gallop and its feet still stand on the ground.
 */
const LINE = '#2a2433', W = 3.5;
type P = [number, number];

interface Frame { len: number; leg: number; r: number; neck: P; head: number; limb: number; hoof: number }
const FRAME: Partial<Record<Species, Frame>> = {
  donkey: { len: 158, leg: 112, r: 45, neck: [50, -82], head: 0.95, limb: 22, hoof: 15 },
  dog: { len: 112, leg: 68, r: 32, neck: [30, -42], head: 0.8, limb: 18, hoof: 13 },
  cat: { len: 94, leg: 50, r: 25, neck: [22, -32], head: 0.72, limb: 14, hoof: 10 },
  bear: { len: 140, leg: 62, r: 52, neck: [40, -30], head: 1, limb: 30, hoof: 19 },
  rabbit: { len: 74, leg: 38, r: 29, neck: [18, -30], head: 0.68, limb: 14, hoof: 11 },
};
const SIZE: Record<Build, number> = { adult: 1, child: 0.72, elder: 0.97, big: 1.18 };
export const onFours = (look: Look) => look.stance === 'fours' && !!FRAME[look.species];
/** People, robots, and animals that go upright: they sit on chairs and stand in boats. */
export const upright = (look: Look) => look.species !== 'rooster' && !onFours(look);
/** Whether this puppet is drawn here and not as an upright one. */
export const isAnimal = (look: Look) => look.species === 'rooster' || onFours(look);

/** How high the middle of the back is, for someone who wants to stand on it. */
export function backHeight(look: Look): number {
  const f = FRAME[look.species], k = SIZE[look.build];
  return look.species === 'rooster' ? 100 * k : f ? (f.leg + f.r * 1.55) * k : 0;
}
export function animalBounds(look: Look) {
  const k = SIZE[look.build], f = FRAME[look.species];
  if (look.species === 'rooster' || !f) return { x: -78 * k, y: -168 * k, width: 150 * k, height: 168 * k };
  const top = f.leg + f.r + -f.neck[1] + 66 * f.head + (look.species === 'donkey' || look.species === 'rabbit' ? 62 * f.head : 26 * f.head), right = f.len / 2 + f.neck[0] + 62 * f.head, left = f.len / 2 + (look.species === 'cat' ? 58 : 44);
  return { x: -left * k, y: -top * k, width: (left + right) * k, height: top * k };
}

/** Feet are measured from under their joints; `air` lifts them, and `hang` lets a foot hang from its joint instead of standing. */
export interface Stand { /** How far the neck stretches from where it is, and how far the front goes down for that. */ nod: P; stoop: number; lift: number; pitch: number; drop: number; head: P; tilt: number; tail: number; squash: number; feet: [P, P, P, P]; hang: number; sleep: number; wing: number; fold: number; rear: number }
const still = (): Stand => ({ nod: [0, 0], stoop: 0, lift: 0, pitch: 0, drop: 0, head: [0, 0], tilt: 0, tail: 0, squash: 0, feet: [[0, 0], [0, 0], [0, 0], [0, 0]], hang: 0, sleep: 0, wing: 0, fold: 0, rear: 0 });

/** Feet: far hind, far front, near hind, near front. Lengths are parts of a leg. */
export function standOf(action: Action, t: number): Stand {
  const p = still(), s = Math.sin, c = Math.cos, breath = s(t * 2.1);
  p.squash = breath * 0.015; p.tail = s(t * 1.7) * 0.35;
  switch (action) {
    case 'idle': p.head = [0, breath * 1.5]; p.tilt = s(t * 0.9) * 0.04; break;
    case 'walk': {
      const w = t * TAU * 0.9, foot = (k: number): P => { const a = w + k * TAU; return [s(a) * 0.3, Math.max(0, c(a)) * 0.2]; };
      p.feet = [foot(0.5), foot(0.75), foot(0), foot(0.25)]; p.lift = Math.abs(s(w * 2)) * 2.5; p.head = [s(w * 2) * 3, c(w * 2) * 3]; p.tail = s(w) * 0.5; break;
    }
    case 'run': {
      const w = t * TAU * 1.9, foot = (k: number): P => { const a = w + k * TAU; return [s(a) * 0.62, Math.max(0, c(a)) * 0.42]; };
      p.feet = [foot(0.08), foot(0.5), foot(0), foot(0.42)]; p.lift = Math.max(0, s(w + 0.6)) * 17; p.pitch = s(w + 1.5) * 0.09; p.head = [8 + s(w) * 6, c(w) * 5]; p.tail = 0.9; break;
    }
    case 'jump': {
      const k = (t * 0.95) % 1, air = clamp((k - 0.25) / 0.5, 0, 1), up = air > 0 && air < 1 ? 4 * air * (1 - air) : 0, crouch = k < 0.25 ? s((k / 0.25) * Math.PI) : k > 0.75 ? s(((k - 0.75) / 0.25) * Math.PI) * 0.8 : 0;
      p.lift = up * 105; p.drop = crouch * 0.34; p.pitch = -(0.5 - air) * up * 0.7; p.hang = up; p.feet = [[-0.45 * up, 0], [0.45 * up, 0], [-0.35 * up, 0], [0.55 * up, 0]]; p.tail = up; p.wing = up; break;
    }
    case 'wave': p.feet[3] = [0.55 + s(t * 10) * 0.16, 0.72 + s(t * 10 + 1) * 0.14]; p.tilt = -0.1; p.tail = s(t * 9) * 0.5; p.wing = 0.65 + s(t * 11) * 0.3; break;
    case 'talk': p.head = [s(t * 2.3) * 4, s(t * 4.1) * 3.5]; p.tilt = s(t * 3.1) * 0.07; p.tail = s(t * 2.6) * 0.5; p.wing = Math.max(0, s(t * 2.9)) * 0.22; break;
    case 'point': p.feet[3] = [0.85, 0.62]; p.head = [6, 0]; p.wing = 0.6; break;
    case 'think': p.feet[3] = [0.3, 0.32]; p.tilt = 0.16 + s(t * 0.8) * 0.04; p.head = [-2, 3]; break;
    case 'cheer': { const b = Math.abs(s(t * 5)); p.pitch = -0.5 - b * 0.12; p.lift = b * 12; p.feet[1] = [0.75 + s(t * 10) * 0.22, 1.05]; p.feet[3] = [0.85 - s(t * 10) * 0.22, 0.9]; p.head = [-8, -4]; p.tilt = -0.16; p.tail = s(t * 12) * 0.7; p.wing = 0.75 + s(t * 16) * 0.35; break; }
    case 'dance': { const w = t * 6.4, b = Math.max(0, s(w)), d = Math.max(0, -s(w)); p.feet = [[0, b * 0.3], [0, d * 0.3], [0, d * 0.3], [0, b * 0.3]]; p.pitch = s(w) * 0.07; p.lift = Math.abs(c(w)) * 6; p.tilt = -s(w) * 0.18; p.head = [s(w) * 5, -Math.abs(s(w)) * 5]; p.tail = s(w * 2) * 0.8; p.wing = 0.3 + s(w * 2) * 0.3; break; }
    case 'reach': p.pitch = -0.78; p.feet[1] = [0.85, 1.35]; p.feet[3] = [0.95, 1.25]; p.head = [0, -6]; p.tilt = -0.06; p.wing = 0.4; break;
    // The front feet stay and both hind feet shoot out behind.
    case 'kick': { const k = (t * 1.1) % 1, up = s(clamp((k - 0.15) / 0.6, 0, 1) * Math.PI); p.pitch = up * 0.42; p.rear = up; p.feet[0] = [-1.35 * up, 0.95 * up]; p.feet[2] = [-1.5 * up, 1.1 * up]; p.head = [-4 * up, 26 * up]; p.tilt = 0.15 * up; p.tail = up; p.wing = up; break; }
    case 'kneel': case 'sit': p.fold = 1; p.pitch = -0.52; p.head = [-6, breath * 1.5]; p.tail = s(t * 1.7) * 0.3; break;
    case 'sad': p.head = [6, 30]; p.tilt = 0.24 + breath * 0.02; p.tail = -0.9; break;
    case 'sleep': p.sleep = 1; p.squash = s(t * 1.4) * 0.04; p.tail = -0.3; break;
  }
  return p;
}
export function mixStand(a: Stand, b: Stand, k: number): Stand {
  const f = (x: number, y: number) => lerp(x, y, k), out = still();
  for (const key of ['lift', 'pitch', 'drop', 'tilt', 'tail', 'squash', 'hang', 'sleep', 'wing', 'fold', 'rear'] as const) out[key] = f(a[key], b[key]);
  out.head = [f(a.head[0], b.head[0]), f(a.head[1], b.head[1])]; out.feet = a.feet.map((q, i) => [f(q[0], b.feet[i][0]), f(q[1], b.feet[i][1])]) as Stand['feet'];
  return out;
}

/** A joint between a and b with two equal bones, on the side `bend` says. The end is pulled in when it is out of reach. */
function reach(a: P, b: P, bone: number, bend: number): { knee: P; end: P } {
  let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1, far = Math.min(d, bone * 1.999); dx = (dx / d) * far; dy = (dy / d) * far;
  const h = Math.sqrt(Math.max(0, bone * bone - (far * far) / 4)), end: P = [a[0] + dx, a[1] + dy];
  return { knee: [a[0] + dx / 2 + (dy / far) * h * bend, a[1] + dy / 2 - (dx / far) * h * bend], end };
}

/** Hips, shoulders and the top of the neck. Pitch turns the body about the hips, and sitting lowers them. */
function bodyOf(f: Frame, p: Stand) {
  const { len, leg, r } = f, low = lerp(1, 0.2, p.sleep), stand = leg * (1 - p.drop * 0.5) * low, span = len - r * 1.1, pitch = (p.pitch + p.stoop * 0.34) * (1 - p.sleep), hip: P = [-len / 2 + r * 0.55, -stand * lerp(1, 0.34, p.fold) - r * 0.55 - p.lift - p.rear * Math.sin(p.pitch) * span], shoulder: P = [hip[0] + Math.cos(pitch) * span, hip[1] + Math.sin(pitch) * span];
  const nape: P = [shoulder[0] + f.neck[0] * 0.98 + p.head[0] + p.nod[0] + p.sleep * r * 0.7, shoulder[1] + f.neck[1] + p.head[1] + p.nod[1] + p.sleep * (-f.neck[1] - r * 0.35)], neck = Math.hypot(...f.neck), tilt = p.tilt + p.sleep * 0.12 + clamp(p.nod[1] / neck / 1.6, -0.3, 1) * 0.55; return { hip, shoulder, span, pitch, nape, neck, tilt };
}
/** The hips of the rooster, how far it leans, and its head from there. */
function roosterOf(p: Stand) { const leg = 40 * lerp(1, 0.35, Math.max(p.fold, p.sleep)) * (1 - p.drop * 0.5), up = p.wing > 0.6; return { leg, hipY: -leg - 22 - p.lift, lean: p.pitch * 0.55 + p.stoop * 0.95, hx: 37 + p.head[0] * 0.6 - p.sleep * 14 + p.nod[0], hy: -84 + p.head[1] * 0.8 + p.sleep * 34 - (up ? 5 : 0) + p.nod[1], tilt: p.tilt + p.sleep * 0.5 - (up ? 0.3 : 0) + clamp(p.nod[1] / 60, -0.3, 1) * 0.4 }; }
/** The mouth or the beak of an animal, which holds things for it: where it is, and how far it gets when the neck stretches. */
export function muzzle(look: Look, p: Stand): { out: [number, number, number, number, number, number]; mouth: P; neck: P; to: (goal: P) => { nod: P; mouth: P } } {
  const k = SIZE[look.build], f = FRAME[look.species], bird = look.species === 'rooster' || !f, at = (nod: P): P => { const q = { ...p, nod }; let a: number, s: number, x: number, y: number, m: P; if (bird) { const r = roosterOf(q); [a, s, x, y, m] = [r.tilt, 1, r.hx, r.hy, [33, 5]]; } else { const b = bodyOf(f, q); [a, s, x, y, m] = [b.tilt, f.head, b.nape[0] + 4, b.nape[1] + 34 * f.head, look.species === 'donkey' ? [50, -16] : [35, -27]]; } return [x + (Math.cos(a) * m[0] - Math.sin(a) * m[1]) * s, y + (Math.sin(a) * m[0] + Math.cos(a) * m[1]) * s]; };
  const b = bird ? null : bodyOf(f, { ...p, nod: [0, 0] }), r = roosterOf({ ...p, nod: [0, 0] }), base: P = b ? b.shoulder : [20, -30], top: P = b ? b.nape : [r.hx, r.hy], most = b ? b.neck * 1.5 : 92, mouth = at([0, 0]);
  return { mouth, neck: base, out: bird ? [k * Math.cos(r.lean), k * Math.sin(r.lean), -k * Math.sin(r.lean) * (1 + p.squash), k * Math.cos(r.lean) * (1 + p.squash), 0, k * r.hipY] : [k, 0, 0, k, 0, 0], to: (goal) => {
    let nod: P = [0, 0], now = mouth; for (let i = 0; i < 8; i++) { const x = top[0] + nod[0] + goal[0] - now[0] - base[0], y = top[1] + nod[1] + goal[1] - now[1] - base[1], d = Math.min(1, most / (Math.hypot(x, y) || 1)); nod = [base[0] + x * d - top[0], base[1] + y * d - top[1]]; now = at(nod); } return { nod, mouth: now };
  } };
}

/** Draws the head. What it holds in its mouth comes first, so that the muzzle is over it. */
export type DrawHead = (ctx: Ctx, look: Look, face: Face) => void;
export function drawAnimal(ctx: Ctx, look: Look, stand: Stand, face: Face, drawHead: DrawHead, seconds: number, held: () => void = () => {}) {
  const k = SIZE[look.build]; ctx.scale(k, k);
  if (look.species === 'rooster') rooster(ctx, look, stand, face, held); else fours(ctx, look, stand, face, drawHead, seconds, held);
}

function fours(ctx: Ctx, look: Look, p: Stand, face: Face, drawHead: DrawHead, seconds: number, held: () => void) {
  const f = FRAME[look.species]!, { len, leg, r } = f, donkey = look.species === 'donkey', cat = look.species === 'cat', fur = look.skin, paw = donkey ? look.shoes : shade(fur, 0.35);
  const { hip, shoulder, span, pitch, nape, tilt } = bodyOf(f, p);
  const body = (path: () => void, fill: string) => { path(); ctx.fillStyle = fill; ctx.fill(); };
  const drawLeg = (i: number) => {
    const far = i < 2, hind = i % 2 === 0, joint = hind ? hip : shoulder, [ox, oy] = p.feet[i], jx = joint[0] + (far ? 7 : -7) * (hind ? 1 : -1) * 0.8 + (far ? 6 : 0), jy = joint[1] + r * 0.18, tint = far ? -0.2 : 0;
    const home = hind ? hip[0] + r * 0.95 * p.fold : -len / 2 + r * 0.55 + (Math.cos(pitch) * span) + p.fold * (r * 0.35 + 8), standing: P = [home + (far ? 9 : 0) + ox * leg, -oy * leg - f.hoof * 0.35];
    const hanging: P = [jx + ox * leg * 1.1, jy + leg * 0.8], air = p.lift > 0 ? 1 : 0, foot: P = [lerp(standing[0], hanging[0], p.hang), lerp(standing[1] - p.lift * 0.35 * air * (1 - p.hang), hanging[1], p.hang)];
    if (p.sleep > 0) { foot[0] = lerp(foot[0], joint[0] + (hind ? 26 : 44) * (leg / 70), p.sleep); foot[1] = lerp(foot[1], -f.hoof * 0.5, p.sleep); }
    const { knee, end } = reach([jx, jy], foot, lerp(leg * 0.57, Math.hypot(foot[0] - jx, foot[1] - jy) * 0.53, p.sleep), hind ? 1 : -1), path = () => { ctx.beginPath(); ctx.moveTo(jx, jy); ctx.quadraticCurveTo(lerp(jx, knee[0], 0.75), lerp(jy, knee[1], 0.75), knee[0], knee[1]); ctx.lineTo(end[0], end[1]); };
    path(); ctx.strokeStyle = LINE; ctx.lineWidth = f.limb + 7; ctx.stroke(); path(); ctx.strokeStyle = shade(fur, tint); ctx.lineWidth = f.limb; ctx.stroke();
    // The foot turns with the shin while it is in the air.
    const lean = clamp(Math.atan2(end[0] - knee[0], end[1] - knee[1]), -1, 1) * clamp((-end[1] - f.hoof) / 20, 0, 1);
    ctx.save(); ctx.translate(end[0], end[1]); ctx.rotate(-lean); ctx.beginPath();
    if (donkey) { ctx.moveTo(-f.hoof * 0.72, -f.hoof * 0.75); ctx.lineTo(f.hoof * 0.72, -f.hoof * 0.75); ctx.lineTo(f.hoof * 1.05, f.hoof * 0.42); ctx.lineTo(-f.hoof * 0.85, f.hoof * 0.42); ctx.closePath(); } else ctx.ellipse(f.hoof * 0.35, -f.hoof * 0.05, f.hoof * 1.15, f.hoof * 0.66, 0, 0, TAU);
    ctx.fillStyle = shade(paw, tint); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); ctx.restore();
    if (hind) { // The thigh, a soft round over the top of the leg.
      const round = () => { ctx.beginPath(); ctx.ellipse(lerp(jx, knee[0], 0.2) + r * 0.16, lerp(jy, knee[1], 0.2), r * 0.5, r * 0.74, pitch, 0, TAU); }; if (far) return; round(); ctx.fillStyle = fur; ctx.fill();
    } else if (!far) { ctx.beginPath(); ctx.ellipse(jx, jy - 2, f.limb * 0.8, r * 0.5, 0, 0, TAU); ctx.fillStyle = fur; ctx.fill(); }
  };

  // Tail.
  {
    const x = hip[0] - r * 0.72, y = hip[1] - r * 0.35, lift = p.tail, sway = Math.sin(seconds * 2.4) * 5, path = () => {
      ctx.beginPath(); ctx.moveTo(x + 8, y);
      if (cat) ctx.bezierCurveTo(x - 46, y + 18 - lift * 10, x - 52 + sway, y - 40 - lift * 22, x - 26 + sway * 2, y - 78 - lift * 18);
      else if (donkey) ctx.bezierCurveTo(x - 20 - lift * 16, y + 4, x - 24 - lift * 26 + sway, y + 40 - lift * 26, x - 18 - lift * 40 + sway, y + 66 - lift * 44);
      else if (look.species === 'dog') ctx.quadraticCurveTo(x - 26, y - 4 - lift * 14, x - 38 + sway, y - 34 - lift * 26);
      else ctx.lineTo(x - 4, y - 4);
    }, wide = cat ? 11 : donkey ? 7 : look.species === 'dog' ? 13 : 20;
    path(); ctx.strokeStyle = LINE; ctx.lineWidth = wide + 7; ctx.stroke(); path(); ctx.strokeStyle = look.species === 'rabbit' ? '#ffffff' : fur; ctx.lineWidth = wide; ctx.stroke();
    if (donkey) { ctx.beginPath(); ctx.ellipse(x - 18 - lift * 40 + sway, y + 72 - lift * 46, 8, 17, 0.1 + lift * 0.5, 0, TAU); ctx.fillStyle = look.hair; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); }
  }
  drawLeg(0); drawLeg(1);

  const squash = 1 + p.squash, top = r * squash;
  const trunk = () => {
    ctx.beginPath(); ctx.save(); ctx.translate(hip[0], hip[1]); ctx.rotate(pitch);
    ctx.moveTo(0, -top); ctx.bezierCurveTo(span * 0.35, -top * 0.86, span * 0.65, -top * 0.86, span, -top); ctx.bezierCurveTo(span + r * 0.95, -top, span + r * 0.95, r * 0.78, span * 0.97, r * 0.84);
    ctx.bezierCurveTo(span * 0.6, r * (cat ? 0.78 : 1.08), span * 0.35, r * (look.species === 'dog' ? 0.55 : 0.98), 0, r * 0.84); ctx.bezierCurveTo(-r * 0.98, r * 0.8, -r * 0.98, -top, 0, -top); ctx.closePath(); ctx.restore();
  };
  const wide = r * (donkey ? 0.62 : 0.72), nx = nape[0] - shoulder[0], ny = nape[1] - shoulder[1], nl = Math.hypot(nx, ny) || 1, ux = -ny / nl, uy = nx / nl, base = wide * 1.35;
  const neck = () => { ctx.beginPath(); ctx.moveTo(shoulder[0] - ux * -base - nx * 0.1, shoulder[1] + uy * -base * 0.2 - ny * 0.05); ctx.lineTo(shoulder[0] - ux * base * 0.9, shoulder[1] - r * 0.2); ctx.lineTo(nape[0] - ux * wide * 0.72, nape[1] - uy * wide * 0.72); ctx.lineTo(nape[0] + ux * wide * 0.72, nape[1] + uy * wide * 0.72); ctx.closePath(); };
  // Outline of both, then both filled, so that they are one shape.
  ctx.strokeStyle = LINE; ctx.lineWidth = W * 2; trunk(); ctx.stroke(); neck(); ctx.stroke(); body(trunk, fur); body(neck, fur);
  ctx.save(); trunk(); ctx.clip(); ctx.translate(hip[0], hip[1]); ctx.rotate(pitch); ctx.beginPath(); ctx.ellipse(span * 0.5, r * 1.02, span * 0.62, r * 0.42, 0, 0, TAU); ctx.fillStyle = shade(fur, 0.38); ctx.fill();
  if (look.species === 'dog') { ctx.beginPath(); ctx.ellipse(span * 0.42, -r * 0.55, span * 0.3, r * 0.72, 0.1, 0, TAU); ctx.fillStyle = look.hair; ctx.fill(); }
  if (cat) for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(span * (0.08 + i * 0.26), -r * 0.9, 4.5, r * 0.62, 0.12, 0, TAU); ctx.fillStyle = look.hair; ctx.fill(); }
  if (look.accessory === 'backpack') { ctx.restore(); ctx.save(); }
  ctx.restore();
  if (donkey) { // A bristly mane down the back of the neck.
    ctx.beginPath(); const n = 6; for (let i = 0; i <= n; i++) { const q = i / n, x = lerp(shoulder[0], nape[0], q) - ux * wide * lerp(1.15, 0.7, q), y = lerp(shoulder[1] - r * 0.4, nape[1], q) - uy * wide * 0.7; if (i) ctx.lineTo(x - 15, y + 5); ctx[i ? 'lineTo' : 'moveTo'](x + 4, y); }
    ctx.lineTo(nape[0], nape[1]); ctx.lineTo(shoulder[0], shoulder[1] - r * 0.3); ctx.closePath(); ctx.save(); ctx.clip(); ctx.restore(); ctx.fillStyle = look.hair; ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); ctx.fill(); body(neck, fur);
  }
  if (look.accessory === 'cape' || look.accessory === 'backpack') { // A blanket, or a sack, over the back.
    ctx.save(); ctx.translate(lerp(hip[0], shoulder[0], 0.5), lerp(hip[1], shoulder[1], 0.5)); ctx.rotate(pitch); ctx.beginPath();
    if (look.accessory === 'cape') ctx.roundRect(-span * 0.32, -r * 1.05, span * 0.64, r * 1.25, 8); else ctx.ellipse(0, -r * 1.25, span * 0.42, r * 0.62, 0, 0, TAU);
    ctx.fillStyle = look.accessoryColor; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); ctx.restore();
  }
  drawLeg(2); drawLeg(3);
  if (look.accessory === 'scarf') { ctx.beginPath(); ctx.ellipse(lerp(shoulder[0], nape[0], 0.55), lerp(shoulder[1], nape[1], 0.55), wide * 1.15, wide * 0.42, Math.atan2(uy, ux), 0, TAU); ctx.fillStyle = look.accessoryColor; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); }
  held();
  ctx.save(); ctx.translate(nape[0] + 4, nape[1] + 34 * f.head); ctx.rotate(tilt); ctx.scale(f.head, f.head); drawHead(ctx, look, face); ctx.restore();
}

function rooster(ctx: Ctx, look: Look, p: Stand, face: Face, held: () => void) {
  const { hipY, lean, hx, hy, tilt } = roosterOf(p), out = () => { ctx.strokeStyle = LINE; ctx.lineWidth = W; ctx.stroke(); }, gold = look.hair, legs = look.shoes;
  const foot = (i: number, x: number) => {
    const [ox, oy] = p.feet[i], far = i === 0, end: P = [x + ox * 40, -oy * 34 - 3 - p.lift * (p.hang ? 0.9 : 0.4)], { knee } = reach([x - 2, hipY + 12], end, 27, 1), path = () => { ctx.beginPath(); ctx.moveTo(x - 2, hipY + 12); ctx.lineTo(knee[0], knee[1]); ctx.lineTo(end[0], end[1]); for (const a of [15, 7, -11]) { ctx.moveTo(end[0], end[1] - 3); ctx.lineTo(end[0] + a, end[1] + 2); } };
    path(); ctx.strokeStyle = LINE; ctx.lineWidth = 10; ctx.stroke(); path(); ctx.strokeStyle = shade(legs, far ? -0.2 : 0); ctx.lineWidth = 5; ctx.stroke();
  };
  foot(0, 6); foot(2, -6);
  ctx.save(); ctx.translate(0, hipY); ctx.rotate(lean); ctx.scale(1, 1 + p.squash);
  // Tail feathers, back to front.
  for (let i = 0; i < 6; i++) {
    const a = -0.62 - i * 0.24 - p.tail * 0.08, l = 66 - Math.abs(i - 2) * 6, x = -28, y = -16, tx = x - Math.cos(a) * l, ty = y + Math.sin(a) * l;
    const path = () => { ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - Math.cos(a) * l * 0.5 + 4, y + Math.sin(a) * l * 0.95 - 8, tx - 12, ty + 14 + i * 2); }; path(); ctx.strokeStyle = LINE; ctx.lineWidth = 19; ctx.stroke(); path(); ctx.strokeStyle = [look.top, look.bottom, shade(look.top, 0.22)][i % 3]; ctx.lineWidth = 12.5; ctx.stroke();
  }
  const trunk = () => { ctx.beginPath(); ctx.moveTo(-34, -20); ctx.bezierCurveTo(-26, 20, 16, 34, 36, 2); ctx.bezierCurveTo(46, -16, hx + 20, hy + 34, hx + 15, hy + 4); ctx.lineTo(hx - 17, hy + 2); ctx.bezierCurveTo(hx - 22, hy + 38, -8, -26, -34, -20); ctx.closePath(); };
  trunk(); ctx.lineWidth = W * 2; ctx.strokeStyle = LINE; ctx.stroke(); ctx.fillStyle = look.skin; ctx.fill();
  // The golden collar.
  ctx.save(); trunk(); ctx.clip(); ctx.beginPath(); ctx.moveTo(hx - 40, hy - 10); ctx.lineTo(hx + 40, hy - 10); const edge = 7; for (let i = 0; i <= edge; i++) { const x = hx + 32 - i * 11; ctx.lineTo(x, hy + 40 + (i % 2) * 15); ctx.lineTo(x - 5, hy + 46 + ((i + 1) % 2) * 10); } ctx.closePath(); ctx.fillStyle = gold; ctx.fill(); ctx.restore();
  // The wing beats when it is raised.
  ctx.save(); ctx.translate(2, -22); ctx.rotate(p.wing * 1.5); ctx.beginPath(); ctx.moveTo(8, -12); ctx.bezierCurveTo(-8, -22, -42, -10, -56, 12); ctx.quadraticCurveTo(-44, 10, -42, 17); ctx.quadraticCurveTo(-32, 13, -28, 21); ctx.quadraticCurveTo(-18, 15, -12, 20); ctx.bezierCurveTo(6, 18, 18, 4, 8, -12); ctx.closePath(); ctx.fillStyle = look.top; ctx.fill(); out();
  ctx.beginPath(); ctx.moveTo(-2, -4); ctx.quadraticCurveTo(-20, -4, -34, 6); ctx.strokeStyle = shade(look.top, 0.35); ctx.lineWidth = 4; ctx.stroke(); ctx.restore();

  held();
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(tilt);
  const red = look.accessoryColor; // comb and wattle
  ctx.beginPath(); ctx.moveTo(-17, -10); ctx.bezierCurveTo(-28, -32, -12, -38, -9, -25); ctx.bezierCurveTo(-8, -46, 8, -46, 7, -26); ctx.bezierCurveTo(12, -40, 25, -32, 15, -10); ctx.closePath(); ctx.fillStyle = red; ctx.fill(); out();
  const gape = clamp(face.mouthOpen, 0, 1) * 0.55;
  for (const side of [1, -1]) { ctx.save(); ctx.translate(15, 3); ctx.rotate(side > 0 ? gape : -gape * 0.8); ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-1, side * 9); ctx.quadraticCurveTo(14, side * 8, 26, side > 0 ? 1 : 3); ctx.lineTo(-2, 1); ctx.closePath(); ctx.fillStyle = side > 0 ? shade(legs, -0.12) : legs; ctx.fill(); out(); ctx.restore(); }
  ctx.beginPath(); ctx.ellipse(12, 21, 7, 12, -0.1, 0, TAU); ctx.fillStyle = red; ctx.fill(); out();
  ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.fillStyle = look.skin; ctx.fill(); out(); ctx.beginPath(); ctx.arc(-3, 6, 16, 0.6, 2.4); ctx.strokeStyle = gold; ctx.lineWidth = 5; ctx.stroke();
  const open = face.eyeOpen * face.eyeSize, ex = 5 + face.lookX * 2, ey = -4 + face.lookY * 2;
  if (open < 0.2) { ctx.beginPath(); ctx.arc(5, -6, 6, 0.2 * Math.PI, 0.8 * Math.PI); ctx.strokeStyle = LINE; ctx.lineWidth = 3; ctx.stroke(); }
  else { ctx.beginPath(); ctx.ellipse(5, -4, 7.5 * face.eyeSize, 8 * open, 0, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 2.2; ctx.stroke(); ctx.beginPath(); ctx.ellipse(ex + 1.5, ey, 3.8, 4.4 * Math.min(1, open), 0, 0, TAU); ctx.fillStyle = face.heart > 0.5 ? '#e63960' : '#221c2b'; ctx.fill(); ctx.beginPath(); ctx.arc(ex + 2.8, ey - 1.8, 1.2, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); }
  if (Math.abs(face.browTilt) > 0.2) { ctx.beginPath(); ctx.moveTo(-5, -15 - face.browTilt * 4); ctx.lineTo(14, -15 + face.browTilt * 4); ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke(); }
  ctx.restore(); ctx.restore();
}
