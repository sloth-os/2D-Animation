import { sample } from './anim.ts';
import { newCamera } from './defaults.ts';
import { guessWidth } from './fonts.ts';
import { cameraMatrix, layerCorners, renderScene, type RenderOptions, type Resources } from './render.ts';
import type { Ctx, Layer, Project, Scene } from './types.ts';

/** Another picture shape of the same film. Nothing is copied: whatever changes in the film changes here too. */
export interface View { id: string; name: string; width: number; height: number; /** What somebody chose for a scene, where the studio's own choice was not theirs. */ scenes?: Record<string, Choice> }
/** `follow` cuts the picture out around whoever matters; `anew` sets titles, charts and cards out again for the new shape; `whole` shows all of it, with a soft copy of itself around. `shift` moves the cut, -1 to 1. */
export interface Choice { mode: (typeof VIEW_MODES)[number]; shift?: number }
export const VIEW_MODES = ['auto', 'follow', 'anew', 'whole'] as const;
export const SHAPES_OF_VIEW: Omit<View, 'id'>[] = [
  { name: 'Wide 16:9', width: 1920, height: 1080 }, { name: 'Upright 9:16', width: 1080, height: 1920 }, { name: 'Square 1:1', width: 1080, height: 1080 }, { name: 'Portrait 4:5', width: 1080, height: 1350 }, { name: 'Cinema 21:9', width: 2560, height: 1080 },
];
/** The film as it looks in another shape: the same document, which the renderer draws through a window. */
export const inView = (p: Project, v: View): Project => ({ ...p, width: v.width, height: v.height, framing: { master: p, view: v } });

/** What a scene shows in a view: which part of the picture at every frame, and what is laid out anew over it. */
export interface Shot { mode: 'follow' | 'anew' | 'whole'; width: number; height: number; x: Float32Array; y: Float32Array; below: Project; over: Project | null; index: number }

const GRAPHICS = ['chart', 'plot', 'diagram', 'code', 'formula', 'screen'], WRITTEN = ['text', 'number'];
interface Flat { l: number; t: number; r: number; b: number }
const flat = (p: Project, s: Scene, l: Layer, f: number): Flat | null => { const c = l.visible && f >= l.start && (l.end === null || f < l.end) ? layerCorners(p, s, l, f) : null; if (!c) return null; const x = c.map((q) => q[0]), y = c.map((q) => q[1]); return { l: Math.min(...x), r: Math.max(...x), t: Math.min(...y), b: Math.max(...y) }; };
const union = (a: (Flat | null)[]): Flat | null => { const b = a.filter((x): x is Flat => !!x); return b.length ? { l: Math.min(...b.map((x) => x.l)), r: Math.max(...b.map((x) => x.r)), t: Math.min(...b.map((x) => x.t)), b: Math.max(...b.map((x) => x.b)) } : null; };
const still = (s: Scene) => (['x', 'y', 'zoom', 'rotation'] as const).every((k) => !s.camera[k].keys.length);

/** Whoever the eye goes to: people first, and whoever speaks before everybody else. */
function subjects(p: Project, s: Scene) {
  const who = (l: Layer) => (l.content.type === 'character' ? l.content.characterId : l.content.type === 'puppet' ? l.content.characterId ?? l.id : null), lines = p.audio.filter((c) => c.track === 'dialogue' && c.sceneId === s.id && c.characterId), people = s.layers.filter((l) => who(l) !== null);
  const speaking = (f: number) => { const c = lines.find((x) => f >= x.start - p.fps * 0.3 && f < x.start + x.duration); return c ? people.find((l) => who(l) === c.characterId) ?? null : null; };
  // Without people, whatever moves by itself.
  const rest = people.length ? [] : s.layers.filter((l) => !l.pinned && !WRITTEN.includes(l.content.type) && (l.transform.x.keys.length || l.transform.y.keys.length || l.content.type === 'video')); return { people, rest, speaking };
}
/** Frames where the camera cuts to another picture, or the scene begins. */
function cuts(p: Project, s: Scene): number[] {
  const out = [0]; if (still(s)) return out; const at = (f: number) => cameraMatrix(p, { ...s.camera, shake: { value: 0, keys: [] } }, f), seen = (m: number[]) => [m[0] * p.width / 2 + m[2] * p.height / 2 + m[4], m[1] * p.width / 2 + m[3] * p.height / 2 + m[5], Math.hypot(m[0], m[1])];
  let was = seen(at(0)); for (let f = 1; f < s.duration; f++) { const now = seen(at(f)); if (Math.abs(now[0] - was[0]) > p.width * 0.12 || Math.abs(now[1] - was[1]) > p.height * 0.15 || Math.abs(Math.log(now[2] / was[2])) > 0.18) out.push(f); was = now; } return out;
}
/**
 * Where a window of `size` has to stand along one side of the picture so that everybody who matters is in it. It stands still for as long
 * as it can, and then goes over gently, as a camera operator would.
 */
