import { cos, hyp, sin } from './sure.ts';
import type { Piece } from './shape.ts';
import { newPut, newTouch, put, touch, type Put } from './touch.ts';

/** Solid things: they fall, touch, slide, roll, stack, and hang on joints. Metres, kilograms, seconds, with y down. The way of solving is that of the soft step with many small steps, as described by Erin Catto for Box2D 3, written anew here. */
export interface Solid {
  id: number; /** Middle of its weight, and how far it is turned. */ x: number; y: number; a: number; c: number; s: number; vx: number; vy: number; w: number;
  /** One over the mass and over how hard it is to turn; both 0 for what nothing can push. */ im: number; ii: number; mass: number;
  pieces: Piece[]; rub: number; bounce: number; /** How hard it is to roll, as a part of its radius. */ roll: number; /** How much the air holds it back, for each metre a second and kilogram, and for its turning. */ drag: number; spinDrag: number; pull: number;
  /** Things of the same crowd do not touch each other. */ crowd: number; /** It is felt but does not stop anybody. */ ghost: boolean; on: boolean;
  /** A line whose pieces follow each other: a ball rolls over its joints without a bump. 2 for one that closes. */ chain: 0 | 1 | 2;
  /** Speed of its surface along itself, as a belt has. */ belt: number;
  /** How fast a hit it stands before it breaks, in metres a second, or Infinity. */ tough: number; /** The hardest blow of this step, and where. */ blow: number; bx: number; by: number; bnx: number; bny: number; /** What hit it so, and how it went before this step. */ blowBy: Solid | null; ux: number; uy: number; uw: number;
  dx: number; dy: number; c0: number; s0: number; r: number; lowX: number; highX: number; lowY: number; highY: number;
}
interface Spot { ax: number; ay: number; bx: number; by: number; fix: number; nm: number; tm: number; nI: number; tI: number; most: number; v0: number; id: number }
interface Contact { key: number; A: Solid; B: Solid; nx: number; ny: number; rub: number; bounce: number; belt: number; roll: number; rI: number; spots: Spot[]; age: number; step: number; fresh: boolean; up: number; /** The step in which they last pressed on each other. */ last: number; /** A blow goes through several things in a row, as in Newton's cradle. */ row: boolean }
export interface Hit { t: number; a: number; b: number; x: number; y: number; nx: number; ny: number; /** How hard, in newton seconds, and how fast they met. */ blow: number; speed: number }

/** Two things that hang together. Spots are given from the middles of the things. */
export interface Joint {
  id: number; kind: 'pin' | 'rod' | 'weld' | 'slide' | 'wheel' | 'gear' | 'pulley' | 'pull'; A: Solid; B: Solid; ax: number; ay: number; bx: number; by: number; on: boolean; /** Do they also touch? */ meet: boolean;
  /** Length of a rod, and how short and long it may get. */ long: number; least: number; most: number;
  /** How stiff a spring is in swings a second, and how soon it comes to rest: 1 is at once. 0 swings for something stiff. */ hz: number; calm: number;
  /** A motor: how fast in radians or metres a second, and the most it can do in newton metres or newtons. */ motor: number; force: number;
  /** How far it may turn or slide. */ low: number; high: number; limited: boolean;
  /** The angle between them at rest, and the way along which one slides, seen from the first. */ turn: number; tx: number; ty: number; /** For gears and pulleys. */ ratio: number; gx: number; gy: number; hx: number; hy: number;
  /** The force at which it breaks, in newtons. */ breaks: number; /** Solved exactly, with all it hangs together with. */ stiff?: boolean; /** The force on it now. */ load: number;
  i0: number; i1: number; i2: number; i3: number; i4: number; i5: number;
}
export interface Soft { bias: number; mass: number; keep: number }
export const softly = (hz: number, calm: number, h: number): Soft => { if (hz <= 0) return { bias: 0, mass: 1, keep: 0 }; const o = 2 * Math.PI * hz, a1 = 2 * calm + h * o, a2 = h * o * a1, a3 = 1 / (1 + a2); return { bias: o / a1, mass: a2 * a3, keep: a3 }; };

export class Solids {
  all: Solid[] = []; joints: Joint[] = []; gx = 0; gy = 9.81; t = 0; hits: Hit[] = []; /** Small steps in one step. */ parts = 4; /** Nothing goes faster than this: it could not be seen, and a knot that cannot be tied must not throw things out of the world. */ top = 1e9; /** How often it goes over all touches in a small step; 0 lets it choose. */ rounds = 0;
  private contacts = new Map<number, Contact>(); private list: Contact[] = []; private order: Solid[] = []; private step = 0; private apart = new Set<number>(); private T = newTouch(); private puts = new Map<number, Put[]>();
  /** Forces that somebody adds, called before each small step with its length. */ forces: ((h: number) => void) | null = null;
  /** What goes on between small steps, such as water. */ between: ((h: number) => void) | null = null;

  /** Pairs that never touch. */ never = new Set<number>();
  part(a: Solid, b: Solid): void { this.never.add(a.id < b.id ? a.id * 1048576 + b.id : b.id * 1048576 + a.id); }
  add(b: Solid): Solid { b.id = this.all.length; this.all.push(b); this.order.push(b); return b; }
  join(j: Joint): Joint { j.id = this.joints.length; this.joints.push(j); return j; }
  contactsNow(): readonly { a: number; b: number; nx: number; ny: number; x: number; y: number; force: number }[] { const out = []; for (const c of this.list) for (const p of c.spots) if (p.nI > 0) out.push({ a: c.A.id, b: c.B.id, nx: c.nx, ny: c.ny, x: c.A.x + p.ax, y: c.A.y + p.ay, force: p.nI }); return out; }

