import { clamp, ease, lerp } from '../anim.ts';
import type { Pixels } from '../cutout.ts';
import type { Ctx } from '../types.ts';
import { dist, isArm, LIMBS, mid, smooth, type Limb, type Point, type Rig } from './bones.ts';
import { bend } from './draw.ts';
import { distanceTo, pieces, without } from './mask.ts';
import { paintFace } from './facepaint.ts';
import { mirrored as mirroredLook } from '../face/look.ts';
import { PLAIN, turnPart, type Look } from './look.ts';
import { mainArm, moved, solve, stanceOf, type Motion, type Turned } from './move.ts';
import { BONES, boneOf, half, joinParts, type LooseLimb, type Part, type Parts, type Skin } from './parts.ts';
import { around, bonesFor, compose, faceFor, fit, placed, type Hold, type Puppet, type PuppetFace } from './puppet.ts';

/**
 * A figure that is drawn once as a set: whole views from several sides, and heads and hands by themselves. A puppet that plays with a
 * set shows the view for the way it is turned, and wears the head and the hands that fit, fastened to its bones.
 *
 * Yaw is the way something faces, in degrees: 0 to us, below 0 to the left of the picture, above 0 to the right, 180 away. Whatever is
 * drawn for one side serves the other one in the mirror. Lengths of a set are in dots of its first view.
 */
export interface View {
  assetId: string; yaw: number; rig: Rig; /** Lengths of the set for a dot of this drawing. */ scale: number;
  /** Where it stands, between the feet. Views change places on this point. */ ground: Point;
  /** What it is for, when it is no plain standing: `walk`, `sit`… */ pose?: string;
  /** Where a head is fastened, and the head of the set that covers the drawn one. */ neck?: { at: Point; like: string };
  /** Where each hand begins, and how wide the wrist is there. */ wrists?: Partial<Record<'leftArm' | 'rightArm', { at: Point; wide: number }>>;
  /** Limbs of the set that hang on a body that was drawn without them: the piece, where its joint comes to lie, and which way it hangs. */
  limbs?: Partial<Record<Limb, { like: string; flip: boolean; to: Point; turn: number }>>;
}
export interface Piece {
  id: string; name: string; for: 'head' | 'hand' | 'arm' | 'leg'; assetId: string; size: Point; /** From which side it is drawn. */ yaw: number; scale: number;
  /** The place that comes to lie on the neck, the wrist, the shoulder or the hip. */ at: Point;
  /** Which hand it is, when the figure faces us. */ hand?: 'left' | 'right'; /** How far it is drawn turned from pointing up, in degrees clockwise. */ way?: number; /** Heads have eyes and a mouth of their own. */ rig: Rig;
}
export interface CastSet { id: string; name: string; views: View[]; pieces: Piece[] }

/** From a frame on, a figure turns, by the shortest way. */
export interface TurnKey { frame: number; over: number; yaw: number }
/** From a frame on: which head it wears, how far that is turned against the body, and what its own hands are. Null is as drawn. */
export interface WearKey { frame: number; over: number; head: string | null; turn: number; left: string | null; right: string | null; /** A pose that has views of its own, such as `sit`. */ pose: string | null }

export const wrap = (yaw: number) => { const t = (((yaw + 180) % 360) + 360) % 360 - 180; return t === -180 ? 180 : t; };
/** The way a figure faces at a frame. A half turn goes past the front. */
export function yawAt(keys: TurnKey[], frame: number): number {
  let now = keys[0]?.yaw ?? 0; for (let i = 1; i < keys.length && keys[i].frame <= frame; i++) {
    const k = keys[i], end = Math.min(frame, keys[i + 1]?.frame ?? Infinity), t = k.over > 0 ? clamp((end - k.frame) / k.over, 0, 1) : 1; let by = wrap(k.yaw - now); if (Math.abs(Math.abs(by) - 180) < 0.5) by = now < 0 ? 180 : -180; now = wrap(now + by * ease('inOut', t));
  } return now;
}
const PLAIN_WEAR: WearKey = { frame: 0, over: 0, head: null, turn: 0, left: null, right: null, pose: null };
export function wearAt(keys: WearKey[], frame: number): WearKey {
  let now = PLAIN_WEAR; for (let i = 0; i < keys.length && keys[i].frame <= frame; i++) { const k = keys[i], end = Math.min(frame, keys[i + 1]?.frame ?? Infinity); now = { ...k, turn: lerp(now.turn, k.turn, k.over > 0 ? ease('inOut', clamp((end - k.frame) / k.over, 0, 1)) : 1) }; } return now;
}

