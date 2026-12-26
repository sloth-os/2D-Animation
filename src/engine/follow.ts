import { clamp, lerp, sample } from './anim.ts';
import { canHold } from './hold.ts';
import { contentBox, isShown, layerCorners } from './render.ts';
import type { Anim, Layer, Project, Scene } from './types.ts';

/**
 * A camera that follows by itself. It finds out who does something and when, frames that, stays still while they stay, and moves once
 * when they go somewhere else. It never shows what lies beyond the edge of a set. The result is a handful of ordinary camera keys, so
 * everything can be changed by hand afterwards.
 */
export const CLOSENESS = ['wide', 'medium', 'close'] as const;
export type Closeness = (typeof CLOSENESS)[number];
/** How much of the height of the picture the figures fill, how much of them is looked at, from the top, and how near the camera goes at most. */
const HOW: Record<Closeness, { fill: number; part: number; most: number }> = { wide: { fill: 0.56, part: 1, most: 1.3 }, medium: { fill: 0.74, part: 1, most: 1.7 }, close: { fill: 0.72, part: 0.6, most: 2.4 } };

export interface Box { l: number; t: number; r: number; b: number }
export interface View { x: number; y: number; zoom: number }
export const join = (all: Box[]): Box => ({ l: Math.min(...all.map((q) => q.l)), t: Math.min(...all.map((q) => q.t)), r: Math.max(...all.map((q) => q.r)), b: Math.max(...all.map((q) => q.b)) });
export const boxOf = (project: Project, scene: Scene, l: Layer, frame: number): Box | null => { const c = layerCorners(project, scene, l, frame, true); return c && { l: Math.min(...c.map((p) => p[0])), r: Math.max(...c.map((p) => p[0])), t: Math.min(...c.map((p) => p[1])), b: Math.max(...c.map((p) => p[1])) }; };
/** What reaches from edge to edge of the picture has to go on doing so: the camera must not find its end. */
export interface Wall { near: number; across: boolean; from: number; to: number; size: number }
export function walls(project: Project, scene: Scene, frame: number): Wall[] {
  const { width: W, height: H } = project, out: Wall[] = [];
  // What lies just beside the picture was meant to be cut off: a painted set often ends in an uneven rim.
  const lo = (v: number, size: number) => (v > -size * 0.06 ? 0 : v), hi = (v: number, size: number) => (v < size * 1.06 ? size : v); for (const l of scene.layers) {
    const near = 1 - clamp(l.depth, -2, 1); if (l.pinned || !near || !isShown(l, frame) || l.held?.keys.length || canHold(l) || !contentBox(project, l, frame)) continue; const b = boxOf(project, scene, l, frame)!;
    if (b.l <= 1 && b.r >= W - 1) out.push({ near, across: true, from: lo(b.l, W), to: hi(b.r, W), size: W }); if (b.t <= 1 && b.b >= H - 1) out.push({ near, across: false, from: lo(b.t, H), to: hi(b.b, H), size: H });
  } return out;
}
/** The nearest view to the one that is wanted that shows no edge. */
export function within(v: View, all: Wall[]): View {
  let zoom = v.zoom; for (const w of all) zoom = Math.max(zoom, (w.size / Math.max(1, w.to - w.from)) ** (1 / w.near));
  const range = (across: boolean, want: number, size: number) => { let lo = -Infinity, hi = Infinity; for (const w of all) if (w.across === across) { const half = size / 2 / zoom ** w.near, c = size / 2; lo = Math.max(lo, c + (w.from + half - c) / w.near); hi = Math.min(hi, c + (w.to - half - c) / w.near); } return lo > hi ? (lo + hi) / 2 : clamp(want, lo, hi); };
  const W = all.find((w) => w.across)?.size ?? 0, H = all.find((w) => !w.across)?.size ?? 0; return { x: W ? range(true, v.x, W) : v.x, y: H ? range(false, v.y, H) : v.y, zoom };
}

