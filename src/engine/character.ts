import { clamp, lerp, shade, TAU } from './anim.ts';
import { animalBounds, drawAnimal, isAnimal, mixStand, muzzle, standOf, type Stand } from './animal.ts';
import { drawLimb, drawPart, headFor, type Art, type DrawnPart } from './drawn.ts';
import { alive, blinksNear, lookAt, signAt, voiced, type Speech } from './face/act.ts';
import { handGoes, handsAt, type HandSpot } from './face/hands.ts';
import { drawHead } from './face/head.ts';
import { Eye3 } from './face/skull.ts';
import { joined, MOODS, type FaceKey, type Look as FaceLook } from './face/look.ts';
import type { Action, Build, Ctx, Expression, Look } from './types.ts';

/**
 * The built-in puppet: a cut-out rig drawn with canvas paths. It needs no artwork and no network, so a film can be
 * cast, acted and lip-synced offline. Angles are radians; a limb at 0 hangs straight down and swings forward for
 * positive angles. The anchor is on the ground between the feet, and the puppet faces right.
 */
export interface Pose {
  lift: number; lean: number; headTilt: number; squash: number;
  armNear: [number, number]; armFar: [number, number];
  legNear: [number, number]; legFar: [number, number];
  lying: number;
}
export interface Face {
  mouthOpen: number; mouthRound: number; smile: number; eyeOpen: number; eyeSize: number;
  lookX: number; lookY: number; browRaise: number; browTilt: number; blush: number; heart: number;
}

const LEG = 74, SHIN = 74, ARM = 58, FOREARM = 56, TORSO = 118, HEAD = 60;
const LINE = '#2a2433';

const BUILD: Record<Build, { scale: number; head: number; wide: number; leg: number }> = {
  adult: { scale: 1, head: 1, wide: 1, leg: 1 },
  child: { scale: 0.74, head: 1.28, wide: 0.96, leg: 0.8 },
  elder: { scale: 0.95, head: 1.04, wide: 1.06, leg: 0.92 },
  big: { scale: 1.1, head: 0.96, wide: 1.42, leg: 0.96 },
};

const rest = (): Pose => ({
  lift: 0, lean: 0, headTilt: 0, squash: 0, armNear: [0.12, 0.18], armFar: [-0.12, 0.1],
  legNear: [0.05, 0], legFar: [-0.05, 0], lying: 0,
});

/** Pose of an action after `t` seconds. Every action loops. */
export function poseOf(action: Action, t: number): Pose {
  const p = rest(), s = Math.sin, c = Math.cos;
  const breath = s(t * 2.1);
  switch (action) {
    case 'idle':
      p.squash = breath * 0.012; p.armNear = [0.1 + breath * 0.03, 0.2]; p.armFar = [-0.1 - breath * 0.03, 0.12];
      p.headTilt = s(t * 0.9) * 0.03; break;
    case 'walk': case 'run': {
      const run = action === 'run', w = t * TAU * (run ? 1.55 : 0.95), reach = run ? 0.85 : 0.48;
      const leg = (phase: number): [number, number] =>
        [s(phase) * reach + (run ? 0.15 : 0), -Math.max(0, c(phase)) * (run ? 1.5 : 0.75) - (run ? 0.25 : 0.04)];
      p.legNear = leg(w); p.legFar = leg(w + Math.PI);
      const bend = run ? 1.45 : 0.3;
      p.armNear = [-s(w) * (run ? 0.95 : 0.5), bend]; p.armFar = [s(w) * (run ? 0.95 : 0.5), bend];
      p.lean = run ? 0.2 : 0.05; p.lift = run ? Math.abs(c(w)) * 16 : 0; p.headTilt = s(w * 2) * 0.025; break;
    }
    case 'jump': {
      const k = (t * 0.95) % 1, air = clamp((k - 0.25) / 0.5, 0, 1), up = air > 0 && air < 1 ? 4 * air * (1 - air) : 0;
      const crouch = k < 0.25 ? s((k / 0.25) * Math.PI) : k > 0.75 ? s(((k - 0.75) / 0.25) * Math.PI) * 0.8 : 0;
      p.lift = up * 130; p.legNear = [0.75 * crouch + 0.35 * up, -1.45 * crouch - 0.7 * up];
      p.legFar = [0.75 * crouch - 0.25 * up, -1.45 * crouch - 0.4 * up];
      p.armNear = [lerp(0.2, 2.6, up) - crouch * 0.9, 0.35]; p.armFar = [lerp(-0.2, 2.3, up) - crouch * 0.9, 0.35];
      p.lean = crouch * 0.25; break;
    }
    case 'wave':
      p.armNear = [2.55, 0.35 + s(t * 11) * 0.42]; p.headTilt = -0.08; p.squash = breath * 0.01; break;
    case 'talk':
      p.armNear = [0.45 + s(t * 2.7) * 0.22, 1.05 + s(t * 3.9) * 0.4]; p.armFar = [0.2 + s(t * 2.2 + 1) * 0.18, 0.8 + s(t * 3.1) * 0.3];
      p.headTilt = s(t * 3.3) * 0.05; p.lean = s(t * 1.7) * 0.03; break;
    case 'point':
      p.armNear = [1.5 + breath * 0.02, 0.05]; p.lean = 0.06; p.armFar = [-0.2, 0.3]; break;
    case 'reach': p.armNear = [1.9, 0.1]; p.armFar = [1.75, 0.15]; p.lean = 0.14; p.headTilt = -0.12; break;
    case 'kick': { const k = (t * 1.1) % 1, up = k < 0.25 ? 0 : Math.sin(clamp((k - 0.25) / 0.5, 0, 1) * Math.PI); p.legNear = [-0.35 * s(clamp(k / 0.25, 0, 1) * Math.PI) + 1.45 * up, -0.9 * (1 - up) * (k < 0.75 ? 1 : 0) * Math.min(1, k * 8)]; p.lean = -0.3 * up; p.armNear = [-0.6 * up, 0.5]; p.armFar = [0.9 * up, 0.5]; break; }
    case 'think':
      p.armNear = [0.75, 2.05]; p.armFar = [0.55, 1.2]; p.headTilt = 0.1 + s(t * 0.8) * 0.04; break;
    case 'cheer':
      p.armNear = [2.7 + s(t * 9) * 0.15, 0.25]; p.armFar = [-2.7 - s(t * 9) * 0.15, -0.25];
      p.lift = Math.abs(s(t * 6)) * 26; p.squash = -Math.abs(s(t * 6)) * 0.03; break;
    case 'dance': {
      const w = t * 6.4; p.lean = s(w) * 0.14; p.headTilt = -s(w) * 0.16; p.squash = Math.abs(c(w)) * 0.05;
      p.armNear = [1.3 + s(w) * 0.9, 0.9]; p.armFar = [-1.3 + s(w) * 0.9, -0.9];
      p.legNear = [0.2 + s(w) * 0.2, -0.25 - s(w) * 0.2]; p.legFar = [-0.2 + s(w) * 0.2, -0.05 + Math.min(0, s(w)) * 0.3]; break;
    }
    case 'sit':
      p.legNear = [1.5, -1.5]; p.legFar = [1.36, -1.42]; p.armNear = [0.5, 0.75]; p.armFar = [0.42, 0.7];
      p.squash = breath * 0.01; break;
    // One knee on the ground, that shin behind.
    case 'kneel':
      p.legNear = [1.5, -1.5]; p.legFar = [-0.05, -1.48]; p.armNear = [0.35, 0.6]; p.armFar = [0.3, 0.55]; p.lean = 0.08;
      p.squash = breath * 0.01; break;
    case 'sad':
      p.lean = 0.16; p.headTilt = 0.3 + breath * 0.02; p.armNear = [0.02, 0.06]; p.armFar = [-0.02, 0.04]; break;
    case 'sleep': p.lying = 1; p.squash = s(t * 1.4) * 0.025; p.armNear = [-0.15, 0.1]; p.armFar = [0, 0]; break;
  }
  return p;
}