  private meet(dt: number): void {
    const o = this.order, all = this.all; this.apart.clear(); for (const k of this.never) this.apart.add(k); for (const j of this.joints) if (j.on && !j.meet) this.apart.add(j.A.id < j.B.id ? j.A.id * 1048576 + j.B.id : j.B.id * 1048576 + j.A.id); this.step++;
    for (const b of all) { if (!b.on) continue; const c = cos(b.a), s = sin(b.a); b.c = c; b.s = s; const go = hyp(b.vx, b.vy) * dt + 0.01; let ps = this.puts.get(b.id); if (!ps || ps.length !== b.pieces.length) { ps = b.pieces.map((p) => newPut(p.n)); this.puts.set(b.id, ps); } let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < ps.length; i++) { const q = put(b.pieces[i], b.x, b.y, c, s, ps[i]); for (let k = 0; k < q.n; k++) { const x = q.px[k], y = q.py[k]; if (x - q.r < x0) x0 = x - q.r; if (x + q.r > x1) x1 = x + q.r; if (y - q.r < y0) y0 = y - q.r; if (y + q.r > y1) y1 = y + q.r; } } b.lowX = x0 - go; b.highX = x1 + go; b.lowY = y0 - go; b.highY = y1 + go; }
    for (let i = 1; i < o.length; i++) { const b = o[i]; let j = i - 1; while (j >= 0 && o[j].lowX > b.lowX) { o[j + 1] = o[j]; j--; } o[j + 1] = b; }
    this.list.length = 0; const T = this.T;
    for (let i = 0; i < o.length; i++) { const P = o[i]; if (!P.on) continue; for (let j = i + 1; j < o.length; j++) { const Q = o[j]; if (Q.lowX > P.highX) break; if (!Q.on || Q.lowY > P.highY || Q.highY < P.lowY || (P.im + P.ii === 0 && Q.im + Q.ii === 0) || (P.crowd && P.crowd === Q.crowd)) continue; const A = P.id < Q.id ? P : Q, B = A === P ? Q : P; if (this.apart.size && this.apart.has(A.id * 1048576 + B.id)) continue;
      const rel = hyp(A.vx - B.vx, A.vy - B.vy) + Math.abs(A.w) * A.r * 0.5 + Math.abs(B.w) * B.r * 0.5, margin = Math.max(0.004, Math.min(rel * dt, 0.6 * Math.min(A.r, B.r) + 0.05)), pa = this.puts.get(A.id)!, pb = this.puts.get(B.id)!;
      for (let u = 0; u < pa.length; u++) for (let v = 0; v < pb.length; v++) {
        if (pa.length * pb.length > 1 && !boxesNear(pa[u], pb[v], margin)) continue; touch(pa[u], pb[v], margin, T); if (!T.n) continue; if ((A.chain && T.n === 1 && pb[v].n === 1 && joint(A, pa, u, T.id[0], pb[v])) || (B.chain && T.n === 1 && pa[u].n === 1 && joint(B, pb, v, T.id[0], pa[u]))) continue;
        const key = (A.id * 65536 + u) * 4294967296 / 256 + (B.id * 256 + v); let c = this.contacts.get(key); const was = c && c.step === this.step - 1 ? c : undefined; if (!c) { c = { key, A, B, nx: 0, ny: 0, rub: 0, bounce: 0, belt: 0, roll: 0, rI: 0, spots: [], age: 0, step: 0, fresh: true, up: 0, last: -9, row: false }; this.contacts.set(key, c); }
        if (!was) { c.age = 0; c.spots.length = 0; c.rI = 0; } else c.age++; c.fresh = !was; c.step = this.step; c.nx = T.nx; c.ny = T.ny; c.rub = Math.sqrt(A.rub * B.rub); c.bounce = Math.max(A.bounce, B.bounce); c.belt = B.belt - A.belt; c.roll = Math.max(A.roll * (pa[u].n === 1 ? pa[u].r : 0), B.roll * (pb[v].n === 1 ? pb[v].r : 0));
        const old = c.spots, now: Spot[] = []; for (let k = 0; k < T.n; k++) { const id = T.id[k], p = old.find((q) => q.id === id), ax = T.x[k] - A.x, ay = T.y[k] - A.y, bx = T.x[k] - B.x, by = T.y[k] - B.y, rnA = ax * T.ny - ay * T.nx, rnB = bx * T.ny - by * T.nx, tx = -T.ny, ty = T.nx, rtA = ax * ty - ay * tx, rtB = bx * ty - by * tx, m = A.im + B.im, kn = m + A.ii * rnA * rnA + B.ii * rnB * rnB, kt = m + A.ii * rtA * rtA + B.ii * rtB * rtB; now.push({ ax, ay, bx, by, fix: T.gap[k] - ((bx - ax) * T.nx + (by - ay) * T.ny), nm: kn > 0 ? 1 / kn : 0, tm: kt > 0 ? 1 / kt : 0, nI: p ? p.nI : 0, tI: p ? p.tI : 0, most: 0, v0: 0, id }); }
        c.spots = now; if (!(A.ghost || B.ghost)) this.list.push(c); else if (c.fresh && T.gap[0] <= 0) this.hits.push({ t: this.t, a: A.id, b: B.id, x: T.x[0], y: T.y[0], nx: T.nx, ny: T.ny, blow: 0, speed: 0 }); } } }
    // From the ground up, so that a weight is felt through a whole pile at once.
    const gx = this.gx, gy = this.gy, low = (c: Contact) => Math.min(c.A.im ? -(c.A.x * gx + c.A.y * gy) : -Infinity, c.B.im ? -(c.B.x * gx + c.B.y * gy) : -Infinity); for (const c of this.list) c.up = low(c); this.list.sort((a, b) => a.up - b.up || a.key - b.key);
    if (this.step % 64 === 0) for (const [k, c] of this.contacts) if (c.step < this.step - 2) this.contacts.delete(k);
  }
  advance(dt: number): void {
    this.meet(dt); const n = this.parts, h = dt / n, list = this.list, J = this.joints, stiff = softly(Math.min(120, 0.25 / h), 5, h), web = this.web(); this.rows(list); for (const b of this.all) { b.dx = 0; b.dy = 0; b.c0 = b.c; b.s0 = b.s; b.blow = 0; b.blowBy = null; b.ux = b.vx; b.uy = b.vy; b.uw = b.w; } for (const j of J) j.load = 0;
    for (const c of list) for (const p of c.spots) { const A = c.A, B = c.B; let v = (B.vx - B.w * p.by - A.vx + A.w * p.ay) * c.nx + (B.vy + B.w * p.bx - A.vy - A.w * p.ax) * c.ny; const g = this.ease(c), gap = p.fix + (p.bx - p.ax) * c.nx + (p.by - p.ay) * c.ny; if (v < 0 && g < 0) { v += g * h * 0.5; if (gap > 0) v = -Math.sqrt(v * v - 2 * g * gap); } p.v0 = v; }
    for (let k = 0; k < n; k++) {
      this.forces?.(h); for (const b of this.all) { if (!b.on || b.im + b.ii === 0) continue; if (b.im) { b.vx = (b.vx + h * this.gx * b.pull) / (1 + h * b.drag); b.vy = (b.vy + h * this.gy * b.pull) / (1 + h * b.drag); } b.w /= 1 + h * b.spinDrag; }
      this.between?.(h);
      for (const j of J) if (j.on) warm(j); for (const c of list) this.warm(c); const rounds = this.rounds || (list.length < 160 ? 4 : list.length < 600 ? 2 : 1), give = web.length ? 0.1 : rounds > 2 ? 0 : rounds > 1 ? 0.02 : 0.1;
      if (this.anyRow) this.pass(list, h, dt);
      for (let q = 0; q < rounds; q++) { for (const j of J) if (j.on) work(j, h, stiff, true); for (let i = 0; i < list.length; i++) this.press(list[q % 2 ? list.length - 1 - i : i], h, true, give); for (const w of web) w.solve(h, true); }
      for (const b of this.all) { if (!b.on) continue; const v2 = b.vx * b.vx + b.vy * b.vy; if (v2 > this.top * this.top) { const k = this.top / Math.sqrt(v2); b.vx *= k; b.vy *= k; } const most = 0.8 / h; if (b.w > most) b.w = most; else if (b.w < -most) b.w = -most; b.dx += h * b.vx; b.dy += h * b.vy; b.x += h * b.vx; b.y += h * b.vy; b.a += h * b.w; b.c = cos(b.a); b.s = sin(b.a); }
      for (let q = 0; q < rounds; q++) { for (const j of J) if (j.on) work(j, h, stiff, false); for (let i = list.length - 1; i >= 0; i--) this.press(list[q % 2 ? list.length - 1 - i : i], h, false, give); for (const w of web) w.solve(h, false); }
    }
    // What bounces gets its speed back once, after all is solved.
    for (const c of list) { if (c.bounce > 0) for (const p of c.spots) { if (p.v0 > -0.25 || p.most === 0) continue; const A = c.A, B = c.B, vn = (B.vx - B.w * p.by - A.vx + A.w * p.ay) * c.nx + (B.vy + B.w * p.bx - A.vy - A.w * p.ax) * c.ny, was = p.nI, now = Math.max(0, was - p.nm * (vn + c.bounce * p.v0 + Math.min(0, this.ease(c)) * h * 0.5)), I = now - was; p.nI = now; p.most = Math.max(p.most, now); push(A, B, p, c.nx * I, c.ny * I); }
      let sum = 0, at = -1, v = 0; for (let i = 0; i < c.spots.length; i++) { const p = c.spots[i]; sum += p.most; if (at < 0 || p.most > c.spots[at].most) at = i; if (p.v0 < v) v = p.v0; } if (sum <= 0) continue; const p = c.spots[at], x = c.A.x + p.ax, y = c.A.y + p.ay; if (v < -0.12 && c.last < this.step - 1) this.hits.push({ t: this.t + dt * 0.5, a: c.A.id, b: c.B.id, x, y, nx: c.nx, ny: c.ny, blow: sum, speed: -v }); c.last = this.step;
      if (sum > c.A.blow) { c.A.blow = sum; c.A.bx = x; c.A.by = y; c.A.bnx = -c.nx; c.A.bny = -c.ny; c.A.blowBy = c.B; } if (sum > c.B.blow) { c.B.blow = sum; c.B.bx = x; c.B.by = y; c.B.bnx = c.nx; c.B.bny = c.ny; c.B.blowBy = c.A; } }
    for (const j of J) if (j.on) j.load = j.stiff ? j.load / dt : loadOf(j) / h;
    this.t += dt;
  }
  private nets: Web[] = []; private netKey = '';
  /** Joints that hang together are solved together, so that a chain keeps its length whatever hangs on it. */
  private web(): Web[] {
    let key = ''; for (const j of this.joints) { j.stiff = rowsOf(j) > 0; if (j.on && j.stiff && j.A.im + j.A.ii + j.B.im + j.B.ii > 0) key += `${j.id},`; } if (key === this.netKey) return this.nets; this.netKey = key; this.nets = []; const mine = this.joints.filter((j) => j.on && j.stiff && j.A.im + j.A.ii + j.B.im + j.B.ii > 0), at = new Map<number, Joint[]>(), free = (b: Solid) => b.im + b.ii > 0;
    for (const j of mine) for (const b of [j.A, j.B]) if (free(b)) { const l = at.get(b.id); if (l) l.push(j); else at.set(b.id, [j]); } const seen = new Set<Joint>(), beside = (j: Joint) => [j.A, j.B].flatMap((b) => (free(b) ? at.get(b.id)! : [])).filter((k) => k !== j);
    const walk = (from: Joint, not: Set<Joint>): Joint[] => { const out = [from], had = new Set([from]); for (let i = 0; i < out.length; i++) for (const k of beside(out[i]).sort((a, b) => beside(a).length - beside(b).length || a.id - b.id)) if (!had.has(k) && !not.has(k)) { had.add(k); out.push(k); } return out; };
    for (const j of mine) if (!seen.has(j)) { const all = walk(j, seen), order = walk(all[all.length - 1], seen); for (const k of order) seen.add(k); this.nets.push(new Web(order)); } return this.nets;
  }
  /** How fast their weight drives two things together, along the way they touch. */
  private ease(c: Contact): number { const a = (c.B.im ? c.B.pull : 0) - (c.A.im ? c.A.pull : 0); return a * (this.gx * c.nx + this.gy * c.ny); }
  private anyRow = false; private bounces = new Map<number, number>();
  private rows(list: Contact[]): void { this.anyRow = false; const n = this.bounces; n.clear(); for (const c of list) if (c.bounce > 0.3 && c.A.im && c.B.im) { n.set(c.A.id, (n.get(c.A.id) ?? 0) + 1); n.set(c.B.id, (n.get(c.B.id) ?? 0) + 1); } for (const c of list) { c.row = c.bounce > 0.3 && c.A.im > 0 && c.B.im > 0 && ((n.get(c.A.id) ?? 0) > 1 || (n.get(c.B.id) ?? 0) > 1); if (c.row) this.anyRow = true; } }
  /** Hands a blow on from thing to thing, one after the other. */
  private pass(list: Contact[], h: number, dt: number): void { for (let k = 0, on = true; on && k < 60; k++) { on = false; for (let i = 0; i < list.length; i++) { const c = list[k % 2 ? list.length - 1 - i : i]; if (!c.row) continue; const A = c.A, B = c.B; let sum = 0; for (const p of c.spots) { const vn = (B.vx - B.w * p.by - A.vx + A.w * p.ay) * c.nx + (B.vy + B.w * p.bx - A.vy - A.w * p.ax) * c.ny, gap = (B.dx - A.dx) * c.nx + (B.dy - A.dy) * c.ny + p.fix + (p.bx - p.ax) * c.nx + (p.by - p.ay) * c.ny; if (vn > -0.02 || gap > -vn * h * 1.02 + 0.0005) continue; const I = -(1 + c.bounce) * vn * p.nm; push(A, B, p, c.nx * I, c.ny * I); p.v0 = 0; sum += I; on = true; if (c.last < this.step - 1) this.hits.push({ t: this.t + dt * 0.5, a: A.id, b: B.id, x: A.x + p.ax, y: A.y + p.ay, nx: c.nx, ny: c.ny, blow: I, speed: -vn }); c.last = this.step; } if (sum > A.blow) { A.blow = sum; A.blowBy = B; A.bx = B.bx = A.x + c.spots[0].ax; A.by = B.by = A.y + c.spots[0].ay; } if (sum > B.blow) { B.blow = sum; B.blowBy = A; } } } }
  private warm(c: Contact): void { const A = c.A, B = c.B, tx = -c.ny, ty = c.nx; for (const p of c.spots) push(A, B, p, c.nx * p.nI + tx * p.tI, c.ny * p.nI + ty * p.tI); if (c.rI) { A.w -= A.ii * c.rI; B.w += B.ii * c.rI; } }
  private press(c: Contact, h: number, bias: boolean, give: number): void {
    const A = c.A, B = c.B, nx = c.nx, ny = c.ny, tx = -ny, ty = nx, cA = A.c * A.c0 + A.s * A.s0, sA = A.s * A.c0 - A.c * A.s0, cB = B.c * B.c0 + B.s * B.s0, sB = B.s * B.c0 - B.c * B.s0; let total = 0;
    for (const p of c.spots) {
      const ex = B.dx - A.dx + (cB * p.bx - sB * p.by) - (cA * p.ax - sA * p.ay), ey = B.dy - A.dy + (sB * p.bx + cB * p.by) - (sA * p.ax + cA * p.ay), gap = ex * nx + ey * ny + p.fix; if (c.row && gap > 0 && !bias) { total += p.nI; continue; } const b = gap > 0 ? gap / h : bias ? Math.max((0.15 * Math.min(0, gap + SLOP)) / h, -4) : 0;
      const vn = (B.vx - B.w * p.by - A.vx + A.w * p.ay) * nx + (B.vy + B.w * p.bx - A.vy - A.w * p.ax) * ny, was = p.nI, now = Math.max(0, was - (1 - give) * p.nm * (vn + b) - (gap < 0 && bias ? give * was : 0)), I = now - was; p.nI = now; if (now > p.most) p.most = now; total += now; push(A, B, p, nx * I, ny * I);
    }
    for (const p of c.spots) { const vt = (B.vx - B.w * p.by - A.vx + A.w * p.ay) * tx + (B.vy + B.w * p.bx - A.vy - A.w * p.ax) * ty + c.belt, most = c.rub * p.nI, was = p.tI, now = Math.max(-most, Math.min(most, was - p.tm * vt)), I = now - was; p.tI = now; push(A, B, p, tx * I, ty * I); }
    if (c.roll > 0) { const k = A.ii + B.ii; if (k > 0) { const most = c.roll * total, was = c.rI, now = Math.max(-most, Math.min(most, was - (B.w - A.w) / k)), I = now - was; c.rI = now; A.w -= A.ii * I; B.w += B.ii * I; } }
  }
}
const SLOP = 0.0004;
const push = (A: Solid, B: Solid, p: { ax: number; ay: number; bx: number; by: number }, x: number, y: number) => { A.vx -= A.im * x; A.vy -= A.im * y; A.w -= A.ii * (p.ax * y - p.ay * x); B.vx += B.im * x; B.vy += B.im * y; B.w += B.ii * (p.bx * y - p.by * x); };
const boxesNear = (a: Put, b: Put, m: number): boolean => { let ax = Infinity, aX = -Infinity, ay = Infinity, aY = -Infinity; for (let i = 0; i < a.n; i++) { const x = a.px[i], y = a.py[i]; if (x < ax) ax = x; if (x > aX) aX = x; if (y < ay) ay = y; if (y > aY) aY = y; } let bx = Infinity, bX = -Infinity, by = Infinity, bY = -Infinity; for (let i = 0; i < b.n; i++) { const x = b.px[i], y = b.py[i]; if (x < bx) bx = x; if (x > bX) bX = x; if (y < by) by = y; if (y > bY) bY = y; } const r = a.r + b.r + m; return ax - r < bX && bx - r < aX && ay - r < bY && by - r < aY; };
/** Does a ball touch a line only at an end where the next piece goes on? Then whoever has the ball beside it has it, and at a corner only the second. */
const joint = (L: Solid, all: Put[], piece: number, id: number, ball: Put): boolean => { if (id < 64) return false; const n = L.pieces.length; if (id === 65) return piece < n - 1 || L.chain === 2; if (piece === 0 && L.chain !== 2) return false; const q = all[(piece + n - 1) % n]; return (ball.px[0] - q.px[1]) * (q.px[1] - q.px[0]) + (ball.py[0] - q.py[1]) * (q.py[1] - q.py[0]) < 0; };

