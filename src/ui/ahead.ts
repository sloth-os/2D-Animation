import { mixer } from '../engine/motion/theme.ts';
import { inked } from '../engine/space/clean.ts';
import { figures } from '../engine/space/figure.ts';
import { at100, glance } from '../engine/space/glance.ts';
import type { Space } from '../engine/space/index.ts';
import { paintings, picturesOf } from '../engine/space/painting.ts';
import type { Project, Scene } from '../engine/types.ts';

/** What is wanted next: an action layer, and a frame of it. */
interface Want { space: Space; frame: number }
interface Hand { worker: Worker; space: Space | null; scale: number; busy: boolean; /** The characters it knows. */ knows: Set<string> }
const MOST = 2.4e8;
/** The characters and the set of an action layer. */
const modelsIn = (s: Space): string[] => [...s.fighters.flatMap((f) => (f.model ? [f.model] : [])), ...(s.set ? [s.set.model] : [])];
let hands: Hand[] = [], wants: Want[] = [], scale = 0.5, job = 0, held = 0, broken = false;

/** Lets go of everything that was drawn for a layer that is not there any more. */
const known = new Set<Space>(); let stamp = 0;
function forget(keep: Set<Space>) { for (const s of [...known]) if (!keep.has(s)) { for (const p of glance.all.get(s)?.values() ?? []) { held -= (p as ImageBitmap).width * (p as ImageBitmap).height * 4; (p as ImageBitmap).close(); } glance.all.delete(s); known.delete(s); } }
function feed() {
  for (const h of hands) {
    if (h.busy || held > MOST) continue; let w: Want | undefined; while ((w = wants.shift()) && glance.all.get(w.space)?.has(at100(w.frame))) { /* it is there already */ } if (!w) return;
    const want = w, mine = ++job, fresh = h.space !== want.space; h.busy = true; h.space = want.space; const news = modelsIn(want.space).filter((m) => !h.knows.has(m) && figures.all.has(m)); const seen = picturesOf(want.space.painting).filter((m) => !h.knows.has(m) && paintings.all.has(m)); for (const id of [...news, ...seen]) h.knows.add(id); h.worker.postMessage({ job: mine, frame: want.frame, ...(news.length && { figures: [...new Set(news)].map((id) => [id, figures.all.get(id)!]) }), ...(seen.length && { paintings: seen.map((id) => [id, paintings.all.get(id)!]) }), ...(fresh && { space: want.space }), scale });
    h.worker.onmessage = (e: MessageEvent<{ picture?: ImageBitmap; error?: string }>) => { h.busy = false; const p = e.data.picture; if (!p) { broken = true; return; } if (!known.has(want.space)) { p.close(); feed(); return; } const all = glance.all.get(want.space)!, k = at100(want.frame); const was = all.get(k) as ImageBitmap | undefined; if (was) { held -= was.width * was.height * 4; was.close(); } all.set(k, p); held += p.width * p.height * 4; feed(); };
  }
}
/** Draws the action of a scene ahead, from the playhead on. Asked again, it drops what is not wanted any more. */
export function drawAhead(p: Project, scene: Scene, from: number, size: number, seconds = 8) {
  if (broken || typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return; const layers = scene.layers.filter((l) => l.visible && l.content.type === 'space'), spaces = layers.map((l) => inked(l.content as Space, mixer(p, scene))); if (scale !== size || stamp !== figures.stamp + paintings.stamp) forget(new Set()); stamp = figures.stamp + paintings.stamp; if (spaces.some((q) => modelsIn(q).some((m) => !figures.all.has(m)) || picturesOf(q.painting).some((m) => !paintings.all.has(m)))) { wants = []; return; } scale = size; forget(new Set(spaces)); wants = []; if (!layers.length) return;
  if (!hands.length) { const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)); hands = Array.from({ length: n }, () => { const worker = new Worker(new URL('../engine/space/ahead-worker.ts', import.meta.url), { type: 'module' }); worker.onerror = () => { broken = true; wants = []; }; return { worker, space: null, scale: 0, busy: false, knows: new Set() }; }); }
  for (const s of spaces) { known.add(s); if (!glance.all.has(s)) glance.all.set(s, new Map()); }
  const n = Math.min(scene.duration, Math.round(seconds * p.fps)); for (let i = 0; i < n; i++) { const f = (from + i) % scene.duration; layers.forEach((l, j) => { if (f >= l.start && f < (l.end ?? scene.duration)) wants.push({ space: spaces[j], frame: ((f - l.start) / p.fps) * 24 }); }); } feed();
}