function mix<T>(a: T, b: T, k: number): T {
  if (typeof a === 'number') return lerp(a, b as number, k) as T;
  if (Array.isArray(a)) return a.map((v, i) => mix(v, (b as unknown[])[i], k)) as T;
  const out: Record<string, unknown> = {};
  for (const key in a) out[key] = mix((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], k);
  return out as T;
}

export function faceOf(expression: Expression): Face {
  const f: Face = {
    mouthOpen: 0, mouthRound: 0, smile: 0.35, eyeOpen: 1, eyeSize: 1, lookX: 0, lookY: 0, browRaise: 0, browTilt: 0,
    blush: 0, heart: 0,
  };
  switch (expression) {
    case 'happy': return { ...f, smile: 1, browRaise: 0.35, blush: 0.6, eyeSize: 1.05 };
    case 'sad': return { ...f, smile: -0.9, browTilt: -0.8, lookY: 0.5, eyeOpen: 0.8 };
    case 'angry': return { ...f, smile: -0.7, browTilt: 1, browRaise: -0.5, eyeOpen: 0.75 };
    case 'surprised': return { ...f, smile: 0, mouthOpen: 0.75, mouthRound: 1, browRaise: 1, eyeSize: 1.3 };
    case 'worried': return { ...f, smile: -0.4, browTilt: -0.7, browRaise: 0.4 };
    case 'sleepy': return { ...f, smile: 0.1, eyeOpen: 0.3, browRaise: -0.2 };
    case 'love': return { ...f, smile: 1, blush: 1, heart: 1, eyeSize: 1.15 };
    case 'neutral': return f;
    default: { const l = MOODS[expression] as Partial<FaceLook>, lids = l.lids ?? 1; return { ...f, smile: l.smile ?? 0.1, mouthOpen: l.open ?? 0, mouthRound: l.round ?? 0, eyeOpen: Math.min(1, lids), eyeSize: 1 + Math.max(0, lids - 1) * 0.7, lookX: l.x ?? 0, lookY: l.y ?? 0, browRaise: l.brows ?? 0, browTilt: l.frown ?? 0, blush: Math.max(0, l.blush ?? 0) }; }
  }
}
/** What a character feels, in the words of a full face. */
export const feeling = (e: Expression): Partial<FaceLook> => (e === 'neutral' ? { smile: 0.12 } : e === 'love' ? MOODS.loving : MOODS[e]);
/** The whole face of a character at a frame: what it feels, what was set by hand, what it says, and the small things of life. */
export function castFace(expressions: Performance['expressions'], looks: readonly FaceKey[] | undefined, frame: number, fps: number, seed: number, said: Speech | null, asleep = false): FaceLook {
  const over = Math.round(fps * 0.34), keys: FaceKey[] = expressions.map((e, i) => ({ frame: e.frame, over: i ? over : 0, ease: 'inOut', flow: 0.6, look: joined(lookAt([], 0, false), feeling(e.expression)) })), l = joined(lookAt(looks ?? [], frame, true, fps), lookAt(keys, frame, true, fps)); return asleep ? { ...l, lids: 0, joy: 0 } : voiced(alive(l, frame / fps, seed, 1, !!said?.mouth, blinksNear(looks, frame, fps)), said);
}

/** The step in force at a frame, the one before it, and how far the change-over has come. */
export function step<T extends { frame: number }>(list: T[], frame: number, blendFrames: number) {
  let i = -1;
  for (let j = 0; j < list.length && list[j].frame <= frame; j++) i = j;
  const now = list[Math.max(0, i)], before = i > 0 ? list[i - 1] : now;
  return { now, before, k: i > 0 ? clamp((frame - now.frame) / Math.max(1, blendFrames), 0, 1) : 1 };
}

type P = [number, number];
type M = [number, number, number, number, number, number];
/** What a puppet has in its hands, or in its mouth, and how it is bent for that. See hold.ts. */
export interface Busy {
  /** Elbow and hand of an arm that is not free to act, measured on the trunk. */
  arms: Partial<Record<'near' | 'far', [P, P]>>;
  /** How far it bends down, 0 to 1. */ stoop: number; /** How far an animal stretches its neck. */ nod: P;
  /** What it holds: behind the fingers of an arm, before the body with both, or in a mouth. */
  holds: { arm: 'near' | 'far' | null; /** The far arm comes round to the front with it. */ before: boolean; /** Both arms lift it over the head, and are behind it. */ over: boolean; draw: () => void }[];
}
export interface Performance {
  busy?: Busy | null;
  look: Look; facing: 'left' | 'right'; frame: number; fps: number;
  /** Drawn by somebody: heads, a body and limbs that lie on the bones. Not for four-legged animals. */
  art?: Art | null;
  actions: { frame: number; action: Action }[];
  expressions: { frame: number; expression: Expression }[];
  /** Mouth shape from the dialogue being spoken, if any. */
  mouth: { open: number; round: number } | null;
  /** For a character with a full face: what is said, and what was set by hand. */
  said?: Speech | null; looks?: readonly FaceKey[];
  /** Keeps two puppets from blinking together. */
  seed: number;
}