/** Turns the spots of a joint with their things, and gives back how it pushes. */
const r = { ax: 0, ay: 0, bx: 0, by: 0, dx: 0, dy: 0 };
const reach = (j: Joint): void => { const A = j.A, B = j.B; r.ax = A.c * j.ax - A.s * j.ay; r.ay = A.s * j.ax + A.c * j.ay; r.bx = B.c * j.bx - B.s * j.by; r.by = B.s * j.bx + B.c * j.by; r.dx = B.x + r.bx - A.x - r.ax; r.dy = B.y + r.by - A.y - r.ay; };
const give = (j: Joint, x: number, y: number, w = 0): void => { const A = j.A, B = j.B; A.vx -= A.im * x; A.vy -= A.im * y; A.w -= A.ii * (r.ax * y - r.ay * x + w); B.vx += B.im * x; B.vy += B.im * y; B.w += B.ii * (r.bx * y - r.by * x + w); };
const loadOf = (j: Joint): number => (j.kind === 'rod' || j.kind === 'pulley' ? Math.abs(j.i0) : hyp(j.i0, j.i1));
function warm(j: Joint): void {
  reach(j); switch (j.kind) {
    case 'pin': case 'weld': { const w = j.i2 + j.i3 + j.i4 - j.i5; j.A.w -= j.A.ii * w; j.B.w += j.B.ii * w; break; } case 'pull': give(j, j.i0, j.i1); break;
    case 'rod': { const l = hyp(r.dx, r.dy) || 1, I = j.i0 + j.i3 - j.i4; give(j, (r.dx / l) * I, (r.dy / l) * I); break; }
    case 'slide': case 'wheel': along(j, 0, j.i2 + j.i3 + (j.i4 - j.i5), 0); if (j.kind === 'wheel') { j.A.w -= j.A.ii * j.i1; j.B.w += j.B.ii * j.i1; } break;
    case 'pulley': lift(j, j.i0); break;
  }
}
/** Pushes across the way of a slide, along it, and turns. */
function along(j: Joint, across: number, on: number, turn: number): void { const A = j.A, tx = A.c * j.tx - A.s * j.ty, ty = A.s * j.tx + A.c * j.ty, x = -ty * across + tx * on, y = tx * across + ty * on; const B = j.B; A.vx -= A.im * x; A.vy -= A.im * y; A.w -= A.ii * ((r.ax + r.dx) * y - (r.ay + r.dy) * x + turn); B.vx += B.im * x; B.vy += B.im * y; B.w += B.ii * (r.bx * y - r.by * x + turn); }
const turnOf = (j: Joint) => j.B.a - j.A.a - j.turn;
function spin(j: Joint, h: number, soft: Soft, bias: boolean): void {
  const A = j.A, B = j.B, k = A.ii + B.ii; if (!(k > 0)) return; const m = 1 / k, a = turnOf(j);
  if (j.hz > 0) { const s = softly(j.hz, j.calm, h), I = -m * s.mass * (B.w - A.w + s.bias * a) - s.keep * j.i2; j.i2 += I; A.w -= A.ii * I; B.w += B.ii * I; }
  if (j.force > 0) { const most = j.force * h, was = j.i3; j.i3 = Math.max(-most, Math.min(most, was - m * (B.w - A.w - j.motor))); const I = j.i3 - was; A.w -= A.ii * I; B.w += B.ii * I; }
  if (j.limited) for (const side of [1, -1]) { const C = side > 0 ? a - j.low : j.high - a; let b = 0, mm = 1, keep = 0; if (C > 0) b = C / h; else if (bias) { b = soft.bias * C; mm = soft.mass; keep = soft.keep; } const was = side > 0 ? j.i4 : j.i5, now = Math.max(0, was - m * mm * (side * (B.w - A.w) + b) - keep * was), I = (now - was) * side; if (side > 0) j.i4 = now; else j.i5 = now; A.w -= A.ii * I; B.w += B.ii * I; }
}
/** Pulls two spots together softly. */
function hold(j: Joint, soft: Soft): void {
  const A = j.A, B = j.B, m = A.im + B.im, k11 = m + r.ay * r.ay * A.ii + r.by * r.by * B.ii, k12 = -r.ay * r.ax * A.ii - r.by * r.bx * B.ii, k22 = m + r.ax * r.ax * A.ii + r.bx * r.bx * B.ii, det = k11 * k22 - k12 * k12; if (!(det > 0)) return;
  const cx = B.vx - B.w * r.by - A.vx + A.w * r.ay + soft.bias * r.dx, cy = B.vy + B.w * r.bx - A.vy - A.w * r.ax + soft.bias * r.dy, x = -soft.mass * ((k22 * cx - k12 * cy) / det) - soft.keep * j.i0, y = -soft.mass * ((k11 * cy - k12 * cx) / det) - soft.keep * j.i1; j.i0 += x; j.i1 += y; give(j, x, y);
}
/** The two ends of a pulley: how the ropes hang, and what pulls. */
const rope = { ux: 0, uy: 0, vx: 0, vy: 0, la: 0, lb: 0 };
const ropes = (j: Joint): void => { const ax = j.A.x + r.ax - j.gx, ay = j.A.y + r.ay - j.gy, bx = j.B.x + r.bx - j.hx, by = j.B.y + r.by - j.hy; rope.la = hyp(ax, ay) || 1e-9; rope.lb = hyp(bx, by) || 1e-9; rope.ux = ax / rope.la; rope.uy = ay / rope.la; rope.vx = bx / rope.lb; rope.vy = by / rope.lb; };
function lift(j: Joint, I: number): void { ropes(j); const A = j.A, B = j.B, x = -rope.ux * I, y = -rope.uy * I, u = -rope.vx * I * j.ratio, v = -rope.vy * I * j.ratio; A.vx += A.im * x; A.vy += A.im * y; A.w += A.ii * (r.ax * y - r.ay * x); B.vx += B.im * u; B.vy += B.im * v; B.w += B.ii * (r.bx * v - r.by * u); }
function work(j: Joint, h: number, soft: Soft, bias: boolean): void {
  reach(j); const A = j.A, B = j.B; switch (j.kind) {
    case 'pin': spin(j, h, soft, bias); break; case 'weld': if (j.hz > 0) spin(j, h, soft, bias); break; case 'gear': break; case 'pull': hold(j, softly(j.hz || 5, j.calm, h)); break;
    case 'rod': {
      const l = hyp(r.dx, r.dy); if (l < 1e-9) break; const nx = r.dx / l, ny = r.dy / l, ca = r.ax * ny - r.ay * nx, cb = r.bx * ny - r.by * nx, k = A.im + B.im + A.ii * ca * ca + B.ii * cb * cb; if (!(k > 0)) break; const m = 1 / k, speed = () => (B.vx - B.w * r.by - A.vx + A.w * r.ay) * nx + (B.vy + B.w * r.bx - A.vy - A.w * r.ax) * ny;
      if (j.hz > 0) { if (j.least < j.most) { const s = softly(j.hz, j.calm, h), I = -m * s.mass * (speed() + s.bias * (l - j.long)) - s.keep * j.i0; j.i0 += I; give(j, nx * I, ny * I); } }
      if (j.least < j.most) for (const side of [1, -1]) { const C = side > 0 ? l - j.least : j.most - l; if (!Number.isFinite(C)) continue; let b = 0, mm = 1, keep = 0; if (C > 0) b = C / h; else if (bias) { b = soft.bias * C; mm = soft.mass; keep = soft.keep; } const was = side > 0 ? j.i3 : j.i4, now = Math.max(0, was - m * mm * (side * speed() + b) - keep * was), I = (now - was) * side; if (side > 0) j.i3 = now; else j.i4 = now; give(j, nx * I, ny * I); }
      break; }
    case 'slide': case 'wheel': {
      const tx = A.c * j.tx - A.s * j.ty, ty = A.s * j.tx + A.c * j.ty, ex = r.ax + r.dx, ey = r.ay + r.dy, qa = ex * ty - ey * tx, qb = r.bx * ty - r.by * tx, at = r.dx * tx + r.dy * ty, kt = A.im + B.im + A.ii * qa * qa + B.ii * qb * qb, slide = () => (B.vx - A.vx) * tx + (B.vy - A.vy) * ty + B.w * qb - A.w * qa; if (!(kt > 0)) break; const m = 1 / kt;
      if (j.hz > 0) { const s = softly(j.hz, j.calm, h), I = -m * s.mass * (slide() + s.bias * at) - s.keep * j.i2; j.i2 += I; along(j, 0, I, 0); }
      if (j.force > 0) { if (j.kind === 'wheel') { const k = A.ii + B.ii, most = j.force * h, was = j.i1; if (k > 0) { j.i1 = Math.max(-most, Math.min(most, was - (B.w - A.w - j.motor) / k)); const I = j.i1 - was; A.w -= A.ii * I; B.w += B.ii * I; } } else { const most = j.force * h, was = j.i3; j.i3 = Math.max(-most, Math.min(most, was - m * (slide() - j.motor))); along(j, 0, j.i3 - was, 0); } }
      if (j.limited) for (const side of [1, -1]) { const C = side > 0 ? at - j.low : j.high - at; let b = 0, mm = 1, keep = 0; if (C > 0) b = C / h; else if (bias) { b = soft.bias * C; mm = soft.mass; keep = soft.keep; } const was = side > 0 ? j.i4 : j.i5, now = Math.max(0, was - m * mm * (side * slide() + b) - keep * was), I = (now - was) * side; if (side > 0) j.i4 = now; else j.i5 = now; along(j, 0, I, 0); }
      break; }
    case 'pulley': { ropes(j); const ca = r.ax * rope.uy - r.ay * rope.ux, cb = r.bx * rope.vy - r.by * rope.vx, k = A.im + A.ii * ca * ca + j.ratio * j.ratio * (B.im + B.ii * cb * cb); if (!(k > 0)) break; const C = j.long - rope.la - j.ratio * rope.lb, dot = -((A.vx - A.w * r.ay) * rope.ux + (A.vy + A.w * r.ax) * rope.uy) - j.ratio * ((B.vx - B.w * r.by) * rope.vx + (B.vy + B.w * r.bx) * rope.vy); let b = 0, m = 1, keep = 0; if (C > 0) b = C / h; else if (bias) { b = soft.bias * C; m = soft.mass; keep = soft.keep; } const was = j.i0, now = Math.max(0, was - (1 / k) * m * (dot + b) - keep * was); j.i0 = now; lift(j, now - was); break; }
  }
}

