import type { Pixels } from '../engine/cutout.ts';
import { angle, dist, mid, near, type Point } from '../engine/rig/bones.ts';
import type { Spot } from '../engine/rig/find.ts';
import { RECORDED, type Motion } from '../engine/rig/move.ts';
import { sureness, type PoseModel, type View } from './model.ts';

/** Follows one person through a video: each look is at the place where the person was a moment ago. */
export class Follower {
  private view: View | null = null; private model: PoseModel;
  constructor(model: PoseModel) { this.model = model; }
  async see(p: Pixels): Promise<Spot[]> {
    const side = Math.max(p.width, p.height), whole: View = { x: p.width / 2 - side / 2, y: p.height / 2 - side / 2, width: side, height: side };
    if (!this.view) { let best: Spot[] = [], most = -1; const third = p.height * 1.05, places = [whole, ...(p.width > p.height * 1.2 ? [0.2, 0.5, 0.8].map((k) => ({ x: p.width * k - third / 2, y: p.height / 2 - third / 2, width: third, height: third })) : [])]; for (const v of places) { const l = await this.model.view(p, v), s = sureness(l); if (s > most) { most = s; best = l; } } this.view = round(best, whole); }
    const spots = await this.model.view(p, this.view), s = sureness(spots); this.view = s > 0.14 ? round(spots, whole) : null; return spots;
  }
}
/** A square with room round a person. */
function round(l: Spot[], whole: View): View {
  const sure = l.filter((q) => q[2] > 0.12); if (sure.length < 5) return whole; const xs = sure.map((q) => q[0]), ys = sure.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), side = Math.max(x1 - x0, y1 - y0, whole.width * 0.08) * 1.45; return { x: (x0 + x1) / 2 - side / 2, y: (y0 + y1) / 2 - side / 2, width: side, height: side };
}

