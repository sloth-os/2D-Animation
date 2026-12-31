import { cleanPhysics } from './physics/clean.ts';
import { cleanSpace } from './space/clean.ts';
import { STATES, type Plan } from '../notes/shots.ts';
import { HEADS, type Drawn, type DrawnPart } from './drawn.ts';
import { CARRIES, HANGS, type Held, type HoldKey } from './hold.ts';
import { knotCount, type Bend, type Box, type Packed } from './between/bend.ts';
import { anim, clamp } from './anim.ts';
import { BLOCKS, DEFAULT_LOOK, newCamera, newEffect, newProject, newScene, newTransform, uid } from './defaults.ts';
import type { Hand, MachineRules } from '../deliver/rights.ts';
import type { Brand } from './brand.ts';
import type { Tongue } from './tongue.ts';
import type { View as Shape } from './view.ts';
import { THEMES } from './motion/theme.ts';
import { PROPS } from './props.ts';
import { drawable, type DrawnThing, type ThingPart } from './things.ts';
import { JOINTS, LIMBS, type Face, type Point, type Rig } from './rig/bones.ts';
import { LOOK_KEYS, LOOK_LIMITS, PLAIN, SIGNS, type FaceKey, type Look } from './face/look.ts';
import { isSound } from './face/speech.ts';
import { RECORDED, type Motion as Copied, type PoseKey } from './rig/move.ts';
import { boneNamed, BONES } from './rig/parts.ts';
import type { CastSet, Piece, View } from './rig/set.ts';
import {
  ACCESSORIES, ACTIONS, BUILDS, CAMERA_PROPS, CHARTS, DEVICES, EASES, EFFECTS, EXPRESSIONS, FLOWS, GRAINS, HAIR_STYLES, LANGUAGES, LOOPS, MOVES, ROLES, SHAPES, SPECIES, STANCES, TEXT_EFFECTS, TRANSFORM_PROPS, TRANSITIONS,
  type Anim, type Approval, type Asset, type AudioClip, type Bender, type Cel, type CelRole, type Character, type Content, type Cue, type Effect, type EffectKind, type Formula, type Grain, type Layer, type Motion, type Note, type Project, type Scene,
  type SoundSource, type Stroke, type Theme,
} from './types.ts';

