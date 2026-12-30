import { clamp, ease, lerp, random } from '../anim.ts';
import { mix } from '../motion/theme.ts';
import { drawing, momentOf, placedAt, rootOf, settled, stageFight, warped, type Beat, type Event, type Fight, type Fighter, type Fix, type Moment } from './act.ts';
import { spotOf, SPAN, type Spot } from './body.ts';
import { faceOf, figures, looseOf, stand, type Figure } from './figure.ts';
import { drawActors, type Actor, type Drawn, type Line } from './mesh.ts';
import { blocks, drawPlace, within, type Stood } from './scenery.ts';
import { dark, draw, put, strokes, type Light, type Mark, type Solid } from './paint.ts';
import { add, cross, dot, eye, hull, into, len, mid, mul, on, out, shown, sub, turned, unit, type Eye, type V2, type V3 } from './vec.ts';
import { dress, heldBy, looseWeapon, strandsOf, weaponOf, type Strand, type Wear } from './wear.ts';
import type { Take } from './mocap.ts';
import { backdrop, hashOf, leavings, solidsOf, type Broken, type Paints, type Place, type Thing } from './world.ts';

/** Where the camera stands to what happens. Each view keeps to its side of the fight, so that left stays left. */
export const VIEWS = ['side', 'wide', 'front', 'over', 'close', 'low', 'high', 'chase', 'top', 'free'] as const;
export type ViewKind = (typeof VIEWS)[number];
export interface Shot {
  id: string; frame: number; view: ViewKind; /** Whom it follows. Without it, everybody who is still on their feet. */ on?: string; /** Those two, and nobody else. */ with?: string; /** What it looks at on that figure. */ spot?: Spot;
  /** The lens in millimetres: 18 is wide and wild, 35 ordinary, 85 flat and close. */ lens: number;
  /** Degrees round what it looks at, beside its usual place; metres higher; and how near, 1 is usual. */ round: number; high: number; near: number; /** Degrees that the horizon leans. */ lean: number;
  /** While it lasts: degrees a second round, how much nearer by its end, and metres it rises. */ orbit: number; push: number; rise: number;
  /** How many frames it takes to come here from the shot before. 0 is a cut. */ glide: number;
  /** For a free view: where it stands and what it looks at. */ at?: V3; look?: V3;
}
export const newShot = (o: Partial<Shot> = {}): Shot => ({ id: '', frame: 0, view: 'side', lens: 35, round: 0, high: 0, near: 1, lean: 0, orbit: 0, push: 0, rise: 0, glide: 0, ...o });
/** Time runs slower, or faster, for a while. What lands, lands at the frame its beat names: only the way there is stretched. */
export interface Slow { id: string; frame: number; long: number; /** 0.25 is four times as slow. */ speed: number }
export interface Space {
  type: 'space'; width: number; height: number; fighters: Fighter[]; things: Thing[]; place: Place; /** A place that a studio built, instead of or around our own things. */ set?: { model: string; at: V3; turn: number; scale: number }; beats: Beat[]; shots: Shot[]; fixes: Fix[]; slows?: Slow[]; /** Movements that somebody really made, for those who fight to do. */ takes?: Take[];
  /** The way to the light in degrees round and up, the colour of shadows and how deep they are. */
  light: { round: number; up: number; shade: string; deep: number };
  ink: string; /** Thickness of the line in dots at 1080 lines. 0 draws none. */ line: number; /** Frames that each drawing stays, away from the blows. */ hold: number;
  /** 0 to 1: how far blows leave a trail, and how much the camera shakes. */ trails: number; shake: number; /** Black and white frames on the heavy blows. */ impact: boolean; /** Lines that rush past in the fastest moments. */ rush: boolean;
  dust: string; spark: string; glow: string;
  /** What this layer shows: all of it, or only one part, so that other layers can go between. */ show: 'all' | 'place' | 'fighters' | string;
}
export const PLACE: Place = { ground: 'stone', groundColor: '#c9b48c', sky: 'mountains', top: '#5fa8d8', bottom: '#f3dcae', far: '#8296a8' };

/** The two clocks of a fight: the frames of the film, and the frames those who fight live by. */
export interface Clock { own(film: number): number; film(own: number): number }
const SAME: Clock = { own: (f) => f, film: (f) => f };
export function clockOf(slows: Slow[] | undefined): Clock {
  if (!slows?.length) return SAME; const end = Math.ceil(Math.max(...slows.map((q) => q.frame + q.long))) + 1, at = new Float64Array(end * 4 + 1);
  // It brakes and picks up again over a few frames, never at once.
  const speed = (f: number) => slows.reduce((v, q) => { const soft = Math.min(4, q.long / 3), k = clamp(Math.min(f - q.frame, q.frame + q.long - f) / soft, 0, 1); return v * lerp(1, q.speed, ease('inOut', k)); }, 1);
  for (let i = 1; i < at.length; i++) at[i] = at[i - 1] + speed((i - 0.5) / 4) / 4; const all = at[at.length - 1];
  return { own: (f) => { if (f <= 0) return f; if (f >= end) return all + f - end; const i = Math.floor(f * 4); return lerp(at[i], at[Math.min(at.length - 1, i + 1)], f * 4 - i); }, film: (g) => { if (g <= 0) return g; if (g >= all) return end + g - all; let a = 0, b = at.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= g) a = m; else b = m; } return (a + (g - at[a]) / (at[b] - at[a] || 1)) / 4; } };
}

export interface Ready { /** What stands in the way in a place that a studio built. */ walls: Thing[]; fight: Fight; clock: Clock; /** Beats and poses by hand on the fight's own clock. */ beats: Beat[]; fixes: Fix[]; /** The blows on the film's clock, for the drawings. */ accents: number[]; broken: Broken; hung: Map<string, Map<number, Map<string, V3[]>>>; last: number; /** How far each shot steps round so that nothing stands in the way. */ aside: Map<string, number>; /** What is carried out of the way, for each shot. */ away: Map<number, Set<string>>; /** Which characters were open when this was worked out. */ stamp: number }
const ready = new WeakMap<object, Ready>();
const FPS = 24;