/** The act of a puppet at a frame: blended from the one before it, and bent down as far as `stoop` says. */
/** A drawn figure has its near shoulder at the back: that arm goes up behind the head, and not across the face. */
function posed(action: Action, t: number, drawn?: boolean): Pose { const p = poseOf(action, t); if (drawn && action === 'cheer') [p.armNear, p.armFar] = [p.armFar, p.armNear]; if (drawn && action === 'wave') p.armNear = [-p.armNear[0], -p.armNear[1]]; return p; }
function acting(perf: Pick<Performance, 'look' | 'actions' | 'fps' | 'frame'> & { drawn?: boolean }, stoop = 0, nod: P = [0, 0]) {
  const { fps, frame } = perf, a = step(perf.actions.length ? perf.actions : [{ frame: 0, action: 'idle' as Action }], frame, fps * 0.2), seconds = (from: number) => Math.max(0, frame - from) / fps;
  let pose = posed(a.now.action, seconds(a.now.frame), perf.drawn); if (a.k < 1) pose = mix(posed(a.before.action, seconds(a.before.frame), perf.drawn), pose, a.k);
  let stand: Stand | null = null; if (isAnimal(perf.look)) { stand = standOf(a.now.action, seconds(a.now.frame)); if (a.k < 1) stand = mixStand(standOf(a.before.action, seconds(a.before.frame)), stand, a.k); stand.nod = nod; stand.stoop = stoop; }
  if (stoop > 0) {
    // Knees and back share the way down. Who sits or lies has only the back for it.
    const up = clamp(1 - Math.abs(pose.legNear[1] + pose.legFar[1]) / 2.4, 0, 1) * (1 - pose.lying), k = stoop * up; pose.legNear = mix(pose.legNear, [1.2, -2.1], k); pose.legFar = mix(pose.legFar, [0.95, -1.9], k); pose.lean = lerp(pose.lean, Math.max(pose.lean, 1.1), stoop * (1 - pose.lying)); pose.lift *= 1 - stoop;
  }
  return { a, pose, stand };
}
const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]], turned = (r: number): M => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
/** The feet decide how high the hips are: the lower one always stands on the ground, and `lift` is what takes the puppet off it. */
/** How high a sitting figure's seat is above its feet, at scale 1. */
export const seatHeight = (look: Look) => 91 * (BUILD[look.build].leg * BUILD[look.build].scale) / (BUILD.adult.leg * BUILD.adult.scale);
/** How long the bones of an upright figure are, before its build scales it as a whole. */
export const boneSizes = (look: Look) => ({ trunk: TORSO, arm: ARM + FOREARM, leg: (LEG + SHIN) * BUILD[look.build].leg, wide: BUILD[look.build].wide, head: BUILD[look.build].head });
function groundOf(p: Pose, b: (typeof BUILD)[Build]) { const thigh = LEG * b.leg, shin = SHIN * b.leg, low = (l: [number, number]) => Math.cos(l[0]) * thigh + Math.cos(l[0] + l[1]) * shin; return Math.max(low(p.legNear), low(p.legFar)) + 9; }
/** The parts of a puppet that hold things, on its trunk, and the way from there to its anchor. An animal has only its mouth. */
export interface Actor { out: M; mouth: P; /** How high the top of its head is, with its hat. */ crown: number; arms: Record<'near' | 'far', [P, P, P]> | null; /** For an animal: where its neck starts, and where its mouth comes to when the neck stretches. */ neck: P; to: (goal: P) => { nod: P; mouth: P } }
/** Where the shoulders are. A drawn body is seen from three-quarters, so its near shoulder is at the back, and the chest goes on before it. */
const shoulders = (w: number, drawn?: boolean) => (drawn ? { near: -12 * w, far: 17 * w } : { near: 25 * w, far: -27 * w });
export function actorAt(perf: Pick<Performance, 'look' | 'facing' | 'actions' | 'fps' | 'frame'> & { drawn?: boolean }, stoop = 0): Actor {
  const { pose: p, stand } = acting(perf, stoop), side: M = perf.facing === 'left' ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, 1, 0, 0]; if (stand) { const m = muzzle(perf.look, stand); return { ...m, out: times(side, m.out), arms: null, crown: m.mouth[1] }; }
  const b = BUILD[perf.look.build], w = b.wide, ground = groundOf(p, b), donkey = perf.look.species === 'donkey', tilt = p.headTilt - p.lean * 0.6;
  let m: M = times(side, [b.scale, 0, 0, b.scale, 0, 0]); if (p.lying > 0.01) m = times(times(m, turned((-Math.PI / 2) * p.lying)), [1, 0, 0, 1, -46 * w * p.lying, ground * 0.9 * p.lying]); m = times(times(times(m, [1, 0, 0, 1, 0, -ground - p.lift]), turned(p.lean)), [1 + p.squash * 0.6, 0, 0, 1 - p.squash, 0, 0]);
  const arm = (x: number, [a, c]: [number, number]): [P, P, P] => { const y = -TORSO + 16, e: P = [x + Math.sin(a) * ARM, y + Math.cos(a) * ARM]; return [[x, y], e, [e[0] + Math.sin(a + c) * FOREARM, e[1] + Math.cos(a + c) * FOREARM]]; }, [mx, my] = donkey ? [30, -14] : [17, -26];
  const mouth: P = [3 + (Math.cos(tilt) * mx - Math.sin(tilt) * my) * b.head, -TORSO + 2 + (Math.sin(tilt) * mx + Math.cos(tilt) * my) * b.head]; return { out: m, mouth, crown: -TORSO + 2 - (HEAD * 2 + (perf.look.accessory === 'hat' || perf.look.accessory === 'crown' ? 34 : 8)) * b.head, arms: { near: arm(shoulders(w, perf.drawn).near, p.armNear), far: arm(shoulders(w, perf.drawn).far, p.armFar) }, neck: [0, -TORSO], to: () => ({ nod: [0, 0], mouth }) };
}

