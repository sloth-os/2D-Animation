import { ease } from './anim.ts';
import { uid } from './defaults.ts';
import { carried, tween } from './between/lines.ts';
import { sourceOf, strokesOf } from './strokes.ts';
import type { Cel, Ease, Stroke } from './types.ts';

/**
 * Timing drawings, as on an exposure sheet. A drawing is on show from its frame until the next one, so its length is the way to its
 * neighbour. Every function takes the drawings of a layer and gives them back changed, in order, and never touches what it was given.
 * Frames count from the start of the layer; `end` is the frame after the last one the layer shows.
 */
export interface Show { cel: Cel; from: number; to: number }
export const shows = (cels: Cel[], end: number): Show[] => cels.map((cel, i) => ({ cel, from: cel.frame, to: Math.max(cel.frame + 1, cels[i + 1]?.frame ?? Math.max(end, cel.frame + 1)) }));
/** What each drawing is called on the sheet: its own name, or its number. One that is shown again keeps the name of the first time. */
export function named(cels: Cel[]): Map<string, string> { const out = new Map<string, string>(); let n = 0; for (const c of cels) if (!c.like) { const blank = !c.strokes.length && !c.name; out.set(c.id, blank ? '×' : c.name ?? String(++n)); if (!blank && c.name) n++; } for (const c of cels) if (c.like) out.set(c.id, out.get(c.like) ?? '?'); return out; }
const sorted = (cels: Cel[], was: Cel[] = cels) => { const seen = new Map<number, Cel>(); for (const c of cels) if (c.frame >= 0) seen.set(c.frame, c); return whole([...seen.values()].sort((a, b) => a.frame - b.frame), [...was, ...cels]); };
/** When the drawing that others show again is gone, the first of these others gets its lines. */
function whole(cels: Cel[], before: Cel[]): Cel[] {
  const own = new Set(cels.filter((c) => !c.like).map((c) => c.id)), heir = new Map<string, string>();
  return cels.map((c) => { if (!c.like || own.has(c.like)) return c; const now = heir.get(c.like); if (now) return { ...c, like: now }; heir.set(c.like, c.id); const from = before.find((x) => x.id === c.like); const { like: _, ...rest } = c; return { ...rest, strokes: from?.strokes ?? [], ...(from?.name && !rest.name && { name: from.name }) }; });
}
/** Everything from a frame on moves by a number of frames. */
const shifted = (cels: Cel[], from: number, by: number) => cels.map((c) => (c.frame >= from ? { ...c, frame: c.frame + by } : c));

/** Shows the drawing at a frame longer or shorter, and everything after it moves along. */
export function held(cels: Cel[], frame: number, by: number, end: number): Cel[] {
  const s = shows(cels, end).find((q) => frame >= q.from && frame < q.to); if (!s || !by) return cels; const go = Math.max(by, 1 - (s.to - s.from)); return sorted(shifted(cels, s.to, go));
}
/** Gives every drawing of a stretch the same number of frames, 2 for "on twos", and moves what comes after along. Drawings that are shown again stay so. */
export function paced(cels: Cel[], from: number, to: number, n: number, end: number): Cel[] {
  const inside = shows(cels, end).filter((s) => s.from < to && s.to > from); if (!inside.length) return cels; const first = inside[0].from, was = inside[inside.length - 1].to, now = first + inside.length * n, place = new Map(inside.map((s, i) => [s.cel.id, first + i * n]));
  return sorted(cels.map((c) => (place.has(c.id) ? { ...c, frame: place.get(c.id)! } : c.frame >= was ? { ...c, frame: c.frame + now - was } : c)));
}
/** What stands in a stretch of the sheet, to put it down elsewhere. */
export interface Strip { length: number; cels: { at: number; cel: Cel; strokes: Stroke[] }[] }
export function taken(cels: Cel[], from: number, to: number, end: number): Strip { return { length: to - from, cels: shows(cels, end).filter((s) => s.from < to && s.to > from).map((s) => ({ at: Math.max(0, s.from - from), cel: s.cel, strokes: strokesOf(cels, s.cel) })) }; }
/** Empties a stretch: nothing is on show there. What went on beyond it goes on after it. */
export function cleared(cels: Cel[], from: number, to: number, end: number): Cel[] {
  const all = shows(cels, end), over = all.find((s) => s.from < to && s.to > to), before = all.some((s) => s.from < from && s.to >= from), rest = cels.filter((c) => c.frame < from || c.frame >= to), out = [...rest];
  if (before || !rest.some((c) => c.frame < from) || all.some((s) => s.from < to && s.to > from)) if (from < end) out.push({ id: uid('cel'), frame: from, strokes: [] }); if (over && over.to > to) out.push(over.from >= from ? { ...over.cel, frame: to } : again(over.cel, to)); return sorted(out, cels);
}
/** Takes a stretch out, and what comes after moves up. */
export function cut(cels: Cel[], from: number, to: number, end: number): Cel[] {
  const over = shows(cels, end).find((s) => s.from >= from && s.from < to && s.to > to), out = cels.filter((c) => c.frame < from || c.frame >= to).map((c) => (c.frame >= to ? { ...c, frame: c.frame - (to - from) } : c)); if (over && over.to < Infinity && !out.some((c) => c.frame === from) && over.to > to) out.push({ ...over.cel, frame: from }); return sorted(out, cels);
}
const again = (c: Cel, frame: number): Cel => ({ id: uid('cel'), frame, strokes: [], like: c.like ?? c.id });
/** Makes room: `n` more frames at a place, in which the drawing before goes on. */
export const widened = (cels: Cel[], at: number, n: number): Cel[] => sorted(shifted(cels, at, n));
/**
 * Puts a strip down over what is there, or, with `insert`, between. The same drawing is shown again, so that a change to it shows
 * everywhere; with `copy`, or on another layer, every one becomes a drawing of its own.
 */