function path(length: number, whole: number, size: number, want: (frame: number) => { main: [number, number] | null; all: [number, number] | null }, breaks: number[], fps: number, shift: number): Float32Array {
  const out = new Float32Array(length), step = Math.max(1, Math.round(fps / 6)), half = size / 2, keep = (c: number) => Math.max(half, Math.min(whole - half, c)), margin = Math.min(size * 0.06, whole * 0.03);
  breaks.forEach((from, k) => {
    const to = breaks[k + 1] ?? length, spots: { f: number; lo: number; hi: number; mid: number }[] = [];
    for (let f = from; f < to; f += step) {
      const { main, all } = want(f), fits = (b: [number, number] | null) => !!b && b[1] - b[0] + margin * 2 <= size, box = fits(all) ? all : main ?? all; if (!box) { spots.push({ f, lo: half, hi: whole - half, mid: whole / 2 }); continue; }
      const mid = (box[0] + box[1]) / 2; if (!fits(box)) { const c = keep(mid); spots.push({ f, lo: c, hi: c, mid: c }); continue; } const lo = keep(box[1] + margin - half), hi = keep(box[0] - margin + half); spots.push({ f, lo: Math.min(lo, hi), hi: Math.max(lo, hi), mid: keep(mid) });
    }
    // The longest stretch that one place serves, and then the next.
    const plain = new Float32Array(to - from); let i = 0;
    while (i < spots.length) { let lo = spots[i].lo, hi = spots[i].hi, j = i, sum = 0; while (j < spots.length && Math.max(lo, spots[j].lo) <= Math.min(hi, spots[j].hi) + 1) { lo = Math.max(lo, spots[j].lo); hi = Math.min(hi, spots[j].hi); sum += spots[j].mid; j++; } const c = Math.max(lo, Math.min(hi, sum / Math.max(1, j - i))); plain.fill(c, spots[i].f - from, (spots[j]?.f ?? to) - from); i = Math.max(j, i + 1); }
    const r = Math.max(1, Math.round(fps * 0.6)), n = plain.length;
    for (let f = 0; f < n; f++) { let sum = 0, all = 0; for (let d = -r; d <= r; d++) { const q = Math.max(0, Math.min(n - 1, f + d)), w = 1 + Math.cos((Math.PI * d) / (r + 1)); sum += plain[q] * w; all += w; } out[from + f] = keep(sum / all + shift * (whole - size) / 2) - half; }
  });
  return out;
}

