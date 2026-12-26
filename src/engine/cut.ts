import { clamp, sample } from './anim.ts';
import { boxOf, join, walls, within, type Box, type Closeness, type Followed, type View } from './follow.ts';
import { isAnimal } from './animal.ts';
import { canHold, figureAt, holderOf } from './hold.ts';
import { apply, isShown } from './render.ts';
import { moved } from './rig/move.ts';
import type { Anim, Layer, Project, Scene } from './types.ts';

/**
 * A camera that cuts, as an editor would. It opens with the whole place, shows whoever speaks from near, both when something changes
 * hands, and the whole way when somebody walks. A cut always changes what is seen a good deal, and no view is shorter than a glance.
 */
type Size = 'place' | 'wide' | 'both' | 'one';
/** How much of the height a view fills, how much of a figure it looks at, from the top, and how near it goes at most. */
const HOW: Record<Closeness, Record<'both' | 'one', { fill: number; part: number; most: number }>> = {
  wide: { both: { fill: 0.6, part: 1, most: 1.35 }, one: { fill: 0.76, part: 1, most: 1.8 } },
  medium: { both: { fill: 0.76, part: 0.75, most: 1.8 }, one: { fill: 0.72, part: 0.6, most: 2.4 } },
  close: { both: { fill: 0.78, part: 0.62, most: 2.2 }, one: { fill: 0.72, part: 0.45, most: 2.9 } },
};
/** What has to be read, as long as it stands in the place and not on the picture. */
const READ = new Set(['text', 'number', 'chart', 'diagram', 'code', 'formula', 'plot', 'screen']);
interface Shot { from: number; to: number; size: Size; who: Layer[]; /** How much it matters that it is seen. */ weight: number }