export function drawCharacter(ctx: Ctx, perf: Performance) {
  const { fps, frame, busy } = perf;
  const expressions = perf.expressions.length ? perf.expressions : [{ frame: 0, expression: 'neutral' as Expression }];
  const { a, pose, stand } = acting({ ...perf, drawn: !!perf.art }, busy?.stoop, busy?.nod), e = step(expressions, frame, fps * 0.15);
  let face = faceOf(e.now.expression);
  if (e.k < 1) face = mix(faceOf(e.before.expression), face, e.k);
  if (a.now.action === 'sleep') { face.eyeOpen = 0; face.heart = 0; }
  const blink = (frame / fps + perf.seed * 0.37) % 3.4;
  if (blink < 0.13) face.eyeOpen *= Math.abs(blink - 0.065) / 0.065;
  if (perf.mouth) { face.mouthOpen = Math.max(perf.mouth.open, 0.02); face.mouthRound = perf.mouth.round; }

  ctx.save();
  if (perf.facing === 'left') ctx.scale(-1, 1);
  const b = BUILD[perf.look.build];
  ctx.lineJoin = ctx.lineCap = 'round';
  if (stand) {
    drawAnimal(ctx, perf.look, stand, face, (c, look, f) => head(c, look, f, ellipse(c)), frame / fps + perf.seed, () => busy?.holds.forEach((h) => h.draw()));
    ctx.restore(); return;
  }
  ctx.scale(b.scale, b.scale);
  const art = perf.art && { ...perf.art, head: headFor(perf.art.drawn, { expression: e.k < 0.5 ? e.before.expression : e.now.expression, open: perf.mouth?.open ?? 0, shut: a.now.action === 'sleep' || (blink < 0.13 && ['neutral', 'worried'].includes(e.now.expression)) }) };
  const own = perf.look.face, asleep = a.now.action === 'sleep', full: Full | null = own && !art && perf.look.species !== 'robot' && perf.look.species !== 'donkey' && perf.look.species !== 'rooster' ? (layer) => { const at = (f: number) => castFace(expressions, perf.looks, f, fps, perf.seed, f === frame ? perf.said ?? null : null, asleep), l = at(frame), was = at(Math.max(0, frame - 0.1 * fps)), left = perf.facing === 'left'; if (left) ctx.scale(-1, 1); drawHead(ctx, own, l, { x: 0, y: -76, tall: 150, sec: frame / fps + perf.seed, yaw: left ? -26 : 26, layer, swing: [(l.turn - was.turn) * 10, (l.nod - was.nod) * 10], sign: perf.looks && signAt(perf.looks, frame) }); if (left) ctx.scale(-1, 1); } : null;
  const goes = full && perf.looks?.length ? handsAt(perf.looks, frame, fps) : null, hands: Raised | null = goes && { now: goes, eye: ((l) => Eye3.of(l.turn + (perf.facing === 'left' ? -26 : 26), l.nod, l.tilt))(castFace(expressions, perf.looks, frame, fps, perf.seed, null, asleep)), left: perf.facing === 'left' };
  drawBody(ctx, perf.look, pose, face, b, busy, art, full, hands);
  ctx.restore();
}