/** Who is thrown against what, and what breaks of it. The one who flies stops there. */
function crashes(s: Space, fight: Fight, clock: Clock): Broken {
  const broken: Broken = new Map(); for (const t of s.things) if (t.breaks) broken.set(t.id, { ...t.breaks, frame: clock.own(t.breaks.frame) });
  for (const [who, track] of fight.tracks) for (let i = 1; i < track.keys.length; i++) {
    const a = track.keys[i - 1], b = track.keys[i]; if (b.face !== 'hurt' || !b.air) continue; const n = Math.max(2, Math.ceil(b.f - a.f));
    for (let k = 0; k <= n; k++) { const f = lerp(a.f, b.f, k / n), body = momentOf(track, [], f).body, p = body.hips, all = [p, body.head, body.neck, ...body.arms.flatMap((q) => [q.elbow, q.wrist]), ...body.legs.flatMap((q) => [q.knee, q.ankle])]; for (const t of s.things) { if (t.firm || broken.has(t.id) || ['steps', 'lamp', 'house', 'tower', 'tree', 'bamboo'].includes(t.kind)) continue; const r = (t.turn * Math.PI) / 180; if (all.some((q, i) => { const d = sub(q, t.at), x = d[0] * Math.cos(r) - d[2] * Math.sin(r), z = d[0] * Math.sin(r) + d[2] * Math.cos(r), room = i ? 0.08 : 0.25; return Math.abs(x) < t.size[0] / 2 + room && Math.abs(z) < t.size[2] / 2 + room && q[1] < t.size[1] + (i ? 0 : 0.2); })) { const way = unit([b.root[0] - a.root[0], 0, b.root[1] - a.root[1]], [1, 0, 0]); broken.set(t.id, { frame: f, way, power: 1 }); fight.events.push({ f, kind: 'crash', at: [p[0], t.size[1] * 0.35, p[2]], way, power: 1.3, who, thing: t.id }); } } }
  }
  fight.events.sort((x, y) => x.f - y.f); return broken;
}
/** Everything that hangs, worked out from frame to frame: it lags behind, swings on and never falls through the body. */
/** A fighter who looks like a character from elsewhere has the length of its limbs too. */
const figureOf = (f: { model?: string }): Figure | undefined => (f.model ? figures.all.get(f.model) : undefined);
function sized(f: Fighter): Fighter { const g = figureOf(f); if (!g) return f; const s = g.spans; return { ...f, build: { ...f.build, spans: s, heads: 1 / s.tall, legs: (s.ankle + s.thigh + s.shin - SPAN.ankle) / 0.512 } }; }
function hang(track: NonNullable<ReturnType<Fight['tracks']['get']>>, fixes: Fix[], fight: Fight, last: number): Map<number, Map<string, V3[]>> {
  const all = new Map<number, Map<string, V3[]>>(), was = new Map<string, V3[]>(), now = new Map<string, V3[]>(), w = track.fighter.wear, H = track.fighter.build.height, sub4 = 3, dt = 1 / FPS / sub4; let before: Strand[] | null = null; const figure = figureOf(track.fighter);
  const lie = (q: Strand) => Array.from({ length: q.links + 1 }, (_, k): V3 => on(q.root, unit(add(mul(q.way, 0.4 + q.stiff), [0, -0.6 * (1 - q.stiff), 0])), q.long * k));
  for (let f = -20; f <= last; f++) {
    const m = momentOf(track, fixes, warped(fight.stops, Math.max(0, f))), strands = figure ? looseOf(figure, m.body) : strandsOf(m.body, w), b = m.body, wind = Math.sin(f * 0.11) * 0.5 + Math.sin(f * 0.047 + 2) * 0.5, knees: [V3, V3, number][] = [[b.legs[0].hip, b.legs[0].knee, 0.06 * H], [b.legs[1].hip, b.legs[1].knee, 0.06 * H], [b.hips, b.neck, (figure?.spans.girth ?? 0.062) * H]];
    for (let n = 0; n < sub4; n++) for (const [i, q] of strands.entries()) {
      let p = now.get(q.id); if (!p) { p = lie(q); now.set(q.id, p); was.set(q.id, p.map((x) => [...x] as V3)); } const o = was.get(q.id)!, u = (n + 1) / sub4, from = before?.[i]?.root ?? q.root, root = mid(from, q.root, u); if (len(sub(root, p[0])) > 2) { const l = lie(q); p.splice(0, p.length, ...l); was.set(q.id, l.map((x) => [...x] as V3)); continue; }
      for (let k = 1; k < p.length; k++) { const v = mul(sub(p[k], o[k]), q.stiff > 0.3 ? 0.82 : 0.935); o[k] = p[k]; p[k] = add(add(p[k], v), mul([wind * 0.9, -9.8 * q.heavy * 0.62, 0.35 * wind] as V3, dt * dt * 4)); }
      p[0] = root; const stiff = q.stiff; for (let it = 0; it < 3; it++) for (let k = 1; k < p.length; k++) { const a = p[k - 1], d = unit(sub(p[k], a), q.way), want = on(a, q.way, q.long); p[k] = on(a, d, q.long); if (stiff > 0) p[k] = mid(p[k], want, stiff * (k === 1 ? 0.5 : 0.25)); for (const [x, y, r] of k > 0 && !q.id.startsWith('lock') ? knees : []) { const xy = sub(y, x), L = dot(xy, xy) || 1, t = clamp(dot(sub(p[k], x), xy) / L, 0, 1), c = on(x, xy, t), g = sub(p[k], c), l = len(g); if (l < r && l > 1e-5) p[k] = on(c, mul(g, 1 / l), r); } if (q.keep) { const side = dot(sub(p[k], q.keep.at), q.keep.way); if (side < 0) { p[k] = on(p[k], q.keep.way, -side); o[k] = mid(o[k], p[k], 0.5); } } if (p[k][1] < 0.01) p[k] = [p[k][0], 0.01, p[k][2]]; }
    }
    before = strands; if (f >= 0) all.set(f, new Map([...now].map(([k, v]) => [k, v.map((x) => [...x] as V3)])));
  }
  return all;
}
/** The fight, worked out once and kept while nothing about it changes. */
export function readied(s: Space): Ready {
  const known = ready.get(s); if (known && known.stamp === figures.stamp) return known; const clock = clockOf(s.slows), at = clock.own, span = (f: number, long: number) => at(f + long) - at(f), beats = clock === SAME ? s.beats : s.beats.map((b) => ({ ...b, frame: at(b.frame), ...(b.long !== undefined && { long: span(b.frame, b.long) }) })), fixes = clock === SAME ? s.fixes : s.fixes.map((x) => ({ ...x, frame: at(x.frame), over: Math.max(0.5, span(x.frame - x.over, x.over)), hold: span(x.frame, x.hold) }));
  const walls = inTheWay(s), lastBeat = Math.max(0, ...beats.map((b) => b.frame + (b.long ?? 0))), fight = stageFight(s.fighters.map(sized), beats, lastBeat + 30, walls.length ? [...s.things, ...walls] : s.things, s.takes), broken = crashes(s, fight, clock); if (clock !== SAME) fight.stops = fight.stops.map((q) => { const f = clock.film(q.f); return { f: q.f, n: Math.max(0.5, q.n * Math.min(1, span(f, 1))) }; }); settled(fight);
  const r: Ready = { fight, clock, walls, beats, fixes, accents: clock === SAME ? fight.accents : fight.accents.map(clock.film), broken, hung: new Map(), last: Math.ceil(clock.film(fight.last)) + 24, aside: new Map(), away: new Map(), stamp: figures.stamp };
  if (Object.isFrozen(s)) ready.set(s, r); return r;
}
/** The clothes and hair of one fighter, worked out when they are first seen. */
function clothOf(r: Ready, id: string) { let h = r.hung.get(id); if (!h) r.hung.set(id, (h = hang(r.fight.tracks.get(id)!, r.fixes, r.fight, Math.ceil(r.clock.own(r.last))))); return h; }
/** How it hangs at a moment, which may lie between two frames when time runs slowly. */
function hungAt(r: Ready, id: string, f: number): Map<string, V3[]> { const all = clothOf(r, id), end = Math.ceil(r.clock.own(r.last)), i = Math.min(end, Math.floor(f + 1e-6)), a = all.get(i) ?? new Map<string, V3[]>(), k = f - i, b = k > 0.02 ? all.get(Math.min(end, i + 1)) : undefined; return b ? new Map([...a].map(([q, p]) => [q, p.map((x, j) => mid(x, b.get(q)?.[j] ?? x, k))])) : a; }
/** Which drawing is up at a frame, and the moment of the fight it shows. */
export function timeOf(s: Space, frame: number, r = readied(s)): { shown: number; at: number } { const shown2 = drawing(r.accents, s.hold, frame); return { shown: shown2, at: warped(r.fight.stops, r.clock.own(shown2)) }; }
/** Where a face is seen from, in degrees from the nose to the own left. */
const faceFrom = (b: Moment['body'], e: Eye): number => { const d = sub(e.at, b.head); return (Math.atan2(dot(d, b.headTurn[0]), dot(d, b.headTurn[2])) * 180) / Math.PI; };
export function momentsAt(s: Space, frame: number): Map<string, Moment> { const r = readied(s), { at } = timeOf(s, frame, r); return new Map([...r.fight.tracks].map(([id, t]) => [id, momentOf(t, r.fixes, at)])); }

