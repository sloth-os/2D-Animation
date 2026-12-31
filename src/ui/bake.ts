import type { News, Order } from '../engine/physics/bake-worker.ts';
import { wholeOf } from '../engine/physics/figures.ts';
import type { Physics } from '../engine/physics/scene.ts';
import { beside, keyOf } from '../engine/physics/takes.ts';
import { RATE, Take, type Run } from '../engine/physics/world.ts';
import { glance } from '../engine/space/glance.ts';
import type { Project } from '../engine/types.ts';

/** Physics is worked out by a helper beside the page, so that the page never stands still. Playing shows what is there; whatever is delivered waits until all is there. */
interface Far extends Run { key: string; n: number; to: number; first: Run; waits: (() => void)[] }
const runs = new Map<string, Far>(); let worker: Worker | null = null, seeker: Worker | null = null, broken = false, job = 0, orders = 0, redraw: () => void = () => {}, film: () => Project | null = () => null; const finds = new Map<number, (r: { nudge: number | null; tried: number }) => void>();
const make = () => new Worker(new URL('../engine/physics/bake-worker.ts', import.meta.url), { type: 'module' });
function hear(e: MessageEvent<News>): void {
  const m = e.data; if ('job' in m) { finds.get(m.job)?.({ nudge: m.nudge, tried: m.tried }); finds.delete(m.job); return; } const r = runs.get(m.key); if (!r || r.n !== m.n) return; if ('error' in m) { runs.delete(m.key); for (const w of r.waits) w(); return; }
  if (r.frames === r.first.frames) r.frames = []; r.frames.push(...m.frames); r.things = m.things; r.ropes = m.ropes; r.torn = m.torn; r.heard = r.heard.concat(m.heard); if (m.blobs) r.blobs = m.blobs; r.cell = m.cell; r.air = m.air; r.span = m.span; r.done = m.done; if (m.done) { for (const w of r.waits.splice(0)) w(); } redraw();
}
const lengthOf = (p: Physics): number => { const f = film(); let most = 4; if (f) for (const s of f.scenes) for (const l of s.layers) if (l.content.type === 'physics' && (l.content === p || keyOf(wholeOf(f, s, l)) === keyOf(p))) most = Math.max(most, ((l.end ?? s.duration) - l.start) / f.fps); return Math.min(600, most + 0.2); };
function start(p: Physics, key: string, seconds: number): Far | null {
  if (broken || typeof Worker === 'undefined') return null; try { if (!worker) { worker = make(); worker.onmessage = hear; worker.onerror = () => { broken = true; for (const r of runs.values()) for (const w of r.waits) w(); runs.clear(); beside.ask = beside.wait = beside.find = null; redraw(); }; } } catch { broken = true; return null; }
  const first = new Take(p), r: Far = { p, key, n: ++orders, to: seconds, first, waits: [], frames: first.frames, things: first.things, ropes: first.ropes, torn: first.torn, heard: [], blobs: first.blobs, cell: first.cell, air: first.air, span: first.span, done: false }; for (const [k, q] of runs) if (runs.size >= 6 || !q.done) { if (!q.waits.length) { runs.delete(k); worker.postMessage({ drop: k } satisfies Order); } } runs.set(key, r); worker.postMessage({ bake: key, n: r.n, p, seconds } satisfies Order); return r;
}
const get = (p: Physics, key: string, t: number): Far | null => { let r = runs.get(key) ?? null; if (r && r.done && t > r.to + 1 / RATE) { runs.delete(key); r = null; } if (r) { runs.delete(key); runs.set(key, r); return r; } return start(p, key, Math.max(t, lengthOf(p))); };
export function bakeBeside(again: () => void, project: () => Project | null): void {
  redraw = again; film = project; beside.ask = (p, key, t) => { const r = get(p, key, t); return !r || glance.on || (r.done && t <= r.to + 1 / RATE) ? r : null; };
  beside.wait = (p, key, seconds) => new Promise((done) => { const r = get(p, key, seconds); if (!r || r.done) done(); else r.waits.push(done); });
  beside.find = (p, seconds, most) => new Promise((done) => { if (!seeker) { seeker = make(); seeker.onmessage = hear; } const n = ++job; finds.set(n, done); seeker.onerror = () => { finds.delete(n); done({ nudge: null, tried: 0 }); }; seeker.postMessage({ find: n, p, seconds, most } satisfies Order); });
}
/** How far a layer is worked out, from 0 to 1. */
export const progress = (p: Physics): number => { const r = runs.get(keyOf(p)); return !r || r.done ? 1 : Math.min(0.99, r.frames.length / Math.max(1, r.to * RATE)); };
