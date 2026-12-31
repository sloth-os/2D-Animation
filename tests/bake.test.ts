import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBody, newPhysics } from '../src/engine/physics/scene.ts';
import { beside, runOf, settled } from '../src/engine/physics/takes.ts';
import { Take } from '../src/engine/physics/world.ts';
import { bakeBeside } from '../src/ui/bake.ts';
import type { News, Order } from '../src/engine/physics/bake-worker.ts';

type Bake = Extract<Order, { bake: string }>;
const fall = (y: number) => { const p = newPhysics(960, 540); p.bodies.push(newBody('b', { form: 'ball', r: 0.3 }, [0, y], { matter: 'rubber' })); return p; };
/** A helper that hands its pages over only when it is told to, so that late ones can be made. */
const sent: Order[] = []; let page: { onmessage: ((e: { data: News }) => void) | null } | null = null;
class Slow { onmessage: ((e: { data: News }) => void) | null = null; onerror = null; constructor() { page = this; } postMessage(m: Order) { sent.push(m); } }
const pages = (o: Bake, from: number, to: number, done: boolean): News => { const t = new Take(o.p); t.to(to / 48); return { key: o.bake, n: o.n, frames: t.frames.slice(from, to), things: t.things, ropes: t.ropes, torn: t.torn, heard: [], blobs: t.blobs, cell: 0, air: null, span: t.span, done }; };
afterEach(() => { vi.unstubAllGlobals(); beside.ask = beside.wait = beside.find = null; });

describe('physics beside the page', () => {
  it('takes no late pages of a run that was dropped and ordered again', async () => {
    vi.stubGlobal('Worker', Slow); bakeBeside(() => {}, () => null); const a = fall(-2), bakes = () => sent.filter((m): m is Bake => 'bake' in m); runOf(a, 1); const old = bakes()[0]; expect(old).toBeTruthy(); page!.onmessage!({ data: pages(old, 0, 20, false) });
    runOf(fall(-1), 1); expect(sent.some((m) => 'drop' in m && m.drop === old.bake)).toBe(true); const wait = settled(a, 1), again = bakes()[bakes().length - 1]; expect(again.bake).toBe(old.bake); page!.onmessage!({ data: pages(old, 20, 60, false) }); const all = pages(again, 0, 300, true); page!.onmessage!({ data: all }); await wait;
    const r = runOf(a, 1); expect(r.frames.length).toBe(300); r.frames.slice(0, 100).forEach((f, i) => expect(f.t).toBeCloseTo(i / 48, 5));
  });
});