/** Hands that go to the face: what they do, and how the head is seen. */
interface Raised { now: NonNullable<ReturnType<typeof handsAt>>; eye: Eye3; left: boolean }
type Full = (layer: 'back' | 'front') => void;
function drawBody(ctx: Ctx, look: Look, p: Pose, f: Face, b: (typeof BUILD)[Build], busy?: Busy | null, art?: (Art & { head: DrawnPart }) | null, full?: Full | null, hands?: Raised | null) {
  const animal = look.species !== 'person', robot = look.species === 'robot';
  const thigh = LEG * b.leg, shin = SHIN * b.leg, w = b.wide;
  const ground = groundOf(p, b);
  const hipY = -ground - p.lift;

  if (p.lying > 0.01) { ctx.rotate(-Math.PI / 2 * p.lying); ctx.translate(-46 * w * p.lying, ground * 0.9 * p.lying); }
  ctx.translate(0, hipY);

  const limb = (x0: number, y0: number, a1: number, a2: number, l1: number, l2: number, width: number, upper: string, lower: string, set?: [P, P]) => {
    const x1 = set ? set[0][0] : x0 + Math.sin(a1) * l1, y1 = set ? set[0][1] : y0 + Math.cos(a1) * l1;
    const x2 = set ? set[1][0] : x1 + Math.sin(a1 + a2) * l2, y2 = set ? set[1][1] : y1 + Math.cos(a1 + a2) * l2;
    const path = () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); };
    path(); ctx.strokeStyle = LINE; ctx.lineWidth = width + 7; ctx.stroke();
    path(); ctx.strokeStyle = lower; ctx.lineWidth = width; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.lineTo(lerp(x1, x2, 0.35), lerp(y1, y2, 0.35)); ctx.strokeStyle = upper; ctx.stroke();
    return [x2, y2, a1 + a2] as const;
  };
  const blob = ellipse(ctx);
  const leg = (pose: [number, number], far: boolean) => {
    if (art) { const x0 = far ? 8 * w : -7 * w, knee: P = [x0 + Math.sin(pose[0]) * thigh, -4 + Math.cos(pose[0]) * thigh], turn = pose[0] + pose[1]; if (drawLimb(ctx, art, far ? art.drawn.farLeg : art.drawn.leg, [x0, -4], knee, [knee[0] + Math.sin(turn) * shin, knee[1] + Math.cos(turn) * shin], clamp(turn, -1.2, 0.9) * 0.75)) return; }
    const tint = far ? -0.18 : 0;
    const [x, y, angle] = limb(far ? -9 * w : 9 * w, -4, pose[0], pose[1], thigh, shin, 25,
      shade(look.bottom, tint), shade(robot ? look.skin : look.bottom, tint));
    ctx.save(); ctx.translate(x, y); ctx.rotate(-clamp(angle, -1.2, 0.9) * 0.75);
    ctx.beginPath(); ctx.ellipse(9, 2, 22, 11, 0, 0, TAU);
    ctx.fillStyle = shade(look.shoes, tint); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.restore();
  };
  const shoulderY = -TORSO + 16;
  // Hands that go to the face leave the arm's own act for as long as they are there.
  const raised = (far: boolean): { set: [P, P]; way: P; grip: HandSpot['grip']; front: boolean } | null => {
    const name = far ? 'far' : 'near'; if (!hands || busy?.arms[name] || busy?.holds.some((h) => h.arm === name)) return null; /* The far hand goes to the far side of a head, for the near arm would cross the face. */ const back = ['scratch', 'ear'].includes(hands.now.to === 'none' ? hands.now.from : hands.now.to), list = handGoes(hands.now, far === back); if (!list.length) return null; const side = far ? -1 : 1, x0 = far ? -27 * w : 25 * w, act = far ? p.armFar : p.armNear, ex = x0 + Math.sin(act[0]) * ARM, ey = shoulderY + Math.cos(act[0]) * ARM; let at: P = [ex + Math.sin(act[0] + act[1]) * FOREARM, ey + Math.cos(act[0] + act[1]) * FOREARM], out: P = [side * 0.4, 0.6], way: P = [at[0] - ex, at[1] - ey], grip: HandSpot['grip'] = 'fist', front = false; const long0 = Math.hypot(...way) || 1; way = [way[0] / long0, way[1] / long0];
    for (const { spot: q, much } of list) {
      let there: P, point: P; if (q.of === 'head') { const own = hands.left ? -side : side, on = (v: readonly number[]): P => { const [x, y] = hands.eye.see([v[0] * own, v[1], v[2]]), X = x * 150 * (hands.left ? -1 : 1) * b.head, Y = (y * 150 - 76) * b.head, a = p.headTilt - p.lean * 0.6; return [3 + X * Math.cos(a) - Y * Math.sin(a), -TORSO + 2 + X * Math.sin(a) + Y * Math.cos(a)]; }; there = on(q.at); const tip = on([q.at[0] + q.way[0] * 0.1, q.at[1] + q.way[1] * 0.1, q.at[2] + q.way[2] * 0.1]); point = [tip[0] - there[0], tip[1] - there[1]]; }
      else { there = [(q.of === 'hips' ? 0 : 3) + side * q.at[0] * 330 * w, (q.of === 'hips' ? 0 : -TORSO + 2) - q.at[1] * 330]; point = [side * q.way[0], -q.way[1]]; } const n = Math.hypot(...point) || 1; at = [lerp(at[0], there[0], much), lerp(at[1], there[1], much)]; way = [lerp(way[0], point[0] / n, much), lerp(way[1], point[1] / n, much)]; out = [lerp(out[0], side * q.out[0], much), lerp(out[1], -q.out[1], much)]; if (much > 0.45) grip = q.grip; if (much > 0.3 && q.of !== 'hips') front = true;
    }
    // The hand is seen at its middle, so the wrist is a little before it.
    const wrist: P = [at[0] - way[0] * 17, at[1] - way[1] * 17], dx = wrist[0] - x0, dy = wrist[1] - shoulderY, d = Math.max(1, Math.hypot(dx, dy)), k = Math.max(1, d / ((ARM + FOREARM) * (front ? 0.86 : 0.97))), l1 = ARM * k, l2 = FOREARM * k, x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), nx = -dy / d, ny = dx / d, s = nx * out[0] + ny * out[1] < 0 ? -1 : 1; return { set: [[x0 + (dx / d) * x + nx * h * s, shoulderY + (dy / d) * x + ny * h * s], wrist], way, grip, front };
  };
  const up = { near: raised(false), far: raised(true) };
  /** A hand with fingers, for when it is close to a face. */
  const palm = ([x, y]: P, [vx, vy]: P, grip: HandSpot['grip'], color: string, side: number) => { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(vx, -vy)); ctx.scale(1.28, 1.28); const open = grip === 'open' || grip === 'blade', shape = () => { ctx.beginPath(); if (open) { ctx.moveTo(-9, 4); ctx.bezierCurveTo(-14, -6, -12.5, -14, -11.5, -26); ctx.quadraticCurveTo(-10, -32, -6, -31); ctx.quadraticCurveTo(-3, -36, 1, -34.5); ctx.quadraticCurveTo(5, -36, 7, -31); ctx.quadraticCurveTo(12, -30, 12, -24); ctx.bezierCurveTo(13, -14, 14, -6, 9, 4); } else { ctx.moveTo(-9, 4); ctx.bezierCurveTo(-15, -4, -14, -20, -6, -21); ctx.lineTo(7, -21); ctx.bezierCurveTo(14, -20, 15, -4, 9, 4); } ctx.closePath(); };
    ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; if (grip === 'point') { ctx.beginPath(); ctx.roundRect(-9 * side - 4.5, -42, 9, 28, 4.5); ctx.fillStyle = color; ctx.fill(); ctx.stroke(); } if (open) { ctx.beginPath(); ctx.ellipse(-13 * side, -9, 4.6, 11, 0.5 * -side, 0, TAU); ctx.fillStyle = color; ctx.fill(); ctx.stroke(); } shape(); ctx.fillStyle = color; ctx.fill(); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); for (const q of [-5.5, 0.5, 6.5]) { ctx.moveTo(q, open ? -15 : -20); ctx.lineTo(q, open ? -27 : -12); } ctx.stroke(); if (!open) { ctx.beginPath(); ctx.ellipse(-7 * side, -7, 7, 4.2, -0.5 * side, 0, TAU); ctx.fillStyle = color; ctx.fill(); ctx.stroke(); } ctx.restore(); };
  const arm = (pose: [number, number], far: boolean, only?: number) => {
    if (art) { const held = busy?.arms[far ? 'far' : 'near'], root: P = [shoulders(w, true)[far ? 'far' : 'near'], shoulderY], elbow: P = held?.[0] ?? [root[0] + Math.sin(pose[0]) * ARM, root[1] + Math.cos(pose[0]) * ARM], hand: P = held?.[1] ?? [elbow[0] + Math.sin(pose[0] + pose[1]) * FOREARM, elbow[1] + Math.cos(pose[0] + pose[1]) * FOREARM]; if (drawLimb(ctx, art, far ? art.drawn.farArm : art.drawn.arm, root, elbow, hand, undefined, only)) return; }
    const lift = up[far ? 'far' : 'near'], tint = far && !lift?.front ? -0.18 : 0, color = full && look.face ? look.face.skin : look.skin;
    const [x, y] = limb(far ? -27 * w : 25 * w, shoulderY, pose[0], pose[1], ARM, FOREARM, 20,
      shade(look.top, tint), shade(color, tint), lift?.set ?? busy?.arms[far ? 'far' : 'near']);
    if (lift) palm([x, y], lift.way, lift.grip, shade(color, tint), far ? 1 : -1); else blob(x, y, 12, 12, shade(color, tint));
  };
  const held = (arm: 'near' | 'far' | null, before = false) => busy?.holds.forEach((h) => { if (h.arm === arm && h.before === before) h.draw(); });

  leg(p.legFar, true);
  leg(p.legNear, false);

  // Everything above the hips leans and breathes together.
  ctx.save();
  ctx.rotate(p.lean);
  ctx.scale(1 + p.squash * 0.6, 1 - p.squash);
  if (animal && !robot && !art && look.species !== 'rooster') tail(ctx, look, p);
  if (look.accessory === 'cape' && !art) {
    ctx.beginPath(); ctx.moveTo(-24 * w, shoulderY - 8);
    ctx.quadraticCurveTo(-82 * w - Math.abs(p.legNear[0]) * 40, -20, -70 * w - Math.abs(p.legNear[0]) * 46, 62);
    ctx.lineTo(10, 40); ctx.lineTo(20 * w, shoulderY - 8); ctx.closePath();
    ctx.fillStyle = look.accessoryColor; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
  }
  held('far'); if (!up.far?.front) arm(p.armFar, true);
  if (look.accessory === 'backpack' && !art) {
    ctx.beginPath(); ctx.roundRect(-62 * w, shoulderY, 46, 78, 16); ctx.fillStyle = look.accessoryColor; ctx.fill();
    ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
  }
  // A full head has a neck, and its hair hangs down behind the body.
  const onNeck = (draw: () => void) => { ctx.save(); ctx.translate(3, -TORSO + 2); ctx.rotate(p.headTilt - p.lean * 0.6); ctx.scale(b.head, b.head); draw(); ctx.restore(); }; if (full) { onNeck(() => full('back')); ctx.beginPath(); ctx.moveTo(-15, -TORSO - 34); ctx.lineTo(21, -TORSO - 34); ctx.lineTo(24, -TORSO + 14); ctx.lineTo(-20, -TORSO + 14); ctx.closePath(); ctx.fillStyle = shade(look.skin, -0.12); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke(); }
  const face = () => { if (full) { onNeck(() => full('front')); return; } ctx.save(); ctx.translate(3, -TORSO + 2); ctx.rotate(p.headTilt - p.lean * 0.6); ctx.scale(b.head, b.head);
    // Fur that hangs down behind the neck is rounded into it, where the drawing ends in a corner.
    if (art?.drawn.mane) { const n = (art.drawn.neck ?? 30) / b.head, jaw = -15 / b.head; ctx.beginPath(); ctx.moveTo(-400, -700); ctx.lineTo(400, -700); ctx.lineTo(400, 70); ctx.lineTo(-n, 70); ctx.lineTo(-n, jaw + 15); ctx.bezierCurveTo(-n - 4, jaw - 16, -n - 26, jaw - 26, -n - 60, jaw - 62); ctx.lineTo(-400, jaw - 62); ctx.closePath(); ctx.clip(); }
    if (!art || !drawPart(ctx, art, art.head)) head(ctx, look, f, blob); ctx.restore(); };
  // A drawn neck goes down into the collar.
  if (art) { ctx.save(); ctx.beginPath(); const slim = art.drawn.neck; const top = -TORSO - 6; if (slim) { ctx.moveTo(-400, top - 700); ctx.lineTo(400, top - 700); const chin = art.drawn.nape ? 18 : 6; ctx.lineTo(400, top + chin); ctx.lineTo(slim, top + chin); ctx.lineTo(slim, top + 60); ctx.lineTo(-slim, top + 60); ctx.lineTo(-slim, top); const back = art.drawn.nape && !art.drawn.mane ? 50 * b.head : 0; if (back) ctx.quadraticCurveTo(-slim - 34 * b.head, top - 4, -66 * b.head, top - back); ctx.lineTo(-400, top - back); ctx.closePath(); } else { ctx.rect(-400, -TORSO - 700, 800, 706); ctx.rect(-36 * w, -TORSO + 5, 72 * w, 60); } ctx.clip(); face(); ctx.restore(); }
  const body = !!art && drawPart(ctx, art, art.drawn.body);
  if (!body) {
  ctx.beginPath();
  if (robot) ctx.roundRect(-36 * w, -TORSO, 72 * w, TORSO + 8, 12);
  else {
    ctx.moveTo(-24 * w, -TORSO + 4);
    ctx.quadraticCurveTo(0, -TORSO - 8, 24 * w, -TORSO + 4);
    ctx.bezierCurveTo(40 * w, -TORSO + 14, 34 * w * w, -30, 31 * w, 4);
    ctx.quadraticCurveTo(0, 16, -31 * w, 4);
    ctx.bezierCurveTo(-34 * w * w, -30, -40 * w, -TORSO + 14, -24 * w, -TORSO + 4);
  }
  ctx.closePath(); ctx.fillStyle = look.top; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
  if (robot) {
    blob(0, -62, 13, 13, look.accessoryColor);
    ctx.beginPath(); ctx.moveTo(-20, -28); ctx.lineTo(20, -28); ctx.moveTo(-20, -18); ctx.lineTo(20, -18);
    ctx.strokeStyle = shade(look.top, -0.35); ctx.lineWidth = 4; ctx.stroke();
  }
  }

  const over = !!busy?.holds.some((h) => h.over); if (over) { held(null); arm(p.armNear, false); }
  if (!art) face();
  if (look.accessory === 'scarf' && !art) {
    ctx.beginPath(); ctx.roundRect(-34, -TORSO - 8, 70, 22, 11); ctx.fillStyle = look.accessoryColor; ctx.fill();
    ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-30, -TORSO + 6, 19, 52, 8); ctx.fill(); ctx.stroke();
  }
  // What the far hand has before the body comes round to the front, with the hand that holds it.
  if (busy?.holds.some((h) => h.arm === 'far' && h.before)) { held('far', true); const at = busy.arms.far?.[1]; if (art) arm(p.armFar, true, -12); else if (at) blob(at[0], at[1], 12, 12, shade(look.skin, -0.18)); }
  if (up.far?.front) arm(p.armFar, true);
  if (!over) { held(null); held('near'); arm(p.armNear, false); }
  ctx.restore();
}

