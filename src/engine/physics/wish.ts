import type { Physics, Wish } from './scene.ts';
import { World, STEP } from './world.ts';
import { inner } from './scene.ts';
import { hyp } from './sure.ts';

/** Does this try end as it should? A run that cannot get there any more is given up early. */
export function ends(p: Physics, seconds: number): boolean {
  const q = p.wish; if (!q || q.how === 'number') return true; const w = new World(p, true), me = w.thingOf(q.who), end = inner(p.slows, seconds); if (me < 0) return false; const rivals = p.bodies.map((b) => ({ b, i: w.thingOf(b.id) })).filter(({ b, i }) => b.kind === 'free' && b.id !== q.who && i >= 0 && b.form.form === p.bodies.find((x) => x.id === q.who)!.form.form).map((e) => e.i), inside = (i: number) => { const b = w.s.all[i]; return b.on && Math.abs(b.x - q.at[0]) < q.size[0] / 2 && Math.abs(b.y - q.at[1]) < q.size[1] / 2; }, there = new Set<number>(); let heard = 0;
  while (w.t < end - STEP / 2) { w.step();
    if (q.how === 'first') { const mine = inside(me), other = rivals.some(inside); if (mine && !other) return true; if (other) return false; }
    else if (q.how === 'last') { for (const i of rivals) if (inside(i)) there.add(i); if (inside(me)) return there.size === rivals.length; }
    else if (q.how === 'hits' || q.how === 'misses') for (; heard < w.heard.length; heard++) { const h = w.heard[heard], id = (i: number) => (i >= 0 ? w.things[i].id : ''); if ((id(h.a) === q.who && id(h.b) === q.other) || (id(h.b) === q.who && id(h.a) === q.other)) return q.how === 'hits'; } }
  if (q.how === 'misses') return true; if (q.how === 'lands') { const b = w.s.all[me]; return inside(me) && hyp(b.vx, b.vy) < 0.6; } return false;
}
/** Looks for the try that ends as wished: each is the same scene with things a few millimetres and a few hundredths of speed apart, which no eye can see. */
export function* seek(p: Physics, seconds: number, most = 400): Generator<number, number | null> { for (let k = 0; k < most; k++) { if (ends({ ...p, nudge: k }, seconds)) return k; yield k + 1; } return null; }
export function find(p: Physics, seconds: number, most = 400, budget = 60000): { nudge: number | null; tried: number } { const from = Date.now(), g = seek(p, seconds, most); let tried = 0; for (;;) { const r = g.next(); tried++; if (r.done) return { nudge: r.value, tried: r.value === null ? tried - 1 : tried }; if (Date.now() - from > budget) return { nudge: null, tried }; } }
export const WISHES: Record<Wish['how'], string> = { first: 'gets there first', last: 'gets there last', lands: 'comes to rest there', number: 'shows this number', hits: 'hits the other one', misses: 'never touches the other one' };