type Any = Record<string, unknown>;
const obj = (v: unknown): Any => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Any) : {});
const list = (v: unknown, max = 5000): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const num = (v: unknown, fallback: number, lo = -1e6, hi = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const int = (v: unknown, fallback: number, lo = 0, hi = 1e6) => Math.round(num(v, fallback, lo, hi));
const str = (v: unknown, fallback = '', max = 500) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const one = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
/** Colours reach canvas only, but keep them to plain colour syntax anyway. */
const color = (v: unknown, fallback: string) => (typeof v === 'string' && (v === '' || /^(#[0-9a-f]{3,8}|@[a-z]{1,8}[1-8]?|@pot_[\w-]{1,40}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/a-z]+\))$/i.test(v)) ? v : fallback);

/** The handles of a curve: time runs forward, so x stays between 0 and 1. */
const bow = (v: unknown): [number, number, number, number] => { const q = list(v, 4); return [num(q[0], 0.42, 0, 1), num(q[1], 0, -10, 10), num(q[2], 0.58, 0, 1), num(q[3], 1, -10, 10)]; };
function animated(v: unknown, fallback: number): Anim {
  if (typeof v === 'number') return anim(num(v, fallback));
  const o = obj(v), seen = new Map<number, Anim['keys'][number]>();
  for (const k of list(o.keys).map(obj)) { const frame = int(k.frame, 0); seen.set(frame, { frame, value: num(k.value, fallback), ease: one(k.ease, EASES, 'inOut'), ...(k.ease === 'curve' && { curve: bow(k.curve) }), ...(typeof k.out === 'number' && { out: num(k.out, 0) }), ...(typeof k.in === 'number' && { in: num(k.in, 0) }) }); }
  return { value: num(o.value, fallback), keys: [...seen.values()].sort((a, b) => a.frame - b.frame) };
}
/** How a drawing comes out of the one before. A net that is not whole is left out, and the drawings just change. */
const bent = (v: unknown): { bend?: Bend } => {
  if (!v || typeof v !== 'object') return {}; const o = obj(v), nums = (x: unknown, n: number, size = 1e5) => list(x, 40000).map((q) => Math.round(num(q, 0, -size, size) * 1000) / 1000).slice(0, n), box = (x: unknown) => { const [a = 0, b = 0, c = 0, d = 0] = nums(x, 4); return [a, b, c, d] as Box; };
  const net = (x: unknown): Packed | null => { const q = obj(x), at = nums(q.at, 2), runs = nums(q.runs, 40000).map(Math.round), to = nums(q.to, 40000).map(Math.round), cols = int(q.cols, 0, 0, 1000), cell = num(q.cell, 0, 0, 1e4); if (at.length < 2 || !cols || !(cell > 0) || !runs.length || runs.length % 2 || runs.some((r, i) => r < 0 || (i % 2 && r > 1e4))) return null; const p: Packed = { cell, at: [at[0], at[1]], cols, runs, to }; return runs.reduce((n, r, i) => n + (i % 2 ? r : 0), 0) < 20000 && knotCount(p) * 2 === to.length ? p : null; };
  const there = net(o.there), back = net(o.back), boxes: [Box, Box] = [box(list(o.boxes)[0]), box(list(o.boxes)[1])]; if (!there || !back || boxes.some((b) => !(b[2] > 0 && b[3] > 0))) return {};
  const spot = nums(o.spot, 2), pins = list(o.pins, 60).map(obj).map((q) => ({ from: nums(q.from, 2), to: nums(q.to, 2) })).filter((q) => q.from.length === 2 && q.to.length === 2) as Bend['pins'];
  return { bend: { over: int(o.over, 10, 1, 2000), ease: one(o.ease, EASES, 'inOut'), hold: int(o.hold, 2, 1, 12), swap: num(o.swap, 0.5, 0, 1), pins, from: str(o.from, '', 64), jump: num(o.jump, 0, 0, 1), worst: num(o.worst, 0, 0, 1), spot: [spot[0] ?? 0, spot[1] ?? 0], boxes, there, back } };
};
const steps = <T>(v: unknown, make: (o: Any, frame: number) => T) => list(v).map(obj).map((o) => make(o, int(o.frame, 0))).sort((a, b) => (a as { frame: number }).frame - (b as { frame: number }).frame);

function stroke(v: unknown): Stroke {
  const o = obj(v), points = list(o.points, 60000).map((p) => num(p, 0));
  const n = Math.floor(points.length / 3), cuts = list(o.cuts, 2000).map((c) => int(c, 0, 0, n)).filter((c, i, all) => c >= 3 && c <= n - 3 && (!i || c > all[i - 1])), seed = Array.isArray(o.seed) && o.seed.length === 2 ? spot(o.seed) : null;
  return { tool: one(o.tool, ['pencil', 'ink', 'marker', 'eraser', 'fill'] as const, 'ink'), color: color(o.color, '#222222'), size: num(o.size, 6, 0.2, 600), points: points.slice(0, n * 3), ...(GRAINS.includes(o.grain as Grain) && { grain: o.grain as Grain }), ...(o.tool === 'fill' && cuts.length && { cuts }), ...(o.tool === 'fill' && seed && { seed, gap: num(o.gap, 0, 0, 400) }) };
}
/** Drawings in their order, one at a frame, and none that shows a drawing that is not there. */
function cels(v: unknown): Cel[] {
  const seen = new Map<number, Cel>(), ids = new Set<string>();
  for (const c of list(v).map(obj)) { const frame = int(c.frame, 0); let id = str(c.id, '', 64) || uid('cel'); if (ids.has(id)) id = uid('cel'); ids.add(id); seen.set(frame, { id, frame, strokes: list(c.strokes).map(stroke), ...(str(c.name, '', 40) && { name: str(c.name, '', 40) }), ...(ROLES.includes(c.role as CelRole) && { role: c.role as CelRole }), ...(str(c.like, '', 64) && { like: str(c.like, '', 64) }), ...(list(c.pairs).length && { pairs: list(c.pairs, 4000).map((q) => list(q)).filter((q) => q.length === 2).map((q): [number, number] => [int(q[0], 0), int(q[1], 0)]) }) }); }
  const out = [...seen.values()].sort((a, b) => a.frame - b.frame); for (const c of out) if (c.like && !out.some((q) => q.id === c.like && !q.like)) delete c.like; return out;
}
const bender = (v: unknown): { bend?: Bender } => { const o = obj(v), way = (x: unknown, n: number) => { const q = list(x, 80).map((y) => num(y, 0, -2e4, 4e4)); return q.length === n || (n < 0 && q.length >= 4 && q.length % 2 === 0) ? q : null; }, rest = way(o.rest, -1); return rest ? { bend: { rest, keys: steps(list(o.keys, 5000), (k, frame) => ({ frame, ease: one(k.ease, EASES, 'inOut'), to: way(k.to, rest.length) ?? rest })) } } : {}; };
const effects = (v: unknown): { effects?: Effect[] } => { const all = list(v, 24).map(obj).filter((o) => EFFECTS.includes(o.kind as EffectKind)).map((o): Effect => { const d = newEffect(o.kind as EffectKind); return { id: str(o.id, '', 64) || d.id, kind: d.kind, ...(o.off === true && { off: true }), color: color(o.color, d.color), amount: animated(o.amount, d.amount.value), size: animated(o.size, d.size.value), angle: num(o.angle, d.angle, -3600, 3600), soft: num(o.soft, d.soft, 0, 400) }; }); return all.length ? { effects: all } : {}; };
const cues = (v: unknown): Cue[] => steps(list(v, 400), (o, frame) => ({ frame, do: str(o.do, '', 20), target: str(o.target, '', 400), text: str(o.text, '', 20000) })).filter((c) => c.do);
const pair = (v: unknown, fallback: [number, number]): [number, number] => (Array.isArray(v) && v.length === 2 ? [num(v[0], fallback[0]), num(v[1], fallback[1])] : fallback);
const formula = (v: unknown): Formula => {
  const o = obj(v), n = (x: unknown) => num(x, 0, -1e5, 1e5);
  return { width: num(o.width, 1000, 1, 1e6), ascent: n(o.ascent), descent: n(o.descent), marks: list(o.marks, 3000).map(obj).map((m) => ({ shape: str(m.shape, '', 20000), x: num(m.x, 0), y: num(m.y, 0), sx: num(m.sx, 1, -100, 100), sy: num(m.sy, 1, -100, 100), color: color(m.color, '') })) };
};
const spot = (v: unknown, fallback: Point = [0, 0]): Point => (Array.isArray(v) ? [num(v[0], fallback[0], -2e4, 4e4), num(v[1], fallback[1], -2e4, 4e4)] : fallback);
function rig(v: unknown, w: number, h: number): Rig {
  const o = obj(v), size = pair(o.size, [w, h]), j = obj(o.joints), face = (x: unknown) => { const q = obj(x); return { at: spot(q.at), size: num(q.size, 8, 0.5, 4000) }; }, limbs = (x: unknown) => LIMBS.filter((l) => list(x).includes(l));
  return { size: [clamp(Math.round(size[0]), 1, 8192), clamp(Math.round(size[1]), 1, 8192)], kind: one(o.kind, ['figure', 'thing'] as const, 'figure'), facing: one(o.facing, ['left', 'right', 'front'] as const, 'front'), joints: Object.fromEntries(JOINTS.map((n) => [n, spot(j[n], [size[0] / 2, size[1] / 2])])) as Rig['joints'], behind: limbs(o.behind), still: limbs(o.still),
    tails: list(o.tails, 12).map(obj).map((t) => ({ base: spot(t.base), tip: spot(t.tip), loose: num(t.loose, 0.5, 0, 2) })), eyes: list(o.eyes, 4).map(face), mouth: o.mouth ? face(o.mouth) : null, ...(o.face ? { face: head(o.face, size) } : o.face === null ? { face: null } : {}), ...(list(o.dabs).length ? { dabs: list(o.dabs, 2000).map(obj).filter((d) => boneNamed(str(d.bone, '', 24)) >= 0 && list(d.points).length).map((d) => ({ bone: str(d.bone, 'hips', 24), ...(typeof d.part === 'string' && d.part ? { part: d.part.slice(0, 24) } : {}), way: one(d.way, ['more', 'less', 'even'] as const, 'more'), points: list(d.points, 2000).map((q) => spot(q)), size: num(d.size, 20, 0.5, 8192), strength: num(d.strength, 0.5, 0, 1) })) } : {}), ...(typeof o.sure === 'number' ? { sure: num(o.sure, 0, 0, 1) } : {}) };
}
const head = (v: unknown, size: Point): Face => { const o = obj(v), s = pair(o.size, [size[0] / 4, size[1] / 8]); return { at: spot(o.at, [size[0] / 2, size[1] / 6]), size: [clamp(s[0], 2, 8192), clamp(s[1], 2, 8192)], nose: spot(o.nose, spot(o.at)) }; };
const looks = (v: unknown): FaceKey[] => steps(list(v, 2000), (o, frame) => { const l = obj(o.look); return { frame, over: int(o.over, 6, 0, 1e5), ease: one(o.ease, EASES, 'inOut'), look: Object.fromEntries(LOOK_KEYS.map((k) => [k, num(l[k], PLAIN[k], ...LOOK_LIMITS[k])])) as unknown as Look, ...(typeof o.flow === 'number' && { flow: num(o.flow, 0.5, 0, 1) }), ...(typeof o.take === 'number' && { take: num(o.take, 0, 0, 1) }), ...(typeof o.sign === 'string' && { sign: one(o.sign, SIGNS, 'none') }) }; });
const poseKeys = (v: unknown): PoseKey[] => steps(list(v, 2000), (o, frame) => { const t = obj(o.turns); return { frame, ease: one(o.ease, EASES, 'inOut'), turns: Object.fromEntries(BONES.filter((b) => typeof t[b] === 'number').map((b) => [b, num(t[b], 0, -20, 20)])), ...(Array.isArray(o.hips) ? { hips: spot(o.hips) } : {}) }; });
const copied = (v: unknown): Copied | null => { const o = obj(v), id = str(o.id, '', 64); if (!/^mot_[\w-]+$/.test(id)) return null; const frames = list(o.frames, 1800).map((f) => list(f, RECORDED.length)).filter((f) => f.length === RECORDED.length).map((f) => f.map((x) => num(x, 0, -50, 50))); return frames.length ? { id, name: str(o.name, 'Movement', 200), fps: num(o.fps, 12, 1, 60), facing: one(o.facing, ['left', 'right', 'front'] as const, 'front'), loop: bool(o.loop, false), frames } : null; };
const worn = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 60) : null);
function castSet(v: unknown): CastSet | null {
  const o = obj(v), id = str(o.id, '', 64); if (!/^set_[\w-]+$/.test(id)) return null; const many = (x: unknown) => num(x, 1, 1e-3, 1e3), at = (x: unknown) => spot(x);
  const views = list(o.views, 60).map(obj).map((q): View => { const r = rig(q.rig, 400, 800), n = obj(q.neck), w = obj(q.wrists), wrist = (x: unknown) => { const y = obj(x); return { at: at(y.at), wide: num(y.wide, 10, 0.5, 8192) }; }; return { assetId: str(q.assetId, '', 64), yaw: num(q.yaw, 0, -180, 180), rig: r, scale: many(q.scale), ground: at(q.ground), ...(q.pose ? { pose: str(q.pose, '', 60) } : {}), ...(q.neck ? { neck: { at: at(n.at), like: str(n.like, '', 64) } } : {}), ...(q.wrists ? { wrists: { ...(w.leftArm ? { leftArm: wrist(w.leftArm) } : {}), ...(w.rightArm ? { rightArm: wrist(w.rightArm) } : {}) } } : {}), ...(q.limbs ? { limbs: Object.fromEntries(LIMBS.filter((l) => obj(q.limbs)[l]).map((l) => { const y = obj(obj(q.limbs)[l]); return [l, { like: str(y.like, '', 64), flip: bool(y.flip, false), to: at(y.to), turn: num(y.turn, 0, -7, 7) }]; })) } : {}) }; });
  const pieces = list(o.pieces, 300).map(obj).map((q): Piece => { const size = spot(q.size, [100, 100]), way = num(q.way, 0, -180, 180); return { id: str(q.id, '', 64), name: str(q.name, 'plain', 60), for: one(q.for, ['head', 'hand', 'arm', 'leg'] as const, 'head'), assetId: str(q.assetId, '', 64), size, yaw: num(q.yaw, 0, -180, 180), scale: many(q.scale), at: at(q.at), ...(q.hand === 'left' || q.hand === 'right' ? { hand: q.hand } : {}), ...(way ? { way } : {}), rig: rig(q.rig, size[0], size[1]) }; });
  return views.length ? { id, name: str(o.name, 'Character', 120), views, pieces } : null;
}
function content(v: unknown): Content | null {
  const o = obj(v), w = num(o.width, 200, 1, 20000), h = num(o.height, 140, 1, 20000);
  switch (o.type) {
    case 'drawing': return { type: 'drawing', cels: cels(o.cels), ...(o.bend ? bender(o.bend) : {}) };
    case 'group': return { type: 'group', width: w, height: h };
    case 'shape': return { type: 'shape', kind: one(o.kind, SHAPES, 'rect'), width: w, height: h, fill: color(o.fill, '#e76f51'), stroke: color(o.stroke, ''), strokeWidth: num(o.strokeWidth, 0, 0, 400), sides: int(o.sides, 5, 3, 64), radius: num(o.radius, 0, 0, 5000), ...(o.fill2 ? { fill2: color(o.fill2, ''), angle: num(o.angle, 45, -360, 360) } : {}) };
    case 'text': return { type: 'text', text: str(o.text, '', 5000), font: str(o.font, 'rounded', 80), size: num(o.size, 64, 4, 2000), color: color(o.color, '#1d2433'), align: one(o.align, ['left', 'center', 'right'] as const, 'center'), weight: int(o.weight, 700, 100, 900), outline: color(o.outline, ''), effect: one(o.effect, TEXT_EFFECTS, 'none'), width: num(o.width, 0, 0, 20000), ...(o.accent ? { accent: color(o.accent, '') } : {}) };
    case 'image': return { type: 'image', assetId: str(o.assetId, '', 64), width: w, height: h, ...(list(o.poses).length ? { poses: steps(list(o.poses, 2000), (q, frame) => ({ frame, assetId: str(q.assetId, '', 64), width: num(q.width, w, 1, 20000), height: num(q.height, h, 1, 20000), x: num(q.x, 0), y: num(q.y, 0), ...bent(q.bend) })) } : {}) };
    case 'puppet': return { type: 'puppet', assetId: str(o.assetId, '', 64), width: w, height: h, rig: rig(o.rig, w, h), acts: steps(list(o.acts, 2000), (a, frame) => ({ frame, act: str(a.act, 'still', 64), strength: num(a.strength, 1, 0, 3), speed: num(a.speed, 1, 0, 8) })), poses: poseKeys(o.poses), ...(list(o.looks).length ? { looks: looks(o.looks) } : {}), life: num(o.life, 1, 0, 2), hold: int(o.hold, 1, 1, 12), ...(typeof o.characterId === 'string' && o.characterId ? { characterId: o.characterId.slice(0, 64) } : {}), ...(/^set_[\w-]{1,60}$/.test(String(o.set)) ? { set: String(o.set), turns: steps(list(o.turns, 2000), (q, frame) => ({ frame, over: int(q.over, 0, 0, 1e5), yaw: num(q.yaw, 0, -180, 180) })), ...(list(o.wears).length ? { wears: steps(list(o.wears, 2000), (q, frame) => ({ frame, over: int(q.over, 0, 0, 1e5), head: worn(q.head), turn: num(q.turn, 0, -120, 120), left: worn(q.left), right: worn(q.right), pose: worn(q.pose) })) } : {}) } : {}) };
    case 'video': return { type: 'video', assetId: str(o.assetId, '', 64), width: w, height: h, offset: num(o.offset, 0, 0, 1e5), loop: bool(o.loop, false), ...(o.time ? { time: animated(o.time, 0) } : {}), ...(int(o.hold, 1, 1, 12) > 1 ? { hold: int(o.hold, 1, 1, 12) } : {}) };
    case 'prop': {
      const kind = str(o.kind, '', 40);
      return Object.hasOwn(PROPS, kind) ? { type: 'prop', kind, width: num(o.width, PROPS[kind].size[0], 1, 20000), height: num(o.height, PROPS[kind].size[1], 1, 20000), colors: list(o.colors, 8).map((c) => color(c, '')), seed: int(o.seed, 1), speed: num(o.speed, 1, 0, 20), ...(PROPS[kind].light && list(o.light, 200).length && { light: steps(o.light, (a, frame) => ({ frame, on: bool(a.on, true) })) }) } : null;
    }
    case 'character': return { type: 'character', characterId: str(o.characterId, '', 64), facing: one(o.facing, ['left', 'right'] as const, 'right'), actions: steps(o.actions, (a, frame) => ({ frame, action: one(a.action, ACTIONS, 'idle') })), expressions: steps(o.expressions, (a, frame) => ({ frame, expression: one(a.expression, EXPRESSIONS, 'neutral') })) };
    case 'number': { const d = BLOCKS.number; return { type: 'number', from: num(o.from, 0, -1e15, 1e15), to: num(o.to, d.to, -1e15, 1e15), seconds: num(o.seconds, d.seconds, 0, 600), decimals: int(o.decimals, 0, 0, 6), prefix: str(o.prefix, '', 40), suffix: str(o.suffix, '', 40), size: num(o.size, d.size, 4, 2000), color: color(o.color, d.color), font: str(o.font, d.font, 80), weight: int(o.weight, d.weight, 100, 900), align: one(o.align, ['left', 'center', 'right'] as const, 'center') }; }
    case 'icon': return { type: 'icon', name: str(o.name, 'sparkles', 60), width: w, height: h, color: color(o.color, '@accent'), strokeWidth: num(o.strokeWidth, 2, 0.2, 12) };
    case 'chart': return { type: 'chart', kind: one(o.kind, CHARTS, 'columns'), width: w, height: h, data: str(o.data, '', 60000), title: str(o.title, '', 300), source: str(o.source, '', 300), prefix: str(o.prefix, '', 20), suffix: str(o.suffix, '', 20), seconds: num(o.seconds, 1.4, 0, 600), values: bool(o.values, true), colors: list(o.colors, 8).map((c) => color(c, '')), cues: cues(o.cues) };
    case 'plot': return { type: 'plot', width: w, height: h, functions: str(o.functions, '', 4000), x: pair(o.x, [-10, 10]), y: pair(o.y, [0, 0]), seconds: num(o.seconds, 1.8, 0, 600), colors: list(o.colors, 8).map((c) => color(c, '')), cues: cues(o.cues) };
    case 'diagram': return { type: 'diagram', width: w, height: h, source: str(o.source, '', 20000), flow: one(o.flow, FLOWS, 'auto'), seconds: num(o.seconds, 1.8, 0, 600), colors: list(o.colors, 8).map((c) => color(c, '')), cues: cues(o.cues) };
    case 'code': return { type: 'code', width: w, height: h, code: str(o.code, '', 20000), language: one(o.language, LANGUAGES, 'text'), title: str(o.title, '', 200), size: num(o.size, 26, 4, 400), lines: bool(o.lines, true), typing: bool(o.typing, false), dark: bool(o.dark, true), cues: cues(o.cues) };
    case 'formula': { const c = cues(o.cues), tex = str(o.tex, '', 4000), used = new Set([tex, ...c.map((q) => q.text)]); return { type: 'formula', tex, size: num(o.size, 110, 4, 2000), color: color(o.color, ''), width: w, height: h, writing: bool(o.writing, true), set: Object.fromEntries(Object.entries(obj(o.set)).filter(([k]) => used.has(k)).map(([k, f]) => [k, formula(f)])), cues: c }; }
    case 'screen': return { type: 'screen', device: one(o.device, DEVICES, 'browser'), width: w, height: h, source: str(o.source, '', 40000), url: str(o.url, '', 300), dark: bool(o.dark, false), follow: bool(o.follow, true), cues: cues(o.cues) };
    case 'physics': return cleanPhysics(o, num(o.width, 1920, 16, 20000), num(o.height, 1080, 16, 20000));
    case 'space': return cleanSpace(o, num(o.width, 1920, 16, 20000), num(o.height, 1080, 16, 20000));
    default: return null;
  }
}
const motion = (v: unknown): Motion => { const o = obj(v); return { enter: one(o.enter, MOVES, 'none'), enterFrames: int(o.enterFrames, 14, 1, 1e5), exit: one(o.exit, MOVES, 'none'), exitFrames: int(o.exitFrames, 10, 1, 1e5), loop: one(o.loop, LOOPS, 'none') }; };
/** A pot holds a colour itself, never a pointer to another. */
const hexed = (v: unknown) => { const c = color(v, '#888888'); return !c || c[0] === '@' ? '#888888' : c; };
/** Theme colours are mixed and measured, so only #rrggbb will do. */
const theme = (v: unknown): Theme => {
  const o = obj(v), base = THEMES[str(o.name, '', 40)] ?? THEMES.clean, hex = (x: unknown, fallback: string) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : fallback), palette = list(o.palette, 8).map((c) => hex(c, '')).filter(Boolean);
  return { name: str(o.name, base.name, 60), bg: hex(o.bg, base.bg), surface: hex(o.surface, base.surface), text: hex(o.text, base.text), muted: hex(o.muted, base.muted), accent: hex(o.accent, base.accent), accent2: hex(o.accent2, base.accent2), font: str(o.font, base.font, 80), palette: palette.length ? palette : base.palette };
};
const held = (v: unknown): { held?: Held } => { const o = obj(v), g = list(o.grip), keys = steps(list(o.keys, 500), (k, frame): HoldKey => ({ frame, over: int(k.over, 0, 0, 1e5), by: typeof k.by === 'string' && k.by ? k.by.slice(0, 64) : null, hand: one(k.hand, ['left', 'right', 'both'] as const, 'right'), way: one(k.way, CARRIES, 'front'), ...(worn(k.fingers) ? { fingers: worn(k.fingers)! } : {}) })); return keys.length ? { held: { grip: [num(g[0], 0.5, -1, 2), num(g[1], 0.5, -1, 2)], turn: one(o.turn, HANGS, 'level'), keys } } : {}; };
function layer(v: unknown): Layer | null {
  const o = obj(v), c = content(o.content);
  if (!c) return null;
  const t = obj(o.transform), transform = newTransform(0, 0);
  for (const p of TRANSFORM_PROPS) transform[p] = animated(t[p], transform[p].value);
  return {
    id: str(o.id, '', 64) || uid('lay'), name: str(o.name, 'Layer', 120), visible: bool(o.visible, true), locked: bool(o.locked, false),
    start: int(o.start, 0), end: o.end === null || o.end === undefined ? null : int(o.end, 0), depth: num(o.depth, 0, -2, 1), pinned: bool(o.pinned, false),
    blend: one(o.blend, ['normal', 'multiply', 'screen', 'overlay', 'lighter'] as const, 'normal'), transform, ...(o.motion ? { motion: motion(o.motion) } : {}), ...(num(o.shutter, 0, 0, 4) ? { shutter: num(o.shutter, 0, 0, 4) } : {}), ...(num(o.shadow, 0, 0, 1) ? { shadow: num(o.shadow, 0, 0, 1) } : {}), ...(o.held ? held(o.held) : {}), ...(str(o.parent, '', 64) && str(o.rides, '', 40) && { rides: str(o.rides, '', 40) }), ...(str(o.parent, '', 64) && { parent: str(o.parent, '', 64) }), ...(Array.isArray(o.pivot) && { pivot: spot(o.pivot) }), ...(obj(o.mask).by ? { mask: { by: str(obj(o.mask).by, '', 64), way: one(obj(o.mask).way, ['in', 'out'] as const, 'in') } } : {}), ...effects(o.effects), ...(num(obj(o.boil).by, 0, 0, 60) ? { boil: { by: num(obj(o.boil).by, 0, 0, 60), hold: int(obj(o.boil).hold, 3, 1, 24) } } : {}), content: c,
  };
}
/** A layer may only go with, or be cut by, a layer of its own scene, and never with itself by a roundabout way. */
export function tied(layers: Layer[]): Layer[] {
  const by = new Map(layers.map((l) => [l.id, l]));
  for (const l of layers) { if (l.parent && !by.has(l.parent)) delete l.parent; if (l.mask && (l.mask.by === l.id || !by.has(l.mask.by))) delete l.mask; }
  for (const l of layers) { const seen = new Set([l.id]); for (let q: Layer | undefined = l; q?.parent; q = by.get(q.parent)) { if (seen.has(q.parent)) { delete q.parent; break; } seen.add(q.parent); } }
  return layers;
}
function scene(v: unknown, base: Pick<Project, 'width' | 'height' | 'fps'>): Scene {
  const o = obj(v), t = obj(o.transition), c = obj(o.camera), camera = newCamera(base.width, base.height);
  for (const p of CAMERA_PROPS) camera[p] = animated(c[p], camera[p].value);
  return newScene(base, {
    id: str(o.id, '', 64) || uid('scn'), name: str(o.name, 'Scene', 120), duration: int(o.duration, base.fps * 4, 1, 200000), background: color(o.background, '#f4efe6'), note: str(o.note, '', 4000),
    transition: { type: one(t.type, TRANSITIONS, 'cut'), frames: int(t.frames, 0, 0, 1000) }, camera, layers: tied(list(o.layers, 500).map(layer).filter((l) => l !== null)), ...(Object.keys(obj(o.light)).length ? { light: Object.fromEntries(Object.entries(obj(o.light)).filter(([k]) => /^pot_[\w-]{1,40}$/.test(k)).slice(0, 400).map(([k, v]) => [k, color(v, '#888888')])) } : {}),
  });
}
function source(v: unknown): SoundSource {
  const o = obj(v);
  if (o.type === 'asset') return { type: 'asset', assetId: str(o.assetId, '', 64) };
  if (o.type === 'sfx') return { type: 'sfx', name: str(o.name, 'pop', 40), seed: int(o.seed, 1) };
  if (o.type === 'music') return { type: 'music', mood: str(o.mood, 'calm', 40), seed: int(o.seed, 1) };
  if (o.type === 'hits') { const n = list(o.strikes, 4200).map((x) => int(x, 0, -1e6, 1e7)); return { type: 'hits', strikes: n.slice(0, Math.floor(n.length / 6) * 6), rush: list(o.rush, 43200).map((x) => int(x, 0, 0, 100)), what: one(o.what, ['water', 'thick', 'sand'] as const, 'water') }; }
  return { type: 'silent' };
}
const clip = (v: unknown): AudioClip => {
  const o = obj(v);
  return {
    id: str(o.id, '', 64) || uid('aud'), name: str(o.name, 'Sound', 200), track: one(o.track, ['dialogue', 'music', 'sfx'] as const, 'sfx'), sceneId: typeof o.sceneId === 'string' ? o.sceneId : null,
    start: int(o.start, 0), duration: int(o.duration, 24, 1), offset: num(o.offset, 0, 0, 1e5), volume: num(o.volume, 1, 0, 12), fadeIn: int(o.fadeIn, 0), fadeOut: int(o.fadeOut, 0), loop: bool(o.loop, false),
    source: source(o.source), text: str(o.text, '', 4000), characterId: typeof o.characterId === 'string' ? o.characterId : null,
    mouth: list(o.mouth, 20000).map(obj).map((m) => ({ t: num(m.t, 0, 0, 1e5), open: num(m.open, 0, 0, 1), round: num(m.round, 0, 0, 1), ...(isSound(m.s) && { s: m.s }), ...(typeof m.k === 'number' && { k: num(m.k, 1, 0, 2) }) })).sort((a, b) => a.t - b.t), ...(o.manner ? { manner: { jaw: num(obj(o.manner).jaw, 1, 0, 2.5), lips: num(obj(o.manner).lips, 1, 0, 2.5) } } : {}),
  };
};
const character = (v: unknown): Character => {
  const o = obj(v), l = obj(o.look), d = DEFAULT_LOOK;
  const c: Character = {
    id: str(o.id, '', 64) || uid('chr'), name: str(o.name, 'Character', 80), description: str(o.description, '', 2000),
    look: { species: one(l.species, SPECIES, d.species), build: one(l.build, BUILDS, d.build), hairStyle: one(l.hairStyle, HAIR_STYLES, d.hairStyle), accessory: one(l.accessory, ACCESSORIES, d.accessory), skin: color(l.skin, d.skin), hair: color(l.hair, d.hair), top: color(l.top, d.top), bottom: color(l.bottom, d.bottom), shoes: color(l.shoes, d.shoes), accessoryColor: color(l.accessoryColor, d.accessoryColor) },
  };
  if (l.stance === 'fours') c.look.stance = one(l.stance, STANCES, 'upright');
  if (l.beard === true) c.look.beard = true;
  const w = obj(o.drawn), part = (v: unknown): DrawnPart | null => { const q = obj(v), two = (x: unknown, d: number, lo: number, hi: number): [number, number] => { const l = Array.isArray(x) ? x : []; return [num(l[0], d, lo, hi), num(l[1], d, lo, hi)]; }; const assetId = str(q.assetId, '', 64); return assetId ? { assetId, size: two(q.size, 100, 1, 20000), at: two(q.at, 0, -20000, 40000), scale: two(q.scale, 1, 1e-4, 100) } : null; };
  const h = obj(w.heads), heads = Object.fromEntries(HEADS.flatMap((n) => { const q = part(h[n]); return q ? [[n, q]] : []; })) as Partial<Drawn['heads']>, [body, arm, leg, farArm, farLeg] = [w.body, w.arm, w.leg, w.farArm, w.farLeg].map(part);
  if (heads.calm && body && arm && leg) c.drawn = { heads: heads as Drawn['heads'], body, arm, leg, farArm: farArm ?? arm, farLeg: farLeg ?? leg, ...(typeof w.neck === 'number' && { neck: num(w.neck, 20, 1, 200) }), ...(w.nape === true && { nape: true }), ...(w.mane === true && { mane: true }) };
  if (typeof o.voice === 'string' && o.voice) c.voice = o.voice.slice(0, 128);
  return c;
};
/** A thing without its picture, or of a kind that cannot be drawn, is left out. */
function thing(v: unknown): DrawnThing | null {
  const o = obj(v), kind = str(o.kind, '', 40), part = (x: unknown): ThingPart | null => { const q = obj(x), b = list(q.box), id = str(q.assetId, '', 64); return id ? { assetId: id, box: [num(b[0], -0.5, -5, 5), num(b[1], -0.5, -5, 5), num(b[2], 1, 0.01, 10), num(b[3], 1, 0.01, 10)] } : null; }, look = part(o.look), lit = part(o.lit);
  return look && Object.hasOwn(PROPS, kind) && drawable(kind) ? { kind, colors: list(o.colors, 8).map((c) => color(c, '')), look, ...(lit && drawable(kind)!.lit && { lit }) } : null;
}
/** Only the words that were filled in. */
const words = <T extends string>(v: unknown, keys: readonly T[], max = 400): Partial<Record<T, string>> | undefined => { const o = obj(v), out: Partial<Record<T, string>> = {}; for (const k of keys) if (typeof o[k] === 'string' && (o[k] as string).trim()) out[k] = (o[k] as string).trim().slice(0, max); return Object.keys(out).length ? out : undefined; };
const rights = (v: unknown) => words(v, ['owner', 'licence', 'until', 'person', 'consent'] as const);
const sheet = (v: unknown): Asset['sheet'] | null => { const o = obj(v), n = (x: unknown, k: number) => (Array.isArray(x) && x.length === k && x.every((y) => typeof y === 'number' && Number.isFinite(y) && Math.abs(y) < 1e6) ? x : null), box = n(o.box, 4), of = n(o.of, 2); return typeof o.file === 'string' && typeof o.path === 'string' && box && of && of[0] > 0 && of[1] > 0 ? { file: o.file.slice(0, 300), path: o.path.slice(0, 1000), box: box as [number, number, number, number], of: of as [number, number], mark: str(o.mark, '', 40) } : null; };
const asset = (v: unknown): Asset | null => {
  const o = obj(v), p = obj(o.provenance), id = str(o.id, '', 64);
  if (!/^[\w-]+$/.test(id)) return null;
  const maybe = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined), text = (x: unknown, max = 4000) => (typeof x === 'string' ? x.slice(0, max) : undefined);
  return {
    id, name: str(o.name, 'Material', 200), kind: one(o.kind, ['image', 'audio', 'video', 'font', 'model'] as const, 'image'), mime: str(o.mime, 'application/octet-stream', 100), size: num(o.size, 0, 0, 1e12), width: maybe(o.width), height: maybe(o.height), seconds: maybe(o.seconds), createdAt: str(o.createdAt, '', 40),
    ...(rights(o.rights) && { rights: rights(o.rights) }),
    ...(sheet(o.sheet) && { sheet: sheet(o.sheet)! }),
    provenance: { origin: one(p.origin, ['imported', 'recorded', 'gateway', 'rendered'] as const, 'imported'), taskId: text(p.taskId, 200), model: text(p.model, 200), prompt: text(p.prompt), costUsd: maybe(p.costUsd), gateway: text(p.gateway, 300), ...(text(obj(p.file).path, 1000) && { file: { path: text(obj(p.file).path, 1000)!, etag: text(obj(p.file).etag, 200) ?? '' } }) },
    ...(list(o.details).length ? { details: list(o.details, 60).map(obj).map((d) => { const x = num(d.x, 0, 0, 1), y = num(d.y, 0, 0, 1); return { name: str(d.name, 'Detail', 80), x, y, width: num(d.width, 0.1, 0, 1 - x), height: num(d.height, 0.1, 0, 1 - y) }; }) } : {}),
  };
};
const unique = <T extends { id: string }>(items: T[], prefix: string): T[] => {
  const seen = new Set<string>();
  return items.map((item) => { if (seen.has(item.id)) item = { ...item, id: uid(prefix) }; seen.add(item.id); return item; });
};