const putKey = <T extends { frame: number }>(all: T[], key: T) => { const i = all.findIndex((x) => x.frame >= key.frame); if (i < 0) all.push(key); else all.splice(i, all[i].frame === key.frame ? 1 : 0, key); };
/** From a frame on, the figure faces another way. */
export const turnFrom = (c: { turns?: TurnKey[] }, frame: number, yaw: number, over: number) => putKey((c.turns ??= [{ frame: 0, over: 0, yaw: 0 }]), { frame, over: frame ? over : 0, yaw });
/** From a frame on, something about its head, hands or pose is different, and the rest stays as it was. */
export const wearFrom = (c: { wears?: WearKey[] }, frame: number, change: Partial<WearKey>, over = 0) => { const all = (c.wears ??= []), last = all.filter((w) => w.frame <= frame).at(-1); putKey(all, { ...PLAIN_WEAR, ...last, ...change, frame, over }); };

/** The nearest of some drawings to a way of facing, as drawn or in the mirror. `rest` is what is left to turn. */
function nearest<T extends { yaw: number }>(all: T[], yaw: number, more: (one: T) => number = () => 0): { one: T; flip: boolean; rest: number } | null {
  let best: { one: T; flip: boolean; rest: number } | null = null, least = 1e9; for (const one of all) for (const flip of [false, true]) { const rest = wrap(yaw - (flip ? -one.yaw : one.yaw)), cost = Math.abs(rest) + more(one) + (flip ? 0.01 : 0); if (cost < least) { least = cost; best = { one, flip, rest }; } } return best;
}
export function viewFor(set: CastSet, yaw: number, pose?: string) { const kind = pose && set.views.some((v) => v.pose === pose) ? pose : undefined, own = set.views.filter((v) => v.pose === kind); return nearest(own.length ? own : set.views, yaw)!; }

const other = (l: string) => (l.startsWith('left') ? `right${l.slice(4)}` : l.startsWith('right') ? `left${l.slice(5)}` : l);
/** The skeleton of a drawing in the mirror: its left hand is a right hand there. */
export function mirrored(r: Rig): Rig {
  const w = r.size[0], to = (p: Point): Point => [w - p[0], p[1]]; return { ...r, facing: r.facing === 'left' ? 'right' : r.facing === 'right' ? 'left' : 'front', joints: Object.fromEntries(Object.entries(r.joints).map(([j, p]) => [other(j), to(p)])) as Rig['joints'], behind: r.behind.map((l) => other(l) as Limb), still: r.still.map((l) => other(l) as Limb), tails: r.tails.map((t) => ({ ...t, base: to(t.base), tip: to(t.tip) })), eyes: r.eyes.map((e) => ({ ...e, at: to(e.at) })), mouth: r.mouth && { ...r.mouth, at: to(r.mouth.at) }, ...(r.face && { face: { ...r.face, at: to(r.face.at), nose: to(r.face.nose) } }), dabs: [] };
}
/** Bones that were moved in the mirror, for the drawing as it is. */
function back(bones: Turned[], w: number): Turned[] { const to = (p: Point): Point => [w - p[0], p[1]]; return bones.map((_, i) => { const b = bones[i < BONES.length ? BONES.indexOf(other(BONES[i]) as (typeof BONES)[number]) : i]; return b && { turn: -b.turn, from: to(b.from), to: to(b.to), grow: b.grow, axis: [-b.axis[0], b.axis[1]] as Point }; }); }