const memory = new WeakMap<Scene, { audio: Project['audio']; key: string; shot: Shot }[]>();
/** How a scene is shown in a view. Worked out once, and again when the scene or its lines change. */
export function shotOf(p: Project, v: View, index: number): Shot {
  const s = p.scenes[index], key = `${p.width}x${p.height}>${v.width}x${v.height}:${JSON.stringify(v.scenes?.[s.id] ?? null)}`, have = memory.get(s) ?? [], old = have.find((x) => x.key === key && x.audio === p.audio); if (old) { if (old.shot.below.characters === p.characters && old.shot.below.assets === p.assets && old.shot.below.theme === p.theme) return old.shot; }
  const shot = work(p, v, index); memory.set(s, [...have.filter((x) => x.key !== key).slice(-5), { audio: p.audio, key, shot }]); return shot;
}
function work(p: Project, v: View, index: number): Shot {
  const s = p.scenes[index], choice = v.scenes?.[s.id], shape = v.width / v.height, wide = p.width / p.height, cw = shape < wide ? p.height * shape : p.width, ch = shape < wide ? p.height : p.width / shape, rest = still(s), probes = [0.1, 0.35, 0.6, 0.85].map((k) => Math.floor(s.duration * k));
  const { people, rest: movers, speaking } = subjects(p, s), graphics = s.layers.filter((l) => l.visible && GRAPHICS.includes(l.content.type)), wants = union(graphics.flatMap((l) => probes.map((f) => flat(p, s, l, f))));
  // What goes along with something, or is cut by it, stays with it.
  // A chart or a page cut in half says nothing: it is shown whole.
  const bound = new Set(s.layers.flatMap((l) => [...(l.parent ? [l.id, l.parent] : []), ...(l.mask ? [l.id, l.mask.by] : [])])), loose = s.layers.filter((l) => l.visible && !l.held && !bound.has(l.id) && probes.concat(l.start).some((f) => { const b = flat(p, s, l, f); return b && !covers(b, p); })), blocks = !people.length && !movers.some((l) => l.content.type === 'video') && rest && loose.length > 0;
  const mode: Shot['mode'] = choice && choice.mode !== 'auto' ? (choice.mode === 'anew' && !rest ? 'whole' : choice.mode) : blocks ? 'anew' : wants && (wants.r - wants.l > cw * 1.02 || wants.b - wants.t > ch * 1.02) ? 'whole' : 'follow';
  if (mode === 'whole') {
    // As much of the picture as holds everything on it, so that it is as large as can be.
    const all = union(s.layers.filter((l) => l.visible).flatMap((l) => probes.map((f) => { const b = flat(p, s, l, f); return b && (b.r - b.l > p.width * 0.97 || b.b - b.t > p.height * 1.02) ? null : b; }))), m = p.width * 0.025, l = all ? Math.max(0, all.l - m) : 0, r = all ? Math.min(p.width, all.r + m) : p.width, t = all ? Math.max(0, all.t - m) : 0, b = all ? Math.min(p.height, all.b + m) : p.height;
    const side = shape < wide, w = side ? Math.max(cw, r - l) : p.width, h = side ? p.height : Math.max(ch, b - t), x = side ? Math.max(0, Math.min(p.width - w, (l + r - w) / 2)) : 0, y = side ? 0 : Math.max(0, Math.min(p.height - h, (t + b - h) / 2));
    return { mode, width: w, height: h, x: new Float32Array(s.duration).fill(x), y: new Float32Array(s.duration).fill(y), below: p, over: null, index };
  }
  // Words and other things that lie on the glass are laid out anew, for the shape they are now seen in.
  const over = mode === 'anew' ? loose : s.layers.filter((l) => l.visible && !l.held && !bound.has(l.id) && (l.pinned || (rest && WRITTEN.includes(l.content.type)))), want = (axis: 'x' | 'y') => (f: number) => {
    const side = (b: Flat | null): [number, number] | null => (b ? (axis === 'x' ? [b.l, b.r] : [b.t, b.b]) : null), list = (people.length ? people : movers).filter((l) => !over.includes(l)), boxes = list.map((l) => flat(p, s, l, f)).filter((b): b is Flat => !!b && b.r > p.width * 0.02 && b.l < p.width * 0.98), one = speaking(f);
    // Along the height a face matters more than feet.
    const head = (b: Flat | null) => (b && axis === 'y' ? { ...b, b: b.t + Math.min(b.b - b.t, ch * 0.7) } : b), largest = [...boxes].sort((a, b) => (b.r - b.l) * (b.b - b.t) - (a.r - a.l) * (a.b - a.t))[0] ?? null; return { main: side(head((one && flat(p, s, one, f)) ?? largest)), all: side(union(boxes.map(head))) };
  };
  const breaks = cuts(p, s), shift = choice?.shift ?? 0, side = shape < wide;
  const x = side ? path(s.duration, p.width, cw, want('x'), breaks, p.fps, shift) : new Float32Array(s.duration), y = side ? new Float32Array(s.duration) : path(s.duration, p.height, ch, want('y'), breaks, p.fps, shift);
  const hide = new Set(over.map((l) => l.id)), below = over.length ? { ...p, scenes: p.scenes.map((q, i) => (i === index ? { ...q, layers: q.layers.filter((l) => !hide.has(l.id)) } : q)) } : p;
  const top: Scene | null = over.length ? { ...s, camera: newCamera(v.width, v.height), layers: mode === 'anew' ? arrange(p, s, over, v, probes) : lay(p, s, over, v, probes) } : null;
  return { mode, width: cw, height: ch, x, y, below, over: top && { ...p, width: v.width, height: v.height, scenes: p.scenes.map((q, i) => (i === index ? top : q)) }, index };
}
/** Titles and signs at their places in the new shape: about as large to the eye, whole lines broken anew, and what belongs together kept together. */
function lay(p: Project, s: Scene, over: Layer[], v: View, probes: number[]): Layer[] {
  const frames = (l: Layer) => { const end = l.end ?? s.duration; return [...probes, l.start, Math.floor((l.start + end) / 2), end - 1]; }, box = new Map(over.map((l) => [l.id, union(frames(l).map((f) => flat(p, s, l, f)))])), unit = Math.sqrt((v.width * v.height) / (p.width * p.height)), room = v.width * 0.88, tall = v.height * 0.8, groups: Layer[][] = [];
  for (const l of over) { const b = box.get(l.id); if (!b) { groups.push([l]); continue; } const near = groups.filter((g) => g.some((o) => { const q = box.get(o.id); const pad = p.height * 0.02; return q && covers(q, p) === covers(b, p) && !covers(b, p) && (o.end ?? s.duration) > l.start && (l.end ?? s.duration) > o.start && b.l < q.r + pad && b.r > q.l - pad && b.t < q.b + pad && b.b > q.t - pad; })); for (const g of near) groups.splice(groups.indexOf(g), 1); groups.push([...near.flat(), l]); }
  const out = new Map<string, Layer>();
  for (const g of groups) {
    const b = union(g.map((l) => box.get(l.id) ?? null)); if (!b) { for (const l of g) out.set(l.id, l); continue; } const cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2, w = Math.max(1, b.r - b.l), h = Math.max(1, b.b - b.t);
    if (covers(b, p)) { for (const l of g) out.set(l.id, moved(l, (x) => ((x - p.width / 2) * v.width) / p.width + v.width / 2, (y) => ((y - p.height / 2) * v.height) / p.height + v.height / 2, v.width / p.width, v.height / p.height)); continue; }
    const only = g.length === 1 && g[0].content.type === 'text' && !g[0].content.text.includes('\n') ? g[0] : null; let k = Math.min(unit, tall / h), wrap = 0;
    if (only && only.content.type === 'text' && w * k > room) { const words = only.content.text.replaceAll('*', '').split(/\s+/), size = only.content.size * Math.abs(sample(only.transform.scaleX, only.start)), longest = Math.max(...words.map((x) => guessWidth(x, size, (only.content as { weight: number }).weight, (only.content as { font: string }).font))); k = Math.min(k, room / Math.max(1, longest)); wrap = room / k / Math.abs(sample(only.transform.scaleX, only.start) || 1); }
    else k = Math.min(k, room / w);
    const nw = Math.min(room, w * k), nh = h * k, edge = v.width * 0.06, fit = (c: number, size: number, whole: number, pad: number) => Math.max(pad + size / 2, Math.min(whole - pad - size / 2, c)), x1 = fit((cx / p.width) * v.width, nw, v.width, edge), y1 = fit((cy / p.height) * v.height, nh, v.height, v.height * 0.05);
    for (const l of g) { let m = moved(l, (x) => (x - cx) * k + x1, (y) => (y - cy) * k + y1, k, k); if (wrap && m.content.type === 'text') { m = { ...m, content: { ...m.content, width: wrap, align: 'center' }, transform: { ...m.transform, x: { value: x1, keys: [] } } }; } out.set(l.id, m); }
  }
  return over.map((l) => out.get(l.id)!);
}
/** Things that touch and are seen at the same time belong together: a card with its sign and its words. */
function clusters(p: Project, s: Scene, over: Layer[], box: Map<string, Flat | null>) {
  const groups: Layer[][] = [], pad = p.height * 0.012;
  for (const l of over) { const b = box.get(l.id); if (!b) continue; const near = groups.filter((g) => g.some((o) => { const q = box.get(o.id)!; return (o.end ?? s.duration) > l.start && (l.end ?? s.duration) > o.start && b.l < q.r + pad && b.r > q.l - pad && b.t < q.b + pad && b.b > q.t - pad; })); for (const g of near) groups.splice(groups.indexOf(g), 1); groups.push([...near.flat(), l]); }
  return groups.map((layers) => { const b = union(layers.map((l) => box.get(l.id) ?? null))!; return { layers, b, w: b.r - b.l, h: b.b - b.t, from: Math.min(...layers.map((l) => l.start)), to: Math.max(...layers.map((l) => l.end ?? s.duration)) }; });
}
/** What a designer does with a wide page that has to go on an upright one: rows are broken, charts are drawn taller, and everything becomes as large as it can. */
function arrange(p: Project, s: Scene, over: Layer[], v: View, probes: number[]): Layer[] {
  const frames = (l: Layer) => { const end = l.end ?? s.duration; return [...probes.filter((f) => f >= l.start && f < end), Math.floor((l.start + end) / 2), Math.max(l.start, end - 1)]; }, box = new Map(over.map((l) => [l.id, union(frames(l).map((f) => flat(p, s, l, f)))])), upright = v.height > v.width * 1.05, narrow = v.width / v.height < p.width / p.height;
  // On upright screens the player's own buttons lie over the bottom, and the name of the channel over the top.
  const top = v.height * (upright ? 0.1 : 0.07), spoken = p.captions && p.audio.some((c) => c.track === 'dialogue' && c.sceneId === s.id), bottom = v.height * (upright ? (spoken ? 0.68 : 0.8) : spoken ? 0.77 : 0.93), room = v.width * 0.88, unit = Math.sqrt((v.width * v.height) / (p.width * p.height)), all = clusters(p, s, over, box), out = new Map<string, Layer>(), left = new Set(all);
  while (left.size) {
    // Only what is on the screen at the same time has to share it.
    const page = [left.values().next().value!]; left.delete(page[0]); for (let i = 0; i < page.length; i++) for (const c of [...left]) if (c.from < page[i].to && c.to > page[i].from) { page.push(c); left.delete(c); }
    type Cluster = (typeof all)[number]; const rows: Cluster[][] = []; for (const c of [...page].sort((a, b) => a.b.t + a.b.b - b.b.t - b.b.b)) { const row = rows.find((r) => r.some((q) => Math.min(q.b.b, c.b.b) - Math.max(q.b.t, c.b.t) > 0.5 * Math.min(q.h, c.h))); if (row) row.push(c); else rows.push([c]); }
    interface Item { c: Cluster; k: number; w: number; h: number; as?: Layer } const lines: Item[][] = [];
    const size = (c: Cluster): Item => {
      const l = c.layers.length === 1 ? c.layers[0] : null, sx = l ? Math.abs(sample(l.transform.scaleX, l.start)) || 1 : 1;
      if (l?.content.type === 'text' && !l.content.text.includes('\n')) {
        const t = l.content, plain = t.text.replaceAll('*', ''), at = t.size * sx, one = guessWidth(plain, at, t.weight, t.font), longest = Math.max(...plain.split(/\s+/).map((x) => guessWidth(x, at, t.weight, t.font))); let k = unit * (narrow ? 1.12 : 1);
        if (one * k <= room) return { c, k, w: one * k, h: at * k * 1.2, as: { ...l, content: { ...t, width: 0, align: 'center' } } }; k = Math.min(k, room / longest); const n = Math.ceil((one * k) / (room * 0.9)); return { c, k, w: room, h: n * at * k * 1.22, as: { ...l, content: { ...t, width: room / k / sx, align: 'center' } } };
      }
      if (l && narrow && ['chart', 'plot', 'diagram', 'code'].includes(l.content.type)) {
        // These are drawn by the studio, so they need not be shrunk: they get another shape, and their letters stay readable.
        const t = l.content as { width: number; height: number; flow?: string }, tall = upright && l.content.type !== 'code' ? Math.min((bottom - top) * (page.length > 1 ? 0.62 : 0.85), room * 1.25) : (room * t.height) / t.width * 1.25, k = unit * (l.content.type === 'code' ? 0.95 : 1.05), flow = l.content.type === 'diagram' && upright && t.flow === 'right' ? 'down' : t.flow;
        return { c, k, w: room, h: tall, as: { ...l, content: { ...l.content, width: Math.round(room / k / sx), height: Math.round(tall / k / sx), ...(flow && { flow }) } as Layer['content'] } };
      }
      const k = Math.min(unit * (narrow ? 1.5 : 1), room / c.w, ((bottom - top) * 0.7) / c.h); return { c, k, w: c.w * k, h: c.h * k };
    };
    for (const row of rows) {
      const sorted = [...row].sort((a, b) => a.b.l + a.b.r - b.b.l - b.b.r), items = sorted.map(size), gap = v.width * 0.04, n = items.length, mw = Math.max(...row.map((c) => c.w)), mh = Math.max(...row.map((c) => c.h));
      if (upright && n > 2 && row.every((c) => c.w > mw * 0.8 && c.h > mh * 0.8)) {
        // Cards of one kind: as many beside each other as makes them largest.
        const tall = (bottom - top) * (rows.length > 1 ? 0.74 : 0.92), fits = (cols: number) => Math.min((room - gap * (cols - 1)) / (cols * mw), (tall - gap * (Math.ceil(n / cols) - 1)) / (Math.ceil(n / cols) * mh), unit * 2); let cols = 1; for (let c = 2; c <= n; c++) if (fits(c) > fits(cols) * 1.02) cols = c;
        const k = fits(cols); for (let i = 0; i < n; i += cols) lines.push(sorted.slice(i, i + cols).map((c) => ({ c, k, w: c.w * k, h: c.h * k }))); continue;
      }
      const wide = (a: Item[]) => a.reduce((n, i) => n + i.w, 0) + gap * (a.length - 1);
      if (wide(items) > room && items.length > 1) { const least = room / wide(items); if (least > 0.72 || !upright) { for (const i of items) { i.k *= least; i.w *= least; i.h *= least; } lines.push(items); } else { let line: Item[] = []; for (const i of items) { if (line.length && wide([...line, i]) > room) { lines.push(line); line = []; } line.push(i); } lines.push(line); } } else lines.push(items);
    }
    const heights = lines.map((l) => Math.max(...l.map((i) => i.h))), free = bottom - top, least = v.height * 0.022, sum = heights.reduce((a, b) => a + b, 0), fit = Math.min(1, (free - least * (lines.length - 1)) / Math.max(1, sum)), gap = lines.length > 1 ? Math.min(v.height * 0.055, (free - sum * fit) / (lines.length - 1)) : 0;
    // The page keeps its weight: what stood in the middle stays there, and a headline stays above what it is about.
    let y = top + Math.max(0, free - sum * fit - gap * (lines.length - 1)) * (lines.length > 1 ? 0.45 : 0.5);
    lines.forEach((line, n) => {
      const h = heights[n] * fit, w = line.reduce((a, i) => a + i.w * fit, 0) + v.width * 0.04 * (line.length - 1); let x = (v.width - w) / 2;
      for (const i of line) { const k = i.k * fit, cx = x + (i.w * fit) / 2, cy = y + h / 2, b = i.c.b, mx = (b.l + b.r) / 2, my = (b.t + b.b) / 2; for (const l of i.c.layers) { const m = moved(i.as ?? l, (q) => (q - mx) * k + cx, (q) => (q - my) * k + cy, k, k); out.set(l.id, i.as?.content.type === 'text' ? { ...m, transform: { ...m.transform, x: { value: cx, keys: [] } } } : m); } x += i.w * fit + v.width * 0.04; }
      y += h + gap;
    });
  }
  return over.map((l) => out.get(l.id) ?? l);
}
const covers = (b: Flat, p: Project) => b.r - b.l > p.width * 0.9 && b.b - b.t > p.height * 0.9;
const moved = (l: Layer, fx: (v: number) => number, fy: (v: number) => number, kx: number, ky: number): Layer => { const map = (a: Layer['transform']['x'], f: (v: number) => number) => ({ ...a, value: f(a.value), keys: a.keys.map((q) => ({ ...q, value: f(q.value) })) }), t = l.transform; return { ...l, pinned: true, transform: { ...t, x: map(t.x, fx), y: map(t.y, fy), scaleX: map(t.scaleX, (n) => n * kx), scaleY: map(t.scaleY, (n) => n * ky) } }; };