export function cut(project: Project, scene: Scene, { who = [], close = 'medium', from = 0, to = scene.duration, opens = true }: { who?: Layer[]; close?: Closeness; from?: number; to?: number; opens?: boolean } = {}): Followed | null {
  const fps = project.fps, { width: W, height: H } = project, how = HOW[close], step = Math.max(1, Math.round(fps / 6)), least = fps * 1.3, everybody = scene.layers.filter((l) => l.visible && canHold(l)), all = who.length ? who : everybody; if (!all.length || to - from < 2) return null;
  const seen = (l: Layer, f: number) => { if (!isShown(l, f)) return null; const b = boxOf(project, scene, l, f); return b && (b.l + b.r) / 2 > 0 && (b.l + b.r) / 2 < W ? b : null; }, times: number[] = []; for (let f = from; f < to; f += step) times.push(f);
  if (!times.some((f) => all.some((l) => seen(l, f)))) return null; const during = (a: number, b: number) => { const t = times.filter((f) => f >= a && f <= b); return t.length ? t : [clamp(Math.round((a + b) / 2), from, to - 1)]; };
  const there = (a: number, b: number) => all.filter((l) => during(a, b).some((f) => seen(l, f)));

  // What happens, and which view shows it.
  const wants: Shot[] = [];
  for (const l of all) {
    const x = (f: number) => sample(l.transform.x, f), y = (f: number) => sample(l.transform.y, f), goes = times.map((f) => Math.abs(x(f + step) - x(f)) + Math.abs(y(f + step) - y(f)) > (H * 0.04 * step) / fps && !!(seen(l, f) ?? seen(l, Math.min(to - 1, f + step))));
    for (let i = 0; i < times.length; i++) if (goes[i]) { let z = i; while (z + 1 < times.length && goes[z + 1]) z++; const a = times[i], b = Math.min(to, times[z] + step); if (Math.abs(x(b) - x(a)) + Math.abs(y(b) - y(a)) > W * 0.09) wants.push({ from: a - Math.round(fps * 0.15), to: b, size: 'wide', who: [l], weight: 3 }); i = z; }
    const c = l.content, id = c.type === 'character' || c.type === 'puppet' ? c.characterId : undefined, lines = id ? project.audio.filter((a) => a.track === 'dialogue' && a.sceneId === scene.id && a.characterId === id).map((a) => [a.start, a.start + a.duration]) : [];
    // Whoever has no lines can still be seen to talk.
    if (!lines.length) { const acts = c.type === 'character' ? c.actions.map((a) => [a.frame, a.action] as const) : c.type === 'puppet' ? c.acts.map((a) => [a.frame, a.act] as const) : []; acts.forEach(([f, act], i) => { if (act === 'talk') lines.push([l.start + f, l.start + (acts[i + 1]?.[0] ?? Infinity)]); }); }
    lines.sort((a, b) => a[0] - b[0]); for (let i = 1; i < lines.length; ) if (lines[i][0] - lines[i - 1][1] < fps * 0.8) { lines[i - 1][1] = Math.max(lines[i - 1][1], lines[i][1]); lines.splice(i, 1); } else i++;
    for (const [a, b] of lines) wants.push({ from: a - Math.round(fps * 0.08), to: Math.min(to, b + Math.round(fps * 0.15)), size: 'one', who: [l], weight: 1 });
  }
  for (const item of scene.layers) item.held?.keys.forEach((k, i, ks) => { if (!i && k.frame <= from) return; const before = ks[i - 1]?.by ?? null; if (k.by === before) return; const hands = all.filter((l) => l.id === k.by || l.id === before); if (hands.length) wants.push({ from: k.frame - k.over - Math.round(fps * 0.35), to: k.frame + k.over + Math.round(fps * 0.6), size: 'both', who: hands, weight: 2 }); });

  // What is to be read is seen whole.
  for (const l of scene.layers) if (l.visible && !l.pinned && READ.has(l.content.type)) wants.push({ from: l.start, to: Math.min(l.end ?? to, to), size: 'place', who: [], weight: 4 });

  // At each moment the thing that matters most is shown. While nothing happens, the view stays for a while, and then shows everybody.
  const at = times.map((f) => { const now = wants.filter((w) => f >= w.from && f < w.to), top = Math.max(0, ...now.map((w) => w.weight)), best = now.filter((w) => w.weight === top); if (!best.length) return null; if (top === 4) return { size: 'place' as Size, who: [], weight: 4 }; const names = [...new Set(best.flatMap((w) => w.who))]; return { size: names.length > 1 && best[0].size === 'one' ? 'both' as Size : best[0].size, who: names, weight: top }; });
  let shots: Shot[] = [], quiet = 0, face: Layer | null = null; const same = (s: Shot, w: { size: Size; who: Layer[] }) => s.size === w.size && s.who.length === w.who.length && s.who.every((l) => w.who.includes(l));
  times.forEach((f, i) => { const last = shots.at(-1), w = at[i]; quiet = w ? 0 : quiet + step;
    // After something was taken, a look at the face of whoever has it now. After that, everybody.
    if (w?.weight === 2) { const by = scene.layers.flatMap((l) => l.held?.keys.filter((k) => k.frame <= f + step * 2) ?? []).toSorted((a, b) => b.frame - a.frame)[0]?.by; face = all.find((l) => l.id === by) ?? null; } else if (w) face = null;
    const now = w ?? (last && quiet < fps * 0.8 ? null : face && seen(face, f) && quiet < fps * 3.6 ? { size: 'one' as Size, who: [face], weight: 0 } : last && last.size !== 'one' && quiet < fps * 1.6 ? null : { size: 'both' as Size, who: there(f, f), weight: 0 }); if (last && (!now || same(last, now) || (!now.who.length && now.size !== 'place'))) last.to = f + step; else shots.push({ from: f, to: f + step, ...(now ?? { size: 'both', who: [], weight: 0 }) }); });
  shots[0].from = from; shots.at(-1)!.to = to;
  // A long line is broken by a look at whoever listens.
  shots = shots.flatMap((s) => { const other = s.size === 'one' && s.to - s.from > fps * 5.5 ? there(s.from, s.to).find((l) => !s.who.includes(l)) : null; if (!other) return [s]; const a = Math.round(s.from + (s.to - s.from) * 0.55), b = a + Math.round(fps * 1.7); return [{ ...s, to: a }, { ...s, from: a, to: b, who: [other] }, { ...s, from: b }]; });
  // It begins with the place, if there is time for it.
  if (opens && to - from > fps * 4) { const until = from + Math.round(fps * 1.8); while (shots.length > 1 && shots[0].to < until + least && shots[0].weight < 3) shots.shift(); if (shots[0].size === 'wide' && shots[0].from <= until) { shots[0].size = 'place'; shots[0].from = from; } else { shots[0].from = Math.max(until, shots[0].from); shots.unshift({ from, to: shots[0].from, size: 'place', who: [], weight: 0 }); } }

  // Nothing is shorter than a glance: what matters more takes the time from what comes next.
  for (let i = 0; i < shots.length && shots.length > 1; ) {
    const s = shots[i], lacks = least - (s.to - s.from), next = shots[i + 1], before = shots[i - 1]; if (lacks <= 0) { i++; continue; }
    if (next && s.weight >= next.weight && next.to - next.from - lacks >= least) { s.to += Math.round(lacks); next.from = s.to; i++; } else if (before && (!next || s.weight <= Math.max(before.weight, 1))) { before.to = s.to; shots.splice(i, 1); } else if (next) { if (s.weight > next.weight) { s.to = next.to; shots.splice(i + 1, 1); } else { next.from = s.from; shots.splice(i, 1); } } else i++;
  }

  // Where somebody sits or bends, the head is lower than the room that is kept for the figure.
  const heads = new Map<string, number>(), lower = (l: Layer, f: number, b: Box) => {
    const c = l.content; if (c.type !== 'puppet' && !(c.type === 'character' && project.characters.some((p) => p.id === c.characterId && !isAnimal(p.look)))) return b; const g = Math.round(f / (step * 3)) * step * 3, key = `${l.id} ${g}`; let drop = heads.get(key) ?? -1;
    if (drop < 0) { const q = figureAt(project, scene, l, clamp(g, l.start, Math.min(l.end ?? scene.duration, scene.duration) - 1)), y = apply(q.out, ...moved(q.bones[2], q.rig.joints.head))[1]; drop = Math.max(0, y - b.t - (b.b - b.t) * (c.type === 'puppet' ? 0.04 : 0.34)); heads.set(key, drop); } return { ...b, t: Math.min(b.t + drop, b.b - 1) };
  };
  const boxes = (l: Layer, a: number, b: number) => during(a, b).flatMap((f) => { const q = seen(l, f); return q ? [lower(l, f, q)] : []; }), whole = (f: number): View => within({ x: W / 2, y: H / 2, zoom: 1.02 }, walls(project, scene, f));
  const fit = (b: Box, h: { fill: number; most: number }, f: number, w = 0.76): View => { const zoom = Math.max(1, Math.min(h.most, (W * w) / Math.max(1, b.r - b.l), (H * h.fill) / Math.max(1, b.b - b.t))); return within({ x: (b.l + b.r) / 2, y: (b.t + b.b) / 2 - (H * 0.015) / zoom, zoom }, walls(project, scene, f)); };
  const top = (b: Box, part: number): Box => ({ ...b, b: b.t + (b.b - b.t) * part });
  const holds = (l: Layer, s: Shot) => scene.layers.filter((q) => q.held?.keys.length).flatMap((q) => during(s.from, s.to).filter((f) => holderOf(scene, q, f)?.id === l.id).map((f) => boxOf(project, scene, q, f)).filter((b): b is Box => !!b));
  /** One figure from near. It looks into the picture, and nobody beside it is cut in two. Null when there is no such view. */
  const single = (l: Layer, s: Shot): View | null => {
    const mine = boxes(l, s.from, s.to); if (!mine.length) return null; const f = Math.round((s.from + s.to) / 2), whole = join(mine), slim = mine.reduce((a, b) => (b.r - b.l < a.r - a.l ? b : a)), body = top({ ...whole, l: Math.max(whole.l, slim.l), r: Math.min(whole.r, Math.max(slim.r, slim.l + 1)) }, how.one.part), over = holds(l, s).filter((b) => b.t < body.t && b.r > body.l && b.l < body.r), me = { ...body, t: Math.min(body.t, ...over.map((b) => b.t)) }, base = fit(me, how.one, f, 0.6), others = everybody.filter((o) => o !== l).flatMap((o) => { const b = boxes(o, s.from, s.to); return b.length ? [join(b)] : []; }), mid = (me.l + me.r) / 2;
    const near = others.toSorted((a, b) => Math.abs((a.l + a.r) / 2 - mid) - Math.abs((b.l + b.r) / 2 - mid))[0], way = near ? Math.sign((near.l + near.r) / 2 - mid) : 0; let best: View | null = null, least = 0.5;
    for (const k of [1, 1.12, 1.25, 0.9]) for (let d = -0.24; d <= 0.241; d += 0.04) {
      const zoom = Math.min(how.one.most * 1.12, base.zoom * k), v = within({ x: mid + (d * W) / zoom, y: base.y - (k > 1 ? ((1 - 1 / k) * H * 0.4) / base.zoom : 0), zoom }, walls(project, scene, f)), w = W / v.zoom, h = H / v.zoom, l0 = v.x - w / 2, r0 = v.x + w / 2, t0 = v.y - h / 2, wide = me.r - me.l;
      const lost = (Math.max(0, l0 - (me.l + wide * 0.08)) + Math.max(0, me.r - wide * 0.08 - r0)) / w, high = Math.max(0, t0 - me.t) / h; let cost = lost * 12 + high * 20 + Math.abs(d - way * 0.07) * 1.1 + Math.max(0, -d * way - 0.14) * 4 + Math.abs(k - 1) * 0.35;
      for (const o of others) { const part = Math.max(0, Math.min(o.r, r0) - Math.max(o.l, l0)) / (o.r - o.l), chin = o.t + (o.b - o.t) * 0.4, b0 = v.y + h / 2, head = clamp((Math.min(chin, b0) - Math.max(o.t, t0)) / (chin - o.t), 0, 1); if (o.t < b0) cost += part < 0.14 ? part : head > 0.97 ? (1 - part) * 1.2 + 0.1 : head < 0.03 ? part * 1.4 : part * 2.6; }
      if (cost < least) { least = cost; best = v; }
    } return best;
  };
  const things = (s: Shot) => scene.layers.filter((l) => l.held?.keys.some((k) => s.who.some((q) => q.id === k.by) && k.frame + k.over >= s.from && k.frame - k.over <= s.to)).flatMap((l) => during(s.from, s.to).map((q) => boxOf(project, scene, l, q)).filter((q): q is Box => !!q && q.r > 0 && q.l < W));
  const view = (s: Shot): View => {
    const f = Math.round((s.from + s.to) / 2); if (s.size === 'place') return whole(f); if (s.size === 'one') { const v = single(s.who[0], s); if (v) return v; s.size = 'both'; }
    const near = s.size === 'wide' ? everybody : s.who.length > 1 || s.weight === 2 ? s.who : there(s.from, s.to), of = near.flatMap((l) => boxes(l, s.from, s.to)); if (!of.length) return whole(f);
    if (s.size === 'wide') return fit(join(of), { fill: 0.74, most: 1.35 }, f); const items = s.weight === 2 ? things(s) : [];
    const size = s.who.length === 1 && s.weight === 2 ? { ...how.both, part: Math.min(how.both.part, 0.62) } : how.both, v = fit(join([...of.map((b) => top(b, size.part)), ...items]), size, f), w = W / 2 / v.zoom, cutInTwo = everybody.filter((l) => !near.includes(l)).flatMap((l) => boxes(l, f, f)).filter((b) => { const part = (Math.min(b.r, v.x + w) - Math.max(b.l, v.x - w)) / (b.r - b.l); return part > 0.16 && (part < 0.94 || b.t < v.y - H / 2 / v.zoom); });
    return cutInTwo.length ? fit(join([...of.map((b) => top(b, how.both.part)), ...items, ...cutInTwo.map((b) => top(b, how.both.part))]), how.both, f) : v;
  };
  // Two views that are nearly the same are one: a small jump looks like a mistake.
  let views = shots.map((s) => ({ s, v: view(s) }));
  for (let i = 1; i < views.length; ) { const a = views[i - 1], b = views[i], z = Math.max(a.v.zoom, b.v.zoom) / Math.min(a.v.zoom, b.v.zoom), moved = (Math.hypot(a.v.x - b.v.x, a.v.y - b.v.y) * Math.min(a.v.zoom, b.v.zoom)) / W; if (z > 1.28 || moved > 0.2) { i++; continue; } const s: Shot = { ...(a.s.weight >= b.s.weight ? a.s : b.s), from: a.s.from, to: b.s.to, who: [...new Set([...a.s.who, ...b.s.who])] }; if (a.s.size === 'place') { s.size = 'place'; } else if (s.who.length > 1 && s.size === 'one') s.size = 'both'; views.splice(i - 1, 2, { s, v: view(s) }); i = Math.max(1, i - 1); }
  return { who: all, cuts: true, stays: views.map(({ s, v }) => { const push = s.weight === 3 || s.to - s.from < fps * 2.2 ? 1 : 1 + Math.min(0.045, (0.011 * (s.to - s.from)) / fps); return { from: s.from, to: Math.max(s.from, s.to - 1), view: v, end: push > 1 ? within({ ...v, zoom: v.zoom * push }, walls(project, scene, s.to - 1)) : v, who: s.size === 'place' ? [] : s.who.map((l) => l.name) }; }) };
}
/** Writes the views into the keys of a camera. Outside the stretch it stays as it was. */
export function cutTo(camera: Record<'x' | 'y' | 'zoom', Anim>, stays: Followed['stays'], from: number, to: number, end: number) {
  for (const p of ['x', 'y', 'zoom'] as const) {
    const now = camera[p], t: Anim = { value: now.value, keys: now.keys.map((k) => ({ ...k })) }, round = (v: number) => Math.round(v * (p === 'zoom' ? 1000 : 10)) / (p === 'zoom' ? 1000 : 10), keys = t.keys.filter((k) => k.frame < from - 1 || k.frame > to).map((k) => ({ ...k }));
    // A move that is cut short goes on as it went: it is followed in small steps, since half of a soft move is none.
    const rest = (a: number, b: number, last?: 'hold') => { const by = t.keys.findLast((k) => k.frame <= a)?.ease ?? 'linear', plain = by === 'linear' || by === 'hold'; for (let f = a; f < b; f += plain ? b - a : 4) if (!keys.some((k) => k.frame === f)) keys.push({ frame: f, value: sample(t, f), ease: plain ? by : 'linear' }); if (last) keys.push({ frame: b, value: sample(t, b), ease: last }); const q = keys.find((k) => k.frame === a); if (q && !plain) q.ease = 'linear'; };
    if (from > 0) { const a = t.keys.findLast((k) => k.frame <= from - 1); if (a && a.frame < from - 1 && t.keys.some((k) => k.frame > from - 1)) rest(a.frame, from - 1, 'hold'); else { const i = keys.findIndex((k) => k.frame === from - 1); if (i >= 0) keys.splice(i, 1); keys.push({ frame: from - 1, value: sample(t, from - 1), ease: 'hold' }); } }
    if (to < end) { const b = t.keys.find((k) => k.frame > to); if (b && t.keys.some((k) => k.frame <= to)) rest(to, b.frame); else keys.push({ frame: to, value: sample(t, to), ease: 'linear' }); }
    for (const s of stays) { if (s.to > s.from) keys.push({ frame: s.from, value: round(s.view[p]), ease: 'linear' }); keys.push({ frame: s.to, value: round((s.end ?? s.view)[p]), ease: 'hold' }); }
    keys.sort((a, b) => a.frame - b.frame); now.keys = keys; now.value = keys[0].value;
  }
}