type M = readonly [number, number, number, number, number, number];
const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
/** Where a bone takes everything that is fastened to it. */
function carried(b: Turned): M { const o = moved({ ...b, grow: 1 }, [0, 0]), c = Math.cos(b.turn), s = Math.sin(b.turn); return [c, -s, s, c, o[0], o[1]]; }
/** Lays the place `at` of a piece on `to`, made larger by `k`, with its up side towards `way`. */
export function laid(at: Point, to: Point, k: number, flip: boolean, way: Point = [0, -1]): M { const f = flip ? -1 : 1, a = -way[1] * k * f, b = way[0] * k * f, c = -way[0] * k, d = -way[1] * k; return [a, b, c, d, to[0] - a * at[0] - c * at[1], to[1] - b * at[0] - d * at[1]]; }

/** What a puppet with a set is at a frame. */
export interface Dressed {
  view: View; flip: boolean; c: Puppet; bones: Turned[]; look: Look; /** From dots of the view to dots of the layer, whose middle is 0, 0. */ place: M;
  head: { piece: Piece; flip: boolean; look: Look } | null; hands: { limb: 'leftArm' | 'rightArm'; piece: Piece; flip: boolean }[];
}
/** What acts wear when nothing else is said. */
const WORN: Record<string, { head?: string; hand?: string; both?: true }> = { wave: { hand: 'open' }, point: { hand: 'point' }, cheer: { head: 'joyful', hand: 'open', both: true }, laugh: { head: 'joyful' }, sad: { head: 'sad' }, punch: { hand: 'fist', both: true }, clap: { hand: 'flat', both: true } };
const seen = (l: Look, flip: boolean): Look => (flip ? mirroredLook(l) : l);
export function dress(c: Puppet, set: CastSet, own: number, fps: number, motions: Motion[], seed = 0, more: { /** Its own hands that have something else to do than the act. */ busy?: ('left' | 'right')[]; /** Which hands of the set they are. */ hands?: Partial<Record<'left' | 'right', string>>; /** How far it bends down, 0 to 1. */ stoop?: number } = {}): Dressed {
  let i = -1; while (i + 1 < c.acts.length && c.acts[i + 1].frame <= own) i++; const act = c.acts[Math.max(0, i)]?.act, yaw = yawAt(c.turns ?? [], own), wear = wearAt(c.wears ?? [], own), { one: view, flip, rest } = viewFor(set, yaw, wear.pose ?? (act === 'run' ? 'walk' : act)), drawn = flip ? mirrored(view.rig) : view.rig, film: Rig = more.busy?.length ? { ...drawn, still: [...drawn.still, ...more.busy.map((s): Limb => `${s}Arm`)] } : drawn;
  const now: Puppet = { ...c, assetId: view.assetId, rig: film }, bones = bonesFor(now, own, fps, motions, more.stoop ? { down: more.stoop, side: Math.abs(Math.sin((yaw * Math.PI) / 180)) } : undefined), gaze = faceFor({ ...now, rig: { ...film, face: film.face ?? FACED } }, own, fps, seed), /* It looks at what it bends down for. */ face = more.stoop ? { ...gaze, y: lerp(gaze.y, 0.8, more.stoop) } : gaze, first = set.views[0], k0 = c.width / first.rig.size[0], k = k0 * view.scale / first.scale, f = flip ? -1 : 1;
  // A head that is drawn with a face of its own keeps that face: it only turns, nods and blinks.
  // A head shows its face as long as the figure does not turn its back to us.
  const want = wear.head ?? WORN[act ?? '']?.head ?? 'plain', to = clamp(wrap(yaw + wear.turn + (Math.abs(yaw) > 100 ? 0 : face.turn)), -125, 125), heads = view.neck && Math.abs(yaw) < 125 ? set.pieces.filter((q) => q.for === 'head') : [], best = nearest(heads, to, (q) => (q.name === want ? 0 : q.name === 'plain' ? 60 : 200)), held = (v: number) => clamp(v, -40, 40);
  const arm = mainArm(film), mine = WORN[act ?? ''] ?? {}, own2 = best && Math.abs(best.rest) < 60 ? best : null, hands: Dressed['hands'] = []; for (const side of ['left', 'right'] as const) { const name = more.hands?.[side] ?? wear[side] ?? (mine.hand && (mine.both || arm.startsWith(side)) ? mine.hand : null), piece = name && set.pieces.find((q) => q.for === 'hand' && q.name === name); if (!piece) continue; const limb = (flip ? other(`${side}Arm`) : `${side}Arm`) as 'leftArm' | 'rightArm'; if (view.wrists?.[limb] && !view.rig.still.includes(limb)) hands.push({ limb, piece, flip: ((piece.hand ?? 'right') !== side) !== (Math.abs(yaw) > 90) !== flip }); }
  return { view, flip, c: { ...now, rig: view.rig }, bones: flip ? back(bones, view.rig.size[0]) : bones, look: seen({ ...face, turn: held(rest + wear.turn + face.turn) }, flip), place: [k * f, 0, 0, k, (first.ground[0] - first.rig.size[0] / 2) * k0 - view.ground[0] * k * f, (first.ground[1] - first.rig.size[1] / 2) * k0 - view.ground[1] * k],
    head: own2 && { piece: own2.one, flip: own2.flip !== flip, look: seen({ ...(own2.one.name === 'plain' ? face : { ...PLAIN, nod: face.nod, lids: face.lids < 0.45 ? face.lids : 1 }), turn: held(own2.rest) }, own2.flip) }, hands };
}
/** The frame round a figure from a set, as it stands, with the middle of its layer at 0, 0. */
export function boxAt(c: Puppet, set: CastSet, own: number) {
  const wear = wearAt(c.wears ?? [], own), act = [...c.acts].reverse().find((a) => a.frame <= own)?.act, { one: v, flip } = viewFor(set, yawAt(c.turns ?? [], own), wear.pose ?? (act === 'run' ? 'walk' : act)), first = set.views[0], k0 = c.width / first.rig.size[0], k = k0 * v.scale / first.scale, [w, h] = v.rig.size;
  // Loose limbs reach out of the drawing of the body, so the joints count too.
  const all: Point[] = [[0, 0], [w, h], [v.ground[0], v.ground[1]], ...Object.values(v.rig.joints)], xs = all.map((p) => (first.ground[0] - first.rig.size[0] / 2) * k0 + (p[0] - v.ground[0]) * k * (flip ? -1 : 1)), ys = all.map((p) => (first.ground[1] - first.rig.size[1] / 2) * k0 + (p[1] - v.ground[1]) * k), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
/** Stands in for the face of a profile, so that acts still turn and nod the head. */
const FACED: NonNullable<Rig['face']> = { at: [0, 0], size: [1, 1], nose: [0, 0] };
/** Every picture a puppet with a set needs. */
export const picturesOf = (d: Dressed, set: CastSet) => [d.view.assetId, ...(d.head ? [d.head.piece.assetId, ...set.pieces.filter((p) => p.id === d.view.neck?.like).map((p) => p.assetId)] : []), ...d.hands.map((q) => q.piece.assetId), ...Object.values(d.view.limbs ?? {}).flatMap((l) => set.pieces.filter((p) => p.id === l.like).map((p) => p.assetId))];

/** How a piece lies on a view, in dots of the view, before the bone moves it. */
export function headOn(view: View, piece: Piece, flip: boolean): M { return laid(piece.at, view.neck!.at, piece.scale / view.scale, flip); }
export function handOn(view: View, limb: 'leftArm' | 'rightArm', piece: Piece, flip: boolean): M {
  const w = view.wrists![limb]!, e = view.rig.joints[limb === 'leftArm' ? 'leftElbow' : 'rightElbow'], l = dist(e, w.at) || 1; const on = laid([0, 0], w.at, piece.scale / view.scale, flip, [(w.at[0] - e[0]) / l, (w.at[1] - e[1]) / l]), t = -((piece.way ?? 0) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), [x, y] = piece.at; return times(on, [c, s, -s, c, -(c * x - s * y), -(s * x + c * y)]);
}

const bared = new WeakMap<Part, Map<string, Part>>();
/** A part with some of it rubbed out: `gone` says how much of each place, 0 to 1. */
function bare(part: Part, key: string, gone: (x: number, y: number) => number, whole = false): Part {
  let all = bared.get(part); if (!all) bared.set(part, (all = new Map())); const had = all.get(key); if (had) return had; const s = part.skin[0], data = new Uint8ClampedArray(s.data);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = (y * s.w + x) * 4; if (!data[i + 3]) continue; const g = gone(s.x + (x + 0.5) / s.k, s.y + (y + 0.5) / s.k); if (g > 0) for (let q = 0; q < 4; q++) data[i + q] = s.data[i + q] * (1 - g); }
  // Crumbs that hang on nothing any more go as well.
  if (whole) { const S = 3, w = Math.ceil(s.w / S), h = Math.ceil(s.h / S), inside = new Uint8Array(w * h), keep = new Uint8Array(w * h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (data[(y * s.w + x) * 4 + 3] > 90) inside[((y / S) | 0) * w + ((x / S) | 0)] = 1; const solid = without(inside, w, h, 1.2), main = pieces(solid, w, h)[0]; if (main) { for (const i of main) keep[i] = 1; const near = distanceTo(keep, w, h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (near[((y / S) | 0) * w + ((x / S) | 0)] > 3) { const i = (y * s.w + x) * 4; data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; } } }
  const skin: Skin[] = [{ ...s, data }]; while (skin.length < part.skin.length) skin.push(half(skin.at(-1)!)); const made = { ...part, skin }; if (all.size > 5) all.delete(all.keys().next().value!); all.set(key, made); return made;
}
/** The drawn head goes where the head of the set that fits this view covers it, but for its collar. */
function headless(body: Part, view: View, like: Piece, skin: Skin): Part {
  const [a, , , , e, f] = headOn(view, like, false), h = like.size[1], r = like.size[0] * 0.02, at = (x: number, y: number) => { const u = Math.round((x - skin.x) * skin.k), v = Math.round((y - skin.y) * skin.k); return u < 0 || v < 0 || u >= skin.w || v >= skin.h ? 0 : skin.data[(v * skin.w + u) * 4 + 3] / 255; };
  return bare(body, `head ${like.id} ${view.neck!.at}`, (x, y) => { const u = (x - e) / a, v = (y - f) / a, low = v / h, more = low < 0.5 ? r * 2 : low < 0.6 ? r * 0.7 : 0; if (low > 0.9) return 0; return Math.max(at(u, v), more ? Math.max(at(u - more, v), at(u + more, v), at(u, v + more), at(u - more * 0.7, v + more * 0.7), at(u + more * 0.7, v + more * 0.7)) : 0) * (1 - smooth(0.78, 0.88, low)); }, true);
}
const handless = (arm: Part, view: View, limb: 'leftArm' | 'rightArm'): Part => { const w = view.wrists![limb]!, e = view.rig.joints[limb === 'leftArm' ? 'leftElbow' : 'rightElbow'], l = dist(e, w.at) || 1, d: Point = [(w.at[0] - e[0]) / l, (w.at[1] - e[1]) / l], soft = (w.wide / view.scale) * 0.03, early = (w.wide / view.scale) * 0.16; return bare(arm, `hand ${w.at}`, (x, y) => smooth(-soft, soft, (x - w.at[0]) * d[0] + (y - w.at[1]) * d[1] + early)); };

/** How a limb that was drawn by itself hangs on a view. */
export function limbOn(view: View, l: Limb, piece: Piece): M { const q = view.limbs![l]!; return laid(piece.at, q.to, piece.scale / view.scale, q.flip, [-Math.sin(q.turn), -Math.cos(q.turn)]); }
const joined = new Map<string, Parts>();
/** A view put together from its body and its limbs. It is made once and kept. */
function joinView(view: View, set: CastSet, dots: (assetId: string, size: Point) => Pixels | null): Parts | null {
  const key = JSON.stringify([view.assetId, view.limbs, view.rig.joints, view.scale]), had = joined.get(key); if (had) return had; const body = dots(view.assetId, view.rig.size), limbs: LooseLimb[] = []; if (!body) return null;
  for (const l of LIMBS) { const piece = view.limbs![l] && set.pieces.find((p) => p.id === view.limbs![l]!.like); if (!piece) continue; const pixels = dots(piece.assetId, piece.size); if (!pixels) return null; limbs.push({ name: l, pixels, m: limbOn(view, l, piece) }); }
  const made = joinParts(body, view.rig, limbs); if (joined.size > 30) joined.delete(joined.keys().next().value!); joined.set(key, made); return made;
}

/** Draws a puppet with its set where the context stands. `parts` cuts a picture along a skeleton, and keeps it. */
export function drawSet(ctx: Ctx, d: Dressed, set: CastSet, mouth: Pick<PuppetFace, 'open' | 'round'> & { say?: (l: Look) => Look }, parts: (assetId: string, rig: Rig) => Parts | null, dots: (assetId: string, size: Point) => Pixels | null, sheet: (w: number, h: number) => { canvas: CanvasImageSource; ctx: Ctx }, holds: Hold[] = [], down = false): boolean {
  const cut = d.view.limbs ? joinView(d.view, set, dots) : parts(d.view.assetId, d.view.rig); if (!cut) return false; const t = ctx.getTransform(), m = times([t.a, t.b, t.c, t.d, t.e, t.f], d.place), big = (q: M) => Math.sqrt(Math.abs(q[0] * q[3] - q[1] * q[2])), speaks = (l: Look): Look => (mouth.say ? mouth.say(l) : { ...l, open: Math.max(l.open, mouth.open), round: Math.max(l.round, mouth.round) });
  const out: Parameters<typeof compose>[1] = [], first = new Set(holds.filter((h) => !h.limb)), before = () => { for (const h of first) out.push(h); first.clear(); }, like = d.head && set.pieces.find((p) => p.id === d.view.neck?.like), cover = like && parts(like.assetId, like.rig), worn = d.head && cover ? parts(d.head.piece.assetId, d.head.piece.rig) : null, rest = (r: Rig) => solve(r, stanceOf('still', 0, r));
  const pin = (piece: Piece, own: Parts, on: M, look: Look) => { const q = times(m, on), scale = big(q); for (const part of fit(own, piece.rig).parts) out.push({ part, at: bend(part, rest(piece.rig), q, turnPart(part, piece.rig, look, () => false)), scale, skin: part.name === 'body' && piece.for === 'head' ? paintFace(part, piece.rig, speaks(look)) : part.skin }); };
  for (const h of first) if (h.side === 'behind') { out.push(h); first.delete(h); }
  for (const { part, at } of around(placed(d.c, cut, d.bones, d.look, m, down), holds)) {
    // What both hands hold lies between the body and the arms in front of it.
    if (isArm(part.name as Limb) && !d.view.rig.behind.includes(part.name as Limb)) before(); const mine = holds.filter((h) => h.limb === part.name), hand = d.hands.find((h) => h.limb === part.name), on = hand && parts(hand.piece.assetId, hand.piece.rig);
    if (part.name === 'body') { out.push({ part, at, scale: big(m), skin: worn ? headless(part, d.view, like!, cover!.parts[0].skin[0]).skin : paintFace(part, d.c.rig, speaks(d.look)) }); if (worn) pin(d.head!.piece, worn, times(carried(d.bones[2]), headOn(d.view, d.head!.piece, d.head!.flip)), d.head!.look); }
    else if (worn && part.name.startsWith('tail') && above(d.view.rig, d.view.rig.tails[Number(part.name.slice(4))]?.base)) continue;
    else { const bare = hand && on; if (!bare) for (const h of mine) if (!h.front) out.push(h); out.push({ part, at, scale: big(m), skin: bare ? handless(part, d.view, hand.limb).skin : part.skin }); if (bare) for (const h of mine) if (!h.front) out.push(h); if (hand && on) pin(hand.piece, on, times(carried(d.bones[boneOf(hand.limb, 1)]), handOn(d.view, hand.limb, hand.piece, hand.flip)), d.look); for (const h of mine) if (h.front) out.push(h); }
  }
  before(); compose(ctx, out, sheet); return true;
}
const above = (r: Rig, p?: Point) => !!p && p[1] < r.joints.neck[1];

/** The skeleton of a head or a hand: one piece that is all head, so that its face can turn, with a still edge at the bottom. */
export function pieceRig(w: number, h: number): Rig { const x = w / 2, joints = { head: [x, h * 0.04], neck: [x, h * 0.9], hips: [x, h * 0.99] } as unknown as Rig['joints']; for (const l of LIMBS) for (const j of isArm(l) ? ['Shoulder', 'Elbow', 'Hand'] : ['Hip', 'Knee', 'Foot']) (joints as Record<string, Point>)[`${l.startsWith('left') ? 'left' : 'right'}${j}`] = [x, h * 0.99]; return { size: [w, h], kind: 'thing', facing: 'front', joints, behind: [], still: [...LIMBS], tails: [], eyes: [], mouth: null, face: null }; }

interface Rows { l: Int32Array; r: Int32Array; top: number; low: number }
/** Where each row of a cut-out drawing begins and ends. */
export function rowsOf({ data, width: w, height: h }: Pixels): Rows { const l = new Int32Array(h).fill(-1), r = new Int32Array(h).fill(-1); let top = h, low = -1; for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 110) { if (l[y] < 0) l[y] = x; r[y] = x; } if (l[y] >= 0) { top = Math.min(top, y); low = y; } } return { l, r, top, low }; }