export function laid(cels: Cel[], at: number, strip: Strip, end: number, how: { insert?: boolean; copy?: boolean } = {}): Cel[] {
  const to = at + strip.length, all = shows(cels, end), over = all.find((s) => s.from < to && s.to > to); let base = how.insert ? shifted(cels, at, strip.length) : cels.filter((c) => c.frame < at || c.frame >= to);
  if (!how.insert && over) base = [...base, over.from >= at ? { ...over.cel, frame: to } : again(over.cel, to)]; else if (how.insert) { const split = all.find((s) => s.from < at && s.to > at); if (split && split.to < Infinity) base = [...base, again(split.cel, to)]; }
  const fresh = new Map<string, string>(), out = [...base]; for (const q of strip.cels) { const key = q.cel.like ?? q.cel.id, here = !how.copy && (base.some((c) => c.id === key && !c.like)); if (here) { out.push({ id: uid('cel'), frame: at + q.at, strokes: [], like: key }); continue; } const known = fresh.get(key); if (known) { out.push({ id: uid('cel'), frame: at + q.at, strokes: [], like: known }); continue; } const id = uid('cel'); fresh.set(key, id); out.push({ id, frame: at + q.at, strokes: q.strokes, ...(q.cel.role && { role: q.cel.role }), ...(!how.copy && q.cel.name && { name: q.cel.name }) }); }
  return sorted(out, cels);
}
/** Repeats a stretch right after itself, as a walk is repeated. The drawings are shown again, not copied. A last drawing that only stays because nothing comes after it stays as long as the one before it. */
export function cycled(cels: Cel[], from: number, to: number, times: number, end: number, back = false): Cel[] {
  const open = to >= end; if (open) { const inside = shows(cels, end).filter((s) => s.from >= from && s.from < to), last = inside.at(-1), before = inside.at(-2); if (last && before) to = Math.min(to, last.from + before.to - before.from); }
  const strip = taken(cels, from, to, end); let out = cels, at = to; for (let i = 0; i < times; i++) { const s = back && i % 2 === 0 ? turned(strip) : strip; out = laid(out, at, s, Math.max(end, at + s.length)); at += s.length; } return open ? out.filter((c) => !(c.frame === at && c.like)) : out;
}
/** The same strip from its end to its beginning, without showing the drawing at the turn twice. */
function turned(s: Strip): Strip { const n = s.cels.length; if (n < 3) return s; const long = s.cels.map((q, i) => (s.cels[i + 1]?.at ?? s.length) - q.at), order = s.cels.map((_, i) => i).slice(1, -1).reverse(), cels: Strip['cels'] = []; let at = 0; for (const i of order) { cels.push({ ...s.cels[i], at }); at += long[i]; } return { length: at, cels }; }
/** The drawings of a stretch in the opposite order, each as long as it was. */
export function reversed(cels: Cel[], from: number, to: number, end: number): Cel[] {
  const inside = shows(cels, end).filter((s) => s.from >= from && s.from < to); if (inside.length < 2) return cels; let at = inside[0].from; const place = new Map<string, number>(); for (const s of [...inside].reverse()) { place.set(s.cel.id, at); at += s.to - s.from; } return sorted(cels.map((c) => (place.has(c.id) ? { ...c, frame: place.get(c.id)! } : c)));
}
/** A drawing taken off the sheet. The one before it is shown until the next. */
export const without = (cels: Cel[], ids: string[]): Cel[] => sorted(cels.filter((c) => !ids.includes(c.id)), cels);
/** A drawing that was shown again becomes one of its own, to be changed by itself. */
export const freed = (cels: Cel[], id: string): Cel[] => cels.map((c) => { if (c.id !== id || !c.like) return c; const { like: _, ...rest } = c; return { ...rest, strokes: sourceOf(cels, c).strokes }; });