/** Where those the camera follows are, evened out over a third of a second so that it glides. */
function subject(s: Space, r: Ready, shot: Shot, frame: number): { c: V3; wide: number; tall: number; line: V3; face: V3; ends: { p: V3; k: number; n: number }[] } {
  const all = [...r.fight.tracks.values()], own0 = r.clock.own(shot.frame), up = all.filter((t) => { const k = placedAt(t, own0); return !(k.key.flat && !k.next && own0 - k.key.f > 8); }), who = shot.on ? all.filter((t) => t.fighter.id === shot.on || t.fighter.id === shot.with) : up.length ? up : all, two2 = !!shot.on && !shot.with, ends: { p: V3; k: number; n: number }[] = [], n = 5, far = shot.view === 'close' ? 3 : 7; let c: V3 = [0, 0, 0], wide = 0, tall = 0, sum = 0; const face: V3 = [0, 0, 0]; if (!who.length) return { c: [0, 1, 0], wide: 2, tall: 1.8, line: [1, 0, 0], face: [0, 0, 1], ends };
  for (let i = -n; i <= n; i++) { const f = warped(r.fight.stops, Math.max(0, r.clock.own(frame) + (i / n) * far)), k = 1 - Math.abs(i) / (n + 1), ps = who.map((t) => momentOf(t, r.fixes, f).body), at = ps.map((b) => (two2 ? spotOf(b, shot.spot ?? (shot.view === 'close' ? 'head' : 'chest')) : spotOf(b, 'middle'))), m = at.reduce((x, y) => add(x, mul(y, 1 / at.length)), [0, 0, 0] as V3); let d = 0, h = 0; for (const p of at) { d = Math.max(d, Math.hypot(p[0] - m[0], p[2] - m[2]) * 2); h = Math.max(h, Math.abs(p[1] - m[1]) * 2); } c = add(c, mul(m, k)); wide += d * k; tall += h * k; sum += k; if (!two2) for (const b of ps) ends.push({ p: on(b.head, b.headTurn[1], b.headTall * 0.62), k, n: i }, { p: b.legs[0].ankle, k, n: i }, { p: b.legs[1].ankle, k, n: i }, { p: b.arms[0].wrist, k, n: i }, { p: b.arms[1].wrist, k, n: i }); for (const b of ps) { const z = b.headTurn[2]; face[0] += z[0] * k; face[2] += z[2] * k; } }
  // The line between the two at the start of the shot: the camera stays on one side of it.
  const at0 = (shot.on && shot.with ? [all.find((t) => t.fighter.id === shot.on)!, ...who.filter((t) => t.fighter.id !== shot.on)] : who.length > 1 ? who : all).map((t) => momentOf(t, [], warped(r.fight.stops, r.clock.own(shot.frame))).body.hips), first = s.fighters.map((f): V3 => [f.at[0], 0, f.at[1]]), base = first.length > 1 ? sub(first[1], first[0]) : [1, 0, 0] as V3, two = at0.length > 1 ? sub(at0[1], at0[0]) : base; let line = unit([two[0], 0, two[2]], unit([base[0], 0, base[2]], [1, 0, 0]));
  return { c: mul(c, 1 / sum), wide: wide / sum, tall: tall / sum, line, face: unit([face[0], 0, face[2]], [0, 0, 1]), ends };
}
/** Whether somebody else or a wall stands between the camera and what it looks at. */
function hidden(s: Space, r: Ready, shot: Shot, frame: number, at: V3, look: V3): boolean {
  const way = sub(look, at), L = len(way), u = unit(way), f = warped(r.fight.stops, r.clock.own(frame));
  if (shot.on) for (const t of r.fight.tracks.values()) if (t.fighter.id !== shot.on && t.fighter.id !== shot.with) { const b = momentOf(t, [], f).body, wide = (L * 24) / shot.lens; for (const p of [b.head, b.neck, b.hips, b.arms[0].elbow, b.arms[1].elbow, b.legs[0].knee, b.legs[1].knee]) { const d = sub(p, at), z = dot(d, u); if (z > -0.2 && z < L - 0.25 && len(sub(d, mul(u, z))) < 0.16 + wide * 0.1 * (z / L)) return true; } }
  // Of those it is about, nobody's face is behind somebody else's back.
  const main = [...r.fight.tracks.values()].filter((t) => (shot.on && shot.with ? t.fighter.id === shot.on || t.fighter.id === shot.with : !shot.on)).map((t) => { const m = momentOf(t, [], f), b = m.body, w = t.fighter.wear; return { m, b, z: dot(sub(b.neck, at), u), r: b.size * (0.095 * Math.max(1, t.fighter.build.bulk) + (w.cape ? 0.05 : 0)) }; }).filter((q) => !q.m.flat && q.z > 0.1);
  for (const p of main) for (const q of main) if (p !== q && p.z < q.z - 0.25 && [q.b.head, q.b.neck].every((x) => { const d = unit(sub(x, at)), away2 = (a: V3, b: V3, wide: number) => { for (let i = 0; i <= 5; i++) { const c = sub(mid(a, b, i / 5), at), z = dot(c, d); if (len(sub(c, mul(d, z))) < wide) return true; } return false; }; return away2(p.b.neck, p.b.hips, p.r) || away2(p.b.head, p.b.neck, p.r * 0.7) || p.b.arms.some((a) => away2(a.shoulder, a.elbow, p.r * 0.5)); })) return true;
  // In a place that a studio built nobody of them stands behind a pillar either.
  if (r.walls.length && main.some((p) => blocks({ figure: figures.all.get(s.set!.model)!, ...s.set! }, at, p.b.neck, 0.35))) return true;
  return between(s, r, f, at, look, 0.92).length > 0;
}
/** What stands in the way in a place that a studio built, as blocks that never break. */
const inTheWay = (s: Space): Thing[] => { const g = s.set && figures.all.get(s.set.model); if (!s.set || !g?.room) return []; const { at, turn, scale } = s.set, T = turned(turn); return g.room.walls.map((q, i): Thing => { const p = add(at, out(T, mul(q.at, scale))); return { id: `set${i}`, name: 'Set', kind: 'box', at: p, size: mul(q.size, scale), turn, color: '#888888', firm: true }; }); };
/** The place as it stands for a frame. Where it would hide the fight for most of a shot, what lies before the fight is left away. */
function stoodAt(s: Space, r: Ready, frame: number): Stood | null { const g = s.set && figures.all.get(s.set.model); if (!s.set || !g?.room) return null; const v = filmed(s, r, frame), open = away(s, r, frame).has('set'); return { figure: g, at: s.set.at, turn: s.set.turn, scale: s.set.scale, near: open ? Math.max(0, len(sub(v.look, v.at)) - 1.6) : 0 }; }
/** The things a straight line from the camera goes through. What is broken by then no longer counts. */
function between(s: Space, r: Ready, own: number, at: V3, look: V3, share: number): string[] {
  const way = sub(look, at), n = Math.max(1, Math.round(26 * share)); const hid = s.things.filter((t) => {
    if (['bamboo', 'lamp', 'fence'].includes(t.kind) || own >= (t.breaks?.frame ?? r.broken.get(t.id)?.frame ?? Infinity)) return false; const a = (t.turn * Math.PI) / 180, c = Math.cos(a), g = Math.sin(a), k = t.kind === 'tree' ? 0.12 : 1, hx = (t.size[0] / 2 + 0.15) * k, hz = (t.size[2] / 2 + 0.15) * k;
    for (let i = 0; i < n; i++) { const p = on(at, way, (i / n) * share), x = p[0] - t.at[0], z = p[2] - t.at[2]; if (p[1] < t.at[1] + t.size[1] && Math.abs(x * c - z * g) < hx && Math.abs(x * g + z * c) < hz) return true; } return false; }).map((t) => t.id); if (r.walls.length && blocks({ figure: figures.all.get(s.set!.model)!, ...s.set! }, at, on(at, way, share), 0.4)) hid.push('set'); return hid;
}
/** What a studio would carry out of the way for a shot: a wall the camera stands in, or one that hides the fight from every side. It keeps its shadow. */
function away(s: Space, r: Ready, frame: number): Set<string> {
  const shots = s.shots; let i = 0; while (i + 1 < shots.length && shots[i + 1].frame <= frame) i++; const known = r.away.get(i); if (known) return known; const q = shots[i], out = new Set<string>(), from = q?.frame ?? 0, end = shots[i + 1]?.frame ?? r.last, n = Math.min(40, Math.max(4, Math.ceil((end - from) / 6))), count = new Map<string, number>();
  if (s.things.length || r.walls.length) for (let k = 0; k <= n; k++) { const f = from + ((end - 0.5 - from) * k) / n, v = filmed(s, r, f), own = warped(r.fight.stops, r.clock.own(f)), near = Math.min(0.5, 0.7 / Math.max(0.1, len(sub(v.look, v.at)))); for (const id of between(s, r, own, v.at, v.look, near)) out.add(id); if (q && q.view !== 'free') for (const id of between(s, r, own, v.at, v.look, 0.92)) count.set(id, (count.get(id) ?? 0) + 1); }
  for (const [id, c] of count) if (c > n * 0.3) out.add(id); r.away.set(i, out); return out;
}
function framed(s: Space, r: Ready, shot: Shot, until: number, frame: number): { at: V3; look: V3; lens: number; roll: number } {
  // Over a shoulder it looks at the other one, and does not swing round when somebody spins.
  if (shot.view === 'over' && shot.on && !shot.with && s.fighters.length === 2) shot = { ...shot, with: s.fighters.find((f) => f.id !== shot.on)!.id };
  if (shot.view === 'free' || shot.view === 'top') return viewed(s, r, shot, until, frame, 0); const key = JSON.stringify(shot); let step = r.aside.get(key);
  if (step === undefined) { step = 0; const tests = [0.04, 0.3, 0.6, 0.95].map((k) => shot.frame + (Math.min(until, shot.frame + 60) - shot.frame) * k); let best = 99; for (const d of [0, 18, -18, 36, -36, 58, -58, 85, -85, 115, -115]) { const n = tests.filter((f) => { const v = viewed(s, r, shot, until, f, d); return hidden(s, r, shot, f, v.at, v.look); }).length; if (n < best) { best = n; step = d; } if (!n) break; } r.aside.set(key, step); }
  return viewed(s, r, shot, until, frame, step);
}
function viewed(s: Space, r: Ready, shot: Shot, until: number, frame: number, aside: number): { at: V3; look: V3; lens: number; roll: number } {
  const sec = (frame - shot.frame) / FPS, k = clamp((frame - shot.frame) / Math.max(1, until - shot.frame), 0, 1), lean = shot.lean; if (shot.view === 'free') { const a = shot.at ?? [0, 1.4, 6], l = shot.look ?? [0, 1, 0], near = 1 - shot.push * k * 0.8, d = sub(a, l), c = Math.cos((shot.orbit * sec * Math.PI) / 180), q = Math.sin((shot.orbit * sec * Math.PI) / 180); return { at: add(l, [(d[0] * c + d[2] * q) * near, d[1] * near + shot.rise * k, (-d[0] * q + d[2] * c) * near]), look: l, lens: shot.lens, roll: lean }; }
  const S = subject(s, r, shot, frame), aspect = s.width / s.height, home = s.fighters.length > 1 ? unit([s.fighters[1].at[0] - s.fighters[0].at[0], 0, s.fighters[1].at[1] - s.fighters[0].at[1]], [1, 0, 0]) : [1, 0, 0] as V3, side: V3 = [-S.line[2], 0, S.line[0]], back = side[0] * -home[2] + side[2] * home[0] < 0 ? mul(side, -1) : side;
  // Of the two sides of the line, the camera keeps to the one it began on.
  const V: Record<Exclude<ViewKind, 'free'>, { way: V3; up: number; size: number; look: number }> = {
    side: { way: back, up: 0.1, size: 2.3, look: 0 }, wide: { way: unit(add(back, mul(S.line, -0.35))), up: 0.9, size: 4.6, look: 0.1 }, front: { way: S.face, up: 0.05, size: 1.9, look: 0 }, over: { way: unit(add(mul(shot.on && shot.with ? S.line : S.face, -1), mul(back, 0.55))), up: 0.45, size: 1.7, look: 0.1 }, close: { way: unit(add(S.face, mul(back, 0.45))), up: 0, size: 0.62, look: 0 },
    low: { way: unit(add(back, mul(S.line, 0.4))), up: -0.72, size: 2.1, look: 0.15 }, high: { way: unit(add(back, mul(S.line, 0.3))), up: 2.8, size: 3.2, look: -0.1 }, chase: { way: mul(S.face, -1), up: 0.55, size: 2.5, look: 0.1 }, top: { way: mul(back, 0.2), up: 5, size: 3.8, look: 0 } }, q = V[shot.view as Exclude<ViewKind, 'free'>];
  const H = q.size + (shot.view === 'close' ? 0 : S.tall), W = S.wide + (shot.view === 'close' ? 0.5 : q.size * 0.55), past = shot.view === 'over' && !!shot.with, need = Math.max(past ? H * 0.74 : H, ((past ? W * 0.5 : W) / aspect) * 1.02) / shot.near / (1 + shot.push * k), dist = (need * shot.lens) / 24, ang = ((shot.round + aside + shot.orbit * sec) * Math.PI) / 180, c = Math.cos(ang), g = Math.sin(ang), w = q.way, way: V3 = [w[0] * c + w[2] * g, 0, -w[0] * g + w[2] * c], look = add(S.c, [0, q.look, 0]);
  const at = add(look, mul(shot.view === 'top' ? unit([way[0], 1, way[2]]) : way, dist)); at[1] = Math.max(0.12, look[1] + q.up * (shot.view === 'top' ? 0 : Math.max(0.5, Math.min(2, dist / 4))) + shot.high + shot.rise * k + (shot.view === 'top' ? dist - 0.5 : 0)); // Nobody who matters is cut off: where they do not fit, it stands further back. Evened out like all the rest.
  if (S.ends.length && shot.view !== 'top') { const e = eye(at, look, shot.lens, lean, s.height), by = new Map<number, { m: number; k: number }>(); for (const q of S.ends) { const p = shown(e, q.p), m = p[2] < 0.3 ? 2.2 : Math.max(Math.abs(p[0]) / (s.width * 0.44), Math.abs(p[1]) / (s.height * 0.45)), was = by.get(q.n); if (!was || was.m < m) by.set(q.n, { m, k: q.k }); } let sum = 0, all = 0; for (const { m, k } of by.values()) { sum += Math.min(3, Math.max(1, m)) * k; all += k; } const back = (sum / all) ** 1.1 * (past ? 0.82 : 1); // Who stands before the camera may be cut off at the waist.
    if (back > 1.001) { const y = at[1]; for (const i of [0, 1, 2] as const) at[i] = look[i] + (at[i] - look[i]) * back; if (at[1] < 0.12) at[1] = Math.min(0.12, y); } }
  return { at, look, lens: shot.lens, roll: lean };
}
/** Where the camera is before anything shakes it: in the shot that is on, or on its way from the one before. */
function filmed(s: Space, r: Ready, frame: number): { at: V3; look: V3; lens: number; roll: number; cut: number } {
  const shots = s.shots.length ? s.shots : [newShot({ id: 'auto' })]; let i = 0; while (i + 1 < shots.length && shots[i + 1].frame <= frame) i++; const q = shots[i], end = shots[i + 1]?.frame ?? r.last; let v = framed(s, r, q, end, Math.max(frame, q.frame));
  if (q.glide > 0 && i > 0 && frame < q.frame + q.glide) { const o = framed(s, r, shots[i - 1], q.frame, frame), k = ease('inOut', clamp((frame - q.frame) / q.glide, 0, 1)), look = mid(o.look, v.look, k), a = sub(o.at, o.look), b = sub(v.at, v.look), d = mul(unit(add(mul(unit(a), 1 - k), mul(unit(b), k)), unit(b)), lerp(len(a), len(b), k)); v = { at: add(look, d), look, lens: lerp(o.lens, v.lens, k), roll: lerp(o.roll, v.roll, k) }; if (v.at[1] < 0.12) v.at[1] = 0.12; } return { ...v, cut: q.frame };
}
/** The camera at a frame, shaken by what lands. */
export function cameraAt(s: Space, frame: number, r = readied(s)): Eye & { cut: number } {
  const v = filmed(s, r, frame); let power = 0; for (const e of r.fight.events) { const age = frame - r.clock.film(e.f); if (age < 0 || age > 14) continue; const w = e.kind === 'hit' ? Math.max(0, e.power - 0.4) : e.kind === 'slam' || e.kind === 'splat' || e.kind === 'crash' ? e.power * 1.3 : e.kind === 'block' ? e.power * 0.4 : 0; power += w * Math.exp(-age / 3.2); } const aura = r.fight.events.some((e) => e.kind === 'aura' && r.clock.own(frame) >= e.f && r.clock.own(frame) < (e.until ?? e.f)); if (aura) power += 0.35;
  const d = len(sub(v.at, v.look)), a = Math.min(2.4, power) * s.shake * d * 0.028 * (35 / v.lens), rnd = random(Math.round(frame) * 7919 + 11), j: V3 = [(rnd() - 0.5) * a, (rnd() - 0.5) * a, (rnd() - 0.5) * a]; return { ...eye(add(v.at, mul(j, 0.3)), add(v.look, j), v.lens, v.roll + (rnd() - 0.5) * Math.min(2, power) * s.shake * 1.6, s.height), cut: v.cut };
}