/** How many ways a joint holds for good. */
const rowsOf = (j: Joint): number => (j.kind === 'pin' ? 2 : j.kind === 'weld' ? (j.hz > 0 ? 2 : 3) : j.kind === 'rod' ? (j.hz <= 0 && j.least === j.most ? 1 : 0) : j.kind === 'slide' ? 2 : j.kind === 'wheel' || j.kind === 'gear' ? 1 : 0);
const HOLD = 0.4, FAST = 20, capped = (v: number) => Math.max(-FAST, Math.min(FAST, v)), G = 6;
/** Joints that hang together. All their pushes are found at once. The end of the small step is counted in full, turning too, so that what swings keeps its force. */
class Web {
  private js: Joint[]; private at: number[] = []; private n = 0; private J: Float64Array; private K: Float64Array; private first: Int32Array; private start: Int32Array; private b: Float64Array; private owner: Joint[] = [];
  constructor(js: Joint[]) {
    this.js = js; for (const j of js) { this.at.push(this.n); const k = rowsOf(j); for (let i = 0; i < k; i++) this.owner.push(j); this.n += k; } const n = this.n; this.J = new Float64Array(n * G); this.b = new Float64Array(n); this.first = new Int32Array(n); this.start = new Int32Array(n); const low = new Map<number, number>();
    for (let i = 0; i < js.length; i++) { let f = this.at[i]; for (const q of [js[i].A, js[i].B]) if (q.im + q.ii > 0) { const l = low.get(q.id); if (l === undefined) low.set(q.id, this.at[i]); else f = Math.min(f, l); } for (let k = this.at[i]; k < (this.at[i + 1] ?? n); k++) this.first[k] = f; } let size = 0; for (let i = 0; i < n; i++) { this.start[i] = size - this.first[i]; size += i - this.first[i] + 1; } this.K = new Float64Array(size);
  }
  solve(h: number, bias: boolean): void {
    this.build(); if (!bias) { this.ask(h, 0); this.answer(); return; }
    // First as if nothing turned on the way, then with the turning counted in, as long as that closes in on an answer.
    this.ask(h, 1); this.answer(); this.keep(); let was = this.ask(h, 2); const first = was; for (let k = 0; k < 6 && was > 1e-7; k++) { this.answer(); const now = this.ask(h, 2); if (now > 0.5 * was) { if (now > 0.05 * first) this.back(); return; } was = now; }
  }
  private bodies: Solid[] = []; private kept = new Float64Array(0);
  private keep(): void { if (!this.bodies.length) { this.bodies = [...new Set(this.js.flatMap((j) => [j.A, j.B]))].filter((b) => b.im + b.ii > 0); this.kept = new Float64Array(this.bodies.length * 3); } this.bodies.forEach((b, i) => { this.kept[i * 3] = b.vx; this.kept[i * 3 + 1] = b.vy; this.kept[i * 3 + 2] = b.w; }); }
  private back(): void { this.bodies.forEach((b, i) => { b.vx = this.kept[i * 3]; b.vy = this.kept[i * 3 + 1]; b.w = this.kept[i * 3 + 2]; }); }
  /** What each row pushes. */
  private build(): void {
    const { js, at, J, K, first, start, n, owner } = this; for (let i = 0; i < js.length; i++) { const j = js[i], o = at[i] * G; reach(j); const A = j.A, B = j.B; switch (j.kind) {
      case 'pin': case 'weld': J[o] = -1; J[o + 1] = 0; J[o + 2] = r.ay; J[o + 3] = 1; J[o + 4] = 0; J[o + 5] = -r.by; J[o + 6] = 0; J[o + 7] = -1; J[o + 8] = -r.ax; J[o + 9] = 0; J[o + 10] = 1; J[o + 11] = r.bx; if (rowsOf(j) === 3) { J[o + 12] = J[o + 13] = J[o + 15] = J[o + 16] = 0; J[o + 14] = -1; J[o + 17] = 1; } break;
      case 'rod': { const l = hyp(r.dx, r.dy) || 1, x = l > 1e-9 ? r.dx / l : 1, y = r.dy / l; J[o] = -x; J[o + 1] = -y; J[o + 2] = -(r.ax * y - r.ay * x); J[o + 3] = x; J[o + 4] = y; J[o + 5] = r.bx * y - r.by * x; break; }
      case 'slide': case 'wheel': { const x = -(A.s * j.tx + A.c * j.ty), y = A.c * j.tx - A.s * j.ty; J[o] = -x; J[o + 1] = -y; J[o + 2] = -((r.ax + r.dx) * y - (r.ay + r.dy) * x); J[o + 3] = x; J[o + 4] = y; J[o + 5] = r.bx * y - r.by * x; if (j.kind === 'slide') { J[o + 6] = J[o + 7] = J[o + 9] = J[o + 10] = 0; J[o + 8] = -1; J[o + 11] = 1; } break; }
      case 'gear': J[o] = J[o + 1] = J[o + 3] = J[o + 4] = 0; J[o + 2] = 1; J[o + 5] = j.ratio; } void B; }
    // Weigh the rows against each other, and split at once (a skyline of L and D).
    for (let i = 0; i < n; i++) { const p = owner[i], f = first[i], si = start[i], a = i * G; for (let k = f; k <= i; k++) { const q = owner[k], b = k * G; let v = 0; if (p.A === q.A) v += p.A.im * (J[a] * J[b] + J[a + 1] * J[b + 1]) + p.A.ii * J[a + 2] * J[b + 2]; else if (p.A === q.B) v += p.A.im * (J[a] * J[b + 3] + J[a + 1] * J[b + 4]) + p.A.ii * J[a + 2] * J[b + 5]; if (p.B === q.B) v += p.B.im * (J[a + 3] * J[b + 3] + J[a + 4] * J[b + 4]) + p.B.ii * J[a + 5] * J[b + 5]; else if (p.B === q.A) v += p.B.im * (J[a + 3] * J[b] + J[a + 4] * J[b + 1]) + p.B.ii * J[a + 5] * J[b + 2]; if (k === i) v = v * (1 + 1e-7) + 1e-14; K[si + k] = v; } }
    for (let i = 0; i < n; i++) { const f = first[i], si = start[i]; for (let k = f; k < i; k++) { const sk = start[k]; let v = K[si + k]; for (let m = Math.max(f, first[k]); m < k; m++) v -= K[si + m] * K[sk + m]; K[si + k] = v; } let d = K[si + i]; const whole = d; for (let k = f; k < i; k++) { const l = K[si + k] / K[start[k] + k]; d -= l * K[si + k]; K[si + k] = l; } K[si + i] = Math.max(d, whole * 1e-7); }
  }
  /** How far each row is from where it should be, as a speed. */
  private ask(h: number, bias: 0 | 1 | 2): number {
    const { js, at, J, b } = this; for (let i = 0; i < js.length; i++) { const j = js[i], A = j.A, B = j.B, q = at[i], k = rowsOf(j); for (let u = 0; u < k; u++) { const o = (q + u) * G; b[q + u] = -(J[o] * A.vx + J[o + 1] * A.vy + J[o + 2] * A.w + J[o + 3] * B.vx + J[o + 4] * B.vy + J[o + 5] * B.w); } if (!bias) continue; reach(j);
      if (bias === 2 && (j.kind === 'pin' || j.kind === 'weld' || j.kind === 'rod')) { const p = A.w * h, w = B.w * h, ca = cos(p) - 1, sa = sin(p), cb = cos(w) - 1, sb = sin(w), x = B.vx - A.vx + (cb * r.bx - sb * r.by - ca * r.ax + sa * r.ay) / h, y = B.vy - A.vy + (sb * r.bx + cb * r.by - sa * r.ax - ca * r.ay) / h;
        if (j.kind === 'rod') { const l = hyp(r.dx, r.dy); b[q] = -((hyp(r.dx + x * h, r.dy + y * h) - l) / h + capped((HOLD * (l - j.long)) / h)); } else { b[q] = -(x + capped((HOLD * r.dx) / h)); b[q + 1] = -(y + capped((HOLD * r.dy) / h)); if (k === 3) b[q + 2] -= capped((HOLD * turnOf(j)) / h); } }
      else if (j.kind === 'pin' || j.kind === 'weld') { b[q] -= capped((HOLD * r.dx) / h); b[q + 1] -= capped((HOLD * r.dy) / h); if (k === 3) b[q + 2] -= capped((HOLD * turnOf(j)) / h); } else if (j.kind === 'rod') b[q] -= capped((HOLD * (Math.sqrt(r.dx * r.dx + r.dy * r.dy) - j.long)) / h);
      else if (j.kind === 'gear') b[q] -= capped((HOLD * (A.a + j.ratio * B.a - j.turn)) / h); else { b[q] -= capped((HOLD * (r.dx * J[q * G + 3] + r.dy * J[q * G + 4])) / h); if (k === 2) b[q + 1] -= capped((HOLD * turnOf(j)) / h); } }
    let most = 0; for (let i = 0; i < this.n; i++) most = Math.max(most, Math.abs(b[i])); return most;
  }
  private answer(): void {
    const { K, first, start, n, b, J, owner } = this; for (let i = 0; i < n; i++) { let v = b[i]; const si = start[i]; for (let k = first[i]; k < i; k++) v -= K[si + k] * b[k]; b[i] = v; } for (let i = 0; i < n; i++) b[i] /= K[start[i] + i]; for (let i = n - 1; i >= 0; i--) { const v = b[i], si = start[i]; for (let k = first[i]; k < i; k++) b[k] -= K[si + k] * v; }
    for (let i = 0; i < n; i++) { const j = owner[i], o = i * G, v = b[i], A = j.A, B = j.B; A.vx += A.im * J[o] * v; A.vy += A.im * J[o + 1] * v; A.w += A.ii * J[o + 2] * v; B.vx += B.im * J[o + 3] * v; B.vy += B.im * J[o + 4] * v; B.w += B.ii * J[o + 5] * v; }
    for (let i = 0; i < n; ) { const j = owner[i], k = rowsOf(j); j.load += k > 1 && j.kind !== 'slide' ? hyp(b[i], b[i + 1]) : Math.abs(b[i]); i += k; }
  }
}

