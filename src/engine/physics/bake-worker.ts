import type { Physics } from './scene.ts';
import { find } from './wish.ts';
import { RATE, Take, type Moment, type Run } from './world.ts';

/** Works a scene out beside the page, and hands over each stretch as soon as it is there. */
export type News = { key: string; /** Which order it answers: a run that was dropped and ordered again must not get the pages of the old one. */ n: number; frames: Moment[]; things: Run['things']; ropes: Run['ropes']; torn: Run['torn']; heard: Run['heard']; blobs: Run['blobs'] | null; cell: number; air: Run['air']; span: number; done: boolean } | { job: number; nudge: number | null; tried: number } | { key: string; n: number; error: string };
export type Order = { bake: string; n: number; p: Physics; seconds: number } | { drop: string } | { find: number; p: Physics; seconds: number; most: number };
interface Job { key: string; n: number; take: Take; to: number; sent: number; heard: number }
const jobs: Job[] = [], say = (m: News, t: Transferable[] = []) => (self as unknown as { postMessage(m: News, t: Transferable[]): void }).postMessage(m, t); let on = false;
function work(): void {
  const j = jobs[jobs.length - 1]; if (!j) { on = false; return; } const from = performance.now(); let at = j.sent;
  try { while (at <= Math.ceil(j.to * RATE) && performance.now() - from < 90) { j.take.to(at / RATE); at++; } } catch (e) { jobs.pop(); say({ key: j.key, n: j.n, error: e instanceof Error ? e.message : String(e) }); setTimeout(work); return; }
  const frames = j.take.frames.slice(j.sent, at), first = j.sent === 0; j.sent = at; const done = at > Math.ceil(j.to * RATE); if (done) jobs.splice(jobs.indexOf(j), 1); const r = j.take, news: News = { key: j.key, n: j.n, frames, things: r.things, ropes: r.ropes, torn: r.torn, heard: r.heard.slice(j.heard), blobs: first ? r.blobs : null, cell: r.cell, air: r.air, span: r.span, done }; j.heard = r.heard.length; say(news); setTimeout(work);
}
self.onmessage = (e: MessageEvent<Order>) => { const m = e.data; if ('drop' in m) { const i = jobs.findIndex((j) => j.key === m.drop); if (i >= 0) jobs.splice(i, 1); return; } if ('find' in m) { const r = find(m.p, m.seconds, m.most, 120000); say({ job: m.find, ...r }); return; } try { jobs.push({ key: m.bake, n: m.n, take: new Take(m.p), to: m.seconds, sent: 0, heard: 0 }); } catch (x) { say({ key: m.bake, n: m.n, error: x instanceof Error ? x.message : String(x) }); } if (!on) { on = true; setTimeout(work); } };