/**
 * In-between drawings between two drawings: as many as fit with `every` frames for each, or `count` of them. `way` says how they are
 * spaced, as an animator's chart does: evenly, or closer to the first or the last. What was made here before is made anew; what
 * somebody drew stays. The drawings that come are ordinary ones.
 */
export function betweened(cels: Cel[], from: string, to: string, how: { every?: number; count?: number; way?: Ease; curve?: [number, number, number, number]; told?: [number, number][] } = {}): Cel[] {
  const i = cels.findIndex((c) => c.id === from), j = cels.findIndex((c) => c.id === to); if (i < 0 || j <= i) return cels; const a = cels[i], b = cels[j], room = b.frame - a.frame, count = how.count ?? Math.max(0, Math.ceil(room / Math.max(1, how.every ?? 2)) - 1), n = Math.min(count, room - 1);
  if (n < 1) return cels.filter((c) => c.role !== 'between' || c.frame <= a.frame || c.frame >= b.frame); const A = strokesOf(cels, a), B = strokesOf(cels, b), told = how.told ?? a.pairs, made: Cel[] = [];
  for (let k = 1; k <= n; k++) { const at = how.count ? Math.round((room * k) / (n + 1)) : k * Math.max(1, how.every ?? 2), t = ease(how.way ?? 'linear', at / room, how.curve); if (at >= room) break; made.push({ id: uid('cel'), frame: a.frame + at, role: 'between', strokes: tween(A, B, Math.min(1, Math.max(0, t)), told) }); }
  const stay = cels.filter((c) => c.frame <= a.frame || c.frame >= b.frame || (c.role !== 'between' && !made.some((m) => m.frame === c.frame))); return sorted([...made, ...stay.map((c) => (c.id === from ? { ...c, role: c.role ?? 'key' as const, ...(told?.length && { pairs: told }) } : c.id === to ? { ...c, role: c.role ?? 'key' as const } : c))]);
}
/** Paints drawings as one of them is painted. Every drawing takes its colours from the painted one nearest to it, so that a slow change is followed all the way. */
export function paintedLike(cels: Cel[], from: string, ids: string[], gap: number): { cels: Cel[]; painted: number; left: number } {
  const start = cels.findIndex((c) => c.id === from), strokes = new Map<string, Stroke[]>(), look = (c: Cel) => { const own = sourceOf(cels, c); return strokes.get(own.id) ?? own.strokes; }; let painted = 0, left = 0; if (start < 0) return { cels, painted, left };
  for (const way of [1, -1]) { let last = look(cels[start]); for (let i = start + way; i >= 0 && i < cels.length; i += way) { const own = sourceOf(cels, cels[i]); if (own.id === sourceOf(cels, cels[start]).id || strokes.has(own.id)) { last = look(cels[i]); continue; } if (!ids.includes(cels[i].id)) { if (own.strokes.some((s) => s.tool === 'fill')) last = own.strokes; continue; } if (!own.strokes.length) continue; const r = carried(last, own.strokes, gap); strokes.set(own.id, r.strokes); painted += r.painted; left += r.left; last = Object.freeze(r.strokes) as Stroke[]; } }
  return { cels: cels.map((c) => (strokes.has(c.id) ? { ...c, strokes: strokes.get(c.id)! } : c)), painted, left };
}