const say = (v: unknown, max = 4000) => str(v, '', max).trim();
export const note = (v: unknown): Note | null => {
  const o = obj(v), text = say(o.text), part = (x: unknown) => Math.round(num(x, 0, 0, 1) * 1e4) / 1e4, lines = list(o.lines, 60).map((l) => list(l, 2000).map(part)).filter((l) => l.length >= 4).map((l) => l.slice(0, l.length & ~1)); if (!text && !lines.length) return null;
  const answers = list(o.answers, 100).map((a) => ({ by: say(obj(a).by, 80), at: say(obj(a).at, 40), text: say(obj(a).text) })).filter((a) => a.text);
  return { id: /^[\w-]{1,64}$/.test(String(o.id)) ? String(o.id) : uid('nte'), sceneId: typeof o.sceneId === 'string' && o.sceneId ? o.sceneId.slice(0, 64) : null, frame: int(o.frame, 0, 0, 1e6), text, by: say(o.by, 80) || 'Somebody', at: say(o.at, 40), state: one(o.state, ['open', 'done', 'kept'] as const, 'open'),
    ...(Array.isArray(o.spot) && o.spot.length === 2 && { spot: [part(o.spot[0]), part(o.spot[1])] as [number, number] }), ...(lines.length && { lines }), ...(say(o.version, 120) && { version: say(o.version, 120) }), ...(answers.length && { answers }) };
};
export const approval = (v: unknown): Approval | null => { const o = obj(v), by = say(o.by, 80); return by && (o.verdict === 'approved' || o.verdict === 'changes') ? { by, at: say(o.at, 40), verdict: o.verdict, version: say(o.version, 120), print: say(o.print, 80), ...(say(o.words) && { words: say(o.words) }) } : null; };
const shapeOf = (v: unknown): Shape | null => { const o = obj(v), w = int(o.width, 0, 64, 4096), h = int(o.height, 0, 64, 4096), scenes = Object.fromEntries(Object.entries(obj(o.scenes)).slice(0, 1000).filter(([k]) => /^[\w-]{1,64}$/.test(k)).map(([k, c]) => [k, { mode: one(obj(c).mode, ['auto', 'follow', 'anew', 'whole'] as const, 'auto'), ...(num(obj(c).shift, 0) && { shift: num(obj(c).shift, 0, -1, 1) }) }])); return typeof o.width === 'number' && typeof o.height === 'number' ? { id: /^[\w-]{1,64}$/.test(String(o.id)) ? String(o.id) : uid('vew'), name: say(o.name, 60) || `${w} × ${h}`, width: w, height: h, ...(Object.keys(scenes).length && { scenes }) } : null; };
const CODE = /^[a-z]{2,3}(-[a-z\d]{2,8})*$/i, ID = /^[\w-]{1,64}$/;
const brand = (v: unknown): Brand | null => {
  const o = obj(v), g = obj(o.logo), few = (x: unknown) => list(x, 200).map((w) => say(w, 200)).filter(Boolean); if (!say(o.name)) return null;
  return { name: say(o.name, 60), colors: list(o.colors, 60).map((c) => ({ name: say(obj(c).name, 60) || 'Colour', value: String(obj(c).value).toLowerCase() })).filter((c) => /^#[0-9a-f]{6}$/.test(c.value)), fonts: few(o.fonts).filter((f) => /^[\w-]{1,80}$/.test(f)), avoid: few(o.avoid), always: few(o.always), ...(typeof g.assetId === 'string' && ID.test(g.assetId) && { logo: { assetId: g.assetId, seconds: num(g.seconds, 2, 0, 600), least: num(g.least, 0.1, 0, 1), clear: num(g.clear, 0.25, 0, 5) } }) };
};
const tongue = (v: unknown): Tongue | null => {
  const o = obj(v); if (typeof o.code !== 'string' || !CODE.test(o.code)) return null; const pairs = (x: unknown, key: RegExp) => Object.entries(obj(x)).slice(0, 5000).filter(([k]) => key.test(k));
  return { code: o.code, dub: bool(o.dub, false), words: Object.fromEntries(pairs(o.words, /^[\w-]{1,64}(:[a-z]{1,20})?$/).map(([k, w]) => [k, str(w, '', 20000)])), lines: Object.fromEntries(pairs(o.lines, ID).map(([k, x]) => { const l = obj(x); return [k, { text: str(l.text, '', 5000), ...(typeof l.assetId === 'string' && ID.test(l.assetId) && { assetId: l.assetId }), ...(typeof l.duration === 'number' && { duration: int(l.duration, 1, 1) }), ...(typeof l.volume === 'number' && { volume: num(l.volume, 1, 0, 4) }), ...(Array.isArray(l.mouth) && { mouth: list(l.mouth, 5000).map((m) => ({ t: num(obj(m).t, 0, 0), open: num(obj(m).open, 0, 0, 1), round: num(obj(m).round, 0, 0, 1) })) }) }]; })) };
};
const machines = (v: unknown): MachineRules | null => { if (!v || typeof v !== 'object') return null; const o = obj(v); return { never: list(o.never, 10).filter((x): x is MachineRules['never'][number] => ['picture', 'video', 'voice', 'music', 'writing'].includes(x as string)), models: list(o.models, 100).map((m) => say(m, 200)).filter(Boolean), ...(say(o.allowed, 400) && { allowed: say(o.allowed, 400) }) }; };
const hand = (v: unknown): Hand | null => { const o = obj(v); return say(o.model, 200) ? { model: say(o.model, 200), did: say(o.did, 200), first: say(o.first, 40), last: say(o.last, 40), times: int(o.times, 1, 1) } : null; };
const plan = (v: unknown): Plan | null => {
  const o = obj(v), steps = [...new Set(list(o.steps, 20).map((s) => say(s, 40)).filter(Boolean))]; if (!steps.length) return null; const codes = new Set<string>();
  return { steps, shots: Object.fromEntries(Object.entries(obj(o.shots)).slice(0, 5000).flatMap(([k, x]) => {
    const s = obj(x), code = say(s.code, 20); if (!ID.test(k) || !code || codes.has(code)) return []; codes.add(code);
    return [[k, { code, ...(say(s.words, 2000) && { words: say(s.words, 2000) }), tasks: Object.fromEntries(Object.entries(obj(s.tasks)).slice(0, 60).map(([n, y]) => { const t = obj(y); return [n.slice(0, 40), { state: one(t.state, STATES, 'todo'), ...(say(t.who, 80) && { who: say(t.who, 80) }), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(t.due)) && { due: String(t.due) }), ...(num(t.days, 0) > 0 && { days: num(t.days, 0, 0, 1000) }), ...(typeof t.mark === 'string' && /^[a-z\d]{1,20}$/.test(t.mark) && { mark: t.mark }) }]; })) }]];
  })) };
};
/** Turn any JSON into a film that the editor can open. Files come from anywhere, so nothing in them is trusted. */
export function sanitize(input: unknown): Project {
  const o = obj(input);
  if (o.format !== '2d-animation') throw new Error('This is not a 2D Animation Studio film.');
  if (typeof o.version === 'number' && o.version > 1) throw new Error('This film was made with a newer version of the studio.');
  const base = { width: int(o.width, 1280, 64, 4096), height: int(o.height, 720, 64, 4096), fps: int(o.fps, 24, 1, 60) };
  const scenes = unique(list(o.scenes, 1000).map((s) => scene(s, base)), 'scn');
  return newProject({
    ...base, id: str(o.id, '', 64) || uid('prj'), name: str(o.name, 'Untitled film', 200), captions: bool(o.captions, false), ...(typeof o.language === 'string' && /^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(o.language) && { language: o.language }), ...(words(o.job, ['client', 'code', 'version'] as const, 120) && { job: words(o.job, ['client', 'code', 'version'] as const, 120) }), script: str(o.script, '', 200000), style: str(o.style, '', 8000),
    characters: unique(list(o.characters, 200).map(character), 'chr'), scenes: scenes.length ? scenes.map((s) => ({ ...s, layers: unique(s.layers, 'lay') })) : [newScene(base, { name: 'Scene 1' })],
    audio: unique(list(o.audio, 2000).map(clip), 'aud'), assets: list(o.assets, 5000).map(asset).filter((a) => a !== null), ...(o.theme ? { theme: theme(o.theme) } : {}), ...(list(o.pots).length ? { pots: unique(list(o.pots, 400).map(obj).filter((q) => /^pot_[\w-]{1,40}$/.test(String(q.id))).map((q) => ({ id: String(q.id), name: str(q.name, 'Colour', 60), color: hexed(q.color) })), 'pot') } : {}), ...(list(o.stances).length ? { stances: unique(list(o.stances, 400).map(obj).map((q) => ({ id: str(q.id, '', 64) || uid('stc'), name: str(q.name, 'Pose', 60), parts: list(q.parts, 300).map(obj).filter((k) => k.layer).map((k) => ({ layer: str(k.layer, '', 200), ...(k.root === true && { root: true as const }), x: num(k.x, 0), y: num(k.y, 0), rotation: num(k.rotation, 0), scaleX: num(k.scaleX, 1), scaleY: num(k.scaleY, 1), ...(list(k.bend).length >= 4 && { bend: list(k.bend, 80).map((v) => num(v, 0, -2e4, 4e4)) }), ...(typeof k.drawing === 'string' && { drawing: k.drawing.slice(0, 40) }) })) })), 'stc') } : {}), ...(machines(o.machines) && { machines: machines(o.machines)! }), ...(list(o.hands).length ? { hands: list(o.hands, 200).map(hand).filter((h) => h !== null) } : {}), ...(plan(o.plan) && { plan: plan(o.plan)! }), ...(brand(o.brand) && { brand: brand(o.brand)! }), ...(list(o.tongues).length ? { tongues: list(o.tongues, 60).map(tongue).filter((t, i, a) => t !== null && a.findIndex((x) => x?.code === t.code) === i) as Tongue[] } : {}), ...(list(o.views).length ? { views: unique(list(o.views, 30).map(shapeOf).filter((v) => v !== null), 'vew') } : {}), ...(list(o.notes).length ? { notes: unique(list(o.notes, 5000).map(note).filter((n) => n !== null), 'nte') } : {}), ...(list(o.approvals).length ? { approvals: list(o.approvals, 500).map(approval).filter((a) => a !== null) } : {}), ...(list(o.things).length ? { things: list(o.things, 200).map(thing).filter((t) => t !== null) } : {}), ...(list(o.motions).length ? { motions: list(o.motions, 200).map(copied).filter((m) => m !== null) } : {}), ...(list(o.sets).length ? { sets: list(o.sets, 100).map(castSet).filter((s) => s !== null) } : {}),
  });
}
