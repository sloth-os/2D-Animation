import { essence, type Physics } from './scene.ts';
import { find } from './wish.ts';
import { RATE, Take, type Run } from './world.ts';

/** Runs that were worked out, kept while they are wanted. A scene that moves the same is never worked out twice: colours and marks may change freely. */
const all = new Map<string, Run>(), names = new WeakMap<object, string>(), views = new WeakMap<Run, WeakMap<object, Run>>(); let held = 5;
export const keyOf = (p: Physics): string => { let k = names.get(p); if (!k) { k = essence(p) + (p.show.force || p.graphs.some((g) => g.what === 'force') ? 'f' : ''); if (Object.isFrozen(p)) names.set(p, k); } return k; };
/** In the browser helpers work beside the page. `ask` says what there is so far, `wait` comes back when all is worked out, `find` tries scenes until one ends as wished. */
export const beside: { ask: ((p: Physics, key: string, seconds: number) => Run | null) | null; wait: ((p: Physics, key: string, seconds: number) => Promise<void>) | null; find: ((p: Physics, seconds: number, most: number) => Promise<{ nudge: number | null; tried: number }>) | null } = { ask: null, wait: null, find: null };
export const keepRuns = (n: number) => { held = n; };
/** The same run, seen in the colours of a layer. */
const seenAs = (r: Run, p: Physics): Run => { if (r.p === p) return r; let v = views.get(r); if (!v) { v = new WeakMap(); views.set(r, v); } let w = v.get(p); if (!w) { w = new Proxy(r, { get: (o, k) => (k === 'p' ? p : Reflect.get(o, k, o)) }) as Run; v.set(p, w); } return w; };
export function runOf(p: Physics, t: number): Run {
  const key = keyOf(p), far = beside.ask?.(p, key, t); if (far) return seenAs(far, p); let r = all.get(key); if (!r) { r = new Take(p); if (all.size >= held) all.delete(all.keys().next().value!); all.set(key, r); } else if (all.size > 1) { all.delete(key); all.set(key, r); } (r as Take).to(t); return seenAs(r, p);
}
/** Comes back when a run is there up to a second. Without helpers it is worked out at once. */
export const settled = async (p: Physics, seconds: number): Promise<void> => { if (beside.wait) await beside.wait(p, keyOf(p), seconds); else runOf(p, seconds); };
export const found = async (p: Physics, seconds: number, most: number, budget = 120000) => (beside.find ? beside.find(p, seconds, most) : find(p, seconds, most, budget));
export const known = (r: Run): number => (r.frames.length - 1) / RATE;