/**
 * The skeleton of one view, carried over to a drawing of the same figure in the same pose from another side: every joint stays as high
 * as it is, and comes nearer to the middle, or goes over to the other side.
 */
export function carryOver(front: Rig, a: Rows, p: Pixels, b: Rows, yaw: number, size?: number): Rig {
  const J = front.joints, tallness = size ?? (b.low - b.top) / Math.max(1, a.low - a.top), c = Math.cos((yaw * Math.PI) / 180), centre = (J.neck[0] + J.hips[0]) / 2, side = Math.abs(Math.sin((yaw * Math.PI) / 180)), middle = (y: number): number => { let s = 0, n = 0; for (let v = Math.max(b.top, Math.round(y) - 6); v <= Math.min(b.low, Math.round(y) + 6); v++) if (b.l[v] >= 0) { s += (b.l[v] + b.r[v]) / 2; n++; } return n ? s / n : y > b.top ? middle(b.low - (b.low - b.top) * 0.12) : p.width / 2; };
  const joints = Object.fromEntries(Object.entries(J).map(([j, [x, y]]) => { const v = b.top + (y - a.top) * tallness; return [j, [Math.round(middle(v) + (x - centre) * c * tallness), Math.round(v)] as Point]; })) as Rig['joints'];
  // Turned to the left of the picture, the left arm is the near one.
  const far: Limb[] = side > 0.3 ? (yaw < 0 ? ['rightArm'] : ['leftArm']) : [], legs: Limb[] = side > 0.9 ? ['leftLeg', 'rightLeg'] : [];
  return { size: [p.width, p.height], kind: 'figure', facing: side < 0.3 ? 'front' : yaw < 0 ? 'left' : 'right', joints, behind: ['leftLeg', 'rightLeg', ...far], still: [...far, ...legs], tails: [], eyes: [], mouth: null, sure: front.sure };
}