const lightOf = (s: Space): Light => { const a = (s.light.round * Math.PI) / 180, b = (s.light.up * Math.PI) / 180; return { to: [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], shade: s.light.shade, deep: s.light.deep, edge: 0.1 }; };
/** The way a fist, a foot or a blade has just come, as one curved shape that thins out behind. */
function trails(s: Space, r: Ready, e: Eye, shown2: number): Mark[] {
  const marks: Mark[] = []; if (s.trails <= 0) return marks; const paint = (rows: [V3, V3][], color: string, glow: boolean, who: string) => { const p = rows.map(([a, b]) => [shown(e, a), shown(e, b)] as const); let long = 0; for (let i = 1; i < p.length; i++) long += Math.hypot(p[i][0][0] - p[i - 1][0][0], p[i][0][1] - p[i - 1][0][1]); if (long < s.height * 0.09 || p.some(([a, b]) => a[2] < 0.2 || b[2] < 0.2)) return; const n = p.length - 1; for (const [from, alpha] of [[0, 0.32], [Math.floor(n * 0.4), 0.45], [Math.floor(n * 0.7), 0.6]] as const) { const polys: V2[][] = []; for (let i = from; i < n; i++) { const k0 = (i - from) / (n - from), k1 = (i + 1 - from) / (n - from), q = (j: number, k: number): [V2, V2] => { const [a, b] = p[j]; return [[a[0], a[1]], [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]]; }, [a, b] = q(i, k0), [c, d] = q(i + 1, k1), h = hull([a, b, c, d]); if (h.length > 2) polys.push(h); } if (polys.length) marks.push({ polys, color, alpha: alpha * s.trails * (glow ? 1 : 0.75), who }); } };
  for (const v of r.fight.events) { if (v.kind !== 'whoosh') continue; const C = v.f + 2, t = r.fight.tracks.get(v.who); if (!t) continue; const at = warped(r.fight.stops, shown2); if (shown2 < C - 2 || at > C + 5 || shown2 > C + 12) continue; const blade = v.sound === 'blade', long = blade ? 6 : 3.6, n = blade ? 22 : 12, to = at, from = Math.max(C - 6, to - long); if (to - from < 0.6) continue;
    const body = (f: number) => momentOf(t, r.fixes, f).body, now = body(C), foot = v.sound === 'kick', limb = (f: number): [V3, V3] => { const b = body(f); if (blade) { const w = weaponOf(b, t.fighter.wear)[0]; return w ? [w.tip, mid(w.grip, w.tip, 0.42)] : [b.arms[1].wrist, b.arms[1].elbow]; } if (foot) { const l = now.legs[0].ankle[1] > now.legs[1].ankle[1] ? b.legs[0] : b.legs[1], end = on(l.ankle, unit(sub(l.ankle, l.knee)), 0.07 * b.size); return [on(end, l.foot[1], 0.03), on(l.ankle, unit(sub(l.knee, l.ankle)), 0.09 * b.size)]; } const near = v.at, i = len(sub(now.arms[0].wrist, near)) < len(sub(now.arms[1].wrist, near)) ? 0 : 1, a = b.arms[i], d = unit(sub(a.wrist, a.elbow)), side = unit(cross(d, sub(e.at, a.wrist))); return [on(on(a.wrist, d, 0.03 * b.size), side, 0.032 * b.size), on(on(a.wrist, d, 0.03 * b.size), side, -0.032 * b.size)]; };
    const rows: [V3, V3][] = Array.from({ length: n + 1 }, (_, i) => limb(lerp(from, to, i / n))); paint(rows, blade ? mix(t.fighter.wear.metal, '#ffffff', 0.75) : mix(foot ? t.fighter.wear.bottom : t.fighter.wear.skin, '#ffffff', 0.55), blade, v.who); }
  return marks;
}
/** What somebody wears at a moment: a weapon that was knocked away is not in their hand. */
const wornBy = (r: Ready, f: Fighter, at: number): Wear => (r.fight.bare.get(f.id)?.some((q) => at >= q.from && at < q.to) ? { ...f.wear, weapon: 'none' } : f.wear);
/** Weapons on their way through the air, and where they stick in the ground. */
function lostWeapons(r: Ready, at: number, only: string | null): Solid[] {
  return r.fight.events.flatMap((v) => { if (v.kind !== 'lost' || at < v.f || (only && only !== v.who)) return []; const t = r.fight.tracks.get(v.who), own = r.fight.bare.get(v.who)?.find((q) => q.from === v.f); if (!t || (own && at >= own.to)) return []; const size = t.fighter.build.height, long = { none: 0, sword: 0.5, greatsword: 0.72, staff: 0.55, spear: 0.72, daggers: 0.2 }[t.fighter.wear.weapon] * size, k = clamp((at - v.f) / Math.max(1, (v.until ?? v.f + 20) - v.f), 0, 1), side = unit([v.way[0], 0, v.way[2]], [1, 0, 0]), end = unit([side[0] * 0.3, -1, side[2] * 0.3]), a = (1 - k) * Math.PI * 5, up: V3 = [0, 1, 0], c = Math.cos(a), g = Math.sin(a), x = dot(end, side), y = dot(end, up), way = add(mul(side, x * c + y * g), mul(up, -x * g + y * c)), rest = Math.max(0.05, long * -end[1] - 0.12 * size); return looseWeapon([v.at[0] + v.way[0] * k, lerp(v.at[1], rest, k) + 4 * 0.85 * k * (1 - k), v.at[2] + v.way[2] * k], way, t.fighter.wear, size, v.who); });
}
/** Blow after blow: the arms of the last few are still in the picture, so that there seem to be many. */
function manyArms(r: Ready, at: number): Solid[] {
  return r.fight.events.flatMap((v) => { if (v.kind !== 'ghost' || v.sound !== 'light' || at < v.f + 2 || at > (v.until ?? v.f)) return []; const t = r.fight.tracks.get(v.who); if (!t) return []; const step = Math.floor((at - v.f - 2) / 2.5); return [1, 2, 3, 4].flatMap((k) => { const f = v.f + 2 + (step - k) * 2.5; if (f < v.f + 1.9) return []; const m = momentOf(t, r.fixes, f); return dress(m.body, { ...wornBy(r, t.fighter, f), weapon: 'none' }, v.who, new Map(), { face: m.face, grips: m.grips }).filter((q) => /(hand|fore|upper|thumb)_[lr01]?/.test(q.id ?? '') && (q.id ?? '').endsWith((step - k) % 2 === 0 ? 'r' : 'l')).map((q) => ({ ...q, id: `${q.id}_${k}` })); }); });
}
/** What the eye keeps of somebody too fast to see: where they were a moment ago, as flat colour. */
function ghosts(r: Ready, e: Eye, l: Light, at: number, box: [number, number], pen: { color: string; size: number }): Mark[] {
  const marks: Mark[] = []; for (const v of r.fight.events) {
    if (v.kind !== 'ghost' || v.sound === 'light' || at < v.f + 1 || at > (v.until ?? v.f) + (v.power >= 2 ? 3 : 0)) continue; const t = r.fight.tracks.get(v.who); if (!t) continue; const fast = v.power >= 2, steps = fast ? [1.2, 2.4, 3.6] : [2.5, 5];
    steps.forEach((back, i) => { const f = at - back; if (f < v.f) return; const m = momentOf(t, r.fixes, f), solids = dress(m.body, wornBy(r, t.fighter, f), v.who, new Map(), { face: m.face, grips: m.grips }), by = new Map<string, V2[][]>(); for (const q of draw(solids, e, l, { ...pen, size: 0 }, box, [])) if ('polys' in q && q.alpha === undefined) { const c = fast ? mix(t.fighter.wear.top[0] === '#' ? t.fighter.wear.top : '#8899cc', '#ffffff', 0.4) : q.color; by.set(c, [...(by.get(c) ?? []), ...q.polys]); } for (const [color, polys] of by) marks.push({ polys, color, alpha: (fast ? 0.34 : 0.42) * (1 - i * 0.3), who: v.who }); });
    if (fast && at <= (v.until ?? v.f)) { const now = momentOf(t, r.fixes, at).body, rnd = random(Math.round(v.f) + 7), H = now.size; for (let i = 0; i < 9; i++) { const y = (0.08 + rnd() * 0.9) * H, a = shown(e, [v.at[0], y, v.at[2]]), b = shown(e, [now.hips[0], y, now.hips[2]]), w = (0.004 + rnd() * 0.012) * H * e.far / Math.max(0.5, b[2]), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 30 || a[2] < 0.2 || b[2] < 0.2) continue; const k = rnd() * 0.35; marks.push({ polys: [[[a[0] + dx * k, a[1] + dy * k], [b[0] - (dy / L) * w, b[1] + (dx / L) * w], [b[0] + (dy / L) * w, b[1] - (dx / L) * w]]], color: '#ffffff', alpha: 0.6, who: v.who }); } }
  } return marks;
}
/** Shadows on the ground, thrown by the light. */
function shades(solids: Solid[], who: Set<string>, l: Light, e: Eye, color: string): Mark[] {
  const polys: V2[][] = [], k = Math.max(0.25, l.to[1]), flat = (p: V3): V3 => { const h = Math.max(0, p[1]); return [p[0] - (l.to[0] / k) * h, 0.003, p[2] - (l.to[2] / k) * h]; };
  for (const s of solids) { if (!who.has(s.who) || s.glow !== undefined) continue; const sets = s.rings ? s.rings.slice(1).map((r, i) => [s.rings![i], r].flatMap((q) => [add(q.c, q.u), sub(q.c, q.u), add(q.c, q.v), sub(q.c, q.v), on(on(q.c, q.u, 0.7), q.v, 0.7), on(on(q.c, q.u, -0.7), q.v, 0.7), on(on(q.c, q.u, 0.7), q.v, -0.7), on(on(q.c, q.u, -0.7), q.v, -0.7)])) : s.box ? [[-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => add(s.box!.c, add(add(mul(s.box!.t[0], x * s.box!.h[0]), mul(s.box!.t[1], y * s.box!.h[1])), mul(s.box!.t[2], z * s.box!.h[2]))))))] : s.balls ? s.balls.filter((_, i) => i % 2 === 0).map((b) => Array.from({ length: 10 }, (_, i): V3 => [b.c[0] + Math.cos(i * 0.628) * b.r, b.c[1], b.c[2] + Math.sin(i * 0.628) * b.r])) : (s.faces ?? []); for (const p of sets) { const q = p.map(flat).filter((x) => dot(sub(x, e.at), e.turn[2]) > 0.2); if (q.length > 2 && q.length === p.length) { const h = hull(q.map((x): V2 => { const z = shown(e, x); return [z[0], z[1]]; })); if (h.length > 2) polys.push(h); } } }
  return polys.length ? [{ polys, color, alpha: 0.34 }] : [];
}
/** Lines that rush past: towards what matters in a hit, or along the way of a run. */
function rushing(s: Space, r: Ready, e: Eye, frame: number, film: number, W: number, H: number): Mark[] {
  if (!s.rush) return []; const marks: Mark[] = []; let k = 0, at: V3 | null = null; for (const v of r.fight.events) { if (v.kind !== 'hit' && v.kind !== 'slam') continue; const age = frame - v.f; if (v.power >= 1.45 && age >= -1 && age < 9) { const q = (1 - Math.max(0, age - 4) / 5) * Math.min(1, v.power / 2); if (q > k) { k = q; at = v.at; } } } if (!at || k <= 0) return marks;
  const c = shown(e, at), rnd = random(Math.floor(film / 2) * 101 + 7), R = Math.hypot(W, H) * 0.62, n = 46; for (let i = 0; i < n; i++) { const a = ((i + rnd() * 0.9) / n) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), in0 = R * (0.52 + rnd() * 0.34) * (1.25 - 0.3 * k), w = R * (0.006 + rnd() * 0.02) * k, far: V2 = [c[0] + x * R * 2.4, c[1] + y * R * 2.4]; marks.push({ polys: [[[c[0] + x * in0, c[1] + y * in0], [far[0] - y * w * 3, far[1] + x * w * 3], [far[0] + y * w * 3, far[1] - x * w * 3]]], color: rnd() > 0.4 ? '#ffffff' : s.ink, alpha: 0.75 * k }); } return marks;
}
/** On the heaviest blows one drawing in black and white and one the other way round, never more than one such pair in half a second. */
function stamped(s: Space, r: Ready, marks: Mark[], frame: number, W: number, H: number): Mark[] {
  if (!s.impact) return marks; let last = -99, hit: Event | null = null; for (const v of r.fight.events) { if ((v.kind !== 'hit' && v.kind !== 'slam') || v.power < 1.6 || v.f - last < 14) continue; last = v.f; const f = Math.round(r.clock.film(v.f)); if (frame >= f && frame < f + 3) hit = v; } if (!hit) return marks;
  const second = frame >= Math.round(r.clock.film(hit.f)) + 2, paper = second ? '#ffffff' : '#0b0912', inkc = second ? '#0b0912' : '#ffffff', lum = (c: string) => (c[0] === '#' ? (parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11) / 255 : 0.5), who = new Set(s.fighters.map((f) => f.id));
  const out: Mark[] = [{ polys: [[[-W, -H], [W, -H], [W, H], [-W, H]]], color: paper }]; for (const m of marks) { if (!m.who || ('soft' in m && m.soft)) continue; const own = who.has(m.who), figure = own ? (lum(m.color) > 0.46 ? inkc : second ? inkc : paper) : paper; if ('polys' in m) { if (m.alpha !== undefined && own) continue; out.push({ ...m, color: own ? figure : mix(paper, inkc, 0.12), alpha: undefined }); } else out.push({ ...m, color: own ? (second ? mix(paper, inkc, 0.0) : inkc) : mix(paper, inkc, 0.6), size: m.size * (own ? 1.25 : 0.8) }); } return out;
}
export interface Look { /** Only this figure, or everything. */ only?: string; /** For a drawing board: no shake and no ground. */ still?: boolean }
const kept = new WeakMap<object, Map<string, Mark[]>>(); let keptAt = 0;
/** The whole picture at a frame as flat shapes and lines, with 0, 0 in its middle. The last few hundred are kept, so that looking at them again costs nothing. */
export function spaceAt(s: Space, frame: number, o: Look = {}): Mark[] {
  if (!Object.isFrozen(s)) return pictured(s, frame, o); let all = keptAt === figures.stamp || (!s.set && !s.fighters.some((f) => f.model)) ? kept.get(s) : undefined; keptAt = figures.stamp; if (!all) kept.set(s, (all = new Map())); const key = `${Math.round(frame * 100)}${o.only ?? ''}`, known = all.get(key); if (known) return known; const made = pictured(s, frame, o); if (all.size > (s.set || s.fighters.some((f) => f.model) ? 60 : 240)) all.delete(all.keys().next().value!); all.set(key, made); return made;
}
function pictured(s: Space, frame: number, o: Look): Mark[] {
  const r = readied(s), f = clamp(frame, 0, r.last), { shown, at } = timeOf(s, f, r), d = r.clock.own(shown), e = cameraAt(s, f, r), l = lightOf(s), show = o.only ?? s.show, W = s.width / 2, H = s.height / 2, box: [number, number] = [W * 1.25, H * 1.25], pen = { color: s.ink, size: (s.line * s.height) / 1080 }, paints: Paints = { dust: s.dust, spark: s.spark, glow: s.glow, crack: mix(s.place.groundColor, '#5a4a3a', 0.35) }, world = show === 'all' || show === 'place', people = show !== 'place';
  const solids: Solid[] = [], shade: Solid[] = [], actors: Actor[] = [], who = new Set<string>(); const gone = away(s, r, f); if (world) for (const t of s.things) (gone.has(t.id) ? shade : solids).push(...solidsOf(t, r.broken, d, FPS, l));
  if (people) for (const [id, t] of r.fight.tracks) { if (show !== 'all' && show !== 'fighters' && show !== id) continue; who.add(id); const m = momentOf(t, r.fixes, at), blink = (Math.floor(shown / 2) * 2 + (hashOf(id) % 61)) % 74 < 4; const wear = wornBy(r, t.fighter, at), g = figureOf(t.fighter), hung = hungAt(r, id, d), dressed = dress(m.body, wear, id, g ? new Map() : hung, { face: m.face, grips: m.grips, blink, from: faceFrom(m.body, e) }); if (g) { const armed = wear.weapon, both = ['daggers', 'staff', 'spear', 'greatsword'].includes(armed); shade.push(...dressed); actors.push({ id, figure: g, body: m.body, stand: stand(g, m.body, hung, armed === 'none' ? m.grips : [both ? 'fist' : m.grips[0], 'fist']), faces: faceOf(g, m.face, blink), holds: heldBy(m.body, wear, id) }); } else solids.push(...dressed); }
  if (people && show !== 'place') solids.push(...manyArms(r, at)); if (people) solids.push(...lostWeapons(r, at, show === 'all' || show === 'fighters' ? null : show));
  // The place that a studio built comes first, because the sheets it is worked out on serve the characters after it.
  const room = stoodAt(s, r, f), kept2 = room && drawPlace(room, e, l, box, s.height, pen);
  let lines: Line[] = [], made: Drawn | null = null; if (actors.length) { made = drawActors(actors, e, l, box, s.height, (c) => dark(c, l)); lines = made.lines; solids.push(...made.parts); }
  const fx = leavings(r.fight.events, d, FPS, e, l, paints), marks: Mark[] = [], shadow = mix(s.light.shade, s.place.groundColor, 0.25); if (world) marks.push(...backdrop(s.place, e, box, s.ink, 5)); if (show === 'all' || show === 'fighters') solids.push(...fx.solids); const hides = room && kept2 ? within(kept2, room, solids, made, e, l, pen, s.light.shade) : null; if (kept2 && world) marks.push(...kept2.marks); if (hides) marks.push(...hides.shade);
  if (world) marks.push(...fx.under); if (world && s.place.ground !== 'none') marks.push(...shades([...solids.filter((q) => !q.ready && !fx.solids.includes(q)), ...shade], new Set([...(room ? [] : who), ...s.things.map((t) => t.id)]), l, e, shadow));
  if (people && r.fight.events.some((v) => v.kind === 'ghost')) marks.push(...ghosts(r, e, l, at, box, pen));
  marks.push(...draw(solids, e, l, pen, box, lines)); if (hides) marks.push(...hides.before); if (people) marks.push(...trails(s, r, e, d)); if (show === 'all' || show === 'fighters') marks.push(...fx.over, ...rushing(s, r, e, d, shown, W, H)); return show === 'all' ? stamped(s, r, marks, f, box[0], box[1]) : marks;
}
export { put as putSpace, strokes as spaceStrokes };
/** What a pose by hand has to say so that a joint comes to a place in the picture, as far from the camera as it is now. */
export function pulledTo(s: Space, frame: number, id: string, joint: string, to: V2): Fix['set'] {
  const r = readied(s), t = r.fight.tracks.get(id), { at } = timeOf(s, frame, r); if (!t) return {}; const m = momentOf(t, r.fixes, at), b = m.body, H = b.size, e = cameraAt(s, frame, r), i = joint.startsWith('right') ? 1 : 0, side = i ? -1 : 1, from = joint === 'hips' ? b.hips : joint === 'head' ? b.head : joint === 'chest' ? b.neck : joint.endsWith('hand') ? b.arms[i].wrist : b.legs[i].ankle, z = dot(sub(from, e.at), e.turn[2]), p = add(on(e.at, e.turn[2], z), add(mul(e.turn[0], (to[0] * z) / e.far), mul(e.turn[1], (-to[1] * z) / e.far))), { root, yaw } = rootOf(t, at), a = (yaw * Math.PI) / 180, home = (q: V3): V3 => { const x = q[0] - root[0], y = q[2] - root[1]; return [(x * Math.cos(a) - y * Math.sin(a)) / H, q[1] / H, (x * Math.sin(a) + y * Math.cos(a)) / H]; }, legs = (0.045 + 0.512 * t.fighter.build.legs) / 0.557, tidy = (v: number) => Math.round(v * 1000) / 1000;
  if (joint.endsWith('hand')) { const d = into(b.handsTurn, sub(p, b.arms[i].shoulder)), q = [d[0] * side, d[1], d[2]].map((v) => tidy(v / b.reach)); return { hands: i ? [[], q] : [q, []] }; }
  if (joint.endsWith('foot')) { const q = home(p), v = [q[0] * side, Math.max(0, q[1] - 0.045), q[2]].map(tidy); return { feet: i ? [[], v] : [v, []] }; }
  if (joint === 'hips') { const q = home(p); return { hips: [q[0], q[1] / legs, q[2]].map(tidy) }; }
  const chest = joint === 'chest', base = chest ? b.hipsTurn : b.chestTurn, pin = chest ? b.hips : b.neck, d = unit(into(base, sub(p, pin))), now = chest ? m.placed.chest : m.placed.head; return { [chest ? 'chest' : 'head']: [now[0], tidy((Math.atan2(d[2], Math.max(0.05, d[1])) * 180) / Math.PI), tidy((Math.asin(Math.max(-1, Math.min(1, -d[0]))) * 180) / Math.PI)] };
}
export const boneSpots = (s: Space, frame: number, id: string): { name: string; at: V2; near: number }[] => { const m = momentsAt(s, frame).get(id); if (!m) return []; const e = cameraAt(s, frame), b = m.body, p = (name: string, x: V3) => { const q = shown(e, x); return { name, at: [q[0], q[1]] as V2, near: q[2] }; }; return [p('hips', b.hips), p('chest', on(b.ribs, b.chestTurn[1], 0.12 * b.size)), p('head', b.head), p('left_hand', b.arms[0].wrist), p('right_hand', b.arms[1].wrist), p('left_foot', b.legs[0].ankle), p('right_foot', b.legs[1].ankle)]; };