const middle = (v: number[], k = 0.5) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * k))] ?? 0; };
/** Turns what was seen in every picture into a movement that any puppet can take. */
export function toMotion(seen: Spot[][], fps: number, about: { id: string; name: string; loop?: boolean }): Motion {
  if (seen.length < 2) throw new Error('This is too short to copy a movement from.'); const sure = middle(seen.map(sureness)); if (sure < 0.16) throw new Error('No person could be followed in this video. It works best with one whole person, from head to feet, who fills much of the picture.');
  // Places that were guessed are bridged from the sure ones beside them, and everything is smoothed a little.
  const tracks = seen[0].map((_, j) => { const x = [0, 1].map((c) => seen.map((f) => f[j][c])), w = seen.map((f) => Math.max(0.004, f[j][2] < 0.12 ? f[j][2] * 0.05 : f[j][2])), s = Math.max(0.6, fps * 0.055); return seen.map((_, i): Point => { const out: Point = [0, 0]; let n = 0; const R = Math.ceil(s * 6); for (let q = Math.max(0, i - R); q <= Math.min(seen.length - 1, i + R); q++) { const g = (Math.exp(-((q - i) ** 2) / (2 * s * s)) + 1e-5 * Math.exp(-Math.abs(q - i) / (s * 2))) * w[q]; out[0] += x[0][q] * g; out[1] += x[1][q] * g; n += g; } return [out[0] / n, out[1] / n]; }); });
  const at = (j: number, i: number) => tracks[j][i], n = seen.length, hip = (i: number) => mid(at(11, i), at(12, i)), neck = (i: number) => mid(at(5, i), at(6, i)), face = (i: number) => mid(mid(at(1, i), at(2, i)), mid(at(3, i), at(4, i))), all = Array.from({ length: n }, (_, i) => i);
  const legs = middle(all.map((i) => Math.max(dist(at(11, i), at(13, i)) + dist(at(13, i), at(15, i)), dist(at(12, i), at(14, i)) + dist(at(14, i), at(16, i)))), 0.8), trunk = middle(all.map((i) => dist(hip(i), neck(i)))), H = legs + trunk * 1.65;
  const low = all.map((i) => Math.max(at(15, i)[1], at(16, i)[1])), ground = middle(low, 0.85), wide = middle(all.map((i) => Math.abs(at(5, i)[0] - at(6, i)[0]))) / trunk, nose = middle(all.map((i) => at(0, i)[0] - neck(i)[0])) / trunk, facing: Motion['facing'] = wide > 0.5 && Math.abs(nose) < 0.22 ? 'front' : nose > 0 ? 'right' : 'left';
  // Going across the picture is left to the layer. What stays is how the weight shifts from foot to foot.
  const xs = all.map((i) => hip(i)[0]), slope = (middle(xs.slice(-Math.ceil(n / 5))) - middle(xs.slice(0, Math.ceil(n / 5)))) / Math.max(1, n * 0.8), drift = (i: number) => xs[i] - middle(xs) - slope * (i - n / 2);
  const long = (a: number, b: number, c: number) => middle(all.map((i) => dist(at(a, i), at(b, i)) + dist(at(b, i), at(c, i))), 0.92), size = { la: long(5, 7, 9), ra: long(6, 8, 10), ll: long(11, 13, 15), rl: long(12, 14, 16) }, arm = Math.max(size.la, size.ra), leg = Math.max(size.ll, size.rl), part = (a: number, b: number, c: number, i: number, full: number, least: number) => Math.max(least, Math.min(1.04, (dist(at(a, i), at(b, i)) + dist(at(b, i), at(c, i))) / full));
  const nod = all.map((i) => near(angle(neck(i), face(i)) - angle(hip(i), neck(i)))), usual = middle(nod);
  let frames = all.map((i) => { const up = Math.min(0, (low[i] - ground) / H); const v: Record<(typeof RECORDED)[number], number> = {
    x: drift(i) / H, y: Math.abs(up) < 0.02 ? 0 : up + 0.02, spine: near(angle(hip(i), neck(i)) - Math.PI), head: Math.max(-0.6, Math.min(0.6, near(nod[i] - usual) * 0.8)),
    leftUpper: angle(at(5, i), at(7, i)), leftFore: angle(at(7, i), at(9, i)), rightUpper: angle(at(6, i), at(8, i)), rightFore: angle(at(8, i), at(10, i)), leftThigh: angle(at(11, i), at(13, i)), leftShin: angle(at(13, i), at(15, i)), rightThigh: angle(at(12, i), at(14, i)), rightShin: angle(at(14, i), at(16, i)),
    leftReach: part(5, 7, 9, i, arm, 0.62), rightReach: part(6, 8, 10, i, arm, 0.62), leftStride: part(11, 13, 15, i, leg, 0.7), rightStride: part(12, 14, 16, i, leg, 0.7) }; return RECORDED.map((k) => v[k]); });
  if (about.loop) frames = loopOf(frames, fps); return { id: about.id, name: about.name, fps, facing, loop: !!about.loop, frames: frames.map((f) => f.map((v) => Math.round(v * 1000) / 1000 || 0)) };
}
const TURNS = RECORDED.map((n) => /spine|head|Upper|Fore|Thigh|Shin/.test(n));
const apart = (a: number[], b: number[]) => a.reduce((n, v, i) => n + (TURNS[i] ? near(v - b[i]) ** 2 : ((v - b[i]) * 3) ** 2), 0);
/** The stretch of a movement whose end meets its beginning best, with the last pictures led over into the first. */
export function loopOf(frames: number[][], fps: number): number[][] {
  const n = frames.length, least = Math.max(4, Math.round(fps * 0.5)); if (n < least + 3) return frames; let best = 1e9, from = 0, to = n;
  for (let a = 0; a < n - least - 1; a++) for (let b = a + least; b < n - 1; b++) { const cost = (apart(frames[a], frames[b]) + apart(frames[a + 1], frames[b + 1])) / 2 + 0.25 * (1 - (b - a) / n); if (cost < best) { best = cost; from = a; to = b; } }
  const out = frames.slice(from, to).map((f) => [...f]), over = Math.min(3, Math.floor(out.length / 4)), end = frames[to]; for (let i = 0; i < over; i++) { const k = (over - i) / (over + 1); out[i] = out[i].map((v, q) => (TURNS[q] ? v + near((frames[to + i] ?? end)[q] - v) * k * 0.5 : v + ((frames[to + i] ?? end)[q] - v) * k * 0.5)); } return out;
}
/** Copies the movement of the person in a run of pictures. */
export async function copyMotion(model: PoseModel, pictures: AsyncIterable<Pixels>, fps: number, about: { id: string; name: string; loop?: boolean; signal?: AbortSignal; progress?: (n: number) => void }): Promise<Motion> {
  const eye = new Follower(model), seen: Spot[][] = []; for await (const p of pictures) { about.signal?.throwIfAborted(); seen.push(await eye.see(p)); about.progress?.(seen.length); if (seen.length >= fps * 30) break; } return toMotion(seen, fps, about);
}
/** The pose of one person or drawn figure, to set as the pose of a puppet. */
export const poseMotion = (spots: Spot[], about: { id: string; name: string }) => toMotion([spots, spots, spots], 12, about);