/** Lays the outline of a head over the top of a whole figure, as well as it goes. Where its bottom ends is not known, so only the upper part counts. */
export function headFits(piece: Pixels, view: Pixels, size?: number): { scale: number; x: number; y: number; well: number } {
  const a = rowsOf(piece), b = rowsOf(view), wide = Math.max(...a.r.map((r, i) => r - a.l[i])), high = a.low - a.top, most = b.low - b.top; let best = { scale: 1, x: 0, y: b.top, well: -1 };
  const ROWS = 40, sizes = size ? [size] : Array.from({ length: 46 }, (_, i) => (most * (0.16 + i * 0.008)) / high);
  for (const scale of sizes) for (const down of [-0.03, -0.015, 0, 0.015, 0.03]) {
    const n = high * 0.7 * scale, y0 = b.top + down * high * scale, tops: number[] = [], pairs: [number, number, number, number][] = []; for (let i = 0; i < ROWS; i++) { const v = (i + 0.5) / ROWS, pa = Math.round(a.top + v * high * 0.7), pb = Math.round(y0 + v * n); if (a.l[pa] < 0) continue; const l = pb >= 0 ? b.l[pb] : -1; pairs.push([a.l[pa] * scale, a.r[pa] * scale, l, l < 0 ? -1 : b.r[pb]]); if (l >= 0) tops.push((l + b.r[pb]) / 2 - ((a.l[pa] + a.r[pa]) / 2) * scale); }
    tops.sort((x, y) => x - y); const at = tops[tops.length >> 1] ?? 0; for (const by of [-0.03, -0.015, 0, 0.015, 0.03]) { const x = at + by * wide * scale; let both = 0, any = 0; for (const [l, r, l2, r2] of pairs) { const q = l2 < 0 ? 0 : Math.max(0, Math.min(r + x, r2) - Math.max(l + x, l2)); both += q; any += r - l + (l2 < 0 ? 0 : r2 - l2) - q; } const well = both / Math.max(1, any); if (well > best.well) best = { scale, x, y: y0 - a.top * scale, well }; }
  } return best;
}