/** Draw one scene through its window. */
export function renderFramed(ctx: Ctx, p: Project, index: number, frame: number, res: Resources, options: RenderOptions = {}) {
  const { master, view } = p.framing!, scale = options.scale ?? 1, w = Math.round(view.width * scale), h = Math.round(view.height * scale), shot = shotOf(master, view, index), f = Math.max(0, Math.min(shot.x.length - 1, Math.round(frame))), k = w / shot.width, put = (s: number) => { const c = res.createCanvas(Math.max(1, Math.round(master.width * s)), Math.max(1, Math.round(master.height * s))); renderScene(c.ctx, shot.below, index, frame, res, { ...options, scale: s, captions: false }); return c.canvas; };
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, w, h);
  const sheet = put(k), top = Math.round((h - shot.height * k) / 2);
  if (top > 1 && !options.transparent) {
    // Around a whole picture lies the same picture, large, dark and out of focus.
    const small = res.createCanvas(Math.max(2, Math.round(48 * Math.min(1, w / h))), Math.max(2, Math.round(48 * Math.min(1, h / w)))), cover = Math.max(small.ctx.canvas.width / master.width, small.ctx.canvas.height / master.height), sw = small.ctx.canvas.width, sh = small.ctx.canvas.height; small.ctx.imageSmoothingEnabled = true; small.ctx.drawImage(sheet, (sw - master.width * cover) / 2, (sh - master.height * cover) / 2, master.width * cover, master.height * cover);
    const mid = res.createCanvas(sw * 5, sh * 5); mid.ctx.imageSmoothingEnabled = true; (mid.ctx as { imageSmoothingQuality?: string }).imageSmoothingQuality = 'high'; mid.ctx.drawImage(small.canvas, 0, 0, sw * 5, sh * 5); ctx.imageSmoothingEnabled = true; (ctx as { imageSmoothingQuality?: string }).imageSmoothingQuality = 'high'; ctx.drawImage(mid.canvas, 0, 0, w, h); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(0, 0, w, h);
  }
  ctx.beginPath(); ctx.rect(0, Math.max(0, top), w, Math.min(h, Math.round(shot.height * k))); ctx.clip(); ctx.drawImage(sheet, -shot.x[f] * k, top - shot.y[f] * k); ctx.restore();
  if (shot.over) { const c = res.createCanvas(w, h); renderScene(c.ctx, shot.over, index, frame, res, { ...options, transparent: true, captions: false }); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c.canvas, 0, 0); ctx.restore(); }
}