export interface Followed { /** Whom it follows. */ who: Layer[]; stays: { from: number; to: number; view: View; who: string[]; /** It leaves for the next one at an even pace. */ even?: boolean; /** The view it has reached when it leaves, in a slow push. */ end?: View }[]; /** From one to the next it jumps. */ cuts?: boolean }
/** Works out where the camera is over a stretch of a scene. Without names it follows whoever does something. */
export function followed(project: Project, scene: Scene, { who = [], close = 'medium', from = 0, to = scene.duration, opens = true }: { who?: Layer[]; close?: Closeness; from?: number; to?: number; /** It begins with a view of the whole place. */ opens?: boolean }): Followed | null {
  const fps = project.fps, { width: W, height: H } = project, how = HOW[close], step = Math.max(1, Math.round(fps / 6)), all = who.length ? who : scene.layers.filter((l) => l.visible && canHold(l)); if (!all.length || to - from < 2) return null;
  const times: number[] = []; for (let f = from; f < to; f += step) times.push(f); if (times.at(-1)! < to - 1) times.push(to - 1);
  const items = scene.layers.filter((l) => l.held?.keys.length), seen = (l: Layer, f: number) => { if (!isShown(l, f)) return null; const b = boxOf(project, scene, l, f); return b && (b.l + b.r) / 2 > 0 && (b.l + b.r) / 2 < W ? b : null; };
  const goes = (l: Layer, f: number) => Math.abs(sample(l.transform.x, Math.min(to, f + step)) - sample(l.transform.x, Math.max(0, f - step))) + Math.abs(sample(l.transform.y, Math.min(to, f + step)) - sample(l.transform.y, Math.max(0, f - step))) > (H * 0.02 * step * 2) / fps;
  // Whoever moves, speaks, or takes something and gives it away does something. The object belongs to it while a hand reaches for it.
  const busy = (l: Layer, f: number): Layer[] | null => {
    const hands = items.filter((i) => i.id !== l.id && i.held!.keys.some((k, n, ks) => (k.by === l.id || (ks[n - 1]?.by === l.id && k.by !== l.id)) && f >= k.frame - k.over - fps * 0.2 && f <= k.frame + k.over + fps * 0.3)); if (hands.length) return hands;
    const c = l.content, id = c.type === 'character' || c.type === 'puppet' ? c.characterId : undefined; return goes(l, f) || (id && project.audio.some((a) => a.track === 'dialogue' && a.sceneId === scene.id && a.characterId === id && f >= a.start && f <= a.start + a.duration)) ? [] : null;
  };
  const acts = times.map((f) => new Map(all.flatMap((l) => { const b = busy(l, f); return b ? [[l.id, b] as const] : []; }))), about = Math.max(1, Math.round((fps * 0.8) / step)); let last: Layer[] = [];
  const cast = times.map((f, i) => { if (who.length) return all.filter((l) => seen(l, f)); const now = all.filter((l) => seen(l, f) && acts.slice(Math.max(0, i - about), i + about + 1).some((m) => m.has(l.id))); if (now.length) last = now; return last.filter((l) => seen(l, f)); });
  // Before the first of them does something, it is ready for that one.
  const first = cast.findIndex((c) => c.length); if (first < 0) cast.forEach((_, i) => { cast[i] = all.filter((l) => seen(l, times[i])); }); for (let i = 0; i < first; i++) { const c = cast[first].filter((l) => seen(l, times[i])); cast[i] = c.length ? c : all.filter((l) => seen(l, times[i])); }
  const boxes = times.map((f, i) => { const out: Box[] = []; for (const l of cast[i]) { const b = seen(l, f)!; out.push({ ...b, b: lerp(b.t, b.b, how.part) }); for (const it of acts[i].get(l.id) ?? []) { const q = boxOf(project, scene, it, f); if (q) out.push(q); } } return out.length ? join(out) : null; });
  const frame = (b: Box, f: number): View => { const w = Math.max(b.r - b.l, 1), h = Math.max(b.b - b.t, 1), zoom = Math.max(1, Math.min(how.most, (W * 0.74) / w, (H * how.fill) / h)); return within({ x: (b.l + b.r) / 2, y: (b.t + b.b) / 2 - (H * 0.015) / zoom, zoom }, walls(project, scene, f)); };
  // It stays while the same figures stay about where they are.
  const near = (a: View, b: View) => { const z = Math.min(a.zoom, b.zoom); return Math.abs(a.x - b.x) < (W * 0.085) / z && Math.abs(a.y - b.y) < (H * 0.1) / z && Math.max(a.zoom, b.zoom) / z < 1.14; };
  type Stay = { a: number; z: number; box: Box }; let stays: Stay[] = []; const calm = times.map((f, i) => !!boxes[i] && !cast[i].some((l) => goes(l, f)));
  for (let i = 0; i < times.length; i++) { if (!calm[i]) continue; const s = stays.at(-1), b = boxes[i]!; if (s && s.z === i - 1 && near(frame(join([s.box, b]), times[i]), frame(b, times[i])) && near(frame(join([s.box, b]), times[i]), frame(s.box, times[i]))) { s.box = join([s.box, b]); s.z = i; } else stays.push({ a: i, z: i, box: b }); }
  // A short stop on the way is none, and two views that are nearly the same are one.
  const long = (s: Stay) => (s.z - s.a) * step >= fps * 0.7 || s.z === times.length - 1; stays = stays.filter(long);
  if (!stays.length) {
    // Somebody is on the way all the time: the camera goes along evenly, and turns only where the way does.
    const some = times.map((f, i) => [f, boxes[i]] as const).filter((q): q is readonly [number, Box] => !!q[1]); if (!some.length) return null; const zoom = Math.min(...some.map(([f, b]) => frame(b, f).zoom)), at = ([f, b]: readonly [number, Box]) => within({ ...frame(b, f), zoom }, walls(project, scene, f)), names = [...new Set(cast.flat().map((l) => l.name))], views = some.map(at), turns = [0, some.length - 1];
    const split = (a: number, z: number) => { let worst = (W * 0.1) / zoom, at = -1; for (let i = a + 1; i < z; i++) { const k = (some[i][0] - some[a][0]) / (some[z][0] - some[a][0]), off = Math.hypot(views[i].x - lerp(views[a].x, views[z].x, k), views[i].y - lerp(views[a].y, views[z].y, k)); if (off > worst) { worst = off; at = i; } } if (at > 0) { turns.push(at); split(a, at); split(at, z); } }; split(0, some.length - 1);
    const order = [...new Set(turns)].sort((a, b) => a - b); return { who: all, stays: order.map((i, n) => ({ from: n ? some[i][0] : from, to: n === order.length - 1 ? Math.max(to, some[i][0]) : some[i][0], view: views[i], who: names, even: true })) };
  }
  const seenBy = (s: Stay) => frame(s.box, times[s.a]);
  // Whoever walks away at the end is seen off.
  const end = boxes.findLastIndex((b, i) => !!b && !calm[i] && b.l >= 0 && b.r <= W), off = end > stays.at(-1)!.z + 1 && !near(frame(boxes[end]!, times[end]), seenBy(stays.at(-1)!)); if (off) stays.push({ a: end, z: end, box: boxes[end]! });
  // Who stands beside them is shown with its head, or is hardly in the picture, but is not cut in two.
  for (const s of stays) for (const l of scene.layers) {
    const f = times[(s.a + s.z) >> 1], b = canHold(l) && !cast[(s.a + s.z) >> 1].includes(l) && seen(l, f); if (!b) continue; const v = seenBy(s), w = W / 2 / v.zoom, h = H / 2 / v.zoom, inside = (Math.min(b.r, v.x + w) - Math.max(b.l, v.x - w)) / (b.r - b.l), whole = inside > 0.95 && b.t >= v.y - h; if (inside < 0.3 || whole) continue;
    const both = join([s.box, { ...b, b: lerp(b.t, b.b, how.part) }]); if (frame(both, f).zoom > v.zoom * 0.62) s.box = both;
  }
  for (let i = 1; i < stays.length; ) { const a = stays[i - 1], b = stays[i]; if (near(seenBy(a), seenBy(b))) { stays.splice(i - 1, 2, { a: a.a, z: b.z, box: join([a.box, b.box]) }); } else i++; }
  const views: Followed['stays'] = stays.map((s) => ({ from: times[s.a], to: times[s.z], view: seenBy(s), who: [...new Set(cast.slice(s.a, s.z + 1).flat().map((l) => l.name))] }));
  // Somebody is on the way when the stretch begins, or it begins with the whole place.
  const whole = within({ x: W / 2, y: H / 2, zoom: 1.02 }, walls(project, scene, from)); if (views[0].from > from + fps * 0.8 || (opens && to - from > fps * 4)) { const hold = opens ? Math.min(fps * 0.9, (to - from) * 0.15) : 0, start = opens ? whole : frame(join(boxes.slice(0, stays[0].a + 1).filter((b): b is Box => !!b)), from); if (views[0].from < from + hold + fps * 1.1) views[0].from = Math.round(from + hold + fps * 1.1); if (views[0].to <= views[0].from) views[0].to = views[0].from; views.unshift({ from, to: Math.round(from + hold), view: start, who: [] });
    // When the first one sets off at once, the first view stays until then.
    if (views.length > 2 && views[1].to - views[1].from < fps * 0.7) views[0].to = Math.max(views[0].to, views.splice(1, 1)[0].to); } else views[0].from = from;
  views.at(-1)!.to = Math.max(views.at(-1)!.to, to);
  // A move takes its time, and starts a little before the figure does.
  for (let i = 1; i < views.length; i++) { const a = views[i - 1], b = views[i], far = Math.hypot((a.view.x - b.view.x) / W, (a.view.y - b.view.y) / H) * Math.min(a.view.zoom, b.view.zoom) + Math.abs(Math.log(a.view.zoom / b.view.zoom)), needs = fps * clamp(0.9 + far * 1.3, 1, 2.2), lacks = needs - (b.from - a.to); if (lacks > 0) { const before = Math.min(lacks * 0.55, Math.max(0, a.to - a.from)), after = Math.min(lacks - before, Math.max(0, b.to - b.from)); a.to = Math.round(a.to - before); b.from = Math.round(b.from + after); } if (b.from <= a.to) b.from = a.to + 1; if (b.to < b.from) b.to = b.from; }
  // While it moves, nobody who walks may leave the picture: then it stays farther away.
  const between = (a: Followed['stays'][number], b: Followed['stays'][number], f: number): View => { const k = clamp((f - a.to) / Math.max(1, b.from - a.to), 0, 1), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; return { x: lerp(a.view.x, b.view.x, e), y: lerp(a.view.y, b.view.y, e), zoom: lerp(a.view.zoom, b.view.zoom, e) }; };
  for (let i = 1; i < views.length; i++) { const kept = [views[i - 1].view, views[i].view]; for (let tries = 0; tries < 15; tries++) { const a = views[i - 1], b = views[i], out = times.some((f, n) => { if (f <= a.to || f >= b.from) return false; const v = between(a, b, f), half = (W / 2 / v.zoom) * 0.97; return cast[n].some((l) => { const q = goes(l, f) && seen(l, f); return !!q && (Math.max(0, q.l) < v.x - half || Math.min(W, q.r) > v.x + half); }); }); if (!out) break;
    // It lets somebody go rather than draw back to the whole place.
    if (off && i === views.length - 1 && a.view.zoom < kept[0].zoom * 0.72) { a.view = kept[0]; a.to = b.to; views.pop(); break; }
    for (const s of [a, b]) { const w = walls(project, scene, s.from), v = within({ ...s.view, zoom: Math.max(1, s.view.zoom * 0.95) }, w); s.view = v; } } }
  return { who: all, stays: views };
}
/** Puts what was worked out into the keys of a camera. Keys outside the stretch, its tilt and its shake stay as they are. */
export function follow(camera: Record<'x' | 'y' | 'zoom', Anim>, stays: Followed['stays'], from: number, to: number) {
  for (const p of ['x', 'y', 'zoom'] as const) { const t = camera[p], keys = t.keys.filter((k) => k.frame < from || k.frame > to), round = (v: number) => Math.round(v * (p === 'zoom' ? 1000 : 10)) / (p === 'zoom' ? 1000 : 10); for (const s of stays) for (const frame of new Set([s.from, Math.min(s.to, to)])) keys.push({ frame, value: round(s.view[p]), ease: s.even ? 'linear' : 'inOut' }); keys.sort((a, b) => a.frame - b.frame); t.keys = keys; t.value = keys[0].value; }
}