/** Where along a line a sleeve ends and a hand begins: at the largest change of colour. Then how wide it is there. */
export function wristOn({ data, width: w, height: h }: Pixels, from: Point, to: Point, a = 0.35, z = 1.15): { at: Point; wide: number; sure: number } {
  const l = dist(from, to) || 1, d: Point = [(to[0] - from[0]) / l, (to[1] - from[1]) / l], N = 60, rgb = (t: number) => { const q = mid(from, to, t), s = [0, 0, 0, 0]; for (const o of [-0.06, -0.03, 0, 0.03, 0.06]) { const x = Math.round(q[0] - d[1] * o * l), y = Math.round(q[1] + d[0] * o * l); if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = (y * w + x) * 4; if (data[i + 3] < 128) continue; for (let c = 0; c < 3; c++) s[c] += data[i + c]; s[3]++; } return s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null; };
  const line = Array.from({ length: N + 1 }, (_, i) => rgb(a + ((z - a) * i) / N)), mean = (i: number, j: number) => { const s = [0, 0, 0]; let n = 0; for (let q = Math.max(0, i); q < Math.min(N + 1, j); q++) if (line[q]) { for (let c = 0; c < 3; c++) s[c] += line[q]![c]; n++; } return n ? s.map((v) => v / n) : null; };
  let at = 0.8, sure = 0; for (let i = 5; i < N - 4; i++) { const p = mean(i - 7, i), q = mean(i, i + 7); if (!p || !q) continue; const e = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (e > sure) { sure = e; at = a + ((z - a) * i) / N; } }
  // Just before the change, across the line, as far as it is drawn. On one side the body may begin, so the shorter way counts.
  const q = mid(from, to, at), o = mid(from, to, at - 0.05), run = (s: number) => { let n = 0; for (; n < l * 1.5; n++) { const x = Math.round(o[0] - d[1] * n * s), y = Math.round(o[1] + d[0] * n * s); if (x < 0 || y < 0 || x >= w || y >= h || data[(y * w + x) * 4 + 3] < 128) break; } return n; }, r = run(1), left = run(-1); return { at: [q[0], q[1]], wide: Math.min(r, left) * 2, sure };
}