function tail(ctx: Ctx, look: Look, p: Pose) {
  const swing = Math.sin(p.squash * 60 + p.legNear[0] * 2) * 18;
  if (look.species === 'cat' || look.species === 'dog') {
    const up = look.species === 'cat' ? -95 : -55;
    const path = () => { ctx.beginPath(); ctx.moveTo(-26, -8); ctx.bezierCurveTo(-85, 10, -95 + swing, -40, -78 + swing, up); };
    path(); ctx.strokeStyle = LINE; ctx.lineWidth = 21; ctx.stroke();
    path(); ctx.strokeStyle = look.skin; ctx.lineWidth = 14; ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(-36, -10, 13, 0, TAU);
    ctx.fillStyle = look.species === 'rabbit' ? '#ffffff' : look.skin; ctx.fill();
    ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke();
  }
}

const ellipse = (ctx: Ctx): Blob => (x, y, rx, ry, fill, angle = 0, line = 3.5) => {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, TAU); ctx.fillStyle = fill; ctx.fill();
  if (line) { ctx.strokeStyle = LINE; ctx.lineWidth = line; ctx.stroke(); }
};
type Blob = (x: number, y: number, rx: number, ry: number, fill: string, angle?: number, line?: number) => void;

function head(ctx: Ctx, look: Look, f: Face, blob: Blob) {
  const cy = -HEAD + 4, skin = look.skin, species = look.species, donkey = species === 'donkey';
  const outline = () => { ctx.strokeStyle = LINE; ctx.lineWidth = 3.5; ctx.stroke(); };
  const hair = species === 'person' ? look.hairStyle : 'none';

  if (hair === 'long' || hair === 'bob') {
    const drop = hair === 'long' ? 78 : 26;
    ctx.beginPath(); ctx.moveTo(-60, cy - 6);
    ctx.bezierCurveTo(-72, cy + 40, -66, cy + drop, -48, cy + drop + 8);
    ctx.quadraticCurveTo(-6, cy + drop + 14, 28, cy + 44); ctx.lineTo(30, cy - 20); ctx.closePath();
    ctx.fillStyle = shade(look.hair, -0.12); ctx.fill(); outline();
  }
  if (hair === 'bun') blob(-40, cy - 50, 24, 24, look.hair);

  const ears = (which: 'both' | 'near' | 'far' = 'both') => {
    if (species === 'cat' || species === 'dog' || species === 'bear' || species === 'rabbit' || donkey) {
      for (const [x, inner] of [[-36, -0.28], [32, 0]] as const) {
        if (which !== 'both' && (which === 'near') !== x < 0) continue;
        const fur = shade(skin, inner);
        ctx.save(); ctx.translate(x, cy - 40); ctx.rotate(x < 0 ? -0.3 : 0.25);
        if (which === 'far') { ctx.translate(12, 4); ctx.scale(-1, 1); }
        ctx.beginPath();
        if (species === 'cat') { ctx.moveTo(-22, 14); ctx.lineTo(-4, -38); ctx.lineTo(22, 10); ctx.closePath(); }
        else if (species === 'rabbit') ctx.ellipse(0, -44, 15, 56, 0, 0, TAU);
        else if (donkey) { ctx.moveTo(-13, 6); ctx.bezierCurveTo(-32, -28, -22, -72, 0, -86); ctx.bezierCurveTo(22, -66, 26, -26, 13, 6); ctx.closePath(); }
        else if (species === 'bear') ctx.arc(0, -8, 21, 0, TAU);
        else { ctx.moveTo(-14, -6); ctx.bezierCurveTo(-34, 0, -40, 52, -20, 62); ctx.bezierCurveTo(-2, 60, 10, 20, 14, -4); ctx.closePath(); }
        ctx.fillStyle = species === 'dog' ? shade(skin, x < 0 ? -0.3 : -0.42) : fur; ctx.fill(); outline();
        if (species === 'rabbit') { ctx.beginPath(); ctx.ellipse(0, -42, 7, 42, 0, 0, TAU); ctx.fillStyle = '#f7b7c0'; ctx.fill(); }
        if (donkey) { ctx.beginPath(); ctx.moveTo(-5, -4); ctx.bezierCurveTo(-16, -30, -10, -58, 0, -68); ctx.bezierCurveTo(12, -54, 14, -26, 6, -4); ctx.closePath(); ctx.fillStyle = '#e9b9b4'; ctx.fill(); }
        if (species === 'cat') { ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(-3, -20); ctx.lineTo(11, 5); ctx.closePath(); ctx.fillStyle = '#f7b7c0'; ctx.fill(); }
        ctx.restore();
      }
    }
  };
  ears(species === 'dog' ? 'far' : 'both');

  if (species === 'robot') {
    ctx.beginPath(); ctx.moveTo(0, cy - 48); ctx.lineTo(0, cy - 78); ctx.strokeStyle = LINE; ctx.lineWidth = 5; ctx.stroke();
    blob(0, cy - 82, 9, 9, look.accessoryColor);
    ctx.beginPath(); ctx.roundRect(-58, cy - 50, 116, 100, 22); ctx.fillStyle = skin; ctx.fill(); outline();
    ctx.beginPath(); ctx.roundRect(-40, cy - 32, 92, 62, 16); ctx.fillStyle = '#1f2937'; ctx.fill();
  } else {
    if (species === 'person') blob(-50, cy + 6, 11, 14, skin);
    blob(0, donkey ? cy - 2 : cy, donkey ? HEAD * 0.86 : HEAD, HEAD * 0.96, skin);
  }
  if (donkey) { ctx.beginPath(); ctx.moveTo(-22, cy - 52); for (const [x, y] of [[-12, -78], [-4, -60], [4, -84], [10, -60], [22, -74], [24, -48], [6, -34], [-8, -36]]) ctx.lineTo(x, cy + y); ctx.closePath(); ctx.fillStyle = look.hair; ctx.fill(); outline(); blob(24, cy + 31, 42, 31, shade(skin, 0.6)); for (const x of [10, 40]) blob(x, cy + 21, 4, 5.5, '#4a3a42', 0.2, 0); }
  if (species === 'cat' || species === 'dog' || species === 'bear' || species === 'rabbit') {
    ctx.beginPath(); ctx.ellipse(18, cy + 22, 30, 22, 0, 0, TAU); ctx.fillStyle = shade(skin, 0.55); ctx.fill();
  }

  if (species === 'dog') ears('near');

  // Face, set towards the side the puppet looks to.
  const robot = species === 'robot', ink = robot ? '#7ef0d2' : '#221c2b';
  const ex = donkey ? [-10, 30] : [-8, 32], ey = donkey ? cy - 16 : cy - 4;
  if (f.blush > 0) {
    ctx.globalAlpha *= 0.45 * f.blush; ctx.fillStyle = '#ef6f7f';
    for (const x of [-20, 44]) { ctx.beginPath(); ctx.ellipse(x, ey + 21, 10, 6, 0, 0, TAU); ctx.fill(); }
    ctx.globalAlpha /= 0.45 * f.blush;
  }
  for (const x of ex) {
    const rx = 6.6 * f.eyeSize, ry = 9.6 * f.eyeSize * f.eyeOpen, gx = x + f.lookX * 4, gy = ey + f.lookY * 4;
    ctx.fillStyle = f.heart > 0.5 ? '#e63960' : ink; ctx.strokeStyle = ink;
    if (f.heart > 0.5 && f.eyeOpen > 0.3) heart(ctx, gx, gy, 11);
    else if (ry < 1.6) { ctx.beginPath(); ctx.arc(gx, gy - 3, 8, 0.25 * Math.PI, 0.75 * Math.PI); ctx.lineWidth = 3.5; ctx.stroke(); }
    else {
      ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, TAU); ctx.fill();
      if (!robot) { ctx.beginPath(); ctx.arc(gx + 2.2, gy - ry * 0.38, 2.3 * f.eyeSize, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    }
  }
  if (!robot) {
    ctx.strokeStyle = species === 'person' ? shade(look.hair, -0.25) : LINE; ctx.lineWidth = 4;
    ex.forEach((x, i) => {
      const y = ey - 18 - f.browRaise * 7, tilt = f.browTilt * 6 * (i ? -1 : 1);
      ctx.beginPath(); ctx.moveTo(x - 9, y - tilt * 0.6); ctx.quadraticCurveTo(x, y - 4, x + 9, y + tilt * 0.6); ctx.stroke();
    });
  }
  const mx = donkey ? 26 : 14, my = cy + (robot ? 16 : donkey ? 41 : 27);
  if (species === 'person') { ctx.beginPath(); ctx.arc(20, cy + 11, 5, -0.4 * Math.PI, 0.45 * Math.PI); ctx.strokeStyle = shade(skin, -0.35); ctx.lineWidth = 3; ctx.stroke(); }
  else if (!robot && !donkey) { ctx.beginPath(); ctx.ellipse(18, cy + 11, 8, 5.5, 0, 0, TAU); ctx.fillStyle = species === 'rabbit' ? '#e5798a' : '#33262f'; ctx.fill(); }
  if (f.mouthOpen > 0.08) {
    const wide = lerp(17, 8.5, f.mouthRound), tall = 3 + f.mouthOpen * 14;
    ctx.beginPath(); ctx.ellipse(mx, my + tall * 0.35, wide, tall, 0, 0, TAU); ctx.fillStyle = robot ? ink : '#6b1f2e'; ctx.fill();
    if (!robot) {
      ctx.save(); ctx.clip(); ctx.beginPath(); ctx.ellipse(mx, my + tall * 1.15, wide * 0.8, tall * 0.7, 0, 0, TAU); ctx.fillStyle = '#e57b84'; ctx.fill(); ctx.restore();
      ctx.beginPath(); ctx.ellipse(mx, my + tall * 0.35, wide, tall, 0, 0, TAU); ctx.strokeStyle = LINE; ctx.lineWidth = 2.5; ctx.stroke();
    }
  } else {
    ctx.beginPath(); ctx.moveTo(mx - 14, my - f.smile * 3); ctx.quadraticCurveTo(mx, my + f.smile * 12, mx + 14, my - f.smile * 3);
    ctx.strokeStyle = robot ? ink : LINE; ctx.lineWidth = 3.5; ctx.stroke();
  }

  if (hair !== 'none') hairFront(ctx, look, cy);
  if (look.beard && species === 'person') {
    ctx.beginPath(); ctx.moveTo(-52, cy + 8); ctx.bezierCurveTo(-54, cy + 62, -14, cy + 92, 16, cy + 84); ctx.bezierCurveTo(48, cy + 78, 60, cy + 40, 56, cy + 14); ctx.quadraticCurveTo(44, cy + 34, 34, cy + 20); ctx.quadraticCurveTo(16, cy + 10, -4, cy + 20); ctx.quadraticCurveTo(-30, cy + 36, -52, cy + 8); ctx.closePath(); ctx.fillStyle = look.hair; ctx.fill(); outline();
    const tall = 2.5 + f.mouthOpen * 13; ctx.beginPath(); ctx.ellipse(mx + 1, my + 5 + tall * 0.3, lerp(15, 9, f.mouthRound), tall, 0, 0, TAU); ctx.fillStyle = '#6b1f2e'; ctx.fill(); outline();
  }
  if (look.accessory === 'mask') {
    ctx.beginPath(); ctx.moveTo(-59, ey - 6); ctx.quadraticCurveTo(0, ey - 22, 60, ey - 8); ctx.lineTo(58, ey + 9); ctx.quadraticCurveTo(14, ey + 20, -59, ey + 10); ctx.closePath();
    for (const x of ex) { ctx.moveTo(x + 13, ey); ctx.ellipse(x, ey, 13, 11, 0, 0, TAU, true); }
    ctx.fillStyle = look.accessoryColor; ctx.fill('evenodd'); ctx.strokeStyle = LINE; ctx.lineWidth = 2.5; ctx.stroke();
  }
  if (look.accessory === 'glasses') {
    ctx.strokeStyle = look.accessoryColor; ctx.lineWidth = 4;
    for (const x of ex) { ctx.beginPath(); ctx.arc(x, ey, 16, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(8, ey); ctx.lineTo(16, ey); ctx.moveTo(-24, ey); ctx.lineTo(-48, ey - 4); ctx.stroke();
  }
  if (look.accessory === 'hat') {
    ctx.beginPath(); ctx.moveTo(-44, cy - 36); ctx.bezierCurveTo(-40, cy - 92, 40, cy - 92, 44, cy - 36); ctx.closePath();
    ctx.fillStyle = look.accessoryColor; ctx.fill(); outline();
    ctx.beginPath(); ctx.ellipse(6, cy - 36, 66, 11, 0.03, 0, TAU); ctx.fill(); outline();
  }
  if (look.accessory === 'crown') {
    ctx.beginPath(); ctx.moveTo(-34, cy - 44); ctx.lineTo(-38, cy - 82); ctx.lineTo(-16, cy - 62); ctx.lineTo(0, cy - 90);
    ctx.lineTo(16, cy - 62); ctx.lineTo(38, cy - 82); ctx.lineTo(34, cy - 44); ctx.closePath();
    ctx.fillStyle = look.accessoryColor; ctx.fill(); outline();
  }
}

function hairFront(ctx: Ctx, look: Look, cy: number) {
  ctx.fillStyle = look.hair; ctx.strokeStyle = LINE; ctx.lineWidth = 3.5;
  if (look.hairStyle === 'curly') {
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.02 + i * 0.105), x = Math.cos(a) * 54, y = cy + Math.sin(a) * 52;
      ctx.moveTo(x + 19, y); ctx.arc(x, y, 19, 0, TAU);
    }
    ctx.stroke(); ctx.fill(); return;
  }
  ctx.beginPath();
  if (look.hairStyle === 'spiky') {
    ctx.moveTo(-60, cy + 8);
    for (let i = 0; i <= 5; i++) {
      const a = Math.PI * (1.06 + i * 0.16), b = a + 0.25;
      ctx.lineTo(Math.cos(a) * 88, cy + Math.sin(a) * 86); ctx.lineTo(Math.cos(b) * 58, cy + Math.sin(b) * 56);
    }
    ctx.lineTo(46, cy - 30); ctx.quadraticCurveTo(0, cy - 20, -40, cy - 24); ctx.closePath();
  } else {
    ctx.moveTo(-60, cy + 12);
    ctx.bezierCurveTo(-74, cy - 44, -34, cy - 72, 4, cy - 68);
    ctx.bezierCurveTo(44, cy - 68, 66, cy - 36, 58, cy - 10);
    ctx.quadraticCurveTo(48, cy - 34, 26, cy - 34);
    ctx.quadraticCurveTo(-8, cy - 26, -30, cy - 30);
    ctx.quadraticCurveTo(-44, cy - 14, -46, cy + 12); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
}

export function heart(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.2, x, y - r * 0.4);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  ctx.closePath(); ctx.fill();
}

/** Size of the puppet around its anchor, for selection boxes and framing. */
export function characterBounds(look: Look) {
  if (isAnimal(look)) return animalBounds(look);
  const b = BUILD[look.build], h = (148 * b.leg + TORSO + 14 + HEAD * 2 * b.head + 20) * b.scale;
  return { x: -75 * b.wide * b.scale, y: -h, width: 150 * b.wide * b.scale, height: h };
}