/** A solid thing made of these pieces, at rest. */
export const solidOf = (pieces: Piece[], mass: number, turn: number, o: Partial<Solid> = {}): Solid => { const b: Solid = { id: 0, x: 0, y: 0, a: 0, c: 1, s: 0, vx: 0, vy: 0, w: 0, im: mass > 0 && Number.isFinite(mass) ? 1 / mass : 0, ii: turn > 0 && Number.isFinite(turn) ? 1 / turn : 0, mass, pieces, rub: 0.5, bounce: 0, roll: 0, drag: 0, spinDrag: 0, pull: 1, crowd: 0, ghost: false, on: true, chain: 0, belt: 0, tough: Infinity, blow: 0, bx: 0, by: 0, bnx: 0, bny: 0, blowBy: null, ux: 0, uy: 0, uw: 0, dx: 0, dy: 0, c0: 1, s0: 0, r: 0, lowX: 0, highX: 0, lowY: 0, highY: 0, ...o }; for (const p of pieces) b.r = Math.max(b.r, p.reach); b.c = cos(b.a); b.s = sin(b.a); return b; };
export const jointOf = (kind: Joint['kind'], A: Solid, B: Solid, o: Partial<Joint> = {}): Joint => ({ id: 0, kind, A, B, ax: 0, ay: 0, bx: 0, by: 0, on: true, meet: false, long: 0, least: 0, most: 0, hz: 0, calm: 0, motor: 0, force: 0, low: 0, high: 0, limited: false, turn: B.a - A.a, tx: 1, ty: 0, ratio: 1, gx: 0, gy: 0, hx: 0, hy: 0, breaks: Infinity, load: 0, i0: 0, i1: 0, i2: 0, i3: 0, i4: 0, i5: 0, ...o });
